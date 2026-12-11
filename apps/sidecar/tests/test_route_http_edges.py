"""HTTP edges for project, filesystem, job, and spectrogram routes."""

from __future__ import annotations

import asyncio
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException

from orcai_desktop_sidecar.project_registry import ProjectNameConflictError
from orcai_desktop_sidecar.routes import fs as fs_routes
from orcai_desktop_sidecar.routes import jobs as jobs_routes
from orcai_desktop_sidecar.routes import media_spectrogram as spec_routes
from orcai_desktop_sidecar.routes import project_routes_crud as crud
from orcai_desktop_sidecar.routes import project_routes_recordings as recordings
from orcai_desktop_sidecar.routes import project_routes_studio as studio
from orcai_desktop_sidecar.schemas import (
    CreateProjectRequest,
    DeleteRecordingsRequest,
    FilterPreviewRequest,
    FsWriteTextRequest,
    ImportRecordingsRequest,
    ParameterTextRequest,
    RegisterProjectRequest,
    UpdateProjectRequest,
)


def _run(coro):
    return asyncio.run(coro)


def _http(coro) -> HTTPException:
    try:
        _run(coro)
    except HTTPException as exc:
        return exc
    raise AssertionError("expected HTTPException")


class FsRouteEdgeTests(unittest.TestCase):
    def test_exists_and_parameter_lookup(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            file = root / "note.txt"
            file.write_text("a", encoding="utf-8")
            found = _run(fs_routes.fs_exists(str(file)))
            self.assertTrue(found["is_file"])
            missing_dir = _run(fs_routes.fs_orcai_parameter(str(file)))
            self.assertFalse(missing_dir["exists"])
            empty = _run(fs_routes.fs_orcai_parameter(str(root)))
            self.assertFalse(empty["exists"])

    def test_exists_maps_permission_and_value(self) -> None:
        with patch(
            "orcai_desktop_sidecar.paths.resolve_user_existing_or_probe",
            side_effect=PermissionError("denied"),
        ):
            self.assertEqual(_http(fs_routes.fs_exists("/x")).status_code, 403)
        with patch(
            "orcai_desktop_sidecar.paths.resolve_user_existing_or_probe",
            side_effect=ValueError("bad"),
        ):
            self.assertEqual(_http(fs_routes.fs_exists("/x")).status_code, 400)

    def test_read_and_write_errors(self) -> None:
        with patch(
            "orcai_desktop_sidecar.paths.resolve_user_path",
            side_effect=FileNotFoundError("gone"),
        ):
            self.assertEqual(_http(fs_routes.fs_read_text("/missing")).status_code, 404)
        with patch(
            "orcai_desktop_sidecar.paths.resolve_user_path",
            side_effect=ValueError("bad"),
        ):
            self.assertEqual(_http(fs_routes.fs_read_text("/bad")).status_code, 400)
        with patch(
            "orcai_desktop_sidecar.paths.resolve_user_path",
            side_effect=PermissionError("no"),
        ):
            self.assertEqual(_http(fs_routes.fs_read_text("/no")).status_code, 403)

        huge = "x" * (fs_routes._FS_TEXT_MAX_BYTES + 1)
        self.assertEqual(
            _http(fs_routes.fs_write_text(FsWriteTextRequest(path="/tmp/a.txt", content=huge))).status_code,
            413,
        )
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "out.txt"
            written = _run(
                fs_routes.fs_write_text(FsWriteTextRequest(path=str(target), content="ok"))
            )
            self.assertEqual(Path(written["path"]).read_text(encoding="utf-8"), "ok")
            missing_parent = Path(tmp) / "nope" / "out.txt"
            self.assertEqual(
                _http(
                    fs_routes.fs_write_text(
                        FsWriteTextRequest(path=str(missing_parent), content="z")
                    )
                ).status_code,
                400,
            )
        with patch(
            "orcai_desktop_sidecar.paths.resolve_user_output_path",
            side_effect=ValueError("bad"),
        ):
            self.assertEqual(
                _http(fs_routes.fs_write_text(FsWriteTextRequest(path="/a", content="b"))).status_code,
                400,
            )
        with patch(
            "orcai_desktop_sidecar.paths.resolve_user_output_path",
            side_effect=PermissionError("no"),
        ):
            self.assertEqual(
                _http(fs_routes.fs_write_text(FsWriteTextRequest(path="/a", content="b"))).status_code,
                403,
            )

    def test_filter_preview_guards(self) -> None:
        with patch.object(fs_routes, "orcai_available", return_value=False):
            self.assertEqual(_http(fs_routes.filter_predictions_defaults()).status_code, 503)
            self.assertEqual(
                _http(fs_routes.filter_predictions_preview(FilterPreviewRequest())).status_code,
                503,
            )
        with patch.object(fs_routes, "orcai_available", return_value=True):
            self.assertEqual(
                _http(
                    fs_routes.filter_predictions_preview(
                        FilterPreviewRequest(predicted_labels=[])
                    )
                ).status_code,
                400,
            )
            with patch(
                "orcai_desktop_sidecar.paths.resolve_user_existing_or_probe",
                side_effect=PermissionError("no"),
            ):
                self.assertEqual(
                    _http(
                        fs_routes.filter_predictions_preview(
                            FilterPreviewRequest(predicted_labels=["/a.txt"])
                        )
                    ).status_code,
                    403,
                )
            with patch(
                "orcai_desktop_sidecar.paths.resolve_user_existing_or_probe",
                side_effect=ValueError("bad"),
            ):
                self.assertEqual(
                    _http(
                        fs_routes.filter_predictions_preview(
                            FilterPreviewRequest(predicted_labels=["/a.txt"])
                        )
                    ).status_code,
                    400,
                )
            with (
                patch(
                    "orcai_desktop_sidecar.paths.resolve_user_existing_or_probe",
                    side_effect=lambda path: Path(path),
                ),
                patch(
                    "orcai_desktop_sidecar.adapters.filter_preview.preview_filter_predictions",
                    side_effect=RuntimeError("filter failed"),
                ),
            ):
                self.assertEqual(
                    _http(
                        fs_routes.filter_predictions_preview(
                            FilterPreviewRequest(predicted_labels=["/a.txt"])
                        )
                    ).status_code,
                    400,
                )


class ProjectCrudRouteTests(unittest.TestCase):
    def test_list_get_and_name_check(self) -> None:
        with patch("orcai_desktop_sidecar.project_registry.list_projects", return_value=[{"id": "a"}]):
            self.assertEqual(_run(crud.projects_list())["projects"][0]["id"], "a")
        with patch("orcai_desktop_sidecar.project_registry.get_project", return_value=None):
            self.assertEqual(_http(crud.projects_get("missing")).status_code, 404)
        with patch("orcai_desktop_sidecar.project_registry.get_project", return_value={"id": "a"}):
            self.assertEqual(_run(crud.projects_get("a"))["id"], "a")
        with patch(
            "orcai_desktop_sidecar.project_registry.check_project_name_available",
            return_value={"available": True},
        ):
            self.assertTrue(
                _run(crud.projects_check_name("/tmp", "Fjord"))["available"]
            )
        with patch(
            "orcai_desktop_sidecar.project_registry.check_project_name_available",
            side_effect=FileNotFoundError("parent"),
        ):
            self.assertEqual(_http(crud.projects_check_name("/gone", "Fjord")).status_code, 404)
        with patch(
            "orcai_desktop_sidecar.project_registry.check_project_name_available",
            side_effect=ValueError("bad"),
        ):
            self.assertEqual(_http(crud.projects_check_name("/tmp", "")).status_code, 400)

    def test_summary_create_register_update_delete(self) -> None:
        with patch.object(crud, "_projects_summary_sync", return_value={"recordings": 1}):
            self.assertEqual(_run(crud.projects_summary("a"))["recordings"], 1)
        with patch.object(crud, "_projects_summary_sync", side_effect=FileNotFoundError("no")):
            self.assertEqual(_http(crud.projects_summary("a")).status_code, 404)

        body = CreateProjectRequest(parent_dir="/tmp", display_name="Fjord")
        with patch("orcai_desktop_sidecar.project_registry.create_project", return_value={"id": "1"}):
            self.assertEqual(_run(crud.projects_create(body))["id"], "1")
        with patch(
            "orcai_desktop_sidecar.project_registry.create_project",
            side_effect=ProjectNameConflictError([{"name": "Fjord"}]),
        ):
            err = _http(crud.projects_create(body))
            self.assertEqual(err.status_code, 409)
            self.assertEqual(err.detail["code"], "project_name_conflict")
        with patch(
            "orcai_desktop_sidecar.project_registry.create_project",
            side_effect=ValueError("bad"),
        ):
            self.assertEqual(_http(crud.projects_create(body)).status_code, 400)

        reg = RegisterProjectRequest(path="/tmp/Fjord")
        with patch(
            "orcai_desktop_sidecar.project_registry.register_existing_project",
            return_value={"id": "2"},
        ):
            self.assertEqual(_run(crud.projects_register(reg))["id"], "2")
        with patch(
            "orcai_desktop_sidecar.project_registry.register_existing_project",
            side_effect=FileNotFoundError("no"),
        ):
            self.assertEqual(_http(crud.projects_register(reg)).status_code, 404)
        with patch(
            "orcai_desktop_sidecar.project_registry.register_existing_project",
            side_effect=ValueError("bad"),
        ):
            self.assertEqual(_http(crud.projects_register(reg)).status_code, 400)
        with patch(
            "orcai_desktop_sidecar.project_registry.register_existing_project",
            side_effect=sqlite3.IntegrityError("dup"),
        ):
            err = _http(crud.projects_register(reg))
            self.assertEqual(err.status_code, 409)
            self.assertEqual(err.detail["code"], "project_register_conflict")

        self.assertEqual(_http(crud.projects_update("a", UpdateProjectRequest())).status_code, 400)
        with patch("orcai_desktop_sidecar.project_registry.set_project_focus", return_value={"id": "a"}):
            focused = _run(crud.projects_update("a", UpdateProjectRequest(focus="training")))
            self.assertEqual(focused["id"], "a")
        with patch(
            "orcai_desktop_sidecar.project_registry.update_project",
            return_value={"id": "a", "display_name": "New"},
        ):
            renamed = _run(crud.projects_update("a", UpdateProjectRequest(display_name="New")))
            self.assertEqual(renamed["display_name"], "New")
        with patch(
            "orcai_desktop_sidecar.project_registry.update_project",
            side_effect=FileNotFoundError("no"),
        ):
            self.assertEqual(
                _http(crud.projects_update("a", UpdateProjectRequest(description="d"))).status_code,
                404,
            )
        with patch("orcai_desktop_sidecar.project_registry.delete_project", side_effect=FileNotFoundError("no")):
            self.assertEqual(_http(crud.projects_delete("a")).status_code, 404)
        with patch("orcai_desktop_sidecar.project_registry.delete_project"):
            self.assertEqual(_run(crud.projects_delete("a", delete_files=True))["status"], "deleted")


class StudioAndRecordingRouteTests(unittest.TestCase):
    def test_annotation_and_parameter_edges(self) -> None:
        with patch(
            "orcai_desktop_sidecar.project_studio.annotations_matrix",
            side_effect=FileNotFoundError("no"),
        ):
            self.assertEqual(_http(studio.projects_annotations("a")).status_code, 404)
        with patch(
            "orcai_desktop_sidecar.project_studio.list_artifacts",
            return_value={"files": []},
        ):
            self.assertEqual(_run(studio.projects_artifacts("a"))["files"], [])
        with patch(
            "orcai_desktop_sidecar.project_studio.read_parameters",
            side_effect=FileNotFoundError("no"),
        ):
            self.assertEqual(_http(studio.projects_parameters_get("a")).status_code, 404)
        with patch("orcai_desktop_sidecar.project_registry.get_project", return_value=None):
            self.assertEqual(
                _http(studio.projects_parameters_validate("a", ParameterTextRequest(text="{}"))).status_code,
                404,
            )
        with patch("orcai_desktop_sidecar.project_registry.get_project", return_value={"id": "a"}):
            with patch(
                "orcai_desktop_sidecar.project_studio.validate_parameters_text",
                return_value={"ok": True},
            ):
                self.assertTrue(
                    _run(studio.projects_parameters_validate("a", ParameterTextRequest(text="{}")))["ok"]
                )
        with patch(
            "orcai_desktop_sidecar.project_studio.write_parameters",
            side_effect=ValueError("bad json"),
        ):
            self.assertEqual(
                _http(studio.projects_parameters_put("a", ParameterTextRequest(text="x"))).status_code,
                400,
            )
        self.assertEqual(
            _http(
                studio.projects_delete_annotations(
                    "a",
                    DeleteRecordingsRequest(delete_all=True),
                )
            ).status_code,
            400,
        )
        self.assertEqual(
            _http(studio.projects_delete_annotations("a", DeleteRecordingsRequest())).status_code,
            400,
        )
        with patch(
            "orcai_desktop_sidecar.project_studio.delete_annotations",
            side_effect=FileNotFoundError("no"),
        ):
            self.assertEqual(
                _http(
                    studio.projects_delete_annotations(
                        "a",
                        DeleteRecordingsRequest(filenames=["a.txt"]),
                    )
                ).status_code,
                404,
            )

    def test_recordings_list_and_import_missing_project(self) -> None:
        with patch(
            "orcai_desktop_sidecar.project_registry.list_project_recordings",
            return_value=[{"name": "a.wav"}],
        ):
            self.assertEqual(len(_run(recordings.projects_list_recordings("a"))["recordings"]), 1)
        with patch(
            "orcai_desktop_sidecar.project_registry.list_project_recordings",
            side_effect=FileNotFoundError("no"),
        ):
            self.assertEqual(_http(recordings.projects_list_recordings("a")).status_code, 404)
        with patch("orcai_desktop_sidecar.project_registry.get_project", return_value=None):
            err = _http(
                recordings.projects_import_recordings(
                    "a",
                    ImportRecordingsRequest(paths=["/a.wav"]),
                )
            )
            self.assertEqual(err.status_code, 404)


class JobCancelRouteTests(unittest.TestCase):
    def test_cancel_missing_and_found(self) -> None:
        with patch("orcai_desktop_sidecar.routes.jobs.cancel_jobs_on_shutdown", return_value=2):
            self.assertEqual(_run(jobs_routes.jobs_cancel_active())["cancelled"], 2)
        with patch("orcai_desktop_sidecar.routes.jobs._jobs_cancel_sync", side_effect=LookupError("x")):
            self.assertEqual(_http(jobs_routes.jobs_cancel("missing")).status_code, 404)
        with patch("orcai_desktop_sidecar.routes.jobs._jobs_cancel_sync", return_value={"id": "j"}):
            self.assertEqual(_run(jobs_routes.jobs_cancel("j"))["id"], "j")


class SpectrogramRouteTests(unittest.TestCase):
    def test_unavailable_is_503(self) -> None:
        with patch.object(spec_routes, "orcai_available", return_value=False):
            self.assertEqual(_http(spec_routes.spectrogram_meta("/a.wav")).status_code, 503)
            self.assertEqual(_http(spec_routes.spectrogram_warm("/a.wav")).status_code, 503)
            self.assertEqual(_http(spec_routes.spectrogram_histogram("/a.wav")).status_code, 503)
            self.assertEqual(_http(spec_routes.spectrogram_tile("/a.wav")).status_code, 503)
            self.assertEqual(_http(spec_routes.spectrogram_waveform("/a.wav")).status_code, 503)

    def test_tile_and_waveform_map_errors_and_success(self) -> None:
        with (
            patch.object(spec_routes, "orcai_available", return_value=True),
            patch("orcai_desktop_sidecar.paths.resolve_user_path", return_value=Path("/a.wav")),
            patch(
                "orcai_desktop_sidecar.adapters.spectrogram.render_spectrogram_tile_png",
                return_value=b"png",
            ),
        ):
            tile = _run(spec_routes.spectrogram_tile("/a.wav", colormap=" Viridis "))
            self.assertEqual(tile.body, b"png")
            self.assertEqual(tile.headers["x-spectrogram-colormap"], "viridis")
        with (
            patch.object(spec_routes, "orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.paths.resolve_user_path",
                side_effect=FileNotFoundError("gone"),
            ),
        ):
            self.assertEqual(_http(spec_routes.spectrogram_tile("/a.wav")).status_code, 404)
            self.assertEqual(_http(spec_routes.spectrogram_meta("/a.wav")).status_code, 404)
        with (
            patch.object(spec_routes, "orcai_available", return_value=True),
            patch("orcai_desktop_sidecar.paths.resolve_user_path", return_value=Path("/a.wav")),
            patch(
                "orcai_desktop_sidecar.adapters.spectrogram.render_waveform_png",
                side_effect=RuntimeError("render"),
            ),
        ):
            self.assertEqual(_http(spec_routes.spectrogram_waveform("/a.wav")).status_code, 500)
        with (
            patch.object(spec_routes, "orcai_available", return_value=True),
            patch("orcai_desktop_sidecar.paths.resolve_user_path", return_value=Path("/a.wav")),
            patch(
                "orcai_desktop_sidecar.adapters.spectrogram.get_spectrogram_meta",
                return_value={"sr": 48000},
            ),
        ):
            self.assertEqual(_run(spec_routes.spectrogram_meta("/a.wav"))["sr"], 48000)
        with patch(
            "orcai_desktop_sidecar.maintenance.clear_spectrogram_tile_cache",
            return_value={"cleared": True},
        ):
            self.assertTrue(_run(spec_routes.spectrograms_cache_clear())["cleared"])

