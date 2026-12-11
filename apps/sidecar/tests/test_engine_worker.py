"""TensorFlow probe and engine-session child process, without a real GPU."""

from __future__ import annotations

import sys
import unittest
from importlib.metadata import PackageNotFoundError
from unittest.mock import MagicMock, patch

from orcai_desktop_sidecar import engine_worker as ew


class _Dev:
    def __init__(self, name: str) -> None:
        self.name = name


class EngineWorkerProbeTests(unittest.TestCase):
    def test_accelerator_hint_follows_platform(self) -> None:
        with patch.object(sys, "platform", "darwin"):
            self.assertEqual(ew._platform_accelerator_hint(), "Metal (Apple GPU)")
        with patch.object(sys, "platform", "linux"):
            self.assertEqual(ew._platform_accelerator_hint(), "CUDA")
        with patch.object(sys, "platform", "win32"):
            self.assertEqual(ew._platform_accelerator_hint(), "GPU")

    def test_probe_names_metal_then_cuda(self) -> None:
        tf = MagicMock()
        tf.config.list_physical_devices.return_value = [_Dev("GPU metal:0")]
        with patch.dict(sys.modules, {"tensorflow": tf}):
            names, backend = ew._probe_tensorflow_devices()
        self.assertEqual(names, ["GPU metal:0"])
        self.assertEqual(backend, "metal")

        tf.config.list_physical_devices.return_value = [_Dev("GPU:0")]
        with (
            patch.object(sys, "platform", "linux"),
            patch.dict(sys.modules, {"tensorflow": tf}),
        ):
            names, backend = ew._probe_tensorflow_devices()
        self.assertEqual(backend, "cuda")

    def test_metal_plugin_skipped_off_mac(self) -> None:
        with patch.object(sys, "platform", "linux"):
            self.assertFalse(ew._metal_plugin_installed())

    def test_metal_plugin_from_package_version(self) -> None:
        with (
            patch.object(sys, "platform", "darwin"),
            patch("importlib.metadata.version", return_value="1.2.0"),
        ):
            self.assertTrue(ew._metal_plugin_installed())

    def test_metal_plugin_from_dylib_then_oserror(self) -> None:
        with (
            patch.object(sys, "platform", "darwin"),
            patch("importlib.metadata.version", side_effect=PackageNotFoundError("x")),
            patch("site.getsitepackages", return_value=["/no/such/site"]),
        ):
            self.assertFalse(ew._metal_plugin_installed())

        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as tmp:
            dylib = Path(tmp) / "tensorflow-plugins" / "libmetal_plugin.dylib"
            dylib.parent.mkdir()
            dylib.write_bytes(b"plugin")
            with (
                patch.object(sys, "platform", "darwin"),
                patch("importlib.metadata.version", side_effect=PackageNotFoundError("x")),
                patch("site.getsitepackages", return_value=[tmp]),
            ):
                self.assertTrue(ew._metal_plugin_installed())

        with (
            patch.object(sys, "platform", "darwin"),
            patch("importlib.metadata.version", side_effect=PackageNotFoundError("x")),
            patch("site.getsitepackages", side_effect=OSError("site")),
        ):
            self.assertFalse(ew._metal_plugin_installed())

    def test_probe_puts_ok_payload(self) -> None:
        queue = MagicMock()
        tf = MagicMock()
        tf.__version__ = "2.16.0"
        tf.config.list_physical_devices.return_value = []
        with (
            patch.object(ew, "_apply_compute_device", return_value="cpu"),
            patch.object(ew, "_metal_plugin_installed", return_value=False),
            patch.dict(sys.modules, {"tensorflow": tf}),
        ):
            ew.run_tensorflow_probe(queue)
        payload = queue.put.call_args.args[0]
        self.assertTrue(payload["ok"])
        self.assertEqual(payload["tensorflow_version"], "2.16.0")
        self.assertFalse(payload["gpu_available"])

    def test_probe_puts_error_payload(self) -> None:
        queue = MagicMock()
        with patch.object(ew, "_apply_compute_device", side_effect=RuntimeError("tf down")):
            ew.run_tensorflow_probe(queue)
        payload = queue.put.call_args.args[0]
        self.assertFalse(payload["ok"])
        self.assertIn("tf down", payload["error"])
        self.assertEqual(payload["gpu_devices"], [])


class EngineSessionTests(unittest.TestCase):
    def test_session_reports_ready_on_cpu(self) -> None:
        conn = MagicMock()
        tf = MagicMock()
        tf.config.list_physical_devices.return_value = []
        with (
            patch.object(ew, "_apply_compute_device", return_value="cpu"),
            patch.object(ew, "_configure_tensorflow", return_value=["cpu:0"]),
            patch.object(ew, "_probe_tensorflow_devices", return_value=([], None)),
            patch.dict(sys.modules, {"tensorflow": tf, "orcai": MagicMock()}),
        ):
            ew.run_engine_session("cpu", conn)
        sent = conn.send.call_args.args[0]
        self.assertEqual(sent["status"], "ready")
        self.assertEqual(sent["device"], "cpu")
        self.assertIsNone(sent["gpu_backend"])
        conn.recv.assert_called_once()
        conn.close.assert_called_once()

    def test_session_refuses_gpu_without_devices(self) -> None:
        conn = MagicMock()
        tf = MagicMock()
        with (
            patch.object(sys, "platform", "darwin"),
            patch.object(ew, "_apply_compute_device", return_value="gpu"),
            patch.object(ew, "_configure_tensorflow", return_value=[]),
            patch.object(ew, "_probe_tensorflow_devices", return_value=([], None)),
            patch.dict(sys.modules, {"tensorflow": tf, "orcai": MagicMock()}),
        ):
            ew.run_engine_session("gpu", conn)
        sent = conn.send.call_args.args[0]
        self.assertEqual(sent["status"], "error")
        self.assertIn("Metal plugin", sent["error"])

        conn.send.reset_mock()
        with (
            patch.object(sys, "platform", "linux"),
            patch.object(ew, "_apply_compute_device", return_value="gpu"),
            patch.object(ew, "_configure_tensorflow", return_value=[]),
            patch.object(ew, "_probe_tensorflow_devices", return_value=([], None)),
            patch.dict(sys.modules, {"tensorflow": tf, "orcai": MagicMock()}),
        ):
            ew.run_engine_session("gpu", conn)
        sent = conn.send.call_args.args[0]
        self.assertIn("CUDA", sent["error"])

    def test_session_survives_broken_pipe_and_close(self) -> None:
        conn = MagicMock()
        conn.send.side_effect = OSError("pipe")
        with patch.object(ew, "_apply_compute_device", side_effect=RuntimeError("boom")):
            ew.run_engine_session("cpu", conn)
        conn.close.assert_called_once()

        conn.close.side_effect = OSError("closed")
        ew.run_engine_session("cpu", conn)
        self.assertGreaterEqual(conn.close.call_count, 2)
