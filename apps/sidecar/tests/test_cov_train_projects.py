"""Statement-coverage tests for train monitor, snippet counts, and project IO.

Each test calls a function and checks a return value, an exception, or a file change.
"""

from __future__ import annotations

import csv
import gzip
import json
import sqlite3
import struct
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

from orcai_desktop_sidecar.model_studio_list import (
    _best_val_mba,
    _confusion_cell,
    _dir_size_bytes,
    _find_history_series,
    _keras_or_h5,
    _load_test_bundle,
    _macro_avg,
    _numeric_series,
    _parse_confusion_csv,
    _rel_display_path,
    _trained_at_iso,
    _values_close,
    enrich_model_row,
    list_models_studio,
    resolve_model_dir,
)
from orcai_desktop_sidecar.project_crud_ops import (
    create_project,
    delete_project,
    register_existing_project,
    update_project,
)
from orcai_desktop_sidecar.project_crud_read import (
    ProjectNameConflictError,
    get_project,
)
from orcai_desktop_sidecar.project_recordings_io import (
    _find_existing_by_name,
    _touch_project,
    _wav_destination_name,
    delete_recordings,
    import_audio_path,
    import_recordings,
    list_project_recordings,
    list_wav_files,
    normalize_wav_extensions,
    resolve_recording_file,
)
from orcai_desktop_sidecar.project_studio_annotations import (
    _FALLBACK_PARAMETER_DEFAULTS,
    _find_annotation_by_name,
    _label_file_stats,
    _list_annotation_txt_files,
    _starter_calls,
    adopt_annotation_calls,
    annotations_matrix,
    compute_data_health,
    delete_annotations,
    import_annotations,
    unpaired_annotation_files,
)
from orcai_desktop_sidecar.snippet_calculator import (
    _annotated_recordings,
    _kept_after_removal,
    _measured_counts,
    _parameter_doc,
    _read_intervals,
    _snippet_params,
    _table_columns,
    calculate_snippets,
    estimate_inventory,
)
from orcai_desktop_sidecar.store_db import db_session
from orcai_desktop_sidecar.train_monitor import (
    _jobs_stamp,
    _monitor_disk_stamp,
    _stat_stamp,
    get_project_train_monitor,
    inspect_train_monitor,
)
from orcai_desktop_sidecar.train_monitor_helpers import (
    _accel_label,
    _checkpoint_info,
    _format_compression,
    _history_from_file,
    _job_belongs,
    _json_safe,
    _latest_job_for_commands,
    _latest_train_job,
    _merge_history,
    _model_dir_from_job,
    _parse_history_dict,
    _read_json,
    _require_project,
    _resolve_compression,
)

SNIPPETS = {
    "segment_duration": 200,
    "snippets_per_sec": 3,
    "snippet_duration": 4,
    "fraction_removal": 0.99,
    "train": 0.8,
    "val": 0.1,
    "test": 0.1,
}


def _write_pcm_wav(path: Path, *, frames: int = 800, rate: int = 48_000, width: int = 2) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(width)
        handle.setframerate(rate)
        handle.writeframes(struct.pack("<" + ("h" if width == 2 else "B") * frames, *([0] * frames)))


class IsolatedDbTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.home = Path(self._tmp.name)
        self._app = patch("orcai_desktop_sidecar.store._APP_DIR", self.home)
        self._app.start()
        from orcai_desktop_sidecar import train_monitor as monitor_mod

        monitor_mod._MONITOR_RESPONSE_CACHE.clear()

    def tearDown(self) -> None:
        self._app.stop()
        self._tmp.cleanup()

    def _project(self, name: str = "Demo", **kwargs: object) -> dict:
        parent = self.home / "workspace"
        parent.mkdir(exist_ok=True)
        return create_project(parent_dir=str(parent), display_name=name, **kwargs)


