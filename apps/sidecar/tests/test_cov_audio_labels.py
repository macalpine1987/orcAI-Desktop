"""Statement coverage for label, predict, spectrogram, and training adapters.

Product modules are imported normally. orcAI engine modules that pull TensorFlow
(``orcai.predict``, ``orcai.train``, ``orcai.io``, …) are replaced with stubs
before the adapter imports them.
"""

from __future__ import annotations

import io
import json
import os
import sys
import tempfile
import types
import unittest
import wave
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

import numpy as np


def _write_wav(path: Path, seconds: float = 0.05, rate: int = 8000) -> None:
    frames = max(1, int(seconds * rate))
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(b"\x00\x00" * frames)


class _Lines:
    def __init__(self) -> None:
        self.lines: list[str] = []

    def __call__(self, _job_id: str, line: str) -> None:
        self.lines.append(str(line))


@contextmanager
def _job_logs():
    log = _Lines()
    with (
        patch("orcai_desktop_sidecar.jobs.set_progress", lambda *_a, **_k: None),
        patch("orcai_desktop_sidecar.jobs.append_log", log),
        patch("orcai_desktop_sidecar.messenger.set_progress", lambda *_a, **_k: None),
        patch("orcai_desktop_sidecar.messenger.append_log", log),
    ):
        yield log


@contextmanager
def _stub_module(name: str, **attrs: object):
    module = types.ModuleType(name)
    for key, value in attrs.items():
        setattr(module, key, value)
    previous = sys.modules.get(name)
    sys.modules[name] = module
    try:
        yield module
    finally:
        if previous is None:
            sys.modules.pop(name, None)
        else:
            sys.modules[name] = previous


