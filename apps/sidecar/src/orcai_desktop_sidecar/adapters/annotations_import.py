"""Background import of annotation ``.txt`` files into project annotations/."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

from orcai_desktop_sidecar.job_cancel import JobCancelled
from orcai_desktop_sidecar.job_cancel import check as check_cancelled
from orcai_desktop_sidecar.jobs import append_log, set_progress
from orcai_desktop_sidecar.project_studio import import_annotations


def run_import_annotations(
    job_id: str,
    params: dict[str, Any],
    *,
    log: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    project_id = params.get("project_id")
    paths = params.get("paths")
    if not project_id or not isinstance(project_id, str):
        raise ValueError("project_id is required")
    if not paths or not isinstance(paths, list):
        raise ValueError("paths must be a non-empty list")

    def _log(line: str) -> None:
        if log:
            log(line)
        else:
            append_log(job_id, line)

    ordered = sorted(paths, key=lambda p: Path(str(p)).name.casefold())
    imported: list[dict[str, Any]] = []
    failed: list[dict[str, str]] = []
    added_calls: list[str] = []
    annotations_dir = ""
    unpaired: list[Any] = []
    unpaired_count = 0
    total = len(ordered)
    set_progress(job_id, 0.0)
    _log(f"Importing {total} annotation file(s) into project {project_id}")

    for index, raw in enumerate(ordered, start=1):
        try:
            check_cancelled(job_id)
        except JobCancelled:
            set_progress(job_id, (index - 1) / total if total else 0.0)
            return _aggregate(
                project_id=project_id,
                imported=imported,
                failed=failed,
                added_calls=added_calls,
                annotations_dir=annotations_dir,
                unpaired=unpaired,
                unpaired_count=unpaired_count,
                cancelled=True,
            )
        src = Path(str(raw)).expanduser().resolve()
        _log(f"[{index}/{total}] {src.name}")
        set_progress(job_id, max(0.0, (index - 1) / total))

        try:
            result = import_annotations(project_id, [str(src)])
        except Exception as exc:  # noqa: BLE001 — per-file; log + failed[]
            err = str(exc)
            failed.append({"path": str(src), "error": err})
            _log(f"  Failed: {err}")
            set_progress(job_id, index / total)
            continue

        annotations_dir = str(result.get("annotations_dir") or annotations_dir)
        unpaired = result.get("unpaired") or unpaired
        unpaired_count = int(result.get("unpaired_count") or unpaired_count)
        for c in result.get("added_calls") or []:
            if c not in added_calls:
                added_calls.append(c)

        row_failed = result.get("failed") or []
        row_imported = result.get("imported") or []
        if row_failed:
            fail = row_failed[0]
            failed.append(
                {
                    "path": str(fail.get("path") or src),
                    "error": str(fail.get("error") or "failed"),
                }
            )
            _log(f"  Failed: {fail.get('error') or 'failed'}")
        elif row_imported:
            imported.append(row_imported[0])
            name = row_imported[0].get("name", src.name)
            paired = row_imported[0].get("paired")
            suffix = " (paired)" if paired == "1" else " (unpaired)" if paired == "0" else ""
            _log(f"  OK → {name}{suffix}")
        else:
            failed.append({"path": str(src), "error": "failed"})
            _log("  Failed: failed")

        set_progress(job_id, index / total)

    if not imported and failed:
        first = failed[0]["error"]
        raise ValueError(
            f"All {len(failed)} file(s) failed to import. First error: {first}"
        )

    if failed:
        _log(f"Done with errors: {len(imported)} ok, {len(failed)} failed")
    else:
        _log(f"Done: {len(imported)} annotation file(s)")

    set_progress(job_id, 1.0)
    return _aggregate(
        project_id=project_id,
        imported=imported,
        failed=failed,
        added_calls=added_calls,
        annotations_dir=annotations_dir,
        unpaired=unpaired,
        unpaired_count=unpaired_count,
        cancelled=False,
    )


def _aggregate(
    *,
    project_id: str,
    imported: list[dict[str, Any]],
    failed: list[dict[str, str]],
    added_calls: list[str],
    annotations_dir: str,
    unpaired: list[Any],
    unpaired_count: int,
    cancelled: bool,
) -> dict[str, Any]:
    paired_count = sum(1 for row in imported if row.get("paired") == "1")
    unpaired_imported_count = sum(1 for row in imported if row.get("paired") == "0")
    out: dict[str, Any] = {
        "project_id": project_id,
        "imported": imported,
        "failed": failed,
        "imported_count": len(imported),
        "paired_count": paired_count,
        "unpaired_imported_count": unpaired_imported_count,
        "unpaired_count": unpaired_count,
        "unpaired": unpaired,
        "annotations_dir": annotations_dir,
        "added_calls": added_calls,
        "count": len(imported),
    }
    if cancelled:
        out["cancelled"] = True
    return out
