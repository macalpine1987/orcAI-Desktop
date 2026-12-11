"""Names written to the recording-table job log."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from orcai_desktop_sidecar.recording_table_log import (
    recording_table_change_lines,
    rows_from_csv,
)


class TestRecordingTableChangeLines(unittest.TestCase):
    def test_added_and_removed_names(self) -> None:
        lines = recording_table_change_lines(
            [
                {"recording": "old", "annotation": "old.txt"},
                {"recording": "keep", "annotation": "keep.txt"},
            ],
            [
                {"recording": "keep", "annotation": "keep.txt"},
                {"recording": "new", "annotation": ""},
            ],
        )
        self.assertIn("Recording table: 2 row(s)", lines)
        self.assertIn("CSV − old", lines)
        self.assertIn("CSV ← keep", lines)
        self.assertIn("CSV ← new", lines)

    def test_annotation_linked(self) -> None:
        lines = recording_table_change_lines(
            [{"recording": "clip", "annotation": ""}],
            [{"recording": "clip", "annotation": "clip.txt"}],
        )
        self.assertIn("CSV annotation ← clip (clip.txt)", lines)
        self.assertIn("CSV ← clip", lines)

    def test_annotation_cleared(self) -> None:
        lines = recording_table_change_lines(
            [{"recording": "clip", "annotation": "clip.txt"}],
            [{"recording": "clip", "annotation": ""}],
        )
        self.assertIn("CSV annotation cleared clip (clip.txt)", lines)
        self.assertIn("CSV ← clip", lines)

    def test_reads_index_column_from_csv(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "recording_table.csv"
            path.write_text(
                ",rel_annotation_path\n"
                "alpha,alpha.txt\n"
                "beta,\n",
                encoding="utf-8",
            )
            rows = rows_from_csv(path)
        self.assertEqual(
            rows,
            [
                {"recording": "alpha", "annotation": "alpha.txt"},
                {"recording": "beta", "annotation": ""},
            ],
        )


if __name__ == "__main__":
    unittest.main()