class _Librosa:
    def __init__(self) -> None:
        self.mode = "mono"
        self.calls: list[dict[str, float]] = []
        self.resample_in: tuple[np.ndarray, float, float] | None = None
        self.stft_args: tuple[int, int] | None = None
        self.freqs: np.ndarray | None = None

    def load(self, path, sr=None, mono=False, offset=0.0, duration=0.0):
        del path, sr, mono
        self.calls.append({"offset": float(offset), "duration": float(duration)})
        if self.mode == "stereo":
            y = np.vstack(
                [
                    np.zeros(16, dtype=np.float32),
                    np.array([0.0, 1.0] * 8, dtype=np.float32),
                ]
            )
            return y, 16_000
        if self.mode == "empty":
            return np.zeros((0,), dtype=np.float32), 48_000
        if self.mode == "zero_sr":
            return np.ones(12, dtype=np.float32), 0
        if self.mode == "short":
            return np.array([0.2, -0.8, 0.4, -0.1], dtype=np.float32), 8_000
        return np.linspace(-1.0, 1.0, 64, dtype=np.float32), 48_000

    def resample(self, y, orig_sr, target_sr):
        arr = np.asarray(y, dtype=np.float32).reshape(-1)
        self.resample_in = (arr.copy(), float(orig_sr), float(target_sr))
        return np.resize(arr, 96)

    def stft(self, y, n_fft, hop_length, center=True):
        del center
        self.stft_args = (int(n_fft), int(hop_length))
        cols = max(1, int(np.asarray(y).size // max(int(hop_length), 1)))
        return np.ones((int(n_fft) // 2 + 1, cols), dtype=np.complex64)

    def fft_frequencies(self, sr, n_fft):
        if self.freqs is not None:
            return self.freqs
        return np.linspace(0.0, float(sr) / 2.0, int(n_fft) // 2 + 1)


@contextmanager
def _librosa(stub: _Librosa):
    module = types.ModuleType("librosa")
    module.load = stub.load
    module.resample = stub.resample
    module.stft = stub.stft
    module.fft_frequencies = stub.fft_frequencies
    with patch.dict(sys.modules, {"librosa": module}):
        yield stub


class _EmptyAxisSum:
    """Object whose ``sum(axis=0)`` is empty while ``size`` is not."""

    size = 4

    def sum(self, axis=0):
        del axis
        return np.zeros((0,), dtype=np.float64)


def _png_image(data: bytes):
    from PIL import Image

    self_image = Image.open(io.BytesIO(data))
    self_image.load()
    return self_image


class LabelsCoverageTests(unittest.TestCase):
    def test_parse_empty_file_returns_empty_frame(self) -> None:
        from orcai_desktop_sidecar.adapters.labels import parse_labels_file

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "empty.txt"
            path.write_text("", encoding="utf-8")
            frame = parse_labels_file(path)
        self.assertTrue(frame.empty)
        self.assertEqual(list(frame.columns), ["start", "stop", "label", "mean_p", "label_source"])

    def test_parse_drops_header_row(self) -> None:
        from orcai_desktop_sidecar.adapters.labels import parse_labels_file

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "headed.txt"
            path.write_text(
                "start\tstop\tlabel\tmean_p\tlabel_source\n1.0\t2.0\tWH\t0.5\tsrc\n",
                encoding="utf-8",
            )
            frame = parse_labels_file(path)
        self.assertEqual(len(frame), 1)
        self.assertAlmostEqual(float(frame.iloc[0]["start"]), 1.0)

    def test_parse_float_rejects_non_numbers(self) -> None:
        from orcai_desktop_sidecar.adapters.labels import _parse_float

        self.assertIsNone(_parse_float("nope"))
        self.assertIsNone(_parse_float(None))
        self.assertEqual(_parse_float("1.25"), 1.25)

    def test_detect_time_unit_empty_and_integer_within_duration(self) -> None:
        from orcai_desktop_sidecar.adapters.labels import _detect_time_unit

        self.assertEqual(_detect_time_unit([], 12.0), "frames")
        segments = [{"start": 10, "stop": 20}]
        self.assertEqual(_detect_time_unit(segments, 30.0), "seconds")
        self.assertEqual(_detect_time_unit(segments, None), "frames")

    def test_get_delta_t_positive_zero_and_error(self) -> None:
        from orcai_desktop_sidecar.adapters import labels

        meta = {"sample_rate": 48_000, "duration_sec": 2.0}
        with (
            patch.object(labels, "get_wav_meta", return_value=meta),
            patch.object(labels, "_read_orcai_parameter", return_value={}),
        ):
            delta = labels.get_delta_t("/tmp/a.wav")
        self.assertAlmostEqual(delta, 256 / 48_000)

        with (
            patch.object(labels, "get_wav_meta", return_value=meta),
            patch.object(labels, "_read_orcai_parameter", return_value={}),
            patch.object(labels, "estimate_delta_t_sec", return_value=0.0),
        ):
            self.assertIsNone(labels.get_delta_t("/tmp/a.wav"))

        with patch.object(labels, "get_wav_meta", side_effect=FileNotFoundError("gone")):
            self.assertIsNone(labels.get_delta_t("/tmp/missing.wav"))

    def test_resolve_delta_t_fallbacks(self) -> None:
        from orcai_desktop_sidecar.adapters import labels

        segments = [{"start": 10, "stop": 100}]
        with (
            patch.object(labels, "get_wav_meta", side_effect=OSError("bad wav")),
            patch.object(labels, "get_delta_t", return_value=None),
        ):
            fallback = labels._resolve_delta_t(
                wav_path="/tmp/a.wav",
                channel=1,
                orcai_parameter_path=None,
                segments=segments,
                time_unit="frames",
            )
        self.assertEqual(fallback, 1.0)

        meta = {"duration_sec": 50.0, "sample_rate": 8_000}
        with (
            patch.object(labels, "get_wav_meta", return_value=meta),
            patch.object(labels, "get_delta_t", return_value=None),
        ):
            scaled = labels._resolve_delta_t(
                wav_path="/tmp/a.wav",
                channel=1,
                orcai_parameter_path=None,
                segments=segments,
                time_unit="frames",
            )
        self.assertAlmostEqual(scaled, 0.5)

        with (
            patch.object(labels, "get_wav_meta", return_value=meta),
            patch.object(labels, "get_delta_t", side_effect=RuntimeError("delta")),
        ):
            raised = labels._resolve_delta_t(
                wav_path="/tmp/a.wav",
                channel=1,
                orcai_parameter_path="/tmp/p.json",
                segments=segments,
                time_unit="frames",
            )
        self.assertAlmostEqual(raised, 0.5)

        with (
            patch.object(labels, "get_wav_meta", return_value=meta),
            patch.object(labels, "get_delta_t", return_value=1.0),
        ):
            capped = labels._resolve_delta_t(
                wav_path="/tmp/a.wav",
                channel=1,
                orcai_parameter_path=None,
                segments=segments,
                time_unit="frames",
            )
        self.assertAlmostEqual(capped, 0.5)

        with (
            patch.object(labels, "get_wav_meta", return_value=meta),
            patch.object(labels, "get_delta_t", return_value=0.01),
        ):
            kept = labels._resolve_delta_t(
                wav_path="/tmp/a.wav",
                channel=1,
                orcai_parameter_path=None,
                segments=segments,
                time_unit="frames",
            )
        self.assertAlmostEqual(kept, 0.01)

    def test_attach_tf_bounds_empty_and_meta_error(self) -> None:
        from orcai_desktop_sidecar.adapters import labels

        empty = labels._attach_tf_bounds([], wav_path="/tmp/a.wav", channel=1, orcai_parameter_path=None)
        self.assertEqual(empty, {"computed": 0, "skipped": 0, "warnings": []})

        segments = [{"start": 0.0, "stop": 0.2}, {"start": 0.4, "stop": 0.6}]
        with patch.object(labels, "get_wav_meta", side_effect=FileNotFoundError("no wav")):
            failed = labels._attach_tf_bounds(
                segments,
                wav_path="/tmp/missing.wav",
                channel=1,
                orcai_parameter_path=None,
            )
        self.assertEqual(failed["computed"], 0)
        self.assertEqual(failed["skipped"], 2)
        self.assertTrue(any("no wav" in item for item in failed["warnings"]))

    def test_attach_tf_bounds_window_and_segment_outcomes(self) -> None:
        from orcai_desktop_sidecar.adapters import labels

        segments = [
            {"start": 0.1, "stop": 0.4, "label": "a"},
            {"start": 0.5, "stop": 0.8, "label": "b"},
            {"start": 0.9, "stop": 1.1, "label": "c"},
            {"start": 30.0, "stop": 30.4, "label": "d"},
        ]
        chunk = np.ones((8, 6), dtype=np.float32)
        with (
            patch.object(
                labels,
                "get_wav_meta",
                return_value={"duration_sec": 40.0, "sample_rate": 48_000},
            ),
            patch.object(labels, "_read_orcai_parameter", return_value={}),
            patch.object(
                labels,
                "_load_power_chunk",
                side_effect=[chunk, RuntimeError("window failed")],
            ),
            patch.object(
                labels,
                "estimate_tf_bounds_hz",
                side_effect=[(100.0, 400.0), RuntimeError("seg failed"), (None, None)],
            ),
        ):
            stats = labels._attach_tf_bounds(
                segments,
                wav_path="/tmp/a.wav",
                channel=2,
                orcai_parameter_path="/tmp/param.json",
            )
        self.assertEqual(stats["computed"], 1)
        self.assertEqual(stats["skipped"], 3)
        self.assertEqual(segments[0]["hz_min"], 100.0)
        self.assertEqual(segments[0]["hz_max"], 400.0)
        self.assertNotIn("hz_min", segments[2])
        self.assertEqual(len(stats["warnings"]), 2)

    def test_attach_tf_bounds_caps_warnings(self) -> None:
        from orcai_desktop_sidecar.adapters import labels

        segments = [
            {"start": float(index * 50), "stop": float(index * 50 + 0.2)}
            for index in range(4)
        ]
        with (
            patch.object(
                labels,
                "get_wav_meta",
                return_value={"duration_sec": 250.0, "sample_rate": 48_000},
            ),
            patch.object(labels, "_read_orcai_parameter", return_value={}),
            patch.object(labels, "_load_power_chunk", side_effect=RuntimeError("nope")),
        ):
            stats = labels._attach_tf_bounds(
                segments,
                wav_path="/tmp/a.wav",
                channel=1,
                orcai_parameter_path=None,
            )
        self.assertEqual(len(stats["warnings"]), 3)
        self.assertEqual(stats["skipped"], 4)
        self.assertEqual(stats["computed"], 0)

    def test_preview_swaps_skips_and_expands_zero_length(self) -> None:
        from orcai_desktop_sidecar.adapters.labels import labels_preview

        content = (
            "start\tstop\tlabel\tmean_p\tlabel_source\n"
            "2.5\t1.25\tWH\t0.5\tsrc\n"
            "nope\t3\tBAD\t0.1\tsrc\n"
            "1.0\t1.0\tEQ\t\t\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "labels.txt"
            path.write_text(content, encoding="utf-8")
            preview = labels_preview(path, wav_path=None, compute_tf_bounds=False)
        self.assertEqual(preview["time_unit"], "seconds")
        self.assertEqual(preview["segment_count"], 2)
        whistle = preview["segments"][0]
        self.assertAlmostEqual(whistle["start"], 1.25)
        self.assertAlmostEqual(whistle["stop"], 2.5)
        equal = preview["segments"][1]
        self.assertAlmostEqual(equal["stop_sec"] - equal["start_sec"], 0.05)
        self.assertIsNone(equal["mean_p"])
        self.assertIsNone(equal["label_source"])
        self.assertEqual(preview["labels"], {"WH": 1, "EQ": 1})
        self.assertIsNone(preview["tf_bounds"])

    def test_preview_frame_zero_length_uses_delta(self) -> None:
        from orcai_desktop_sidecar.adapters.labels import labels_preview

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "frames.txt"
            path.write_text("4\t4\tF\t0.2\ts\n", encoding="utf-8")
            preview = labels_preview(path, wav_path=None, compute_tf_bounds=False)
        segment = preview["segments"][0]
        self.assertEqual(preview["time_unit"], "frames")
        self.assertAlmostEqual(segment["start_sec"], 4.0)
        self.assertAlmostEqual(segment["stop_sec"], 5.0)

    def test_preview_integers_inside_wav_are_seconds(self) -> None:
        from orcai_desktop_sidecar.adapters import labels

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "labels.txt"
            path.write_text("10\t20\tA\t0.4\tsrc\n", encoding="utf-8")
            with patch.object(
                labels,
                "get_wav_meta",
                return_value={"duration_sec": 100.0, "sample_rate": 48_000},
            ):
                preview = labels.labels_preview(
                    path,
                    wav_path="/tmp/a.wav",
                    compute_tf_bounds=False,
                )
        self.assertEqual(preview["time_unit"], "seconds")
        self.assertAlmostEqual(preview["segments"][0]["start_sec"], 10.0)
        self.assertAlmostEqual(preview["segments"][0]["stop_sec"], 20.0)

    def test_preview_wav_meta_error_and_tf_bounds(self) -> None:
        from orcai_desktop_sidecar.adapters import labels

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "labels.txt"
            path.write_text("0.1\t0.4\tA\t0.8\tsrc\n", encoding="utf-8")
            with patch.object(labels, "get_wav_meta", side_effect=OSError("unread")):
                broken = labels.labels_preview(
                    path,
                    wav_path="/tmp/missing.wav",
                    compute_tf_bounds=False,
                )
            self.assertIsNone(broken["tf_bounds"])
            self.assertEqual(broken["time_unit"], "seconds")

            with (
                patch.object(
                    labels,
                    "get_wav_meta",
                    return_value={"duration_sec": 5.0, "sample_rate": 48_000},
                ),
                patch.object(labels, "_read_orcai_parameter", return_value={}),
                patch.object(
                    labels,
                    "_load_power_chunk",
                    return_value=np.ones((4, 4), dtype=np.float32),
                ),
                patch.object(labels, "estimate_tf_bounds_hz", return_value=(200.0, 800.0)),
            ):
                preview = labels.labels_preview(
                    path,
                    wav_path="/tmp/a.wav",
                    compute_tf_bounds=True,
                    orcai_parameter_path="/tmp/p.json",
                )
        self.assertEqual(preview["tf_bounds"]["computed"], 1)
        self.assertEqual(preview["segments"][0]["hz_min"], 200.0)
        self.assertEqual(preview["segments"][0]["hz_max"], 800.0)
        self.assertTrue(str(preview["wav_path"]).endswith("a.wav"))

    def test_audacity_text_and_export(self) -> None:
        from orcai_desktop_sidecar.adapters.labels import (
            export_audacity_labels,
            labels_to_audacity_text,
        )

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            labels = root / "pred.txt"
            labels.write_text("1.5\t2.0\tWH\t0.5\tsrc\n", encoding="utf-8")
            text = labels_to_audacity_text(labels)
            self.assertEqual(text, "1.500000000\t2.000000000\tWH")
            out = root / "nested" / "audacity.txt"
            saved = export_audacity_labels(labels, out)
            written = Path(saved["output_path"]).read_text(encoding="utf-8")
        self.assertEqual(written, text)
        self.assertEqual(saved["line_count"], 1)
        self.assertTrue(str(saved["output_path"]).endswith("audacity.txt"))


class PredictCoverageTests(unittest.TestCase):
    def test_messenger_verbosity_default_and_explicit(self) -> None:
        from orcai_desktop_sidecar.adapters.predict import _messenger

        with _job_logs() as quiet:
            messenger = _messenger("job-quiet", {"verbosity": 0}, "Quiet title")
            messenger.info("hidden")
        self.assertEqual(messenger.verbosity, 0)
        self.assertEqual(quiet.lines, [])

        with _job_logs() as loud:
            messenger = _messenger("job-loud", {}, "Predicting calls")
            messenger.info("Model: demo")
        self.assertEqual(messenger.verbosity, 2)
        self.assertTrue(any("Predicting calls" in line for line in loud.lines))
        self.assertTrue(any("Model: demo" in line for line in loud.lines))

    def test_run_predict_requires_recording_path(self) -> None:
        from orcai_desktop_sidecar.adapters.predict import run_predict

        with self.assertRaisesRegex(ValueError, "recording_path"):
            run_predict("job", {})

    def _predict_fn(self, sink: dict):
        def predict(
            recording_path,
            channel=1,
            threshold=0.5,
            model_dir=None,
            output_path="default",
            overwrite=False,
            save_probabilities=False,
            base_dir_recording=None,
            call_duration_limits=None,
            label_suffix="*",
            verbosity=2,
            msgr=None,
        ):
            del (
                channel,
                threshold,
                output_path,
                overwrite,
                save_probabilities,
                base_dir_recording,
                label_suffix,
                verbosity,
                msgr,
            )
            sink["recording_path"] = Path(recording_path)
            sink["model_dir"] = None if model_dir is None else Path(model_dir)
            sink["limits"] = call_duration_limits
            label = sink.get("label")
            if label is not None:
                Path(label).write_text("0.1\t0.2\tA\t0.9\tsrc\n", encoding="utf-8")

        return predict

    def test_run_predict_wav_writes_label(self) -> None:
        from orcai_desktop_sidecar.adapters.predict import run_predict

        sink: dict = {}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            wav = root / "clip.wav"
            _write_wav(wav)
            model = root / "my-model"
            model.mkdir()
            limits = root / "limits.json"
            limits.write_text("{}", encoding="utf-8")
            sink["label"] = wav.with_name("clip_c1_my-model_predicted.txt")
            with (
                _job_logs() as log,
                _stub_module("orcai.predict", predict=self._predict_fn(sink), tqdm=object()),
            ):
                result = run_predict(
                    "job-wav",
                    {
                        "recording_path": str(wav),
                        "model_dir": str(model),
                        "call_duration_limits": str(limits),
                        "verbosity": 2,
                    },
                )
            self.assertEqual(result["model"], "my-model")
            self.assertEqual(result["wav_path"], str(wav.resolve()))
            self.assertEqual(result["label_path"], str(Path(sink["label"]).resolve()))
            self.assertIn(str(Path(sink["label"]).resolve()), result["created_files"])
            self.assertEqual(sink["limits"], str(limits))
            self.assertEqual(sink["model_dir"].resolve(), model.resolve())
            self.assertTrue(Path(result["label_path"]).is_file())
            self.assertTrue(any("Model: my-model" in line for line in log.lines))
            self.assertNotIn("batch", result)

    def test_run_predict_csv_batch_messages_and_cleanup(self) -> None:
        from orcai_desktop_sidecar.adapters.predict import run_predict

        sink: dict = {}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            wav = root / "clip.wav"
            _write_wav(wav)
            other = root / "other.wav"
            _write_wav(other)
            model = root / "batch-model"
            model.mkdir()
            table = root / "recording_table.csv"
            table.write_text(
                "recording,base_dir_recording,rel_recording_path,channel\n"
                f"clip,{root},clip.wav,1\n"
                f"other,{root},other.wav,1\n",
                encoding="utf-8",
            )
            sink["label"] = wav.with_name("clip_c1_batch-model_predicted.txt")
            with (
                _job_logs() as named,
                _stub_module("orcai.predict", predict=self._predict_fn(sink), tqdm="orig-tqdm"),
            ):
                subset = run_predict(
                    "job-csv",
                    {
                        "recording_path": str(table),
                        "recording_names": ["clip"],
                        "model_dir": str(model),
                        "verbosity": 2,
                    },
                )
            self.assertTrue(subset["batch"])
            self.assertEqual(subset["files"][0]["status"], "completed")
            self.assertEqual(subset["label_path"], str(Path(sink["label"]).resolve()))
            self.assertTrue(any("1 files" in line for line in named.lines))
            self.assertTrue(any("Batch finished: 1/1" in line for line in named.lines))
            received = sink["recording_path"]
            self.assertNotEqual(received.resolve(), table.resolve())
            self.assertFalse(received.exists())

            sink["label"] = wav.with_name("clip_c1_batch-model_predicted.txt")
            whole = root / "one.csv"
            whole.write_text(
                "recording,base_dir_recording,rel_recording_path,channel\n"
                f"clip,{root},clip.wav,1\n",
                encoding="utf-8",
            )
            with (
                _job_logs() as plain,
                _stub_module("orcai.predict", predict=self._predict_fn(sink), tqdm="orig-tqdm"),
            ):
                full = run_predict(
                    "job-csv-all",
                    {
                        "recording_path": str(whole),
                        "model_dir": str(model),
                        "verbosity": 2,
                    },
                )
        self.assertEqual(full["files"][0]["status"], "completed")
        self.assertTrue(
            any(line.strip().endswith("Batch predict via recording table") or line.endswith("Batch predict via recording table") for line in plain.lines)
        )
        self.assertFalse(any("files)" in line for line in plain.lines))

    def test_run_predict_swallows_temp_csv_unlink_error(self) -> None:
        from orcai_desktop_sidecar.adapters.predict import run_predict

        sink: dict = {}
        real_unlink = Path.unlink

        def unlink(self, *args, **kwargs):
            if "orcai_predict_" in self.name:
                raise OSError("busy")
            return real_unlink(self, *args, **kwargs)

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            wav = root / "clip.wav"
            _write_wav(wav)
            (root / "other.wav")
            _write_wav(root / "other.wav")
            model = root / "m"
            model.mkdir()
            table = root / "recording_table.csv"
            table.write_text(
                "recording,base_dir_recording,rel_recording_path,channel\n"
                f"clip,{root},clip.wav,1\n"
                f"other,{root},other.wav,1\n",
                encoding="utf-8",
            )
            with (
                _job_logs(),
                _stub_module("orcai.predict", predict=self._predict_fn(sink), tqdm=object()),
                patch.object(Path, "unlink", unlink),
            ):
                result = run_predict(
                    "job-unlink",
                    {
                        "recording_path": str(table),
                        "recording_names": ["clip"],
                        "model_dir": str(model),
                    },
                )
            leftover = sink["recording_path"]
            self.assertTrue(result["batch"])
            self.assertTrue(leftover.is_file())
            real_unlink(leftover)

    def test_run_filter_predictions_default_and_custom(self) -> None:
        from orcai_desktop_sidecar.adapters.predict import run_filter_predictions

        captured: dict = {}

        def filter_predictions_file(
            predicted_labels_path,
            output_file="default",
            label_suffix="*",
            call_duration_limits=None,
            msgr=None,
            verbosity=2,
        ):
            del verbosity, msgr
            captured["limits"] = call_duration_limits
            captured["suffix"] = label_suffix
            source = Path(predicted_labels_path)
            if str(output_file) == "default":
                dest = source.with_name(f"{source.stem}_filtered.txt")
            else:
                dest = Path(str(output_file))
            if captured.get("write", True):
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_text("0\t1\tA\t0.4\ts\n", encoding="utf-8")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            predicted = root / "clip_predicted.txt"
            predicted.write_text("0\t1\tA\t0.4\ts\n", encoding="utf-8")
            limits = root / "limits.json"
            limits.write_text("{}", encoding="utf-8")
            with (
                _job_logs() as log,
                _stub_module("orcai.predict", filter_predictions_file=filter_predictions_file),
            ):
                with self.assertRaisesRegex(ValueError, "predicted_labels"):
                    run_filter_predictions("job", {})
                saved = run_filter_predictions(
                    "job-filter",
                    {
                        "predicted_labels": str(predicted),
                        "call_duration_limits": str(limits),
                        "verbosity": 2,
                    },
                )
                custom = root / "custom_out.txt"
                first_limits = captured["limits"]
                first_suffix = captured["suffix"]
                captured["write"] = False
                missing = run_filter_predictions(
                    "job-custom",
                    {
                        "predicted_labels": str(predicted),
                        "output_file": str(custom),
                        "label_suffix": "call",
                    },
                )
            self.assertTrue(str(saved["label_path"]).endswith("_filtered.txt"))
            self.assertTrue(Path(saved["label_path"]).is_file())
            self.assertEqual(first_limits, str(limits))
            self.assertEqual(first_suffix, "*")
            self.assertEqual(captured["suffix"], "call")
            self.assertTrue(any("Call duration limits" in line for line in log.lines))
            self.assertIsNone(missing["label_path"])
            self.assertEqual(missing["output_file"], str(custom))


class SpectrogramCacheCoverageTests(unittest.TestCase):
    def setUp(self) -> None:
        from orcai_desktop_sidecar.adapters import spectrogram_cache as cache

        self.cache = cache
        self._tmp = tempfile.TemporaryDirectory()
        self._env = patch.dict(os.environ, {"ORCAI_SPEC_CACHE_ROOT": self._tmp.name})
        self._env.start()
        self._saved = (cache._RAM_MAX_BYTES, cache._RAM_MAX_ENTRIES, cache._MAX_CACHE_BYTES)
        cache.clear_ram_cache()

    def tearDown(self) -> None:
        cache = self.cache
        cache._RAM_MAX_BYTES, cache._RAM_MAX_ENTRIES, cache._MAX_CACHE_BYTES = self._saved
        cache.clear_ram_cache()
        self._env.stop()
        self._tmp.cleanup()

    def test_env_int_and_default_cache_root(self) -> None:
        cache = self.cache
        with patch.dict(os.environ, {"ORCAI_TEST_ENV_INT": "15"}):
            self.assertEqual(cache._env_int("ORCAI_TEST_ENV_INT", 1), 15)
        with patch.dict(os.environ, {"ORCAI_TEST_ENV_INT": "nope"}):
            self.assertEqual(cache._env_int("ORCAI_TEST_ENV_INT", 7), 7)
        with patch.dict(os.environ, {"ORCAI_TEST_ENV_INT": "-4"}):
            self.assertEqual(cache._env_int("ORCAI_TEST_ENV_INT", 7, minimum=3), 3)

        previous = os.environ.pop("ORCAI_SPEC_CACHE_ROOT")
        try:
            self.assertEqual(cache.cache_root(), cache._DEFAULT_CACHE_ROOT)
        finally:
            os.environ["ORCAI_SPEC_CACHE_ROOT"] = previous

    def test_read_meta_bad_json_and_oserror(self) -> None:
        cache = self.cache
        key = "badmeta"
        folder = cache._entry_dir(key)
        folder.mkdir(parents=True)
        (folder / "meta.json").write_text("{", encoding="utf-8")
        self.assertIsNone(cache._read_meta(key))

        real_read = Path.read_text

        def read_text(self, *args, **kwargs):
            if self.name == "meta.json":
                raise OSError("unread")
            return real_read(self, *args, **kwargs)

        (folder / "meta.json").write_text('{"ok": 1}', encoding="utf-8")
        with patch.object(Path, "read_text", read_text):
            self.assertIsNone(cache._read_meta(key))

    def test_load_disk_hit_and_oserror(self) -> None:
        cache = self.cache
        spec = np.arange(6, dtype=np.float32).reshape(2, 3)
        times = np.array([0.0, 0.5], dtype=np.float64)
        cache.save_full_spectrogram("disk", spec, times, extra={"note": "kept"})
        cache.clear_ram_cache()
        loaded_spec, loaded_times = cache.load_full_spectrogram("disk")
        self.assertTrue(np.allclose(loaded_spec, spec))
        self.assertTrue(np.allclose(loaded_times, times))
        meta = cache._read_meta("disk")
        self.assertEqual(meta["note"], "kept")

        cache.clear_ram_cache()
        with patch.object(cache.np, "load", side_effect=OSError("corrupt")):
            self.assertIsNone(cache.load_full_spectrogram("disk"))
        self.assertIsNone(cache.load_full_spectrogram("missing-key"))

    def test_ram_put_oversize_single_and_duplicate(self) -> None:
        cache = self.cache
        cache._RAM_MAX_BYTES = 64
        cache._RAM_MAX_ENTRIES = 4
        small = np.zeros(2, dtype=np.float32)
        times = np.zeros(1, dtype=np.float64)
        cache._ram_put("k", small, times)
        self.assertIn("k", cache._ram_spec)
        cache._ram_put("k", np.zeros(64, dtype=np.float32), times)
        self.assertNotIn("k", cache._ram_spec)
        self.assertNotIn("k", cache._ram_order)

        cache.clear_ram_cache()
        cache._RAM_MAX_BYTES = 10**9
        cache._RAM_MAX_ENTRIES = 0
        cache._ram_put("solo", small, times)
        self.assertIn("solo", cache._ram_spec)

        cache.clear_ram_cache()
        cache._RAM_MAX_ENTRIES = 1
        cache._ram_order.extend(["keep", "other", "keep"])
        cache._ram_spec["keep"] = (small, times)
        cache._ram_spec["other"] = (small, times)
        cache._ram_put("keep", small, times)
        self.assertIn("keep", cache._ram_spec)
        self.assertNotIn("other", cache._ram_spec)
        self.assertIn("keep", cache._ram_order)
        self.assertNotIn("other", cache._ram_order)

    def test_clear_cache_counts_and_stat_errors(self) -> None:
        cache = self.cache
        cache.save_full_spectrogram(
            "one",
            np.ones((2, 2), dtype=np.float32),
            np.zeros(2, dtype=np.float64),
        )
        (cache.cache_root() / "bad.bin").write_bytes(b"12345")
        real_is_file = Path.is_file
        real_stat = Path.stat

        def is_file(self):
            if self.name == "bad.bin":
                return True
            return real_is_file(self)

        def stat(self, *args, **kwargs):
            if self.name == "bad.bin":
                raise OSError("stat")
            return real_stat(self, *args, **kwargs)

        with patch.object(Path, "is_file", is_file), patch.object(Path, "stat", stat):
            cleared = cache.clear_disk_and_ram_cache()
        self.assertGreaterEqual(cleared["files_removed"], 1)
        self.assertGreater(cleared["bytes_removed"], 0)
        self.assertTrue(Path(cleared["root"]).is_dir())
        self.assertEqual(cache._ram_spec, {})

    def test_touch_and_entry_nbytes_errors(self) -> None:
        cache = self.cache
        folder = cache._entry_dir("touchy")
        folder.mkdir(parents=True)
        cache._touch("touchy")
        touch = folder / ".touch"
        self.assertTrue(touch.is_file())
        self.assertGreater(float(touch.read_text(encoding="utf-8")), 0)

        with patch.object(Path, "write_text", side_effect=OSError("full")):
            cache._touch("touchy")
        self.assertEqual(cache._entry_nbytes("no-such-entry"), 0)

        (folder / "blob.bin").write_bytes(b"abcdef")
        real_is_file = Path.is_file
        real_stat = Path.stat

        def is_file(self):
            if self.name == "blob.bin":
                return True
            return real_is_file(self)

        def stat(self, *args, **kwargs):
            if self.name == "blob.bin":
                raise OSError("stat")
            return real_stat(self, *args, **kwargs)

        with patch.object(Path, "is_file", is_file), patch.object(Path, "stat", stat):
            size = cache._entry_nbytes("touchy")
        self.assertGreaterEqual(size, touch.stat().st_size)

    def test_prune_skips_missing_root_deletes_oldest_and_ignores_unlink_errors(self) -> None:
        cache = self.cache
        not_dir = Path(self._tmp.name) / "not-a-dir"
        not_dir.write_text("x", encoding="utf-8")
        with patch.dict(os.environ, {"ORCAI_SPEC_CACHE_ROOT": str(not_dir)}):
            cache._prune_cache_if_needed()
        self.assertTrue(not_dir.is_file())

        spec = np.ones((4, 4), dtype=np.float32)
        times = np.arange(4, dtype=np.float64)
        cache.save_full_spectrogram("old", spec, times)
        cache.save_full_spectrogram("new", spec, times)
        os.utime(cache._entry_dir("old") / ".touch", (1_000, 1_000))
        os.utime(cache._entry_dir("new") / ".touch", (2_000_000_000, 2_000_000_000))
        total = cache._entry_nbytes("old") + cache._entry_nbytes("new")
        cache._MAX_CACHE_BYTES = total - 1
        cache._prune_cache_if_needed()
        self.assertFalse(cache._entry_dir("old").exists())
        self.assertTrue(cache._entry_dir("new").exists())
        self.assertNotIn("old", cache._ram_spec)
        self.assertIn("new", cache._ram_spec)

        cache.save_full_spectrogram("old", spec, times)
        cache._MAX_CACHE_BYTES = 1
        with patch.object(Path, "unlink", side_effect=OSError("locked")):
            cache._prune_cache_if_needed()
        self.assertTrue(cache._entry_dir("old").is_dir())
        self.assertTrue(cache._entry_dir("new").is_dir())

    def test_prune_mtime_stat_error(self) -> None:
        cache = self.cache
        cache.save_full_spectrogram(
            "mtime",
            np.ones((2, 2), dtype=np.float32),
            np.zeros(2, dtype=np.float64),
        )
        real_is_file = Path.is_file
        real_stat = Path.stat

        def is_file(self):
            if self.name == ".touch":
                return True
            return real_is_file(self)

        def stat(self, *args, **kwargs):
            if self.name == ".touch":
                raise OSError("touch")
            return real_stat(self, *args, **kwargs)

        cache._MAX_CACHE_BYTES = 10**12
        with patch.object(Path, "is_file", is_file), patch.object(Path, "stat", stat):
            cache._prune_cache_if_needed()
        self.assertTrue(cache._entry_dir("mtime").is_dir())


class SpectrogramRenderAudioCoverageTests(unittest.TestCase):
    def test_view_sample_rate_keeps_high_rate(self) -> None:
        from orcai_desktop_sidecar.adapters.spectrogram_render_audio import (
            spectrogram_view_sample_rate,
        )

        self.assertEqual(
            spectrogram_view_sample_rate({"sampling_rate": 96_000}, 8_000),
            96_000.0,
        )

    def test_histogram_empty_short_and_empty_axis(self) -> None:
        from orcai_desktop_sidecar.adapters.spectrogram_render_audio import (
            frequency_energy_histogram,
        )

        self.assertEqual(frequency_energy_histogram(np.zeros((0, 4)), bins=3), [0.0, 0.0, 0.0])
        padded = frequency_energy_histogram(np.ones((2, 2)), bins=4)
        self.assertEqual(padded, [2.0, 2.0, 0.0, 0.0])
        self.assertEqual(frequency_energy_histogram(_EmptyAxisSum(), bins=3), [0.0, 0.0, 0.0])

    def test_crop_linear_chunk(self) -> None:
        from orcai_desktop_sidecar.adapters.spectrogram_render_audio import (
            _crop_linear_chunk_to_fmax,
        )

        stub = _Librosa()
        empty = np.zeros((0, 3), dtype=np.float32)
        self.assertIs(_crop_linear_chunk_to_fmax(empty, 48_000, {}), empty)

        stub.freqs = np.array([0.0, 4_000.0, 8_000.0, 12_000.0, 16_000.0])
        full = np.ones((2, 5), dtype=np.float32)
        param = {"spectrogram": {"nfft": 512, "freq_range": [0, 16_000]}}
        with _librosa(stub):
            kept = _crop_linear_chunk_to_fmax(full, 48_000.0, param)
        self.assertEqual(kept.shape, (2, 5))

        stub.freqs = np.array([0.0, 8_000.0, 16_000.0, 20_000.0, 24_000.0])
        with _librosa(stub):
            cropped = _crop_linear_chunk_to_fmax(full, 48_000.0, param)
        self.assertEqual(cropped.shape, (2, 3))

        mismatch = np.ones((2, 2), dtype=np.float32)
        with _librosa(stub):
            same = _crop_linear_chunk_to_fmax(mismatch, 48_000.0, param)
        self.assertIs(same, mismatch)

    def test_pad_audio_short_and_long(self) -> None:
        from orcai_desktop_sidecar.adapters.spectrogram_render_audio import (
            _pad_audio_to_window,
        )

        short = _pad_audio_to_window(np.ones(3, dtype=np.float32), 8_000, 0.0, 0.01)
        self.assertEqual(short.size, 80)
        self.assertEqual(int(short[:3].sum()), 3)
        self.assertEqual(float(short[3:].sum()), 0.0)

        long = _pad_audio_to_window(np.arange(100, dtype=np.float32), 8_000, 0.0, 0.01)
        self.assertEqual(long.shape, (80,))
        self.assertEqual(float(long[0]), 0.0)
        self.assertEqual(float(long[-1]), 79.0)
        exact_in = np.ones(80, dtype=np.float32)
        exact = _pad_audio_to_window(exact_in, 8_000, 0.0, 0.01)
        self.assertIs(exact, exact_in)

    def test_stft_linear_slice_channels_resample_and_empty(self) -> None:
        from orcai_desktop_sidecar.adapters.spectrogram_render_audio import stft_linear_slice

        stub = _Librosa()
        stub.mode = "stereo"
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp) / "a.wav"
            wav.write_bytes(b"RIFF")
            with _librosa(stub):
                stereo = stft_linear_slice(
                    str(wav),
                    t0=0.0,
                    t1=0.2,
                    channel=2,
                    n_fft=256,
                    hop_length=64,
                    orcai_parameter={
                        "sampling_rate": 48_000,
                        "nfft": 256,
                        "n_overlap": 64,
                    },
                )
        self.assertEqual(stereo.dtype, np.float32)
        self.assertGreater(stereo.shape[0], 0)
        self.assertLess(stereo.shape[1], 129)
        self.assertIsNotNone(stub.resample_in)
        assert stub.resample_in is not None
        self.assertTrue(np.allclose(stub.resample_in[0][:4], [0.0, 1.0, 0.0, 1.0]))
        self.assertEqual(stub.resample_in[1], 16_000.0)
        self.assertEqual(stub.resample_in[2], 48_000.0)
        self.assertEqual(stub.stft_args, (256, 64))

        stub.mode = "empty"
        stub.resample_in = None
        with _librosa(stub):
            empty = stft_linear_slice(
                str(wav),
                t0=0.0,
                t1=0.05,
                channel=1,
                n_fft=300,
                hop_length=80,
                orcai_parameter={},
            )
        self.assertEqual(empty.dtype, np.float32)
        self.assertIsNone(stub.resample_in)

        stub.mode = "zero_sr"
        with _librosa(stub):
            stft_linear_slice(
                str(wav),
                t0=0.0,
                t1=0.05,
                channel=1,
                n_fft=256,
                hop_length=64,
                orcai_parameter={},
            )
        assert stub.resample_in is not None
        self.assertEqual(stub.resample_in[1], 8_000.0)
        self.assertEqual(stub.resample_in[2], 48_000.0)

    def test_effective_sample_rate_skips_bad_values(self) -> None:
        from orcai_desktop_sidecar.adapters.spectrogram_render_audio import (
            effective_sample_rate,
        )

        param = {
            "spectrogram": {
                "sample_rate": object(),
                "sr": "nope",
                "SAMPLING_RATE": "bad",
            },
            "sample_rate": {"x": 1},
            "sr": "22050",
        }
        self.assertEqual(effective_sample_rate(param, 8_000), 22_050.0)

    def test_linear_centers_empty_crop(self) -> None:
        from orcai_desktop_sidecar.adapters.spectrogram_render_audio import (
            _linear_freq_centers_hz,
        )

        stub = _Librosa()
        stub.freqs = np.array([100.0, 200.0, 300.0])
        with _librosa(stub):
            centers = _linear_freq_centers_hz(
                4,
                48_000.0,
                {"spectrogram": {"freq_range": [0, 50], "nfft": 512}},
            )
        self.assertEqual(centers.shape, (4,))
        self.assertAlmostEqual(float(centers[0]), 0.0)
        self.assertAlmostEqual(float(centers[-1]), 50.0)

    def test_estimate_tf_bounds_edges(self) -> None:
        from orcai_desktop_sidecar.adapters import spectrogram_render_audio as audio

        param = {"spectrogram": {"nfft": 512, "freq_range": [0, 16_000]}}
        self.assertEqual(
            audio.estimate_tf_bounds_hz(
                np.zeros((0, 4)),
                display_kind="linear",
                sample_rate=48_000,
                orcai_parameter=param,
            ),
            (None, None),
        )
        self.assertEqual(
            audio.estimate_tf_bounds_hz(
                _EmptyAxisSum(),
                display_kind="linear",
                sample_rate=48_000,
                orcai_parameter=param,
            ),
            (None, None),
        )
        self.assertEqual(
            audio.estimate_tf_bounds_hz(
                np.zeros((3, 5)),
                display_kind="orcai",
                sample_rate=48_000,
                orcai_parameter=param,
            ),
            (None, None),
        )
        with patch.object(audio, "_linear_freq_centers_hz", return_value=np.array([])):
            self.assertEqual(
                audio.estimate_tf_bounds_hz(
                    np.ones((2, 4)),
                    display_kind="linear",
                    sample_rate=48_000,
                    orcai_parameter=param,
                ),
                (None, None),
            )

        chunk = np.zeros((2, 4), dtype=np.float32)
        chunk[:, 1:3] = 1.0
        with patch.object(audio, "_linear_freq_centers_hz", return_value=np.zeros(4)):
            low, high = audio.estimate_tf_bounds_hz(
                chunk,
                display_kind="linear",
                sample_rate=48_000,
                orcai_parameter=param,
            )
        self.assertAlmostEqual(low, 0.0)
        self.assertGreater(high, 0.0)

        centers = np.array([1_000.0, 900.0, 16_000.0])
        wide = np.zeros((1, 3), dtype=np.float32)
        wide[0, 0] = 1.0
        wide[0, 1] = 1.0
        with patch.object(audio, "_linear_freq_centers_hz", return_value=centers):
            swapped_lo, swapped_hi = audio.estimate_tf_bounds_hz(
                wide,
                display_kind="linear",
                sample_rate=48_000,
                orcai_parameter=param,
                threshold_ratio=2.0,
            )
        self.assertLess(swapped_lo, swapped_hi)
        self.assertAlmostEqual(swapped_lo, 900.0)
        self.assertAlmostEqual(swapped_hi, 1_000.0)

        narrow_centers = np.array([1_000.0, 1_005.0, 1_010.0])
        narrow = np.zeros((1, 3), dtype=np.float32)
        narrow[0, 1] = 1.0
        with patch.object(audio, "_linear_freq_centers_hz", return_value=narrow_centers):
            band_lo, band_hi = audio.estimate_tf_bounds_hz(
                narrow,
                display_kind="linear",
                sample_rate=48_000,
                orcai_parameter=param,
                min_bandwidth_hz=60.0,
            )
        self.assertAlmostEqual(band_lo, 975.0)
        self.assertAlmostEqual(band_hi, 1_035.0)

        broad_centers = np.linspace(0.0, 10_000.0, 11)
        broad = np.zeros((1, 11), dtype=np.float32)
        broad[0, 0] = 1.0
        broad[0, 1] = 1.0
        with patch.object(audio, "_linear_freq_centers_hz", return_value=broad_centers):
            best_lo, best_hi = audio.estimate_tf_bounds_hz(
                broad,
                display_kind="linear",
                sample_rate=48_000,
                orcai_parameter=param,
                threshold_ratio=2.0,
                max_span_fraction=0.09,
                min_bandwidth_hz=10.0,
            )
        self.assertAlmostEqual(best_lo, 0.0)
        self.assertAlmostEqual(best_hi, 1_000.0)

        walked = np.zeros((1, 11), dtype=np.float32)
        walked[0, 5] = 0.95
        walked[0, 6] = 1.0
        walked[0, 7] = 0.9
        with patch.object(
            audio,
            "_linear_freq_centers_hz",
            return_value=np.linspace(0.0, 16_000.0, 11),
        ):
            walk_lo, walk_hi = audio.estimate_tf_bounds_hz(
                walked,
                display_kind="linear",
                sample_rate=48_000,
                orcai_parameter=param,
            )
        self.assertLess(walk_lo, walk_hi)
        self.assertGreater(walk_lo, 0.0)


class SpectrogramTileCoverageTests(unittest.TestCase):
    def test_resize_and_empty_gray(self) -> None:
        from orcai_desktop_sidecar.adapters.spectrogram_tile import (
            _resize_image,
            _to_uint8_gray,
        )

        image = np.arange(4, dtype=np.uint8).reshape(2, 2)
        resized = _resize_image(image, 6, 5)
        self.assertEqual(resized.shape, (5, 6))
        self.assertEqual(resized.dtype, np.uint8)
        empty = _to_uint8_gray(np.zeros((0, 0)))
        self.assertEqual(empty.shape, (1, 1))
        self.assertEqual(int(empty[0, 0]), 0)

    def test_render_tile_linear_gray_and_clamps(self) -> None:
        from orcai_desktop_sidecar.adapters import spectrogram_tile as tile

        seen: dict = {}

        def load_power(*args, **kwargs):
            seen["power"] = kwargs
            seen["path"] = args[0]
            return np.linspace(0.0, 1.0, 64, dtype=np.float32).reshape(8, 8)

        def load_orcai(*_args, **_kwargs):
            return np.zeros((0, 0), dtype=np.float32)

        with (
            patch.object(tile, "get_wav_meta", return_value={"duration_sec": 10.0, "sample_rate": 48_000}),
            patch.object(tile, "_read_orcai_parameter", return_value={}),
            patch.object(tile, "_resolve_parameter_path", return_value=None),
            patch(
                "orcai_desktop_sidecar.adapters.spectrogram._load_power_chunk",
                load_power,
            ),
            patch(
                "orcai_desktop_sidecar.adapters.spectrogram._load_orcai_spectrogram_chunk",
                load_orcai,
            ),
        ):
            gray = tile.render_spectrogram_tile_png(
                "/tmp/a.wav",
                t0=-3.0,
                t1=4.0,
                width=10,
                height=8,
                display_kind="linear",
                colormap="  GRAY ",
            )
            inferno = tile.render_spectrogram_tile_png(
                "/tmp/a.wav",
                t0=9.0,
                t1=9.0,
                width=4_000,
                height=4_000,
                display_kind="orcai",
                colormap="",
            )
            self.assertEqual(seen["power"]["t0"], 0.0)
            self.assertEqual(seen["power"]["t1"], 4.0)
            opened = tile.render_spectrogram_tile_png(
                "/tmp/a.wav",
                display_kind="linear",
                colormap="gray",
                width=64,
                height=32,
            )
            self.assertEqual(seen["power"]["t1"], 10.0)
        self.assertTrue(gray.startswith(b"\x89PNG"))
        self.assertTrue(inferno.startswith(b"\x89PNG"))
        self.assertEqual(_png_image(gray).mode, "L")
        self.assertEqual(_png_image(gray).size, (64, 32))
        self.assertEqual(_png_image(inferno).mode, "RGB")
        self.assertEqual(_png_image(inferno).size, (2048, 2048))
        self.assertEqual(seen["power"]["display_kind"], "linear")
        self.assertTrue(opened.startswith(b"\x89PNG"))


class WaveformCoverageTests(unittest.TestCase):
    def test_waveform_png_clamps_channels_and_empty(self) -> None:
        from orcai_desktop_sidecar.adapters import spectrogram_waveform as waveform

        stub = _Librosa()
        stub.mode = "stereo"
        with (
            patch.object(
                waveform,
                "get_wav_meta",
                return_value={"duration_sec": 3.0, "sample_rate": 8_000},
            ),
            _librosa(stub),
        ):
            silent = waveform.render_waveform_png(
                "/tmp/a.wav",
                t0=-1.0,
                t1=None,
                width=10,
                height=4,
                channel=1,
            )
            active = waveform.render_waveform_png(
                "/tmp/a.wav",
                t0=0.0,
                t1=9.0,
                width=80,
                height=40,
                channel=2,
            )
            stub.mode = "empty"
            empty = waveform.render_waveform_png("/tmp/a.wav", t0=0.0, t1=1.0, width=64, height=16)
            stub.mode = "short"
            short = waveform.render_waveform_png("/tmp/a.wav", width=80, height=20, t1=0.5)

        self.assertEqual(stub.calls[0]["offset"], 0.0)
        self.assertAlmostEqual(stub.calls[0]["duration"], 3.0)
        self.assertAlmostEqual(stub.calls[1]["duration"], 3.0)
        silent_img = _png_image(silent)
        active_img = _png_image(active)
        self.assertEqual(silent_img.size, (64, 16))
        self.assertEqual(active_img.mode, "L")
        self.assertGreater(active_img.convert("L").histogram()[0], silent_img.convert("L").histogram()[0])
        self.assertTrue(empty.startswith(b"\x89PNG"))
        self.assertTrue(short.startswith(b"\x89PNG"))
        self.assertEqual(_png_image(short).size[0], 80)


class TrainingDatasetCoverageTests(unittest.TestCase):
    def test_create_snippet_table_alias_and_missing_output(self) -> None:
        from orcai_desktop_sidecar.adapters.training_dataset import run_create_snippet_table

        seen: dict = {}
        outputs: list[object] = []

        def create_snippet_table(
            recording_table_path,
            recording_data_dir,
            output_dir=None,
            orcai_parameter=None,
            msgr=None,
            verbosity=2,
        ):
            del recording_table_path, recording_data_dir, orcai_parameter, msgr, verbosity
            seen["output_dir"] = output_dir
            outputs.append(output_dir)
            if output_dir:
                dest = Path(output_dir)
                dest.mkdir(parents=True, exist_ok=True)
                (dest / "all_snippets.csv").write_text("a,b\n", encoding="utf-8")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out = root / "snippets"
            with (
                _job_logs(),
                _stub_module("orcai.snippets", create_snippet_table=create_snippet_table),
            ):
                created = run_create_snippet_table(
                    "job-snip",
                    {
                        "recording_table_path": str(root / "table.csv"),
                        "recording_data_dir": str(root / "recordings"),
                        "output_path": str(out),
                        "verbosity": 2,
                    },
                )
                empty = run_create_snippet_table(
                    "job-snip-empty",
                    {
                        "recording_table_path": str(root / "table.csv"),
                        "recording_data_dir": str(root / "recordings"),
                    },
                )
        self.assertEqual(Path(outputs[0]).resolve(), out.resolve())
        self.assertTrue(any(path.endswith("all_snippets.csv") for path in created["created_files"]))
        self.assertIsNone(empty["output_dir"])
        self.assertEqual(empty["created_files"], [])

    def test_create_tvt_snippet_tables_paths_and_cleanup(self) -> None:
        from orcai_desktop_sidecar.adapters import training_dataset as dataset

        seen: dict = {}
        temp_root = Path(tempfile.mkdtemp(prefix="orcai_nbatch_clamp_"))
        temp_param = temp_root / "p.json"
        temp_param.write_text("{}", encoding="utf-8")

        def create_tvt_snippet_tables(output_dir, snippet_table=None, orcai_parameter=None, msgr=None, verbosity=2):
            del snippet_table, orcai_parameter, msgr, verbosity
            dest = Path(output_dir)
            dest.mkdir(parents=True, exist_ok=True)
            (dest / "train.csv.gz").write_bytes(b"gz")

        def clamp(value, snippet_path, msgr=None, strict=False):
            del value, msgr, strict
            seen["snippet"] = snippet_path
            return str(temp_param)

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            explicit = root / "all_snippets.csv.gz"
            explicit.write_bytes(b"gz")
            out = root / "tvt"
            with (
                _job_logs(),
                _stub_module("orcai.snippets", create_tvt_snippet_tables=create_tvt_snippet_tables),
                patch.object(dataset, "_clamp_n_batches_to_snippets", clamp),
            ):
                result = dataset.run_create_tvt_snippet_tables(
                    "job-tvt",
                    {
                        "output_dir": str(out),
                        "snippet_table": str(explicit),
                        "orcai_parameter": {"model": {}},
                        "verbosity": 2,
                    },
                )
        self.assertEqual(Path(seen["snippet"]).resolve(), explicit.resolve())
        self.assertFalse(temp_root.exists())
        self.assertTrue(any(path.endswith("train.csv.gz") for path in result["created_files"]))

        def clamp_discovered(value, snippet_path, msgr=None, strict=False):
            del value, msgr, strict
            seen["discovered"] = snippet_path
            return {"model": {}}

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out = root / "tvt2"
            out.mkdir()
            discovered = out / "all_snippets.csv.gz"
            discovered.write_bytes(b"gz")
            with (
                _job_logs(),
                _stub_module("orcai.snippets", create_tvt_snippet_tables=create_tvt_snippet_tables),
                patch.object(dataset, "_clamp_n_batches_to_snippets", clamp_discovered),
            ):
                dataset.run_create_tvt_snippet_tables(
                    "job-tvt-2",
                    {"output_dir": str(out), "orcai_parameter": {"model": {"batch_size": 1}}},
                )
        self.assertEqual(Path(seen["discovered"]).resolve(), discovered.resolve())

    def test_drop_stale_shards_and_create_tvt_data(self) -> None:
        from orcai_desktop_sidecar.adapters.training_dataset import (
            _drop_stale_dataset_shards,
            run_create_tvt_data,
        )

        missing = Path(tempfile.mkdtemp()) / "absent"
        _drop_stale_dataset_shards(missing)
        self.assertFalse(missing.exists())

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "notes.txt").write_text("x", encoding="utf-8")
            (root / "skip.csv.gz").write_bytes(b"1")
            shard_dir = root / "train_dataset"
            shard_dir.mkdir()
            shard = shard_dir / "data_0.tfrecord"
            shard.write_bytes(b"old")
            (root / "train.csv.gz").write_bytes(b"2")
            _drop_stale_dataset_shards(root)
            self.assertFalse(shard.exists())
            self.assertTrue(shard_dir.is_dir())

        module_types = ["train", "val", "test"]

        def create_tvt_data(tvt_dir, overwrite=False, orcai_parameter=None, msgr=None, verbosity=2, compression_type=None):
            del overwrite, orcai_parameter, msgr, verbosity, compression_type
            module_types.append("test_unfiltered")
            dest = Path(tvt_dir)
            (dest / "made.txt").write_text("ok", encoding="utf-8")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            stale = root / "train_dataset" / "data_1.tfrecord"
            stale.parent.mkdir()
            stale.write_bytes(b"stale")
            (root / "train.csv.gz").write_bytes(b"2")
            with (
                _job_logs(),
                _stub_module(
                    "orcai.snippets",
                    DATA_TYPES=module_types,
                    create_tvt_data=create_tvt_data,
                ),
            ):
                result = run_create_tvt_data(
                    "job-data",
                    {"tvt_dir": str(root), "overwrite": True, "verbosity": 2},
                )
                self.assertEqual(module_types, ["train", "val", "test"])
                self.assertFalse(stale.exists())
                self.assertTrue(any(path.endswith("made.txt") for path in result["created_files"]))

                def boom(tvt_dir, **_kwargs):
                    del tvt_dir
                    module_types.append("extra")
                    raise RuntimeError("tvt failed")

                sys.modules["orcai.snippets"].create_tvt_data = boom
                with self.assertRaisesRegex(RuntimeError, "tvt failed"):
                    run_create_tvt_data("job-data-fail", {"tvt_dir": str(root)})
                self.assertEqual(module_types, ["train", "val", "test"])

    def test_hpsearch_coerces_paths_and_clears_previous_output(self) -> None:
        from orcai_desktop_sidecar.adapters.training_dataset import run_hpsearch

        seen: dict = {}

        def hyperparameter_search(
            data_dir,
            output_dir,
            hps_parameter=None,
            orcai_parameter=None,
            msgr=None,
            verbosity=2,
            compression_type=None,
            parallel=False,
        ):
            del orcai_parameter, msgr, verbosity, compression_type, parallel
            seen["data_dir"] = data_dir
            seen["output_dir"] = output_dir
            seen["hps"] = hps_parameter
            (Path(output_dir) / "done.txt").write_text("ok", encoding="utf-8")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data = root / "tvt"
            out = root / "hp"
            data.mkdir()
            out.mkdir()
            logs = out / "hps_logs"
            logs.mkdir()
            (logs / "trial.txt").write_text("old", encoding="utf-8")
            best = out / "best_hyperparameters.json"
            best.write_text("{}", encoding="utf-8")
            hps = root / "hps_parameter.json"
            hps.write_text("{}", encoding="utf-8")
            with (
                _job_logs(),
                _stub_module("orcai.hpsearch", hyperparameter_search=hyperparameter_search),
            ):
                result = run_hpsearch(
                    "job-hps",
                    {
                        "data_dir": str(data),
                        "output_dir": str(out),
                        "hps_parameter": str(hps),
                        "overwrite": True,
                        "verbosity": 0,
                    },
                )
        self.assertIsInstance(seen["data_dir"], Path)
        self.assertIsInstance(seen["hps"], Path)
        self.assertEqual(seen["hps"].resolve(), hps.resolve())
        self.assertFalse(logs.exists())
        self.assertFalse(best.exists())
        self.assertTrue(any(path.endswith("done.txt") for path in result["created_files"]))


class TrainingFitCoverageTests(unittest.TestCase):
    def test_calls_of_and_class_layout(self) -> None:
        from orcai_desktop_sidecar.adapters.training_fit import (
            _calls_of,
            _check_test_class_layout,
        )

        self.assertEqual(_calls_of(None), [])
        self.assertEqual(_calls_of({"calls": "WHISTLE"}), [])
        self.assertEqual(_calls_of({"calls": ["wh", " ", "br"]}), ["WH", "BR"])

        class Recorder:
            def __init__(self) -> None:
                self.warnings: list[str] = []

            def warning(self, message: str) -> None:
                self.warnings.append(message)

        recorder = Recorder()
        _check_test_class_layout({}, recorder)
        self.assertEqual(recorder.warnings, [])

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            model = root / "model"
            model.mkdir()
            (model / "orcai_parameter.json").write_text(
                json.dumps({"calls": ["WH", "BR"]}),
                encoding="utf-8",
            )
            data = root / "data"
            shapes = data / "test_dataset"
            shapes.mkdir(parents=True)
            (shapes / "dataset_shapes.json").write_text(
                json.dumps({"labels": [8, 3]}),
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "3 classes"):
                _check_test_class_layout(
                    {"model_dir": str(model), "data_dir": str(data)},
                    recorder,
                )

            (shapes / "dataset_shapes.json").write_text(
                json.dumps({"labels": [8, 2]}),
                encoding="utf-8",
            )
            project = root / "project.json"
            project.write_text(json.dumps({"calls": ["br", "wh"]}), encoding="utf-8")
            _check_test_class_layout(
                {
                    "model_dir": str(model),
                    "data_dir": str(data),
                    "orcai_parameter": str(project),
                },
                recorder,
            )
        self.assertTrue(any("Class order differs" in item for item in recorder.warnings))
        self.assertIn("BR", recorder.warnings[0])

    def _train_params(self, root: Path, **extra: object) -> dict:
        data = root / "data"
        out = root / "out"
        data.mkdir()
        out.mkdir()
        params = {
            "data_dir": str(data),
            "output_dir": str(out),
            "project_dir": str(root),
            "verbosity": 2,
        }
        params.update(extra)
        return params

    def test_run_train_hps_hint_glob_and_oserror(self) -> None:
        from orcai_desktop_sidecar.adapters import training_fit as fit

        seen: dict = {}

        def train(data_dir, output_dir, orcai_parameter=None, msgr=None, verbosity=2):
            del data_dir, orcai_parameter, msgr, verbosity
            marker = Path(output_dir) / "weights.txt"
            marker.write_text("ok", encoding="utf-8")

        def apply(value, project_dir=None, hps_parameter_path=None, msgr=None):
            del project_dir, msgr
            seen["hps"] = hps_parameter_path
            return value

        def clamp(value, snippet_path, msgr=None, strict=False):
            del msgr, strict
            seen["snippet"] = snippet_path
            return value

        def hook(**kwargs):
            seen["hook"] = kwargs
            return lambda: None

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            hinted = root / "hint_hps_parameter.json"
            hinted.write_text("{}", encoding="utf-8")
            data = root / "data"
            snippets = data / "all_snippets.csv"
            params = self._train_params(
                root,
                apply_best_hyperparameters=True,
                orcai_parameter={"name": "net", "model": {"epochs": 2}},
                hps_parameter=str(hinted),
            )
            snippets.parent.mkdir(parents=True, exist_ok=True)
            snippets.write_text("data_type\ntrain\n", encoding="utf-8")
            with (
                _job_logs(),
                _stub_module("orcai.train", train=train),
                patch.object(fit, "_apply_best_hyperparameters_before_train", apply),
                patch.object(fit, "_clamp_n_batches_to_snippets", clamp),
                patch.object(fit, "_reject_orcai_parameter", lambda *_a, **_k: None),
                patch("orcai_desktop_sidecar.train_live.install_train_fit_hook", hook),
            ):
                result = fit.run_train("job-train", params)
            self.assertEqual(Path(seen["hps"]).resolve(), hinted.resolve())
            self.assertEqual(Path(seen["snippet"]).resolve(), snippets.resolve())
            self.assertTrue(any(path.endswith("weights.txt") for path in result["created_files"]))

            found = root / "auto_hps_parameter.json"
            found.write_text("{}", encoding="utf-8")
            params.pop("hps_parameter")
            with (
                _job_logs(),
                _stub_module("orcai.train", train=train),
                patch.object(fit, "_apply_best_hyperparameters_before_train", apply),
                patch.object(fit, "_clamp_n_batches_to_snippets", clamp),
                patch.object(fit, "_reject_orcai_parameter", lambda *_a, **_k: None),
                patch("orcai_desktop_sidecar.train_live.install_train_fit_hook", hook),
            ):
                fit.run_train("job-glob", params)
            self.assertEqual(Path(seen["hps"]).name, "auto_hps_parameter.json")

            real_glob = Path.glob

            def glob(self, pattern):
                if pattern == "*_hps_parameter.json":
                    raise OSError("unreadable")
                return real_glob(self, pattern)

            with (
                _job_logs(),
                _stub_module("orcai.train", train=train),
                patch.object(fit, "_apply_best_hyperparameters_before_train", apply),
                patch.object(fit, "_clamp_n_batches_to_snippets", clamp),
                patch.object(fit, "_reject_orcai_parameter", lambda *_a, **_k: None),
                patch("orcai_desktop_sidecar.train_live.install_train_fit_hook", hook),
                patch.object(Path, "glob", glob),
            ):
                fit.run_train("job-glob-err", params)
        self.assertIsNone(seen["hps"])

    def test_run_train_reads_parameter_or_keeps_empty(self) -> None:
        from orcai_desktop_sidecar.adapters import training_fit as fit

        seen: dict = {}

        def train(data_dir, output_dir, orcai_parameter=None, msgr=None, verbosity=2):
            del data_dir, orcai_parameter, msgr, verbosity
            (Path(output_dir) / "weights.txt").write_text("ok", encoding="utf-8")

        def hook(**kwargs):
            seen["hook"] = kwargs
            return lambda: None

        def read_json(_path):
            if seen.get("explode"):
                raise OSError("bad json")
            return {
                "name": "net",
                "model": {
                    "epochs": 4,
                    "n_batch_train": 2,
                    "monitor": "val_loss",
                    "EarlyStopping_patience": 3,
                },
            }

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            param = root / "orcai_parameter.json"
            param.write_text("{}", encoding="utf-8")
            params = self._train_params(root, orcai_parameter=str(param))
            with (
                _job_logs(),
                _stub_module("orcai.train", train=train),
                _stub_module("orcai.io", read_json=read_json, write_json=lambda *_a, **_k: None),
                patch.object(fit, "_clamp_n_batches_to_snippets", lambda value, *_a, **_k: value),
                patch.object(fit, "_reject_orcai_parameter", lambda *_a, **_k: None),
                patch("orcai_desktop_sidecar.train_live.install_train_fit_hook", hook),
            ):
                loaded = fit.run_train("job-param", params)
                self.assertTrue(str(loaded["model_dir"]).endswith("net"))
                self.assertEqual(seen["hook"]["epochs"], 4)
                self.assertEqual(seen["hook"]["batches_per_epoch"], 2)
                self.assertEqual(seen["hook"]["monitor_metric"], "val_loss")
                self.assertEqual(seen["hook"]["early_stopping_patience"], 3)

                seen["explode"] = True
                failed = fit.run_train("job-param-bad", params)
        self.assertTrue(str(failed["model_dir"]).endswith("model"))
        self.assertEqual(seen["hook"]["epochs"], 30)
        self.assertIsNone(seen["hook"]["batches_per_epoch"])
        self.assertEqual(seen["hook"]["monitor_metric"], "val_MBA")

    def test_run_test_collects_explicit_output_file(self) -> None:
        from orcai_desktop_sidecar.adapters.training_fit import run_test

        seen: dict = {}

        def test_model(
            model_dir,
            data_dir,
            output_dir=None,
            test_unfiltered=True,
            msgr=None,
            verbosity=2,
        ):
            del model_dir, data_dir, msgr, verbosity
            seen["output_dir"] = output_dir
            seen["test_unfiltered"] = test_unfiltered

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            model = root / "model"
            model.mkdir()
            (model / "orcai_parameter.json").write_text(
                json.dumps({"calls": ["WH", "BR"]}),
                encoding="utf-8",
            )
            data = root / "data"
            shapes = data / "test_dataset"
            shapes.mkdir(parents=True)
            (shapes / "dataset_shapes.json").write_text(
                json.dumps({"labels": [4, 2]}),
                encoding="utf-8",
            )
            report = root / "report.txt"
            report.write_text("metrics", encoding="utf-8")
            with (
                _job_logs(),
                _stub_module("orcai.test_models", test_model=test_model),
            ):
                result = run_test(
                    "job-test",
                    {
                        "model_dir": str(model),
                        "data_dir": str(data),
                        "output_dir": str(report),
                        "verbosity": 2,
                    },
                )
        self.assertFalse(seen["test_unfiltered"])
        self.assertEqual(Path(seen["output_dir"]).resolve(), report.resolve())
        self.assertIn(str(report.resolve()), result["created_files"])
        self.assertEqual(result["output_dir"], str(report.resolve()))


if __name__ == "__main__":
    unittest.main()
