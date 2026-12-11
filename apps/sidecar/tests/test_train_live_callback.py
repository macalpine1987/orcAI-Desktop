"""Live train monitor: ReduceLR counters, state file, and the fit callback."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import keras

from orcai_desktop_sidecar.job_cancel import JobCancelled
from orcai_desktop_sidecar.train_live import (
    _append_history,
    install_train_fit_hook,
    read_live_state,
    read_reduce_lr_callback,
    reduce_lr_epochs_until,
    reset_train_monitor_session,
)


class ReduceLrTests(unittest.TestCase):
    def test_epochs_until_drop(self) -> None:
        self.assertIsNone(reduce_lr_epochs_until(wait=1, patience=0))
        self.assertIsNone(reduce_lr_epochs_until(wait=1, patience=4, at_min_lr=True))
        self.assertEqual(reduce_lr_epochs_until(wait=1, patience=4), 3)
        self.assertEqual(reduce_lr_epochs_until(wait=9, patience=4, cooldown=2), 2)

    def test_reads_callback_from_model_and_fit_list(self) -> None:
        class ReduceLROnPlateau:
            wait = 2
            patience = 5
            cooldown_counter = 1
            min_lr = 1e-6

        found = read_reduce_lr_callback(
            SimpleNamespace(callbacks=[ReduceLROnPlateau()]),
            current_lr=0.01,
        )
        assert found is not None
        self.assertEqual(found["wait"], 2)
        self.assertEqual(found["in_epochs"], 4)
        self.assertFalse(found["at_min_lr"])

        wrapped = SimpleNamespace(callbacks=SimpleNamespace(callbacks=(ReduceLROnPlateau(),)))
        again = read_reduce_lr_callback(wrapped, current_lr=0.0)
        assert again is not None
        self.assertTrue(again["at_min_lr"])
        self.assertIsNone(again["in_epochs"])

        bad = ReduceLROnPlateau()
        bad.min_lr = "nope"
        parsed = read_reduce_lr_callback(None, callbacks=[bad], current_lr=1.0)
        assert parsed is not None
        self.assertEqual(parsed["min_lr"], 0.0)
        self.assertIsNone(read_reduce_lr_callback(SimpleNamespace(callbacks=object())))


class LiveStateFileTests(unittest.TestCase):
    def test_read_missing_and_invalid(self) -> None:
        self.assertIsNone(read_live_state(None))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.assertIsNone(read_live_state(root))
            path = reset_train_monitor_session(
                job_id="j",
                model_dir=root,
                epochs=0,
                batches_per_epoch=None,
                monitor_metric="",
            )
            data = read_live_state(root)
            assert data is not None
            self.assertEqual(data["epochs"], 1)
            self.assertEqual(data["monitor"], "val_MBA")
            self.assertTrue(data["session_reset"])
            path.write_text("[1, 2]", encoding="utf-8")
            self.assertIsNone(read_live_state(root))
            path.write_text("{", encoding="utf-8")
            self.assertIsNone(read_live_state(root))

    def test_append_history_skips_non_numeric(self) -> None:
        history: dict = {}
        _append_history(history, {"loss": 0.5, "batch": 1, "size": 8, "note": "x", "bad": None})
        self.assertEqual(history, {"loss": [0.5]})


class _Lr:
    def __init__(self, value: float) -> None:
        self.value = value

    def numpy(self) -> float:
        return self.value


class FitCallbackTests(unittest.TestCase):
    def tearDown(self) -> None:
        import orcai_desktop_sidecar.train_live as live

        live._fit_patch_depth = 0
        live._orig_fit = None

    def _install(self, root: Path, **kwargs: object):
        import orcai_desktop_sidecar.train_live as live

        saved = keras.Model.fit
        captured: dict = {}

        def fake_fit(self: object, *args: object, **kw: object) -> str:
            captured["callbacks"] = kw.get("callbacks")
            return "ran"

        keras.Model.fit = fake_fit
        live._orig_fit = None
        live._fit_patch_depth = 0
        restore = install_train_fit_hook(
            job_id="job-live",
            model_dir=root,
            epochs=int(kwargs.get("epochs", 4)),
            batches_per_epoch=kwargs.get("batches_per_epoch", 10),  # type: ignore[arg-type]
            monitor_metric=str(kwargs.get("monitor_metric", "val_MBA")),
            early_stopping_patience=kwargs.get("early_stopping_patience", 3),  # type: ignore[arg-type]
        )
        return saved, restore, captured

    def test_fit_injects_callback_and_writes_live_state(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            saved, restore, captured = self._install(root)
            try:
                keras.Model.fit(object(), epochs=4)
                callbacks = captured["callbacks"]
                self.assertEqual(len(callbacks), 1)
                cb = callbacks[0]
                model = SimpleNamespace(
                    optimizer=SimpleNamespace(learning_rate=_Lr(0.02)),
                    stop_training=False,
                )
                cb.set_model(model)
                cb.params = {"epochs": 2, "steps": 4}
                with patch("orcai_desktop_sidecar.jobs.set_progress") as set_progress:
                    cb.on_train_begin()
                    self.assertEqual(cb.epochs, 2)
                    self.assertEqual(cb.batches_per_epoch, 4)
                    cb.on_epoch_begin(0)
                    cb.on_train_batch_end(0, {"loss": 0.4, "val_loss": 9, "batch": 0, "note": "x"})
                    cb.on_train_batch_end(4, {"loss": 0.3})
                    cb.on_test_batch_end(0, logs={})
                    cb.on_epoch_end(0, {"val_MBA": 0.8, "lr": 0.02, "skip": "nope"})
                    self.assertEqual(cb.best_value, 0.8)
                    self.assertEqual(cb.epochs_since_best, 0)
                    cb.on_epoch_end(1, {"val_MBA": 0.2})
                    self.assertEqual(cb.epochs_since_best, 1)
                    cb.on_train_end()
                self.assertTrue(any(call.args[1] == 1.0 for call in set_progress.call_args_list))
                state = json.loads((root / "desktop_train_monitor.json").read_text(encoding="utf-8"))
                self.assertEqual(state["job_id"], "job-live")
                self.assertIn("val_MBA", state["history"])
                self.assertEqual(state["metrics"]["learning_rate"], 0.02)

                keras.Model.fit(object(), callbacks=[cb])
                self.assertEqual(len(captured["callbacks"]), 1)
            finally:
                restore()
                keras.Model.fit = saved

    def test_cancel_stops_training(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            saved, restore, captured = self._install(Path(tmp), batches_per_epoch=None, early_stopping_patience=0)
            try:
                keras.Model.fit(object())
                cb = captured["callbacks"][0]
                cb.set_model(SimpleNamespace(optimizer=None, stop_training=False))
                with (
                    patch("orcai_desktop_sidecar.jobs.set_progress"),
                    patch("orcai_desktop_sidecar.job_cancel.check", side_effect=JobCancelled("stop")),
                ):
                    with self.assertRaises(JobCancelled):
                        cb.on_epoch_begin(0)
                self.assertTrue(cb.model.stop_training)
            finally:
                restore()
                keras.Model.fit = saved

    def test_second_hook_waits_to_restore_fit(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            saved, restore_a, _captured = self._install(root)
            restore_b = install_train_fit_hook(
                job_id="job-b",
                model_dir=root,
                epochs=1,
                batches_per_epoch=1,
                monitor_metric="loss",
            )
            try:
                restore_a()
                self.assertIsNot(keras.Model.fit, saved)
                restore_b()
                self.assertEqual(keras.Model.fit(object()), "ran")
            finally:
                keras.Model.fit = saved
