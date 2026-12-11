"""fs_read_text size caps (audit MEM-01)."""

from __future__ import annotations

import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException

from orcai_desktop_sidecar.routes import fs as fs_routes


class FsTextLimitTests(unittest.TestCase):
    def test_fs_read_text_rejects_oversized_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            big = Path(tmp) / "huge.txt"
            big.write_bytes(b"x" * (fs_routes._FS_TEXT_MAX_BYTES + 1))
            with patch(
                "orcai_desktop_sidecar.paths.resolve_user_path",
                side_effect=lambda path: Path(path),
            ):
                with self.assertRaises(HTTPException) as caught:
                    asyncio.run(fs_routes.fs_read_text(str(big)))
            self.assertEqual(caught.exception.status_code, 413)

    def test_fs_read_text_allows_small_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            small = Path(tmp) / "ok.txt"
            small.write_text("hello", encoding="utf-8")
            with patch(
                "orcai_desktop_sidecar.paths.resolve_user_path",
                side_effect=lambda path: Path(path),
            ):
                out = asyncio.run(fs_routes.fs_read_text(str(small)))
            self.assertEqual(out["content"], "hello")


if __name__ == "__main__":
    unittest.main()
