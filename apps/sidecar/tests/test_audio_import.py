"""WAV import and audio path helpers."""

from __future__ import annotations

import struct
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import MagicMock, patch

from orcai_desktop_sidecar.adapters.audio_import import run_import_audio
from orcai_desktop_sidecar.wav_io import audio_import_kind


def _write_pcm16_wav(path: Path, *, frames: int = 800, sample_rate: int = 48_000) -> None:
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(struct.pack("<" + "h" * frames, *([0] * frames)))


def _patch_run_import_globals(**replacements: object):
    """Patch names in the module dict bound to ``run_import_audio``.

    Discover can bind an older ``audio_import`` module object than
    ``sys.modules[...]``; patching by dotted path then misses the live globals.
    """
    return patch.dict(run_import_audio.__globals__, replacements, clear=False)


class TestAudioImportKind(unittest.TestCase):
    def test_detects_wav_only(self) -> None:
        self.assertEqual(audio_import_kind("/a.wav"), "wav")
        self.assertEqual(audio_import_kind("/a.WAV"), "wav")
        self.assertIsNone(audio_import_kind("/a.flac"))
        self.assertIsNone(audio_import_kind("/a.mp3"))


class TestImportAudioDuplicates(unittest.TestCase):
    def test_duplicate_basename_is_rejected(self) -> None:
        from orcai_desktop_sidecar.project_recordings_io import (
            DUPLICATE_IMPORT_ERROR,
            import_audio_path,
        )

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            project_dir = root / "proj"
            rec = project_dir / "recordings"
            rec.mkdir(parents=True)
            existing = rec / "clip.wav"
            _write_pcm16_wav(existing)
            src = root / "other" / "clip.wav"
            src.parent.mkdir()
            _write_pcm16_wav(src)

            with patch(
                "orcai_desktop_sidecar.project_recordings_io.db_session",
            ) as db_session, patch(
                "orcai_desktop_sidecar.project_recordings_io.get_project_row",
                return_value={"id": "p1", "path": str(project_dir)},
            ):
                db_session.return_value.__enter__.return_value = object()
                db_session.return_value.__exit__.return_value = None
                with self.assertRaises(ValueError) as ctx:
                    import_audio_path("p1", src)
            self.assertEqual(str(ctx.exception), DUPLICATE_IMPORT_ERROR)
            self.assertFalse((rec / "clip_1.wav").exists())

    def test_duplicate_in_subfolder_is_rejected(self) -> None:
        from orcai_desktop_sidecar.project_recordings_io import (
            DUPLICATE_IMPORT_ERROR,
            import_audio_path,
        )

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            project_dir = root / "proj"
            nested = project_dir / "recordings" / "day1"
            nested.mkdir(parents=True)
            _write_pcm16_wav(nested / "clip.wav")
            src = root / "clip.wav"
            _write_pcm16_wav(src)

            with patch(
                "orcai_desktop_sidecar.project_recordings_io.db_session",
            ) as db_session, patch(
                "orcai_desktop_sidecar.project_recordings_io.get_project_row",
                return_value={"id": "p1", "path": str(project_dir)},
            ):
                db_session.return_value.__enter__.return_value = object()
                db_session.return_value.__exit__.return_value = None
                with self.assertRaises(ValueError) as ctx:
                    import_audio_path("p1", src)
            self.assertEqual(str(ctx.exception), DUPLICATE_IMPORT_ERROR)
            self.assertFalse((project_dir / "recordings" / "clip.wav").exists())


class TestImportAudioJob(unittest.TestCase):
    def test_partial_failure_returns_failed_rows(self) -> None:
        def mock_import(_pid: str, src, **kwargs):
            p = Path(str(src))
            if p.name == "b.wav":
                raise ValueError("bad file")
            return {
                "source": str(p),
                "dest": f"/proj/recordings/{p.stem}.wav",
                "name": f"{p.stem}.wav",
                "kind": "wav",
            }

        with _patch_run_import_globals(import_audio_path=mock_import):
            result = run_import_audio(
                "job-test",
                {
                    "project_id": "p1",
                    "paths": ["/a.wav", "/b.wav"],
                },
            )
        self.assertEqual(result["count"], 1)
        self.assertEqual(len(result["imported"]), 1)
        self.assertEqual(len(result["failed"]), 1)
        self.assertIn("bad file", result["failed"][0]["error"])

    def test_logs_progress_per_file(self) -> None:
        lines: list[str] = []

        def mock_import(_pid: str, src, **kwargs):
            p = Path(str(src))
            return {
                "source": str(p),
                "dest": f"/proj/recordings/{p.name}",
                "name": p.name,
                "kind": "wav",
            }

        progress = MagicMock()
        with _patch_run_import_globals(
            import_audio_path=mock_import,
            set_progress=progress,
        ):
            result = run_import_audio(
                "job-test",
                {
                    "project_id": "p1",
                    "paths": ["/z.wav", "/a.wav"],
                },
                log=lines.append,
            )
        self.assertEqual(result["count"], 2)
        self.assertTrue(any("[1/2] a.wav" in line for line in lines))
        self.assertTrue(any("[2/2] z.wav" in line for line in lines))
        self.assertTrue(progress.called)
        self.assertEqual(progress.call_args_list[-1].args[1], 1.0)

    def test_all_failed_resets_progress_and_names_each_file(self) -> None:
        def mock_import(_pid: str, src, **kwargs):
            name = Path(str(src)).name
            raise ValueError("duplicate" if name.startswith("a") else "bad file")

        progress = MagicMock()
        with _patch_run_import_globals(
            import_audio_path=mock_import,
            set_progress=progress,
        ):
            with self.assertRaises(ValueError) as ctx:
                run_import_audio(
                    "job-test",
                    {
                        "project_id": "p1",
                        "paths": ["/a.wav", "/b.wav"],
                    },
                )
        message = str(ctx.exception)
        self.assertIn("First error: duplicate", message)
        self.assertIn("a.wav: duplicate", message)
        self.assertIn("b.wav: bad file", message)
        self.assertEqual(progress.call_args_list[-1].args[1], 0.0)


if __name__ == "__main__":
    unittest.main()