class SnippetCoverageTests(IsolatedDbTest):
    def test_intervals_oserror_and_bad_floats(self) -> None:
        path = self.home / "ann.txt"
        path.write_text("abc\tdef\tBUZZ\n1\t2\tOK\n", encoding="utf-8")
        with patch.object(Path, "read_text", side_effect=OSError("unread")):
            self.assertEqual(_read_intervals(path), [])
        self.assertEqual(_read_intervals(path), [(1.0, 2.0, "OK")])

    def test_removal_clamps_negative_and_overflow(self) -> None:
        self.assertEqual(_kept_after_removal(10, 0, -1.0), 10)
        self.assertEqual(_kept_after_removal(10, 2, 2.0), 2)

    def test_table_columns_oserror_and_empty(self) -> None:
        self.assertEqual(_table_columns(self.home), [])
        empty = self.home / "empty.csv"
        empty.write_bytes(b"")
        self.assertEqual(_table_columns(empty), [])
        gz = self.home / "empty.csv.gz"
        with gzip.open(gz, "wt", encoding="utf-8") as handle:
            handle.write("")
        self.assertEqual(_table_columns(gz), [])

    def test_parameter_doc_ignores_project_without_keys(self) -> None:
        self.assertIsNone(_parameter_doc(self.home / "bare", {}))
        self.assertIsNone(_parameter_doc(self.home / "bare", []))

    def test_annotated_recordings_corrupt_table_and_disk_pair(self) -> None:
        proj = self.home / "DiskOnly"
        (proj / "recordings").mkdir(parents=True)
        (proj / "annotations").mkdir()
        _write_pcm_wav(proj / "recordings" / "extra.wav", frames=200)
        (proj / "annotations" / "extra.txt").write_text("1\t2\tBUZZ\n", encoding="utf-8")
        (proj / "annotations" / "lonely.txt").write_text("1\t2\tBUZZ\n", encoding="utf-8")
        (proj / "recording_table.csv").write_bytes(b"\xff\xfe not utf-8")
        rows = _annotated_recordings(proj)
        self.assertEqual([row["stem"] for row in rows], ["extra"])
        self.assertEqual(rows[0]["masked"], set())

    def test_annotated_recordings_fallback_wav_and_mask(self) -> None:
        proj = self.home / "Masked"
        rec = proj / "recordings"
        ann = proj / "annotations"
        rec.mkdir(parents=True)
        ann.mkdir()
        _write_pcm_wav(rec / "haswav.wav", frames=200)
        (ann / "haswav.txt").write_text("1\t3\tBUZZ\n", encoding="utf-8")
        (ann / "orphan.txt").write_text("1\t2\tX\n", encoding="utf-8")
        table = proj / "recording_table.csv"
        with table.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(
                handle,
                fieldnames=[
                    "recording",
                    "channel",
                    "duplicate",
                    "base_dir_recording",
                    "rel_recording_path",
                    "base_dir_annotation",
                    "rel_annotation_path",
                    "BUZZ",
                ],
            )
            writer.writeheader()
            writer.writerow(
                {
                    "recording": "ghost",
                    "channel": "1",
                    "duplicate": "1",
                    "base_dir_recording": "",
                    "rel_recording_path": "",
                    "base_dir_annotation": "",
                    "rel_annotation_path": "",
                    "BUZZ": "1",
                }
            )
            writer.writerow(
                {
                    "recording": "haswav",
                    "channel": "1",
                    "duplicate": "1",
                    "base_dir_recording": "",
                    "rel_recording_path": "",
                    "base_dir_annotation": "",
                    "rel_annotation_path": "",
                    "BUZZ": "0",
                }
            )
        rows = _annotated_recordings(proj)
        by_stem = {row["stem"]: row for row in rows}
        self.assertIn("haswav", by_stem)
        self.assertEqual(by_stem["haswav"]["wav"], rec / "haswav.wav")
        self.assertIn("BUZZ", by_stem["haswav"]["masked"])
        self.assertNotIn("orphan", by_stem)

    def test_snippet_params_reject_non_numeric(self) -> None:
        params = _snippet_params({"segment_duration": "nope", "snippets_per_sec": {"n": 1}})
        self.assertEqual(params["segment_duration"], 200)
        self.assertEqual(params["snippets_per_sec"], 3)

    def test_estimate_counts_missing_and_unreadable_duration(self) -> None:
        ann = self.home / "rec.txt"
        ann.write_text("1\t2\tBUZZ\n", encoding="utf-8")
        missing = estimate_inventory(
            [{"wav": self.home / "gone.wav", "annotation": ann, "masked": set()}],
            calls=["BUZZ"],
            equivalences={},
            snippets=SNIPPETS,
        )
        self.assertEqual(missing["recordings_no_duration"], 1)
        self.assertEqual(missing["recordings_used"], 0)

        wav = self.home / "bad.wav"
        _write_pcm_wav(wav, frames=100)
        with patch(
            "orcai_desktop_sidecar.snippet_calculator._wav_meta_safe",
            return_value={"duration_sec": "abc"},
        ):
            bad = estimate_inventory(
                [{"wav": wav, "annotation": ann, "masked": set()}],
                calls=["BUZZ"],
                equivalences={},
                snippets=SNIPPETS,
            )
        self.assertEqual(bad["recordings_no_duration"], 1)

        with patch(
            "orcai_desktop_sidecar.snippet_calculator._wav_meta_safe",
            return_value={"duration_sec": 0},
        ):
            zero = estimate_inventory(
                [{"wav": wav, "annotation": ann, "masked": set()}],
                calls=["BUZZ"],
                equivalences={},
                snippets=SNIPPETS,
            )
        self.assertEqual(zero["recordings_no_duration"], 1)

    def _snippet_table(self, proj: Path, header: str, snippets: dict | None) -> None:
        (proj / "tvt_data").mkdir(parents=True, exist_ok=True)
        doc = {} if snippets is None else {"snippets": snippets}
        (proj / f"{proj.name}_orcai_parameter.json").write_text(json.dumps(doc), encoding="utf-8")
        with gzip.open(proj / "tvt_data" / "all_snippets.csv.gz", "wt", encoding="utf-8") as handle:
            handle.write(header)

    def test_measured_counts_missing_mismatch_success_and_filter_error(self) -> None:
        proj = self.home / "Measured"
        self.assertIsNone(
            _measured_counts(proj, calls=["BUZZ"], snippets=SNIPPETS, seed=1, project=None)
        )
        self._snippet_table(proj, "recording,data_type,BUZZ\n", {**SNIPPETS, "segment_duration": 1})
        mismatch = _measured_counts(
            proj,
            calls=["BUZZ"],
            snippets=SNIPPETS,
            seed=1,
            project={"path": str(proj), "orcai_name": proj.name},
        )
        assert mismatch is not None
        self.assertFalse(mismatch["matches_params"])
        self.assertIsNone(mismatch["splits"])

        self._snippet_table(proj, "recording,data_type,BUZZ\na,train,1\n", SNIPPETS)
        with patch(
            "orcai_desktop_sidecar.adapters.training._counts_after_orcai_filter",
            return_value={"train": 4, "val": 1},
        ):
            measured = _measured_counts(
                proj,
                calls=["BUZZ"],
                snippets=SNIPPETS,
                seed=None,
                project={"path": str(proj), "orcai_name": proj.name},
            )
        assert measured is not None
        self.assertEqual(measured["splits"], {"train": 4, "val": 1, "test": 0})

        with patch(
            "orcai_desktop_sidecar.adapters.training._counts_after_orcai_filter",
            side_effect=RuntimeError("filter failed"),
        ):
            failed = _measured_counts(
                proj,
                calls=["BUZZ"],
                snippets=SNIPPETS,
                seed=3,
                project={"path": str(proj), "orcai_name": proj.name},
            )
        assert failed is not None
        self.assertTrue(failed["matches_params"])
        self.assertIsNone(failed["splits"])

    def test_calculate_snippets_estimate_and_measured(self) -> None:
        created = self._project("Snippet Calc")
        project_dir = Path(created["path"])
        _write_pcm_wav(project_dir / "recordings" / "rec.wav", frames=400)
        (project_dir / "annotations" / "rec.txt").write_text("0.1\t0.2\tBUZZ\n", encoding="utf-8")
        estimate = calculate_snippets(
            created["id"],
            {
                "calls": ["", " BUZZ "],
                "equivalences": ["not-a-dict"],
                "snippets": "nope",
                "batch_size": "bad",
            },
        )
        self.assertEqual(estimate["source"], "estimate")
        self.assertEqual(estimate["batch_size"], 0)
        self.assertEqual(estimate["safety_margin"], 0.9)
        self.assertEqual(estimate["recordings_annotated"], 1)
        self.assertIsNone(estimate["splits"]["train"]["measured"])
        self.assertIn("kept", estimate["splits"]["train"])

        with patch(
            "orcai_desktop_sidecar.snippet_calculator._measured_counts",
            return_value={
                "available": True,
                "matches_params": True,
                "splits": {"train": 10, "val": 2, "test": 1},
            },
        ):
            measured = calculate_snippets(
                created["id"],
                {
                    "calls": ["BUZZ"],
                    "equivalences": {" ": "skip", "BUZZ": "BUZZ"},
                    "snippets": SNIPPETS,
                    "batch_size": 4,
                },
            )
        self.assertEqual(measured["source"], "measured")
        self.assertEqual(measured["safety_margin"], 1.0)
        self.assertEqual(measured["batch_size"], 4)
        self.assertEqual(measured["splits"]["train"]["available"], 10)
        self.assertEqual(measured["splits"]["train"]["measured"], 10)
        self.assertEqual(measured["splits"]["test"]["max"], 0)
        self.assertTrue(measured["snippet_table"]["matches_params"])


