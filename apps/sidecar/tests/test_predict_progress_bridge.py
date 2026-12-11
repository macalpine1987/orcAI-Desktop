"""CSV predict tqdm bridge: file stems and per-file progress."""

from __future__ import annotations

import unittest
from unittest.mock import MagicMock, patch

from orcai_desktop_sidecar.adapters.predict_progress import (
    _PredictFileTqdm,
    _restore_predict_tqdm,
    _stem_from_tqdm_desc,
    _with_predict_file_tqdm,
)


class StemFromTqdmTests(unittest.TestCase):
    def test_blank_and_starting_are_ignored(self) -> None:
        self.assertIsNone(_stem_from_tqdm_desc(None))
        self.assertIsNone(_stem_from_tqdm_desc(""))
        self.assertIsNone(_stem_from_tqdm_desc("   "))
        self.assertIsNone(_stem_from_tqdm_desc("Starting ..."))
        self.assertIsNone(_stem_from_tqdm_desc("-already-a-suffix"))

    def test_stem_stops_at_separator(self) -> None:
        self.assertEqual(_stem_from_tqdm_desc("clip.wav"), "clip.wav")
        self.assertEqual(_stem_from_tqdm_desc("clip.wav - 1/3"), "clip.wav")
        self.assertEqual(_stem_from_tqdm_desc("clip.wav: channel"), "clip.wav")


class PredictFileTqdmTests(unittest.TestCase):
    def test_description_and_update_report_progress(self) -> None:
        msgr = MagicMock()
        with patch("orcai_desktop_sidecar.jobs.set_progress") as set_progress:
            bar = _PredictFileTqdm(total=4, job_id="job-1", msgr=msgr)
            bar.set_description("Starting ...")
            msgr.print.assert_not_called()
            bar.set_description("a.wav - reading")
            msgr.print.assert_called_once()
            self.assertIn("[predict-file] 1/4 a.wav", msgr.print.call_args.args[0])
            bar.set_description("a.wav - still")
            self.assertEqual(msgr.print.call_count, 1)
            set_progress.assert_called_with("job-1", 0.5 / 4)

            bar.update(2)
            set_progress.assert_called_with("job-1", 2 / 4)
            bar.close()

    def test_update_without_total_skips_progress(self) -> None:
        msgr = MagicMock()
        with patch("orcai_desktop_sidecar.jobs.set_progress") as set_progress:
            bar = _PredictFileTqdm(job_id="job-2", msgr=msgr)
            bar.update(1)
            set_progress.assert_not_called()
            bar.close()

    def test_factory_patches_and_restores_orcai_tqdm(self) -> None:
        import orcai.predict as predict_mod

        original = predict_mod.tqdm
        saved = _with_predict_file_tqdm("job-3", MagicMock())
        try:
            self.assertIs(saved, original)
            self.assertIsNot(predict_mod.tqdm, original)
            with patch("orcai_desktop_sidecar.jobs.set_progress"):
                bar = predict_mod.tqdm(total=1)
            self.assertEqual(bar._job_id, "job-3")
            bar.close()
        finally:
            _restore_predict_tqdm(saved)
        self.assertIs(predict_mod.tqdm, original)
