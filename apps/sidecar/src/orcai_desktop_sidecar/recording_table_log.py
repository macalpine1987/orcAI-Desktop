"""Log lines for recording_table.csv writes (names that landed, left, or lost a label)."""

from __future__ import annotations

import csv
from pathlib import Path
from typing import Any


def recording_table_change_lines(
    previous: list[dict[str, str]] | None,
    current: list[dict[str, str]],
) -> list[str]:
    """Lines for the job log.

    ``CSV ← name`` — row written.
    ``CSV − name`` — row dropped.
    ``CSV annotation ← name (file.txt)`` — label file linked or replaced.
    ``CSV annotation cleared name (file.txt)`` — label file no longer linked.
    """
    prev_map = _by_recording(previous or [])
    curr_map = _by_recording(current)
    lines: list[str] = [f"Recording table: {len(curr_map)} row(s)"]
    for name in prev_map:
        if name not in curr_map:
            lines.append(f"CSV − {name}")
    for name, curr_ann in curr_map.items():
        prev_ann = prev_map.get(name, "")
        if curr_ann and curr_ann != prev_ann:
            lines.append(f"CSV annotation ← {name} ({curr_ann})")
        elif name in prev_map and prev_ann and not curr_ann:
            lines.append(f"CSV annotation cleared {name} ({prev_ann})")
    for name in curr_map:
        lines.append(f"CSV ← {name}")
    return lines


def rows_from_csv(path: Path) -> list[dict[str, str]]:
    if not path.is_file():
        return []
    with path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        rows: list[dict[str, str]] = []
        for raw in reader:
            recording = _recording_name(raw, reader.fieldnames or [])
            if not recording:
                continue
            rows.append(
                {
                    "recording": recording,
                    "annotation": _annotation_name(raw.get("rel_annotation_path")),
                }
            )
        return rows


def rows_from_frame(table: Any) -> list[dict[str, str]]:
    if table is None or not hasattr(table, "index"):
        return []
    try:
        count = len(table)
    except TypeError:
        return []
    if count == 0:
        return []
    columns = set(getattr(table, "columns", []))
    rows: list[dict[str, str]] = []
    for idx in table.index:
        name = str(idx).strip()
        if "recording" in columns:
            named = _cell(table.at[idx, "recording"])
            if named:
                name = named
        if not name or name.lower() == "nan":
            continue
        ann = ""
        if "rel_annotation_path" in columns:
            ann = _annotation_name(_cell(table.at[idx, "rel_annotation_path"]))
        rows.append({"recording": name, "annotation": ann})
    return rows


def _by_recording(rows: list[dict[str, str]]) -> dict[str, str]:
    out: dict[str, str] = {}
    for row in rows:
        name = (row.get("recording") or "").strip()
        if name:
            out[name] = (row.get("annotation") or "").strip()
    return out


def _recording_name(raw: dict[str, str | None], fieldnames: list[str]) -> str:
    for key in ("recording", ""):
        if key in raw and raw[key]:
            return str(raw[key]).strip()
    if fieldnames:
        first = raw.get(fieldnames[0])
        if first:
            return str(first).strip()
    return ""


def _annotation_name(value: Any) -> str:
    text = _cell(value)
    if not text:
        return ""
    return Path(text.replace("\\", "/")).name


def _cell(value: Any) -> str:
    if value is None:
        return ""
    try:
        import math

        if isinstance(value, float) and math.isnan(value):
            return ""
    except (TypeError, ValueError):
        pass
    text = str(value).strip()
    if text.lower() == "nan":
        return ""
    return text