class TrainMonitorCoverageTests(IsolatedDbTest):
    def test_jobs_stamp_missing_real_and_corrupt(self) -> None:
        self.assertEqual(_jobs_stamp(self.home / "missing.db"), (0, 0.0))
        db = self.home / "jobs.db"
        with db_session(db) as conn:
            conn.execute(
                """
                INSERT INTO jobs (id, command, params, status, created_at, updated_at, log)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                ("j1", "train", "{}", "running", 1.0, 5.5, ""),
            )
            conn.commit()
        self.assertEqual(_jobs_stamp(db), (1, 5.5))
        bad = self.home / "notes.db"
        bad.write_text("not sqlite", encoding="utf-8")
        self.assertEqual(_jobs_stamp(bad), (0, 0.0))

    def test_stat_and_disk_stamp_include_previous_model(self) -> None:
        root = self.home / "stamp"
        root.mkdir()
        param = root / "demo_orcai_parameter.json"
        param.write_text("{}", encoding="utf-8")
        prev = root / "models" / "old"
        prev.mkdir(parents=True)
        (prev / "desktop_train_monitor.json").write_text("{}", encoding="utf-8")
        (root / "training_history.json").write_text("{}", encoding="utf-8")
        self.assertGreater(_stat_stamp(param)[1], 0)
        self.assertEqual(_stat_stamp(root / "absent.json"), (0.0, 0))
        stamp = _monitor_disk_stamp(
            root,
            orcai_name="demo",
            prev_snap={"model_dir": str(prev)},
        )
        self.assertEqual(len(stamp), 8)
        self.assertEqual(stamp[2][1], param.stat().st_size)
        self.assertGreater(stamp[4][2][1], 0)

    def test_inspect_live_aliases_bad_metrics_and_batch_fallback(self) -> None:
        root = self.home / "live"
        model_dir = root / "models" / "m1"
        model_dir.mkdir(parents=True)
        (root / "demo_orcai_parameter.json").write_text(
            json.dumps(
                {
                    "name": "m1",
                    "model": {"epochs": 12, "n_batch_train": 40, "monitor": "val_MBA"},
                }
            ),
            encoding="utf-8",
        )
        (model_dir / "orcai_parameter.json").write_text("{}", encoding="utf-8")
        (model_dir / "desktop_train_monitor.json").write_text(
            json.dumps(
                {
                    "job_id": "job-live",
                    "epoch": 2,
                    "epochs": 12,
                    "batch": 4,
                    "metrics": {"val_MBA": "nope", "loss": {"bad": 1}, "lr": 0.002},
                    "history": {"val_MBA": [0.1, 0.4]},
                    "elapsed_sec": 8,
                }
            ),
            encoding="utf-8",
        )
        jobs = [
            {
                "id": "job-live",
                "command": "train",
                "status": "running",
                "updated_at": 20.0,
                "params": {"project_dir": str(root), "output_dir": str(root / "models")},
            }
        ]
        snap = inspect_train_monitor(root, orcai_name="demo", jobs=jobs)
        self.assertEqual(snap["phase"], "running")
        self.assertIsNone(snap["metrics"]["loss"])
        self.assertAlmostEqual(snap["metrics"]["val_MBA"], 0.4)
        self.assertAlmostEqual(snap["metrics"]["learning_rate"], 0.002)
        self.assertEqual(snap["batches"], 40)
        self.assertAlmostEqual(snap["batch_progress"], 4 / 40)

    def test_inspect_history_lr_done_phase_and_epochs_since_best(self) -> None:
        root = self.home / "hist"
        model_dir = root / "models" / "m1"
        model_dir.mkdir(parents=True)
        (root / "demo_orcai_parameter.json").write_text(
            json.dumps({"name": "m1", "model": {"epochs": 8, "monitor": "val_MBA"}}),
            encoding="utf-8",
        )
        (model_dir / "orcai_parameter.json").write_text("{}", encoding="utf-8")
        (model_dir / "training_history.json").write_text(
            json.dumps({"val_MBA": [0.2, 0.5, 0.3], "lr": [0.1, 0.01, 0.01]}),
            encoding="utf-8",
        )
        snap = inspect_train_monitor(root, orcai_name="demo", jobs=[])
        self.assertEqual(snap["phase"], "done")
        self.assertEqual(snap["epoch"], 3)
        self.assertEqual(snap["best_epoch"], 2)
        self.assertEqual(snap["early_stopping"]["epochs_since_best"], 1)
        self.assertAlmostEqual(snap["metrics"]["learning_rate"], 0.01)
        self.assertIsNone(snap["remaining_sec"])

    def test_inspect_running_without_live_uses_job_clock(self) -> None:
        root = self.home / "clock"
        root.mkdir()
        (root / "demo_orcai_parameter.json").write_text(
            json.dumps({"name": "m1", "model": {"epochs": 5, "n_batch_train": 8}}),
            encoding="utf-8",
        )
        jobs = [
            {
                "id": "job-clock",
                "command": "train",
                "status": "running",
                "created_at": 10.0,
                "updated_at": 40.0,
                "params": {"project_dir": str(root), "output_dir": str(root / "models")},
            }
        ]
        snap = inspect_train_monitor(root, orcai_name="demo", jobs=jobs)
        self.assertEqual(snap["phase"], "running")
        self.assertEqual(snap["elapsed_sec"], 30.0)
        self.assertEqual(snap["started_at"], 10.0)
        self.assertEqual(snap["batches"], 8)

    def test_inspect_completed_job_freezes_remaining_at_zero(self) -> None:
        root = self.home / "done"
        model_dir = root / "models" / "m1"
        model_dir.mkdir(parents=True)
        (root / "demo_orcai_parameter.json").write_text(
            json.dumps({"name": "m1", "model": {"epochs": 4, "monitor": "val_MBA"}}),
            encoding="utf-8",
        )
        (model_dir / "desktop_train_monitor.json").write_text(
            json.dumps(
                {
                    "job_id": "job-done",
                    "epoch": 4,
                    "epochs": 4,
                    "elapsed_sec": 15,
                    "remaining_sec": 9,
                    "metrics": {"val_MBA": 0.6},
                    "history": {"val_MBA": [0.6]},
                }
            ),
            encoding="utf-8",
        )
        jobs = [
            {
                "id": "job-done",
                "command": "train",
                "status": "completed",
                "updated_at": 50.0,
                "params": {"project_dir": str(root), "output_dir": str(root / "models")},
            }
        ]
        snap = inspect_train_monitor(root, orcai_name="demo", jobs=jobs)
        self.assertEqual(snap["phase"], "done")
        self.assertEqual(snap["remaining_sec"], 0.0)
        self.assertEqual(snap["elapsed_sec"], 15.0)

    def test_get_project_train_monitor_cache_and_accelerator_failure(self) -> None:
        created = self._project("Monitor")
        project_dir = Path(created["path"])
        name = created["orcai_name"]
        param = project_dir / f"{name}_orcai_parameter.json"
        param.write_text(json.dumps({"name": name, "model": {"epochs": 3}}), encoding="utf-8")
        with patch(
            "orcai_desktop_sidecar.engine.get_cached_accelerator_summary",
            side_effect=RuntimeError("no tf"),
        ):
            first = get_project_train_monitor(created["id"])
            second = get_project_train_monitor(created["id"])
        self.assertEqual(first["phase"], "idle")
        self.assertIs(second, first)
        self.assertEqual(first["dataset"]["accelerator"], "CPU")

        param.write_text(
            json.dumps({"name": name, "model": {"epochs": 6}}),
            encoding="utf-8",
        )
        with patch(
            "orcai_desktop_sidecar.engine.get_cached_accelerator_summary",
            return_value={"active_compute_device": "cpu", "gpu_available": True},
        ):
            third = get_project_train_monitor(created["id"])
        self.assertEqual(third["epochs"], 6)
        self.assertEqual(third["dataset"]["accelerator"], "CPU")
        self.assertIsNot(third, first)


class TrainMonitorHelperCoverageTests(IsolatedDbTest):
    def test_require_project_missing_and_found(self) -> None:
        with self.assertRaises(FileNotFoundError):
            _require_project("missing-project")
        created = self._project("Helper")
        found = _require_project(created["id"])
        self.assertEqual(found["id"], created["id"])
        self.assertEqual(found["display_name"], "Helper")

    def test_read_json_decode_error(self) -> None:
        path = self.home / "bad.json"
        path.write_text("{", encoding="utf-8")
        self.assertIsNone(_read_json(path))

    def test_job_belongs_skips_blank_and_matches_prefix(self) -> None:
        root = self.home / "proj"
        root.mkdir()
        resolved = root.resolve()
        self.assertTrue(
            _job_belongs(
                {"project_dir": "", "output_dir": str(resolved / "models" / "m")},
                root,
            )
        )
        self.assertFalse(_job_belongs({"project_dir": str(self.home / "other")}, root))
        self.assertFalse(_job_belongs({}, root))

    def test_latest_train_job_skips_foreign_project(self) -> None:
        root = self.home / "proj"
        root.mkdir()
        foreign = {
            "command": "train",
            "updated_at": 9,
            "params": {"project_dir": str(self.home / "elsewhere")},
        }
        local = {
            "command": "train",
            "updated_at": 3,
            "params": {"project_dir": str(root)},
        }
        other = {"command": "predict", "updated_at": 20, "params": {"project_dir": str(root)}}
        found = _latest_train_job([foreign, other, local], root)
        self.assertEqual(found, local)

    def test_model_dir_from_failed_resolve_named_dir_and_child(self) -> None:
        root = self.home / "models-root"
        named = root / "models" / "named"
        named.mkdir(parents=True)
        (named / "orcai_parameter.json").write_text("{}", encoding="utf-8")
        with patch(
            "orcai_desktop_sidecar.train_monitor_helpers.resolve_trained_model_dir",
            side_effect=RuntimeError("resolve"),
        ):
            fallen = _model_dir_from_job(
                {"params": {"output_dir": str(root / "out")}},
                {"name": "named"},
                root,
            )
        self.assertEqual(fallen, Path(str(root / "out")))

        direct = _model_dir_from_job(None, {"name": "named"}, root)
        self.assertEqual(direct, named.resolve())

        child_root = self.home / "child-root"
        child = child_root / "models" / "zzz"
        child.mkdir(parents=True)
        (child / "orcai_parameter.json").write_text("{}", encoding="utf-8")
        picked = _model_dir_from_job(None, {}, child_root)
        self.assertEqual(picked, child.resolve())

    def test_checkpoint_and_history_skip_bad_values(self) -> None:
        model_dir = self.home / "ckpt"
        model_dir.mkdir()
        keras = model_dir / "other.keras"
        keras.write_bytes(b"weights")
        info = _checkpoint_info(model_dir, "missing-name")
        self.assertTrue(info["exists"])
        self.assertEqual(info["size_bytes"], 7)
        self.assertEqual(info["path"], str(keras))

        (model_dir / "training_history.json").write_text(
            json.dumps({"val_MBA": [0.2, "nope", 0.4], "note": "skip", "empty": []}),
            encoding="utf-8",
        )
        history = _history_from_file(model_dir)
        self.assertEqual(history["val_MBA"], [0.2, 0.4])
        self.assertNotIn("note", history)
        parsed = _parse_history_dict({"loss": [], "val_loss": ["x", 0.5], "flag": 1})
        self.assertEqual(parsed, {"val_loss": [0.5]})
        self.assertEqual(_parse_history_dict([]), {})

    def test_json_safe_and_merge_without_file_history(self) -> None:
        cleaned = _json_safe({"a": [float("nan"), float("inf"), 1.0], "b": float("-inf")})
        self.assertEqual(cleaned, {"a": [None, None, 1.0], "b": None})
        merged = _merge_history(
            {"history": {"val_MBA": [0.2, 0.4]}},
            {},
            job_status="completed",
        )
        self.assertEqual(merged, {"val_MBA": [0.2, 0.4]})

    def test_compression_and_accelerator_labels(self) -> None:
        root = self.home / "comp"
        root.mkdir()
        self.assertIsNone(_format_compression("  "))
        self.assertEqual(_format_compression("NULL"), "None")
        self.assertEqual(_format_compression("GZIP"), "GZIP")
        self.assertEqual(_format_compression(7), "7")

        foreign = {
            "command": "create-tvt-data",
            "updated_at": 5,
            "params": {"project_dir": str(self.home / "nope"), "compression_type": "ZLIB"},
        }
        self.assertIsNone(_latest_job_for_commands([foreign], root, ("create-tvt-data",)))
        from_parameter = _resolve_compression(
            parameter={"compression_type": "none"},
            model={},
            train_job=None,
            jobs=[foreign],
            project_dir=root,
        )
        self.assertEqual(from_parameter, "None")
        from_model = _resolve_compression(
            parameter={},
            model={"compression_type": "GZIP"},
            train_job={"params": {}},
            jobs=[],
            project_dir=root,
        )
        self.assertEqual(from_model, "GZIP")

        self.assertEqual(_accel_label({"active_compute_device": "cpu", "gpu_available": True}), "CPU")
        self.assertEqual(
            _accel_label({"gpu_available": True, "gpu_backend": "tensorflow-metal"}),
            "Apple GPU",
        )
        self.assertEqual(_accel_label({"gpu_available": True, "gpu_backend": "CUDA"}), "CUDA")
        self.assertEqual(
            _accel_label({"gpu_available": True, "accelerator_hint": "DirectML"}),
            "DirectML",
        )
        self.assertEqual(_accel_label({"gpu_available": True, "gpu_backend": "OtherGPU"}), "OtherGPU")


class ProjectCrudCoverageTests(IsolatedDbTest):
    def test_create_rejects_missing_parent_and_blank_name(self) -> None:
        with self.assertRaises(FileNotFoundError):
            create_project(parent_dir=str(self.home / "missing"), display_name="A")
        parent = self.home / "workspace"
        parent.mkdir()
        with self.assertRaises(ValueError):
            create_project(parent_dir=str(parent), display_name="  ")

    def test_create_integrity_error_is_a_name_conflict(self) -> None:
        parent = self.home / "workspace"
        parent.mkdir()
        real_check = __import__(
            "orcai_desktop_sidecar.project_crud_ops",
            fromlist=["check_project_name_available"],
        ).check_project_name_available
        calls = {"n": 0}

        def still_available(*args, **kwargs):
            calls["n"] += 1
            result = real_check(*args, **kwargs)
            if calls["n"] >= 2:
                return {**result, "available": True, "conflicts": []}
            return result

        with (
            patch(
                "orcai_desktop_sidecar.project_crud_ops.upsert_project_row",
                side_effect=sqlite3.IntegrityError("path"),
            ),
            patch(
                "orcai_desktop_sidecar.project_crud_ops.check_project_name_available",
                still_available,
            ),
        ):
            with self.assertRaises(ProjectNameConflictError) as caught:
                create_project(parent_dir=str(parent), display_name="Race")
        self.assertEqual(caught.exception.conflicts[0]["reason"], "directory")
        self.assertEqual(caught.exception.conflicts[0]["display_name"], "Race")
        self.assertTrue((parent / "race").is_dir())

    def test_create_import_missing_unsupported_success_and_rollback(self) -> None:
        parent = self.home / "workspace"
        parent.mkdir()
        missing = self.home / "nope.wav"
        with self.assertRaises(FileNotFoundError):
            create_project(
                parent_dir=str(parent),
                display_name="Missing Wav",
                import_paths=[str(missing)],
            )
        bad = self.home / "notes.txt"
        bad.write_text("x", encoding="utf-8")
        with self.assertRaises(ValueError):
            create_project(
                parent_dir=str(parent),
                display_name="Bad Type",
                import_paths=[str(bad)],
            )

        good = self.home / "in" / "clip.wav"
        _write_pcm_wav(good)
        created = create_project(
            parent_dir=str(parent),
            display_name="Imported",
            import_paths=[str(good)],
        )
        self.assertEqual(created["imported"][0]["name"], "clip.wav")
        self.assertTrue((Path(created["path"]) / "recordings" / "clip.wav").is_file())

        other = self.home / "in" / "other.wav"
        _write_pcm_wav(other)
        with patch(
            "orcai_desktop_sidecar.project_crud_ops.import_recordings",
            side_effect=RuntimeError("import failed"),
        ):
            with self.assertRaises(RuntimeError):
                create_project(
                    parent_dir=str(parent),
                    display_name="Rollback",
                    import_paths=[str(other)],
                )
        self.assertFalse((parent / "rollback").exists())

    def test_register_missing_dir(self) -> None:
        with self.assertRaises(FileNotFoundError):
            register_existing_project(str(self.home / "absent"))

    def test_register_skips_bad_row_then_returns_existing_path(self) -> None:
        created = self._project("Existing")
        project_dir = Path(created["path"])
        focus = project_dir / ".orcai-desktop" / "desktop_focus.json"
        focus.parent.mkdir(parents=True, exist_ok=True)
        focus.write_text(json.dumps({"focus": "training"}), encoding="utf-8")
        blocker = self.home / "blocker"
        blocker.write_text("x", encoding="utf-8")
        with db_session() as conn:
            conn.execute(
                """
                INSERT INTO projects
                    (id, path, display_name, description, orcai_name, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                ("bad-row", str(blocker / "child"), "Bad", "", "bad", 1, 1e12),
            )
            conn.commit()
        real_resolve = Path.resolve

        def explode(self_path: Path, *args, **kwargs):
            if "blocker" in self_path.parts:
                raise OSError("resolve")
            return real_resolve(self_path, *args, **kwargs)

        with (
            patch(
                "orcai_desktop_sidecar.project_crud_ops.get_project_by_path",
                return_value=None,
            ),
            patch.object(Path, "resolve", explode),
        ):
            again = register_existing_project(str(project_dir))
        self.assertEqual(again["id"], created["id"])
        self.assertEqual(again["focus"], "training")

    def test_register_same_manifest_id_rewrites_focus_on_matching_path(self) -> None:
        folder = self.home / "workspace" / "fresh_folder"
        folder.mkdir(parents=True)
        focus = folder / ".orcai-desktop" / "desktop_focus.json"
        focus.parent.mkdir(parents=True)
        focus.write_text(json.dumps({"focus": "training"}), encoding="utf-8")
        row = {
            "id": "same-path",
            "path": str(folder),
            "display_name": "Fresh",
            "description": "",
            "orcai_name": "fresh_folder",
            "created_at": 1.0,
            "updated_at": 2.0,
        }
        with patch(
            "orcai_desktop_sidecar.project_crud_ops.get_project_row",
            return_value=row,
        ):
            registered = register_existing_project(str(folder))
        self.assertEqual(registered["id"], "same-path")
        self.assertEqual(registered["focus"], "training")
        self.assertEqual(registered["path"], str(folder.resolve()))

    def test_register_mints_id_when_existing_row_path_differs(self) -> None:
        folder = self.home / "workspace" / "mint_folder"
        folder.mkdir(parents=True)
        blocker = self.home / "file-block"
        blocker.write_text("x", encoding="utf-8")
        row = {
            "id": "taken",
            "path": str(blocker / "child"),
            "display_name": "Taken",
            "description": "",
            "orcai_name": "taken",
            "created_at": 1.0,
            "updated_at": 2.0,
        }
        real_resolve = Path.resolve

        def explode(self_path: Path, *args, **kwargs):
            if "file-block" in self_path.parts:
                raise OSError("resolve")
            return real_resolve(self_path, *args, **kwargs)

        with (
            patch(
                "orcai_desktop_sidecar.project_crud_ops.get_project_row",
                return_value=row,
            ),
            patch.object(Path, "resolve", explode),
        ):
            registered = register_existing_project(str(folder))
        self.assertNotEqual(registered["id"], "taken")
        self.assertEqual(Path(registered["path"]).resolve(), folder.resolve())
        manifest = json.loads((folder / "project.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["id"], registered["id"])

    def test_register_returns_raced_row_after_integrity_error(self) -> None:
        folder = self.home / "workspace" / "race_folder"
        folder.mkdir(parents=True)
        raced = {"id": "raced", "display_name": "Raced", "path": str(folder)}
        with (
            patch(
                "orcai_desktop_sidecar.project_crud_ops.insert_project_row",
                side_effect=sqlite3.IntegrityError("id"),
            ),
            patch(
                "orcai_desktop_sidecar.project_crud_ops.get_project_by_path",
                side_effect=[None, raced],
            ),
        ):
            found = register_existing_project(str(folder))
        self.assertEqual(found["id"], "raced")

    def test_register_raises_after_repeated_integrity_errors(self) -> None:
        folder = self.home / "workspace" / "exhaust_folder"
        folder.mkdir(parents=True)
        with patch(
            "orcai_desktop_sidecar.project_crud_ops.insert_project_row",
            side_effect=sqlite3.IntegrityError("id"),
        ):
            with self.assertRaises(ProjectNameConflictError) as caught:
                register_existing_project(str(folder))
        self.assertEqual(caught.exception.conflicts[0]["reason"], "directory")
        manifest = json.loads((folder / "project.json").read_text(encoding="utf-8"))
        self.assertTrue(manifest["id"])

    def test_update_missing_project_and_deleted_folder(self) -> None:
        with self.assertRaises(FileNotFoundError):
            update_project("missing", description="x")
        created = self._project("Gone")
        project_dir = Path(created["path"])
        # Remove the folder after the row exists so the registry lookup still finds it.
        import shutil

        shutil.rmtree(project_dir)
        with self.assertRaises(FileNotFoundError):
            update_project(created["id"], description="x")

    def test_update_rejects_empty_model_and_name_and_pops_model_dir(self) -> None:
        created = self._project("Settings")
        with self.assertRaises(ValueError):
            update_project(created["id"], predict_model="  ")
        with self.assertRaises(ValueError):
            update_project(created["id"], display_name="  ")
        update_project(
            created["id"],
            predict_model="island",
            predict_model_dir=str(self.home / "models" / "island"),
        )
        cleared = update_project(created["id"], predict_model_dir="")
        self.assertEqual(cleared["predict_model"], "island")
        self.assertIsNone(cleared["predict_model_dir"])
        settings = json.loads(
            (Path(created["path"]) / ".orcai-desktop" / "desktop_settings.json").read_text(
                encoding="utf-8"
            )
        )
        self.assertNotIn("predict_model_dir", settings)

    def test_update_settings_only_when_project_disappears(self) -> None:
        created = self._project("Vanish")
        with patch("orcai_desktop_sidecar.project_crud_ops.get_project", return_value=None):
            with self.assertRaises(FileNotFoundError):
                update_project(created["id"], auto_sync_recording_table=False)
        settings = Path(created["path"]) / ".orcai-desktop" / "desktop_settings.json"
        self.assertIn("false", settings.read_text(encoding="utf-8").lower())

    def test_update_raises_when_refreshed_row_is_gone(self) -> None:
        created = self._project("Refresh")
        real = __import__(
            "orcai_desktop_sidecar.project_crud_ops",
            fromlist=["get_project_row"],
        ).get_project_row
        calls = {"n": 0}

        def wrapped(conn, project_id):
            calls["n"] += 1
            if calls["n"] >= 2:
                return None
            return real(conn, project_id)

        with patch("orcai_desktop_sidecar.project_crud_ops.get_project_row", wrapped):
            with self.assertRaises(FileNotFoundError):
                update_project(created["id"], description="edited")
        manifest = json.loads((Path(created["path"]) / "project.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["description"], "edited")

    def test_delete_missing_and_survives_job_and_cache_failures(self) -> None:
        with self.assertRaises(FileNotFoundError):
            delete_project("missing")
        created = self._project("Delete Me")
        project_dir = Path(created["path"])
        with (
            patch(
                "orcai_desktop_sidecar.jobs.clear_jobs_history",
                side_effect=RuntimeError("jobs"),
            ),
            patch(
                "orcai_desktop_sidecar.project_crud_ops.clear_all_jobs_storage",
                side_effect=RuntimeError("store"),
            ),
            patch(
                "orcai_desktop_sidecar.runtime_state.invalidate_results_cache",
                side_effect=RuntimeError("cache"),
            ),
        ):
            delete_project(created["id"], delete_files=True)
        self.assertFalse(project_dir.exists())
        self.assertIsNone(get_project(created["id"]))


class ProjectRecordingsCoverageTests(IsolatedDbTest):
    def test_list_wav_skips_missing_dir_and_hidden_files(self) -> None:
        self.assertEqual(list_wav_files(self.home / "missing"), [])
        rec = self.home / "recordings"
        rec.mkdir()
        (rec / ".secret.wav").write_bytes(b"hidden")
        (rec / "keep.wav").write_bytes(b"keep")
        hidden_dir = rec / ".hidden"
        hidden_dir.mkdir()
        (hidden_dir / "nested.wav").write_bytes(b"nested")
        found = list_wav_files(rec)
        self.assertEqual([path.name for path in found], ["keep.wav"])

    def test_resolve_blank_name_and_duplicate_stems(self) -> None:
        rec = self.home / "recordings"
        (rec / "sub").mkdir(parents=True)
        (rec / "a.wav").write_bytes(b"a")
        (rec / "sub" / "a.wav").write_bytes(b"b")
        self.assertIsNone(resolve_recording_file(rec, "   "))
        chosen = resolve_recording_file(rec, "a")
        assert chosen is not None
        self.assertEqual(chosen.stem, "a")
        self.assertTrue(chosen.is_file())

    def test_list_project_recordings_missing_and_meta_error(self) -> None:
        with self.assertRaises(FileNotFoundError):
            list_project_recordings("missing")
        created = self._project("Wavs")
        wav = Path(created["path"]) / "recordings" / "bad.wav"
        wav.write_bytes(b"not-a-wav")
        with patch(
            "orcai_desktop_sidecar.wav_io.read_wav_meta",
            side_effect=ValueError("bad header"),
        ):
            items = list_project_recordings(created["id"])
        self.assertEqual(len(items), 1)
        self.assertTrue(items[0]["meta_error"])
        self.assertIsNone(items[0]["sample_rate_hz"])

    def test_normalize_skips_non_wav_existing_dest_and_rename_errors(self) -> None:
        missing = self.home / "no-dir"
        self.assertEqual(normalize_wav_extensions(missing), 0)
        same_case = self.home / "samecase"
        same_case.mkdir()
        (same_case / "Stay.WAV").write_bytes(b"stay")
        self.assertEqual(normalize_wav_extensions(same_case), 0)
        self.assertEqual((same_case / "Stay.WAV").read_bytes(), b"stay")

        folder = self.home / "case"
        folder.mkdir()
        (folder / "notes.txt").write_text("x", encoding="utf-8")
        (folder / "Clip.WAV").write_bytes(b"clip")
        real_exists = Path.exists

        def dest_missing(self_path: Path, *args, **kwargs) -> bool:
            if self_path.suffix == ".wav":
                return False
            return real_exists(self_path, *args, **kwargs)

        with patch.object(Path, "exists", dest_missing):
            renamed = normalize_wav_extensions(folder)
        self.assertEqual(renamed, 1)
        self.assertTrue((folder / "Clip.wav").is_file())

        blocked = self.home / "blocked"
        blocked.mkdir()
        (blocked / "Bad.WAV").write_bytes(b"bad")
        with (
            patch.object(Path, "exists", dest_missing),
            patch.object(Path, "rename", side_effect=OSError("rename")),
        ):
            self.assertEqual(normalize_wav_extensions(blocked), 0)
        self.assertTrue((blocked / "Bad.WAV").is_file() or (blocked / "Bad.wav").is_file())

    def test_destination_name_and_existing_lookup(self) -> None:
        self.assertEqual(_wav_destination_name("notes.txt"), "notes.txt")
        self.assertEqual(_wav_destination_name("Clip.WAV"), "Clip.wav")
        notes = self.home / "notes.txt"
        notes.write_text("x", encoding="utf-8")
        self.assertIsNone(_find_existing_by_name(notes, "notes.txt"))
        folder = self.home / "dest"
        folder.mkdir()
        (folder / "Notes.TXT").write_text("n", encoding="utf-8")
        found = _find_existing_by_name(folder, "notes.txt")
        assert found is not None
        self.assertEqual(found.name, "Notes.TXT")
        with patch.object(Path, "rglob", side_effect=OSError("rglob")):
            self.assertIsNone(_find_existing_by_name(folder, "notes.txt"))

    def test_import_audio_rejects_missing_project_file_and_kind(self) -> None:
        with self.assertRaises(FileNotFoundError):
            import_audio_path("missing", self.home / "a.wav")
        created = self._project("Import")
        with self.assertRaises(FileNotFoundError):
            import_audio_path(created["id"], self.home / "gone.wav")
        mp3 = self.home / "song.mp3"
        mp3.write_bytes(b"mp3")
        with self.assertRaises(ValueError):
            import_audio_path(created["id"], mp3)
        wav = self.home / "kind.wav"
        _write_pcm_wav(wav)
        with patch("orcai_desktop_sidecar.wav_io.audio_import_kind", return_value=None):
            with self.assertRaises(ValueError):
                import_audio_path(created["id"], wav)

    def test_import_audio_logs_copy_and_duplicate_resolve_error(self) -> None:
        created = self._project("Copy")
        src = self.home / "outside" / "clip.wav"
        _write_pcm_wav(src)
        logs: list[str] = []
        copied = import_audio_path(created["id"], src, log=logs.append)
        self.assertTrue(copied["copied"])
        self.assertIn("Copying WAV…", logs)
        self.assertTrue(Path(copied["dest"]).is_file())

        other = self.home / "outside2" / "clip.wav"
        _write_pcm_wav(other)
        real_resolve = Path.resolve

        def explode(self_path: Path, *args, **kwargs):
            if self_path.parent.name == "recordings":
                raise OSError("resolve")
            return real_resolve(self_path, *args, **kwargs)

        with patch.object(Path, "resolve", explode):
            with self.assertRaises(ValueError) as caught:
                import_audio_path(created["id"], other)
        self.assertEqual(str(caught.exception), "duplicate")

    def test_import_recordings_keeps_file_when_rollback_unlink_fails(self) -> None:
        created = self._project("Rollback Wav")
        good = self.home / "good.wav"
        short = self.home / "short.wav"
        _write_pcm_wav(good)
        _write_pcm_wav(short, width=1)
        with patch.object(Path, "unlink", side_effect=OSError("unlink")):
            with self.assertRaises(ValueError):
                import_recordings(created["id"], [str(short), str(good)])
        self.assertTrue((Path(created["path"]) / "recordings" / "good.wav").is_file())

    def test_delete_recordings_edges_and_touch_missing_row(self) -> None:
        with self.assertRaises(FileNotFoundError):
            delete_recordings("missing", delete_all=True)
        created = self._project("Delete Wav")
        project_dir = Path(created["path"])
        rec = project_dir / "recordings"
        _write_pcm_wav(rec / "a.wav")
        removed = delete_recordings(created["id"], filenames=["a.wav", "a"])
        self.assertEqual(removed["deleted"], ["a.wav"])
        self.assertEqual(removed["count"], 1)
        with self.assertRaises(ValueError):
            delete_recordings(created["id"])
        import shutil

        shutil.rmtree(rec)
        empty = delete_recordings(created["id"], delete_all=True)
        self.assertEqual(empty, {"deleted": [], "count": 0})
        self.assertIsNone(_touch_project("missing-id"))


class ModelStudioListCoverageTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _weights(self, model_dir: Path, *, h5: bool = False) -> None:
        model_dir.mkdir(parents=True, exist_ok=True)
        (model_dir / "orcai_parameter.json").write_text(
            json.dumps({"name": model_dir.name, "calls": ["WH"]}),
            encoding="utf-8",
        )
        name = "model.h5" if h5 else f"{model_dir.name}.keras"
        (model_dir / name).write_bytes(b"weights")

    def test_dir_size_stat_and_walk_errors(self) -> None:
        model_dir = self.root / "sized"
        self._weights(model_dir)
        real_stat = Path.stat
        seen: dict[str, int] = {}

        def stat_boom(self_path: Path, *args, **kwargs):
            key = str(self_path)
            seen[key] = seen.get(key, 0) + 1
            if seen[key] >= 2 and self_path.suffix in {".keras", ".json", ".h5"}:
                raise OSError("stat")
            return real_stat(self_path, *args, **kwargs)

        with patch.object(Path, "stat", stat_boom):
            self.assertEqual(_dir_size_bytes(model_dir), 0)
        with patch.object(Path, "rglob", side_effect=OSError("walk")):
            self.assertEqual(_dir_size_bytes(model_dir), 0)

    def test_h5_weights_numeric_series_and_relative_path(self) -> None:
        model_dir = self.root / "h5model"
        self._weights(model_dir, h5=True)
        found = _keras_or_h5(model_dir)
        assert found is not None
        self.assertEqual(found.suffix, ".h5")
        self.assertEqual(_numeric_series([True, "x", 1, 2.5]), [1.0, 2.5])
        series = _find_history_series({"VAL_MBA": [True, 0.2, "n"]}, "val_mba")
        self.assertEqual(series, ("VAL_MBA", [0.2]))
        self.assertEqual(_rel_display_path(model_dir, None), str(model_dir))
        self.assertIsNone(_trained_at_iso(model_dir, "builtin"))
        self.assertIsNone(_trained_at_iso(self.root / "empty-model", "trained"))

    def test_trained_at_returns_none_when_stat_fails(self) -> None:
        model_dir = self.root / "dated"
        self._weights(model_dir)
        real_stat = Path.stat

        def stat_boom(self_path: Path, *args, **kwargs):
            if self_path.suffix == ".keras":
                raise OSError("stat")
            return real_stat(self_path, *args, **kwargs)

        with patch.object(Path, "stat", stat_boom):
            self.assertIsNone(_trained_at_iso(model_dir, "trained"))

    def test_confusion_csv_edges_and_macro_average(self) -> None:
        missing = self.root / "missing.csv"
        self.assertEqual(_parse_confusion_csv(missing), [])
        path = self.root / "confusion.csv"
        path.write_text(
            "Label,PR,RE,F1,Total\n,0.2,0.2,0.2,1\nWH,,0.5,zz,\n",
            encoding="utf-8",
        )
        rows = _parse_confusion_csv(path)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["label"], "WH")
        self.assertIsNone(rows[0]["precision"])
        self.assertIsNone(rows[0]["f1"])
        self.assertEqual(rows[0]["total"], 0)
        self.assertIsNone(_confusion_cell({"PR": ""}, "PR"))
        self.assertIsNone(_confusion_cell({"PR": "zz"}, "PR"))
        with patch.object(Path, "open", side_effect=OSError("open")):
            self.assertEqual(_parse_confusion_csv(path), [])
        self.assertIsNone(
            _macro_avg([{"precision": None}, {"precision": float("nan")}], "precision")
        )

    def test_load_test_bundle_missing_bad_and_nan_metrics(self) -> None:
        self.assertIsNone(_load_test_bundle(self.root / "no-test-subdir"))
        empty = self.root / "empty-test"
        (empty / "test").mkdir(parents=True)
        self.assertIsNone(_load_test_bundle(empty))

        bad = self.root / "bad-test"
        test_dir = bad / "test"
        test_dir.mkdir(parents=True)
        (test_dir / "test_unfiltered_dataset_metrics.json").write_text(
            json.dumps({"MBA": "nope", "loss": 0.2}),
            encoding="utf-8",
        )
        bundle = _load_test_bundle(bad)
        assert bundle is not None
        self.assertEqual(bundle["dataset"], "test_unfiltered_dataset")
        self.assertIsNone(bundle["mba"])
        self.assertEqual(bundle["loss"], 0.2)

        nan_dir = self.root / "nan-test"
        (nan_dir / "test").mkdir(parents=True)
        (nan_dir / "test" / "test_data_metrics.json").write_text("{}", encoding="utf-8")

        class BadFloat(float):
            def __float__(self) -> float:
                raise TypeError("bad float")

        with patch(
            "orcai_desktop_sidecar.model_studio_list._read_json",
            return_value={"MBA": float("nan"), "loss": float("nan")},
        ):
            nan_bundle = _load_test_bundle(nan_dir)
        assert nan_bundle is not None
        self.assertIsNone(nan_bundle["mba"])
        self.assertIsNone(nan_bundle["loss"])

        with patch(
            "orcai_desktop_sidecar.model_studio_list._read_json",
            return_value={"MBA": 0.4, "loss": BadFloat(1.0)},
        ):
            typed = _load_test_bundle(nan_dir)
        assert typed is not None
        self.assertEqual(typed["mba"], 0.4)
        self.assertIsNone(typed["loss"])

    def test_values_close_lists_and_unequal_types(self) -> None:
        self.assertFalse(_values_close([1, 2], [1]))
        self.assertFalse(_values_close([1, [2, 3]], [1, [2, 4]]))
        self.assertTrue(_values_close([1, [2.0, 3.0]], [1, [2.0, 3.0]]))
        self.assertFalse(_values_close("a", 1))

    def test_enrich_reads_calls_and_list_skips_bad_rows(self) -> None:
        model_dir = self.root / "enrich"
        self._weights(model_dir)
        (model_dir / "training_history.json").write_text(
            json.dumps({"val_MBA": [0.2, 0.5]}),
            encoding="utf-8",
        )
        row = enrich_model_row({"path": str(model_dir), "kind": "trained", "calls": "WH"}, self.root)
        self.assertEqual(row["calls"], ["WH"])
        self.assertEqual(row["class_count"], 1)
        self.assertAlmostEqual(row["val_mba"], 0.5)
        self.assertIsNone(_best_val_mba(self.root / "no-history"))

        with (
            patch(
                "orcai_desktop_sidecar.model_studio_list.list_builtin_models",
                return_value=[{"path": str(model_dir), "kind": "trained", "id": "x", "name": "x"}],
            ),
            patch(
                "orcai_desktop_sidecar.model_studio_list.enrich_model_row",
                side_effect=OSError("enrich"),
            ),
        ):
            self.assertEqual(list_models_studio(), [])

    def test_resolve_model_dir_builtin_trained_candidate_and_miss(self) -> None:
        self.assertIsNone(resolve_model_dir("  "))
        builtin_dir = self.root / "builtin"
        self._weights(builtin_dir)
        fake = {"id": "builtin-x", "name": "Pretty", "path": str(builtin_dir)}
        with patch(
            "orcai_desktop_sidecar.model_studio_list.list_builtin_models",
            return_value=[fake],
        ):
            self.assertEqual(resolve_model_dir("Pretty"), Path(fake["path"]))

        project = self.root / "project"
        trained = project / "models" / "alpha"
        self._weights(trained)
        found = resolve_model_dir("alpha", project)
        assert found is not None
        self.assertEqual(found, trained.resolve())

        beta = project / "models" / "beta"
        self._weights(beta)
        with patch(
            "orcai_desktop_sidecar.model_studio_list.list_trained_models",
            return_value=[],
        ):
            candidate = resolve_model_dir("beta", project)
        assert candidate is not None
        self.assertEqual(candidate, beta.resolve())
        with patch(
            "orcai_desktop_sidecar.model_studio_list.list_trained_models",
            return_value=[],
        ):
            self.assertIsNone(resolve_model_dir("missing", project))
        self.assertIsNone(resolve_model_dir("missing", None))


class ProjectAnnotationsCoverageTests(IsolatedDbTest):
    def test_annotation_lookup_and_listing_errors(self) -> None:
        missing = self.home / "no-ann"
        self.assertIsNone(_find_annotation_by_name(missing, "a.txt"))
        self.assertEqual(_list_annotation_txt_files(self.home / "plain"), [])
        folder = self.home / "anns"
        folder.mkdir()
        (folder / "a.txt").write_text("1\t2\tA\n", encoding="utf-8")
        with patch.object(Path, "iterdir", side_effect=OSError("iter")):
            self.assertIsNone(_find_annotation_by_name(folder, "a.txt"))

    def test_unpaired_size_is_zero_when_stat_fails(self) -> None:
        created = self._project("Unpaired")
        project_dir = Path(created["path"])
        orphan = project_dir / "annotations" / "orphan.txt"
        orphan.write_text("1\t2\tA\n", encoding="utf-8")
        real_stat = Path.stat
        seen = {"n": 0}

        def flaky(self_path: Path, *args, **kwargs):
            if self_path.name == "orphan.txt":
                seen["n"] += 1
                if seen["n"] >= 2:
                    raise OSError("stat")
            return real_stat(self_path, *args, **kwargs)

        with patch.object(Path, "stat", flaky):
            rows = unpaired_annotation_files(project_dir)
        self.assertEqual(rows[0]["name"], "orphan.txt")
        self.assertEqual(rows[0]["size_bytes"], 0)

    def test_data_health_ignores_unreadable_table(self) -> None:
        created = self._project("Health")
        project_dir = Path(created["path"])
        (project_dir / "recording_table.csv").write_bytes(b"\xff\xfe broken")
        health = compute_data_health(project_dir, table_sync="current", wav_count=0)
        self.assertEqual(health["missing_wav"], 0)
        self.assertEqual(health["ann_gap"], 0)
        self.assertFalse(health["table_stale"])

    def test_import_annotations_path_batch_and_copy_errors(self) -> None:
        created = self._project("Ann Import")
        project_dir = Path(created["path"])
        _write_pcm_wav(project_dir / "recordings" / "paired.wav")
        src_dir = self.home / "labels"
        other_dir = self.home / "labels2"
        src_dir.mkdir()
        other_dir.mkdir()
        (src_dir / "paired.txt").write_text("1\t2\tNEW\n", encoding="utf-8")
        (other_dir / "paired.txt").write_text("3\t4\tNEW\n", encoding="utf-8")
        missing = import_annotations(created["id"], [str(self.home / "gone.txt")])
        self.assertEqual(missing["failed"][0]["error"], "not_found")
        blocker = self.home / "not-a-directory"
        blocker.write_text("x", encoding="utf-8")
        real_resolve = Path.resolve

        def unresolved(self_path: Path, *args, **kwargs):
            if self_path.name == "gone.txt":
                raise OSError("resolve")
            return real_resolve(self_path, *args, **kwargs)

        with patch.object(Path, "resolve", unresolved):
            invalid = import_annotations(created["id"], [str(blocker / "gone.txt")])
        self.assertEqual(invalid["failed"][0]["error"], "invalid_path")

        batch = import_annotations(
            created["id"],
            [str(src_dir / "paired.txt"), str(other_dir / "paired.txt")],
        )
        self.assertEqual(batch["imported_count"], 1)
        self.assertEqual(batch["failed"][0]["error"], "duplicate")
        self.assertEqual(batch["imported"][0]["paired"], "1")

        same = import_annotations(created["id"], [str(project_dir / "annotations" / "paired.txt")])
        self.assertEqual(same["imported_count"], 1)
        self.assertEqual(same["failed"], [])
        self.assertEqual(same["imported"][0]["name"], "paired.txt")

        (src_dir / "fresh.txt").write_text("1\t2\tZZ\n", encoding="utf-8")
        (project_dir / "annotations" / "fresh.txt").write_text("9\t10\tOLD\n", encoding="utf-8")
        real_resolve = Path.resolve

        def explode(self_path: Path, *args, **kwargs):
            if self_path.parent.name == "annotations":
                raise OSError("resolve")
            return real_resolve(self_path, *args, **kwargs)

        with patch.object(Path, "resolve", explode):
            dup = import_annotations(created["id"], [str(src_dir / "fresh.txt")])
        self.assertEqual(dup["failed"][0]["error"], "duplicate")

        (src_dir / "copyfail.txt").write_text("1\t2\tQ\n", encoding="utf-8")
        with (
            patch(
                "orcai_desktop_sidecar.project_studio_annotations.shutil.copy",
                side_effect=OSError("copy failed"),
            ),
            patch.object(Path, "unlink", side_effect=OSError("unlink")),
        ):
            failed = import_annotations(created["id"], [str(src_dir / "copyfail.txt")])
        self.assertIn("copy failed", failed["failed"][0]["error"])
        self.assertFalse((project_dir / "annotations" / "copyfail.txt").exists())

    def test_starter_calls_use_fallback_and_adopt_rejects_bad_parameter(self) -> None:
        with (
            patch(
                "orcai_desktop_sidecar.project_studio_annotations.orcai_parameter_defaults",
                return_value={"calls": []},
            ),
            patch.dict(_FALLBACK_PARAMETER_DEFAULTS, {"calls": ["HERD", "WH"]}),
        ):
            self.assertEqual(_starter_calls(), ["HERD", "WH"])

        created = self._project("Adopt")
        project_dir = Path(created["path"])
        param = project_dir / f"{created['orcai_name']}_orcai_parameter.json"
        _write_pcm_wav(project_dir / "recordings" / "rec.wav")
        (project_dir / "annotations" / "rec.txt").write_text("1\t2\tONLY\n", encoding="utf-8")
        param.write_text("{", encoding="utf-8")
        self.assertEqual(adopt_annotation_calls(created["id"]), [])
        param.write_text("[]\n", encoding="utf-8")
        self.assertEqual(adopt_annotation_calls(created["id"]), [])
        param.write_text(json.dumps({"calls": [1, "A"]}), encoding="utf-8")
        self.assertEqual(adopt_annotation_calls(created["id"]), [])
        param.write_text(json.dumps({"calls": ["ONLY"]}), encoding="utf-8")
        self.assertEqual(adopt_annotation_calls(created["id"]), [])
        param.write_text("{}\n", encoding="utf-8")
        with patch.object(Path, "read_text", side_effect=OSError("read")):
            self.assertEqual(adopt_annotation_calls(created["id"]), [])

    def test_delete_annotations_missing_names_and_unlink_error(self) -> None:
        created = self._project("Delete Ann")
        dest = Path(created["path"]) / "annotations"
        (dest / "keep.txt").write_text("1\t2\tA\n", encoding="utf-8")
        with patch.object(Path, "unlink", side_effect=OSError("unlink")):
            result = delete_annotations(
                created["id"],
                ["foo_predicted.txt", "missing.txt", "keep.txt"],
            )
        self.assertEqual(result["removed"], [])
        self.assertCountEqual(result["missing"], ["foo_predicted.txt", "missing.txt", "keep.txt"])
        self.assertTrue((dest / "keep.txt").is_file())

    def test_label_stats_skip_bad_file_and_blank_labels(self) -> None:
        counts, durations = _label_file_stats(self.home)
        self.assertEqual(counts, {})
        self.assertEqual(durations, {})
        path = self.home / "labels.txt"
        path.write_text("only-two\tcols\n1\t2\t\n1\t3\tWH\n", encoding="utf-8")
        counts, durations = _label_file_stats(path)
        self.assertEqual(counts, {"WH": 1})
        self.assertEqual(durations["WH"], 2.0)

    def test_annotations_matrix_unreadable_table_and_blank_recording(self) -> None:
        created = self._project("Matrix")
        project_dir = Path(created["path"])
        (project_dir / "recording_table.csv").write_bytes(b"\xff\xfe broken")
        broken = annotations_matrix(created["id"])
        self.assertEqual(broken["rows"], [])
        self.assertEqual(broken["annotated_count"], 0)

        ann = project_dir / "annotations" / "solo.txt"
        ann.write_text("1\t4\tSOLO\n", encoding="utf-8")
        with (project_dir / "recording_table.csv").open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(
                handle,
                fieldnames=[
                    "recording",
                    "base_dir_annotation",
                    "rel_annotation_path",
                ],
            )
            writer.writeheader()
            writer.writerow(
                {
                    "recording": "",
                    "base_dir_annotation": "",
                    "rel_annotation_path": "solo.txt",
                }
            )
        matrix = annotations_matrix(created["id"])
        self.assertEqual([row["recording"] for row in matrix["rows"]], ["solo"])
        self.assertEqual(matrix["rows"][0]["counts"].get("SOLO", matrix["rows"][0]["total_labels"]), 1)


if __name__ == "__main__":
    unittest.main()
