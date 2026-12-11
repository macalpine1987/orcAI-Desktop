"""Background import-annotations job adapter."""

from __future__ import annotations

import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from orcai_desktop_sidecar.adapters.annotations_import import run_import_annotations


def _patch_run_globals(**replacements: object):
    return patch.dict(run_import_annotations.__globals__, replacements, clear=False)


class TestImportAnnotationsJob(unittest.TestCase):
    def test_partial_failure_returns_failed_rows(self) -> None:
        def mock_import(_pid: str, paths: list[str]):
            p = Path(paths[0])
            if p.name == "b.txt":
                return {
                    "imported": [],
                    "failed": [{"path": str(p), "error": "duplicate"}],
                    "imported_count": 0,
                    "paired_count": 0,
                    "unpaired_imported_count": 0,
                    "unpaired_count": 0,
                    "unpaired": [],
                    "annotations_dir": "/proj/annotations",
                    "added_calls": [],
                }
            return {
                "imported": [
                    {
                        "source": str(p),
                        "dest": f"/proj/annotations/{p.name}",
                        "name": p.name,
                        "paired": "1",
                    }
                ],
                "failed": [],
                "imported_count": 1,
                "paired_count": 1,
                "unpaired_imported_count": 0,
                "unpaired_count": 0,
                "unpaired": [],
                "annotations_dir": "/proj/annotations",
                "added_calls": ["CALL"],
            }

        with _patch_run_globals(import_annotations=mock_import):
            result = run_import_annotations(
                "job-ann",
                {"project_id": "p1", "paths": ["/a.txt", "/b.txt"]},
            )
        self.assertEqual(result["imported_count"], 1)
        self.assertEqual(len(result["failed"]), 1)
        self.assertEqual(result["failed"][0]["error"], "duplicate")
        self.assertEqual(result["added_calls"], ["CALL"])

    def test_all_failed_raises(self) -> None:
        def mock_import(_pid: str, paths: list[str]):
            p = Path(paths[0])
            return {
                "imported": [],
                "failed": [{"path": str(p), "error": "duplicate"}],
                "imported_count": 0,
                "paired_count": 0,
                "unpaired_imported_count": 0,
                "unpaired_count": 0,
                "unpaired": [],
                "annotations_dir": "/proj/annotations",
                "added_calls": [],
            }

        with _patch_run_globals(import_annotations=mock_import):
            with self.assertRaises(ValueError) as ctx:
                run_import_annotations(
                    "job-ann",
                    {"project_id": "p1", "paths": ["/x.txt"]},
                )
        self.assertIn("All 1 file(s) failed", str(ctx.exception))

    def test_logs_progress_per_file(self) -> None:
        lines: list[str] = []

        def mock_import(_pid: str, paths: list[str]):
            p = Path(paths[0])
            return {
                "imported": [
                    {
                        "source": str(p),
                        "dest": f"/proj/annotations/{p.name}",
                        "name": p.name,
                        "paired": "0",
                    }
                ],
                "failed": [],
                "imported_count": 1,
                "paired_count": 0,
                "unpaired_imported_count": 1,
                "unpaired_count": 1,
                "unpaired": [],
                "annotations_dir": "/proj/annotations",
                "added_calls": [],
            }

        progress = MagicMock()
        with _patch_run_globals(
            import_annotations=mock_import,
            set_progress=progress,
        ):
            result = run_import_annotations(
                "job-ann",
                {"project_id": "p1", "paths": ["/z.txt", "/a.txt"]},
                log=lines.append,
            )
        self.assertEqual(result["count"], 2)
        self.assertTrue(any("[1/2] a.txt" in line for line in lines))
        self.assertTrue(any("[2/2] z.txt" in line for line in lines))
        self.assertEqual(progress.call_args_list[-1].args[1], 1.0)


if __name__ == "__main__":
    unittest.main()
