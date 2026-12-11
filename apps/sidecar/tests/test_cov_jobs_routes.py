"""Statement coverage for job routes, engine warmup, cancel, and sleep inhibit.

Calls route and helper functions directly (no HTTP client). Every test asserts
a return value, an HTTPException, or a file / sqlite side effect.
"""

from __future__ import annotations

import asyncio
import json
import os
import queue
import sqlite3
import sys
import tempfile
import threading
import time
import types
import unittest
import wave
from pathlib import Path
from unittest.mock import MagicMock, patch

os.environ.setdefault("ORCAI_FORCE_INPROCESS_JOBS", "1")

from fastapi import HTTPException

from orcai_desktop_sidecar import engine, job_cancel, jobs, runner, sleep_prevent
from orcai_desktop_sidecar.jobs import (
    JobStatus,
    append_log,
    create_job,
    get_job,
    set_progress,
    set_status,
)
from orcai_desktop_sidecar.routes import jobs as jobs_routes
from orcai_desktop_sidecar.routes import media_labels, models as models_routes
from orcai_desktop_sidecar.routes import project_routes_recordings as recordings
from orcai_desktop_sidecar.schemas import (
    ClearJobsRequest,
    CreateJobRequest,
    CreateRecordingTableParams,
    DeleteRecordingsRequest,
    ExportAudacityParams,
    ImportRecordingsRequest,
    InitProjectParams,
    JobsQueuePatch,
    ModelsCompatibilityBody,
    ModelsExportBody,
    ModelsImportBody,
    PredictJobParams,
    RecordingChannelRequest,
    SyncTableRequest,
)
from orcai_desktop_sidecar.sleep_prevent import reset_keep_awake_for_tests

_ENV_KEYS = ("ORCAI_COMPUTE_DEVICE", "CUDA_VISIBLE_DEVICES", "CUDA_DEVICE_ORDER")
_THREAD_PREFIXES = ("job-", "watch-", "import-audio-", "cancel-", "orcai-engine")


def _run(coro):
    return asyncio.run(coro)


def _complete_worker(job_id: str, command: str, params: dict) -> None:
    set_status(job_id, JobStatus.COMPLETED, result={"ok": True, "command": command})


def _prediction_labels(db_path: Path | None = None) -> list[str]:
    from orcai_desktop_sidecar.store import connect

    conn = connect(db_path)
    try:
        rows = conn.execute("SELECT label_path FROM predictions").fetchall()
    finally:
        conn.close()
    return [str(row["label_path"]) for row in rows]


def _drop_job_row(job_id: str) -> None:
    from orcai_desktop_sidecar.job_registry_state import JOBS_LOCK, JOBS_REGISTRY
    from orcai_desktop_sidecar.store import connect

    with JOBS_LOCK:
        JOBS_REGISTRY.pop(job_id, None)
    conn = connect()
    try:
        conn.execute("DELETE FROM jobs WHERE id = ?", (job_id,))
        conn.commit()
    finally:
        conn.close()


def _engine_snap() -> tuple:
    return (
        engine._status,
        engine._error,
        engine._device,
        engine._stage,
        engine._progress,
        engine._gpu_backend,
        list(engine._gpu_devices),
        engine._warmup_generation,
        engine._started,
        engine._accel_summary_cache,
        engine._active_device,
        engine._engine_proc,
        engine._engine_conn,
        engine._probe_cache,
    )


def _engine_restore(snap: tuple) -> None:
    (
        engine._status,
        engine._error,
        engine._device,
        engine._stage,
        engine._progress,
        engine._gpu_backend,
        devices,
        engine._warmup_generation,
        engine._started,
        engine._accel_summary_cache,
        engine._active_device,
        engine._engine_proc,
        engine._engine_conn,
        engine._probe_cache,
    ) = snap
    engine._gpu_devices = list(devices)


def _engine_idle() -> None:
    engine._status = "idle"
    engine._error = None
    engine._device = "cpu"
    engine._stage = "idle"
    engine._progress = 0.0
    engine._gpu_backend = None
    engine._gpu_devices = []
    engine._started = False
    engine._accel_summary_cache = None
    engine._active_device = None
    engine._engine_proc = None
    engine._engine_conn = None
    engine._probe_cache = None


class _Isolated(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.home = Path(self._tmp.name)
        self._app = patch("orcai_desktop_sidecar.store._APP_DIR", self.home)
        self._app.start()
        self._env = {key: os.environ.get(key) for key in _ENV_KEYS}
        self._engine = _engine_snap()
        jobs._bootstrapped = False
        jobs._jobs.clear()
        job_cancel._cancel_events.clear()
        job_cancel._workers.clear()
        job_cancel._threads.clear()
        reset_keep_awake_for_tests()
        _engine_idle()

    def tearDown(self) -> None:
        self._drain_threads()
        from orcai_desktop_sidecar.jobs import stop_log_flush_timer

        stop_log_flush_timer()
        self._release_scheduler()
        jobs._jobs.clear()
        jobs._bootstrapped = False
        job_cancel._cancel_events.clear()
        job_cancel._workers.clear()
        job_cancel._threads.clear()
        reset_keep_awake_for_tests()
        _engine_restore(self._engine)
        for key, value in self._env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        stop_log_flush_timer()
        self._app.stop()
        self._tmp.cleanup()

    def _wait_until(self, predicate, timeout: float = 3.0) -> None:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if predicate():
                return
            time.sleep(0.01)
        self.fail("timed out waiting for condition")

    def _drain_threads(self) -> None:
        deadline = time.monotonic() + 3.0
        while time.monotonic() < deadline:
            alive = [
                thread
                for thread in threading.enumerate()
                if thread.is_alive()
                and thread is not threading.current_thread()
                and thread.name.startswith(_THREAD_PREFIXES)
            ]
            if not alive:
                return
            for thread in alive:
                thread.join(0.05)

    def _release_scheduler(self) -> None:
        from orcai_desktop_sidecar.job_queue import get_scheduler

        sched = get_scheduler()
        with sched._cv:
            ids = list(sched._running) + [item.job_id for item in sched._pending]
        for job_id in ids:
            sched.cancel_pending(job_id)
            sched.notify_finished(job_id)
        sched.set_max_concurrent(1)

    def _wait_job(self, job_id: str, timeout: float = 3.0):
        deadline = time.monotonic() + timeout
        last = None
        while time.monotonic() < deadline:
            last = get_job(job_id)
            if last is None or last.status in (
                JobStatus.COMPLETED,
                JobStatus.FAILED,
                JobStatus.CANCELLED,
            ):
                break
            time.sleep(0.01)
        else:
            self.fail(f"job {job_id} still {last.status if last else 'missing'}")
        prefix = job_id[:8]
        self._wait_until(
            lambda: not any(
                thread.is_alive()
                and thread.name.startswith(
                    (f"job-{prefix}", f"watch-{prefix}", f"import-audio-{prefix}")
                )
                for thread in threading.enumerate()
            )
        )
        from orcai_desktop_sidecar.jobs import stop_log_flush_timer

        stop_log_flush_timer()
        return get_job(job_id)

    def _wait_prefix(self, prefix: str, timeout: float = 3.0) -> None:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            alive = [
                thread
                for thread in threading.enumerate()
                if thread.name.startswith(prefix) and thread.is_alive()
            ]
            if not alive:
                return
            alive[0].join(0.05)
        self.fail(f"thread {prefix!r} still running")

    def _seed_project(self, name: str = "field") -> tuple[str, Path]:
        from orcai_desktop_sidecar.store import db_session, insert_project_row

        root = self.home / name
        (root / "recordings").mkdir(parents=True)
        with db_session() as conn:
            insert_project_row(
                conn,
                id=name,
                path=str(root),
                display_name=name,
                description="",
                orcai_name=name,
                created_at=1.0,
                updated_at=1.0,
            )
        return name, root

    def _http(self, coro) -> HTTPException:
        with self.assertRaises(HTTPException) as caught:
            _run(coro)
        return caught.exception

    def _write_wav(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        with wave.open(str(path), "w") as handle:
            handle.setnchannels(1)
            handle.setsampwidth(2)
            handle.setframerate(16000)
            handle.writeframes(b"\x00\x00" * 160)

    def _write_labels(self, path: Path) -> None:
        path.write_text("0.10\t0.40\tWH\t0.80\tpred\n", encoding="utf-8")

    def _write_model(self, path: Path, name: str = "M") -> None:
        path.mkdir(parents=True, exist_ok=True)
        (path / "orcai_parameter.json").write_text(
            json.dumps(
                {"name": name, "calls": ["WH"], "spectrogram": {"n_mels": 40}}
            ),
            encoding="utf-8",
        )
        (path / "model.keras").write_bytes(b"keras")


class RecordingsRouteTests(_Isolated):
    def test_schedule_import_clears_cancel_when_worker_raises(self) -> None:
        seen: list[str] = []

        def boom(job_id: str, command: str, params: dict) -> None:
            seen.append(job_id)
            raise RuntimeError("import failed")

        job = create_job("import-audio", {"paths": ["a.wav"]})
        prefix = f"import-audio-{job.id[:8]}"
        previous = threading.excepthook

        def _quiet(args: threading.ExceptHookArgs) -> None:
            if isinstance(args.exc_value, RuntimeError) and "import failed" in str(
                args.exc_value
            ):
                return
            previous(args)

        threading.excepthook = _quiet
        try:
            with patch(
                "orcai_desktop_sidecar.job_worker.run_job_in_worker",
                side_effect=boom,
            ):
                recordings.schedule_import_audio_job(job.id, job.command, job.params)
                self._wait_until(lambda: bool(seen))
                self._wait_until(
                    lambda: not any(
                        thread.name.startswith(prefix) and thread.is_alive()
                        for thread in threading.enumerate()
                    )
                )
        finally:
            threading.excepthook = previous
        self.assertEqual(seen, [job.id])
        self.assertNotIn(job.id, job_cancel._cancel_events)

    def test_import_missing_project_is_404(self) -> None:
        body = ImportRecordingsRequest(paths=[str(self.home / "a.wav")])
        with self.assertRaises(HTTPException) as caught:
            recordings._projects_import_recordings_sync("missing", body)
        self.assertEqual(caught.exception.status_code, 404)
        self.assertIn("not found", caught.exception.detail.lower())

    def test_import_queues_job_and_returns_id(self) -> None:
        project_id, _root = self._seed_project()
        wav = self.home / "clip.wav"
        self._write_wav(wav)
        body = ImportRecordingsRequest(paths=[str(wav)])
        with patch(
            "orcai_desktop_sidecar.job_worker.run_job_in_worker",
            side_effect=_complete_worker,
        ):
            payload = recordings._projects_import_recordings_sync(project_id, body)
            self.assertTrue(payload["async"])
            self.assertEqual(payload["job_id"], payload["job"]["id"])
            self.assertEqual(payload["job"]["command"], "import-audio")
            self._wait_job(payload["job_id"])
        live = get_job(payload["job_id"])
        self.assertIsNotNone(live)
        self.assertIn("Queued import of 1 file(s)", live.log)

    def test_import_value_error_is_400(self) -> None:
        project_id, _root = self._seed_project("other")
        body = ImportRecordingsRequest(paths=[str(self.home / "a.wav")])
        with patch(
            "orcai_desktop_sidecar.routes.project_routes_recordings.create_job",
            side_effect=ValueError("bad paths"),
        ):
            with self.assertRaises(HTTPException) as caught:
                recordings._projects_import_recordings_sync(project_id, body)
        self.assertEqual(caught.exception.status_code, 400)
        self.assertEqual(caught.exception.detail, "bad paths")

    def test_delete_requires_names_or_delete_all(self) -> None:
        empty = DeleteRecordingsRequest()
        with self.assertRaises(HTTPException) as caught:
            recordings.projects_delete_recordings_impl("p", empty)
        self.assertEqual(caught.exception.status_code, 400)
        post = self._http(recordings.projects_delete_recordings_post("p", empty))
        delete = self._http(recordings.projects_delete_recordings("p", empty))
        self.assertEqual(post.status_code, 400)
        self.assertEqual(delete.status_code, 400)

    def test_delete_missing_project_and_value_error(self) -> None:
        body = DeleteRecordingsRequest(filenames=["a.wav"])
        with self.assertRaises(HTTPException) as missing:
            recordings.projects_delete_recordings_impl("missing", body)
        self.assertEqual(missing.exception.status_code, 404)

        project_id, _root = self._seed_project("del")
        with patch(
            "orcai_desktop_sidecar.project_registry.delete_recordings",
            side_effect=ValueError("nothing to delete"),
        ):
            with self.assertRaises(HTTPException) as bad:
                recordings.projects_delete_recordings_impl(project_id, body)
        self.assertEqual(bad.exception.status_code, 400)
        self.assertEqual(bad.exception.detail, "nothing to delete")

    def test_delete_all_removes_table_and_writes_notice_job(self) -> None:
        project_id, root = self._seed_project("wipe")
        table = root / "recording_table.csv"
        table.write_text("recording,channel\n", encoding="utf-8")
        payload = recordings.projects_delete_recordings_impl(
            project_id, DeleteRecordingsRequest(delete_all=True)
        )
        self.assertFalse(table.exists())
        self.assertIn("recording_table.csv removed", payload["job"]["log"])
        self.assertEqual(payload["job"]["status"], "completed")
        self.assertEqual(payload["job"]["params"]["project_dir"], str(root.resolve()))

    def test_notice_job_without_project_path(self) -> None:
        payload = recordings._table_removed_notice_job("not-a-project")
        self.assertEqual(payload["command"], "create-recording-table")
        self.assertNotIn("project_dir", payload["params"])
        self.assertEqual(payload["status"], "completed")
        self.assertIn("recording_table.csv removed", payload["log"])

    def test_delete_filename_keeps_table(self) -> None:
        project_id, root = self._seed_project("keep")
        table = root / "recording_table.csv"
        table.write_text("recording,channel\nclip,1\n", encoding="utf-8")
        payload = recordings.projects_delete_recordings_impl(
            project_id, DeleteRecordingsRequest(filenames=["missing.wav"])
        )
        self.assertEqual(payload["count"], 0)
        self.assertNotIn("job", payload)
        self.assertTrue(table.is_file())

    def test_init_missing_and_success(self) -> None:
        missing = self._http(recordings.projects_init("missing"))
        self.assertEqual(missing.status_code, 404)

        project_id, root = self._seed_project("initp")
        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_worker.run_job_in_worker",
                side_effect=_complete_worker,
            ),
        ):
            payload = _run(recordings.projects_init(project_id))
            self.assertEqual(payload["command"], "init")
            self.assertEqual(payload["params"]["project_dir"], str(root))
            self._wait_job(payload["id"])

    def test_sync_table_missing_and_success(self) -> None:
        missing = self._http(recordings.projects_sync_table("missing", None))
        self.assertEqual(missing.status_code, 404)

        project_id, root = self._seed_project("syncp")
        body = SyncTableRequest(overwrite=True, default_channel=2)
        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_worker.run_job_in_worker",
                side_effect=_complete_worker,
            ),
        ):
            payload = _run(recordings.projects_sync_table(project_id, body))
            bare = _run(recordings.projects_sync_table(project_id, None))
        self.assertEqual(payload["command"], "create-recording-table")
        self.assertTrue(payload["params"]["overwrite"])
        self.assertEqual(payload["params"]["default_channel"], 2)
        self.assertIn("base_dir_recording", payload["params"])
        self.assertFalse(bare["params"]["overwrite"])
        self._wait_job(payload["id"])
        self._wait_job(bare["id"])
        self.assertTrue(root.is_dir())

    def test_recording_table_read_and_channel_edit(self) -> None:
        missing = self._http(recordings.projects_recording_table("missing"))
        self.assertEqual(missing.status_code, 404)

        project_id, root = self._seed_project("table")
        empty = _run(recordings.projects_recording_table(project_id))
        self.assertEqual(empty["project_id"], project_id)
        self.assertEqual(empty["row_count"], 0)
        self.assertFalse(empty["table_exists"])

        absent = self._http(
            recordings.projects_recording_table_channel(
                "missing", "clip", RecordingChannelRequest(channel=1)
            )
        )
        self.assertEqual(absent.status_code, 404)

        table = root / "recording_table.csv"
        table.write_text("recording,note\nclip,x\n", encoding="utf-8")
        bad = self._http(
            recordings.projects_recording_table_channel(
                project_id, "clip", RecordingChannelRequest(channel=2)
            )
        )
        self.assertEqual(bad.status_code, 400)
        self.assertIn("channel", bad.detail)

        table.write_text("recording,channel\nclip,1\n", encoding="utf-8")
        updated = _run(
            recordings.projects_recording_table_channel(
                project_id, "clip", RecordingChannelRequest(channel=2)
            )
        )
        self.assertEqual(updated["channel"], 2)
        self.assertIn(",2", table.read_text(encoding="utf-8"))

    def test_recording_table_preview_branches(self) -> None:
        with patch("orcai_desktop_sidecar.main.orcai_available", return_value=False):
            offline = self._http(
                recordings.recording_table_preview(str(self.home / "t.csv"), limit=1)
            )
        self.assertEqual(offline.status_code, 503)

        csv_path = self.home / "table.csv"
        csv_path.write_text("recording,channel\nclip,1\nclip2,2\n", encoding="utf-8")
        text = self.home / "notes.txt"
        text.write_text("nope", encoding="utf-8")
        with patch("orcai_desktop_sidecar.main.orcai_available", return_value=True):
            preview = _run(recordings.recording_table_preview(str(csv_path), limit=1))
            missing = self._http(
                recordings.recording_table_preview(str(self.home / "absent.csv"))
            )
            bad_kind = self._http(recordings.recording_table_preview(str(text)))
            denied = self._http(recordings.recording_table_preview("/bin/ls"))
        self.assertEqual(preview["row_count"], 2)
        self.assertEqual(len(preview["preview"]), 1)
        self.assertIn("channel", preview["columns"])
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(bad_kind.status_code, 400)
        self.assertEqual(denied.status_code, 400)


class JobsRouteTests(_Isolated):
    def test_list_omits_log_bodies(self) -> None:
        project = self.home / "proj"
        project.mkdir()
        job = create_job("init", {"project_dir": str(project)})
        append_log(job.id, "secret-line")
        other = create_job("predict", {"project_dir": str(self.home / "else")})
        listed = _run(jobs_routes.jobs_list(str(project)))
        ids = [item["id"] for item in listed["jobs"]]
        self.assertIn(job.id, ids)
        self.assertNotIn(other.id, ids)
        match = next(item for item in listed["jobs"] if item["id"] == job.id)
        self.assertEqual(match["log"], [])
        self.assertIn("secret-line", get_job(job.id).log)

    def test_queue_patch_and_clear_history(self) -> None:
        patched = _run(jobs_routes.jobs_queue_patch(JobsQueuePatch(max_concurrent=3)))
        self.assertEqual(patched["max_concurrent"], 3)
        project = self.home / "clear-me"
        project.mkdir()
        create_job("init", {"project_dir": str(project)})
        scoped = _run(jobs_routes.jobs_clear(ClearJobsRequest(project_dir=str(project))))
        self.assertEqual(scoped["project_dir"], str(project))
        self.assertGreaterEqual(scoped["deleted"], 1)
        create_job("init", {})
        wiped = _run(jobs_routes.jobs_clear(None))
        self.assertIsNone(wiped["project_dir"])
        self.assertGreaterEqual(wiped["deleted"], 1)
        self.assertEqual(_run(jobs_routes.jobs_list())["jobs"], [])

    def test_log_and_cancel_and_retry_missing_job(self) -> None:
        missing_log = self._http(jobs_routes.jobs_log_since("missing-log", since=0))
        self.assertEqual(missing_log.status_code, 404)
        with self.assertRaises(LookupError):
            jobs_routes._jobs_log_since_sync("missing-log", 0)

        missing_events = self._http(jobs_routes.jobs_events("missing-events", since=0))
        self.assertEqual(missing_events.status_code, 404)

        with self.assertRaises(LookupError):
            jobs_routes._jobs_cancel_sync("missing-cancel")
        missing_cancel = self._http(jobs_routes.jobs_cancel("missing-cancel"))
        self.assertEqual(missing_cancel.status_code, 404)

        job = create_job("init", {"project_dir": str(self.home)})
        cancelled = _run(jobs_routes.jobs_cancel(job.id))
        self.assertEqual(cancelled["status"], "cancelled")
        self.assertEqual(cancelled["id"], job.id)
        self._wait_prefix("cancel-")

        missing_retry = self._http(jobs_routes.jobs_retry("missing-retry"))
        self.assertEqual(missing_retry.status_code, 404)

    async def _read_sse(self, response, limit: int = 40) -> str:
        parts: list[str] = []
        async for chunk in response.body_iterator:
            parts.append(chunk.decode() if isinstance(chunk, bytes) else str(chunk))
            if len(parts) >= limit:
                break
        return "".join(parts)

    def test_events_replay_completed_job_and_stop(self) -> None:
        job = create_job("init", {})
        append_log(job.id, "already-done")
        set_status(job.id, JobStatus.COMPLETED, result={"ok": True})
        response = _run(jobs_routes.jobs_events(job.id, since=0))
        self.assertEqual(response.media_type, "text/event-stream")
        text = _run(self._read_sse(response))
        self.assertIn("already-done", text)
        self.assertIn("event: snapshot", text)
        self.assertIn("completed", text)
        self.assertNotIn("event: ping", text)

    def test_events_drop_when_job_disappears(self) -> None:
        job = create_job("init", {})
        set_status(job.id, JobStatus.RUNNING)
        calls = {"n": 0}
        real = jobs_routes.get_job

        def fake(job_id: str):
            calls["n"] += 1
            if calls["n"] <= 2:
                return real(job_id)
            return None

        q = MagicMock()
        q.get.side_effect = queue.Empty
        with patch("orcai_desktop_sidecar.job_stream.subscribe", return_value=q):
            with patch("orcai_desktop_sidecar.routes.jobs.get_job", side_effect=fake):
                response = _run(jobs_routes.jobs_events(job.id, since=0))
                text = _run(self._read_sse(response))
        self.assertIn("event: snapshot", text)
        self.assertGreaterEqual(calls["n"], 3)
        self.assertNotIn("event: ping", text)

    def test_events_catch_up_progress_status_and_ping(self) -> None:
        job = create_job("predict", {"recording_path": str(self.home / "a.wav")})
        set_status(job.id, JobStatus.RUNNING)
        append_log(job.id, "started")

        def fake_get(*_args, **_kwargs):
            append_log(job.id, "caught-up")
            set_progress(job.id, 0.42)
            set_status(job.id, JobStatus.COMPLETED, result={"ok": True})
            raise queue.Empty

        q = MagicMock()
        q.get.side_effect = fake_get
        with patch("orcai_desktop_sidecar.job_stream.subscribe", return_value=q):
            response = _run(jobs_routes.jobs_events(job.id, since=0))
            text = _run(self._read_sse(response))
        self.assertIn("caught-up", text)
        self.assertIn("event: progress", text)
        self.assertIn("event: status", text)
        self.assertIn("event: ping", text)
        self.assertIn("completed", text)

    def test_events_ping_continues_while_job_is_running(self) -> None:
        job = create_job("init", {})
        set_status(job.id, JobStatus.RUNNING)
        calls = {"n": 0}

        def fake_get(*_args, **_kwargs):
            calls["n"] += 1
            if calls["n"] == 1:
                set_progress(job.id, 0.2)
                raise queue.Empty
            return {"type": "status", "status": "failed"}

        q = MagicMock()
        q.get.side_effect = fake_get
        with patch("orcai_desktop_sidecar.job_stream.subscribe", return_value=q):
            response = _run(jobs_routes.jobs_events(job.id, since=0))
            text = _run(self._read_sse(response))
        self.assertGreaterEqual(calls["n"], 2)
        self.assertIn("event: ping", text)
        self.assertIn("event: progress", text)
        self.assertIn("failed", text)

    def test_events_queue_items_skip_duplicates_and_stop_on_status(self) -> None:
        job = create_job("init", {})
        set_status(job.id, JobStatus.RUNNING)
        append_log(job.id, "first")
        q = MagicMock()
        q.get.side_effect = [
            {"type": "log", "index": 0, "line": "dup-skip"},
            {"line": "bare-note"},
            {"type": "log", "index": 4, "line": "queued-line"},
            {"type": "status", "status": "failed"},
        ]
        with patch("orcai_desktop_sidecar.job_stream.subscribe", return_value=q):
            response = _run(jobs_routes.jobs_events(job.id, since=0))
            text = _run(self._read_sse(response))
        self.assertNotIn("dup-skip", text)
        self.assertIn("bare-note", text)
        self.assertIn("queued-line", text)
        self.assertIn("event: status", text)
        self.assertIn("failed", text)

    def test_events_stop_on_null_queue_item(self) -> None:
        job = create_job("init", {})
        set_status(job.id, JobStatus.RUNNING)
        q = MagicMock()
        q.get.side_effect = [None]
        with patch("orcai_desktop_sidecar.job_stream.subscribe", return_value=q):
            response = _run(jobs_routes.jobs_events(job.id, since=0))
            text = _run(self._read_sse(response))
        self.assertIn("event: snapshot", text)
        self.assertNotIn("event: ping", text)

    def test_http_create_helpers_return_jobs(self) -> None:
        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_worker.run_job_in_worker",
                side_effect=_complete_worker,
            ),
        ):
            created = _run(
                jobs_routes.jobs_create_http(
                    CreateJobRequest(command="init", params={"project_dir": str(self.home)})
                )
            )
            predicted = _run(
                jobs_routes.jobs_predict(
                    PredictJobParams(recording_path=str(self.home / "a.wav"))
                )
            )
            table = _run(
                jobs_routes.jobs_create_recording_table(
                    CreateRecordingTableParams(base_dir_recording=str(self.home))
                )
            )
            inited = _run(
                jobs_routes.jobs_init_project(
                    InitProjectParams(project_dir=str(self.home), project_name="n")
                )
            )
            for payload, command in (
                (created, "init"),
                (predicted, "predict"),
                (table, "create-recording-table"),
                (inited, "init"),
            ):
                self.assertEqual(payload["command"], command)
                finished = self._wait_job(payload["id"])
                self.assertEqual(finished.status, JobStatus.COMPLETED)


class ModelsRouteTests(_Isolated):
    def test_models_unavailable(self) -> None:
        with patch("orcai_desktop_sidecar.main.orcai_available", return_value=False):
            listed = self._http(models_routes.models_list())
            detail = self._http(models_routes.models_detail("m"))
            compat = self._http(
                models_routes.models_compatibility(
                    ModelsCompatibilityBody(model_id="m", project_dir=str(self.home))
                )
            )
            imported = self._http(
                models_routes.models_import(
                    ModelsImportBody(source_dir=str(self.home), project_dir=str(self.home))
                )
            )
            exported = self._http(
                models_routes.models_export(
                    ModelsExportBody(model_id="m", dest_parent=str(self.home))
                )
            )
        for exc in (listed, detail, compat, imported, exported):
            self.assertEqual(exc.status_code, 503)

    def test_models_list_and_detail(self) -> None:
        model = self.home / "trained"
        self._write_model(model, "Keeper")
        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.model_studio_detail.list_builtin_models",
                return_value=[],
            ),
            patch(
                "orcai_desktop_sidecar.model_studio_detail.list_trained_models",
                return_value=[],
            ),
            _orcai_io(),
        ):
            listed = _run(models_routes.models_list(str(self.home)))
            self.assertIsInstance(listed["models"], list)
            missing = self._http(models_routes.models_detail("no-such-model"))
            detail = _run(models_routes.models_detail(str(model), str(self.home)))
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(detail["name"], "Keeper")
        self.assertIn("WH", detail["calls"])

    def test_models_compatibility(self) -> None:
        model = self.home / "compat-model"
        project = self.home / "compat-project"
        self._write_model(model, "Compat")
        project.mkdir()
        (project / "compat-project_orcai_parameter.json").write_text(
            json.dumps({"calls": ["WH"], "spectrogram": {"n_mels": 40}}),
            encoding="utf-8",
        )
        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.model_studio_list.list_builtin_models",
                return_value=[],
            ),
            patch(
                "orcai_desktop_sidecar.model_studio_list.list_trained_models",
                return_value=[],
            ),
        ):
            ok = _run(
                models_routes.models_compatibility(
                    ModelsCompatibilityBody(model_id=str(model), project_dir=str(project))
                )
            )
            missing = self._http(
                models_routes.models_compatibility(
                    ModelsCompatibilityBody(model_id="missing", project_dir=str(project))
                )
            )
        self.assertTrue(ok["checked"])
        self.assertTrue(ok["ok"])
        self.assertEqual(ok["model_calls"], ["WH"])
        self.assertEqual(missing.status_code, 404)

    def test_models_import_and_export(self) -> None:
        src = self.home / "src-model"
        project = self.home / "proj-model"
        self._write_model(src, "Portable")
        project.mkdir()
        with patch("orcai_desktop_sidecar.main.orcai_available", return_value=True):
            missing = self._http(
                models_routes.models_import(
                    ModelsImportBody(
                        source_dir=str(self.home / "no-dir"),
                        project_dir=str(project),
                    )
                )
            )
            empty = self.home / "empty-dir"
            empty.mkdir()
            invalid = self._http(
                models_routes.models_import(
                    ModelsImportBody(source_dir=str(empty), project_dir=str(project))
                )
            )
            bad_name = self._http(
                models_routes.models_import(
                    ModelsImportBody(
                        source_dir=str(src),
                        project_dir=str(project),
                        dest_name="a/b",
                    )
                )
            )
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(bad_name.status_code, 400)

        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.model_studio_io.list_builtin_models",
                return_value=[],
            ),
            patch(
                "orcai_desktop_sidecar.model_studio_list.list_builtin_models",
                return_value=[],
            ),
            patch(
                "orcai_desktop_sidecar.model_studio_list.list_trained_models",
                return_value=[],
            ),
            _orcai_io(),
        ):
            imported = _run(
                models_routes.models_import(
                    ModelsImportBody(
                        source_dir=str(src),
                        project_dir=str(project),
                        dest_name="copied",
                    )
                )
            )
            self.assertTrue((project / "models" / "copied" / "model.keras").is_file())
            again = self._http(
                models_routes.models_import(
                    ModelsImportBody(
                        source_dir=str(src),
                        project_dir=str(project),
                        dest_name="copied",
                    )
                )
            )
            parent = self.home / "export-here"
            parent.mkdir()
            exported = _run(
                models_routes.models_export(
                    ModelsExportBody(
                        model_id=str(project / "models" / "copied"),
                        dest_parent=str(parent),
                        project_dir=str(project),
                        dest_name="out",
                    )
                )
            )
            self.assertTrue((parent / "out" / "model.keras").is_file())
            duplicate = self._http(
                models_routes.models_export(
                    ModelsExportBody(
                        model_id=str(project / "models" / "copied"),
                        dest_parent=str(parent),
                        dest_name="out",
                    )
                )
            )
            no_parent = self._http(
                models_routes.models_export(
                    ModelsExportBody(
                        model_id=str(project / "models" / "copied"),
                        dest_parent=str(self.home / "missing-parent"),
                    )
                )
            )
            bad_export = self._http(
                models_routes.models_export(
                    ModelsExportBody(
                        model_id=str(project / "models" / "copied"),
                        dest_parent=str(parent),
                        dest_name="a/b",
                    )
                )
            )
            no_model = self._http(
                models_routes.models_export(
                    ModelsExportBody(model_id="missing-model", dest_parent=str(parent))
                )
            )
            with patch(
                "orcai_desktop_sidecar.model_studio_io.list_builtin_models",
                return_value=[
                    {
                        "id": "builtin",
                        "path": str(project / "models" / "copied"),
                        "name": "Builtin",
                    }
                ],
            ):
                builtin = self._http(
                    models_routes.models_export(
                        ModelsExportBody(
                            model_id=str(project / "models" / "copied"),
                            dest_parent=str(parent),
                            dest_name="fresh",
                        )
                    )
                )
        self.assertEqual(imported["model"]["name"], "Portable")
        self.assertEqual(again.status_code, 409)
        self.assertEqual(exported["name"], "Portable")
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(no_parent.status_code, 404)
        self.assertEqual(bad_export.status_code, 400)
        self.assertEqual(no_model.status_code, 404)
        self.assertEqual(builtin.status_code, 400)
        self.assertIn("Built-in", builtin.detail)


class MediaLabelRouteTests(_Isolated):
    def test_export_audacity_writes_file_and_returns_text(self) -> None:
        labels = self.home / "clip.txt"
        wav = self.home / "clip.wav"
        out = self.home / "out" / "labels.txt"
        self._write_labels(labels)
        self._write_wav(wav)
        with patch("orcai_desktop_sidecar.main.orcai_available", return_value=False):
            offline = self._http(
                media_labels.labels_export_audacity(
                    ExportAudacityParams(label_path=str(labels))
                )
            )
        self.assertEqual(offline.status_code, 503)
        with patch("orcai_desktop_sidecar.main.orcai_available", return_value=True):
            saved = _run(
                media_labels.labels_export_audacity(
                    ExportAudacityParams(
                        label_path=str(labels),
                        wav_path=str(wav),
                        output_path=str(out),
                    )
                )
            )
            inline = _run(
                media_labels.labels_export_audacity(
                    ExportAudacityParams(label_path=str(labels))
                )
            )
            missing = self._http(
                media_labels.labels_export_audacity(
                    ExportAudacityParams(label_path=str(self.home / "nope.txt"))
                )
            )
            bad = self._http(
                media_labels.labels_export_audacity(
                    ExportAudacityParams(label_path="relative.txt")
                )
            )
            denied = self._http(
                media_labels.labels_export_audacity(
                    ExportAudacityParams(
                        label_path=str(labels),
                        output_path="/usr/orcai-cov-export.txt",
                    )
                )
            )
        self.assertTrue(Path(saved["output_path"]).is_file())
        self.assertGreaterEqual(saved["line_count"], 1)
        self.assertIn("WH", Path(saved["output_path"]).read_text(encoding="utf-8"))
        self.assertIn("WH", inline["content"])
        self.assertEqual(inline["suggested_name"], "clip_audacity.txt")
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(denied.status_code, 403)

    def test_labels_preview_branches(self) -> None:
        labels = self.home / "prev.txt"
        wav = self.home / "prev.wav"
        self._write_labels(labels)
        self._write_wav(wav)
        blob = self.home / "blob.bin"
        blob.write_bytes(b"x")
        with patch("orcai_desktop_sidecar.main.orcai_available", return_value=False):
            offline = self._http(media_labels.labels_preview(str(labels)))
        self.assertEqual(offline.status_code, 503)
        with patch("orcai_desktop_sidecar.main.orcai_available", return_value=True):
            preview = _run(
                media_labels.labels_preview(
                    str(labels),
                    wav_path=str(wav),
                    compute_tf_bounds=False,
                )
            )
            missing = self._http(media_labels.labels_preview(str(self.home / "nope.txt")))
            bad = self._http(media_labels.labels_preview(str(blob)))
            denied = self._http(
                media_labels.labels_preview(str(labels), wav_path="/bin/ls")
            )
        self.assertEqual(preview["segment_count"], 1)
        self.assertEqual(preview["labels"], {"WH": 1})
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(denied.status_code, 403)


class EngineBranchTests(_Isolated):
    def test_ready_device_is_used_for_jobs(self) -> None:
        with engine._lock:
            engine._status = "ready"
            engine._device = "gpu"
        self.assertEqual(engine.configured_compute_device_for_jobs(), "gpu")

    def test_shutdown_swallows_connection_errors(self) -> None:
        conn = MagicMock()
        conn.poll.side_effect = OSError("poll failed")
        conn.close.side_effect = OSError("close failed")
        proc = MagicMock()
        proc.is_alive.return_value = False
        engine._engine_conn = conn
        engine._engine_proc = proc
        engine._active_device = "cpu"
        engine._shutdown_engine_process()
        self.assertIsNone(engine._engine_proc)
        self.assertIsNone(engine._engine_conn)
        self.assertIsNone(engine._active_device)
        conn.close.assert_called_once()

    def test_probe_cache_timeout_and_error_payloads(self) -> None:
        engine._probe_cache = {"tensorflow_version": "cached", "gpu_devices": ["g"]}
        cached = engine.tensorflow_accelerator_summary()
        self.assertEqual(cached["tensorflow_version"], "cached")
        cached["tensorflow_version"] = "mutated"
        self.assertEqual(engine._probe_cache["tensorflow_version"], "cached")

        engine._probe_cache = None
        proc = MagicMock()
        proc.is_alive.return_value = True
        ctx = MagicMock()
        ctx.Process.return_value = proc
        ctx.Queue.return_value = MagicMock()
        with patch.object(engine, "_mp_context", return_value=ctx):
            timed = engine.tensorflow_accelerator_summary()
            again = engine.tensorflow_accelerator_summary()
        self.assertEqual(timed["error"], "TensorFlow probe timed out")
        self.assertFalse(timed["gpu_available"])
        self.assertEqual(again["error"], "TensorFlow probe timed out")
        self.assertEqual(ctx.Process.call_count, 1)
        proc.terminate.assert_called_once()

        engine._probe_cache = None
        dead = MagicMock()
        dead.is_alive.return_value = False
        broken = MagicMock()
        broken.get_nowait.side_effect = RuntimeError("ipc down")
        ctx.Process.return_value = dead
        ctx.Queue.return_value = broken
        with patch.object(engine, "_mp_context", return_value=ctx):
            failed = engine.tensorflow_accelerator_summary()
        self.assertIn("ipc down", failed["error"])
        self.assertIsNone(failed["tensorflow_version"])

        engine._probe_cache = None
        payload_q = MagicMock()
        payload_q.get_nowait.return_value = {
            "ok": False,
            "error": "tf missing",
            "tensorflow_version": None,
            "gpu_devices": [],
        }
        ctx.Queue.return_value = payload_q
        with patch.object(engine, "_mp_context", return_value=ctx):
            explicit = engine.tensorflow_accelerator_summary()
        self.assertEqual(explicit["error"], "tf missing")

    def test_runtime_summary_hides_gpu_on_cpu_and_reports_it_on_gpu(self) -> None:
        engine._probe_cache = {
            "tensorflow_version": "2",
            "gpu_devices": ["metal0"],
            "gpu_backend": "metal",
            "accelerator_hint": "GPU",
            "gpu_available": True,
        }
        with engine._lock:
            engine._status = "ready"
            engine._device = "cpu"
            engine._gpu_devices = ["metal0"]
            engine._gpu_backend = "metal"
        cpu = engine._runtime_accelerator_summary()
        self.assertEqual(cpu["active_compute_device"], "cpu")
        self.assertEqual(cpu["gpu_devices"], [])
        self.assertFalse(cpu["gpu_available"])
        self.assertIsNone(cpu["gpu_backend"])

        with engine._lock:
            engine._device = "gpu"
        gpu = engine._runtime_accelerator_summary()
        self.assertEqual(gpu["active_compute_device"], "gpu")
        self.assertEqual(gpu["gpu_devices"], ["metal0"])
        self.assertEqual(gpu["gpu_backend"], "metal")
        self.assertTrue(gpu["gpu_available"])

        cached = engine.get_cached_accelerator_summary()
        self.assertEqual(cached["active_compute_device"], "gpu")
        self.assertEqual(engine._accel_summary_cache["gpu_devices"], ["metal0"])

    def test_refresh_clears_probe_cache_when_engine_is_idle(self) -> None:
        engine._status = "idle"
        engine._probe_cache = {"stale": True}
        engine._accel_summary_cache = {"old": True}
        with patch.object(
            engine,
            "_tensorflow_probe_subprocess",
            return_value={"tensorflow_version": "stub"},
        ) as probe:
            out = engine.get_cached_accelerator_summary(refresh=True)
        self.assertEqual(out["tensorflow_version"], "stub")
        self.assertIsNone(engine._probe_cache)
        probe.assert_called_once()

    def test_watch_timeout_exception_mismatch_and_ready(self) -> None:
        proc = MagicMock()
        proc.is_alive.return_value = True
        conn = MagicMock()
        conn.poll.return_value = False
        with engine._lock:
            engine._warmup_generation = 3
            engine._status = "warming"
        engine._watch_engine_process(proc, conn, 3)
        self.assertEqual(engine.engine_runtime_info()["engine"], "error")
        self.assertIn("timed out", engine.engine_runtime_info()["engine_error"])

        conn.poll.side_effect = BrokenPipeError("pipe")
        with engine._lock:
            engine._warmup_generation = 4
            engine._status = "warming"
        engine._watch_engine_process(proc, conn, 4)
        self.assertIn("pipe", engine.engine_runtime_info()["engine_error"] or "")

        conn.poll.side_effect = None
        conn.poll.return_value = True
        conn.recv.return_value = {"status": "ready", "device": "cpu", "gpu_devices": []}
        with engine._lock:
            engine._warmup_generation = 9
            engine._status = "warming"
            engine._active_device = None
        engine._watch_engine_process(proc, conn, 1)
        self.assertEqual(engine._status, "warming")
        self.assertIsNone(engine._active_device)

        conn.recv.return_value = {
            "status": "ready",
            "device": "gpu",
            "gpu_devices": ["gpu0"],
            "gpu_backend": "metal",
        }
        with engine._lock:
            engine._warmup_generation = 5
            engine._status = "warming"
            engine._device = "gpu"
        with (
            patch.object(
                engine,
                "get_cached_accelerator_summary",
                return_value={"tensorflow_version": "1"},
            ) as cached,
            patch.object(engine.threading, "Thread") as thread_cls,
        ):
            engine._watch_engine_process(proc, conn, 5)
        self.assertEqual(engine._status, "ready")
        self.assertEqual(engine._gpu_devices, ["gpu0"])
        self.assertEqual(engine._gpu_backend, "metal")
        self.assertEqual(engine._active_device, "gpu")
        cached.assert_called_once()
        thread_cls.return_value.start.assert_called_once()

    def test_watchdog_generation_status_and_exit(self) -> None:
        proc = MagicMock()
        proc.is_alive.return_value = False
        with patch.object(engine.time, "sleep", return_value=None):
            with engine._lock:
                engine._warmup_generation = 5
                engine._status = "ready"
                engine._error = None
            engine._engine_process_watchdog(proc, 1)
            self.assertEqual(engine._status, "ready")
            self.assertIsNone(engine._error)

            with engine._lock:
                engine._warmup_generation = 5
                engine._status = "warming"
            engine._engine_process_watchdog(proc, 5)
            self.assertEqual(engine._status, "warming")

            def bump_and_die() -> bool:
                engine._warmup_generation += 1
                return False

            proc.is_alive.side_effect = bump_and_die
            with engine._lock:
                engine._warmup_generation = 8
                engine._status = "ready"
                engine._error = None
            engine._engine_process_watchdog(proc, 8)
            self.assertEqual(engine._status, "ready")
            self.assertIsNone(engine._error)

            proc.is_alive.side_effect = [True, False]
            with engine._lock:
                engine._warmup_generation = 2
                engine._status = "ready"
                engine._error = None
            engine._engine_process_watchdog(proc, 2)
        self.assertEqual(engine._status, "error")
        self.assertIn("exited unexpectedly", engine._error or "")

    def test_start_when_orcai_is_missing(self) -> None:
        with patch("orcai_desktop_sidecar.runner.orcai_available", return_value=False):
            engine.start_engine_warmup("gpu")
        info = engine.engine_runtime_info()
        self.assertEqual(info["engine"], "unavailable")
        self.assertIn("not installed", info["engine_error"])
        self.assertEqual(info["engine_stage"], "error")


class JobCreateRouteTests(_Isolated):
    def test_orcai_missing_and_missing_annotations(self) -> None:
        from orcai_desktop_sidecar.job_create_route import jobs_create

        with patch("orcai_desktop_sidecar.main.orcai_available", return_value=False):
            with self.assertRaises(HTTPException) as offline:
                jobs_create(CreateJobRequest(command="predict", params={}))
        self.assertEqual(offline.exception.status_code, 503)

        project = self.home / "bare"
        (project / "recordings").mkdir(parents=True)
        (project / "recordings" / "a.wav").write_bytes(b"RIFF")
        with patch("orcai_desktop_sidecar.main.orcai_available", return_value=True):
            with self.assertRaises(HTTPException) as blocked:
                jobs_create(
                    CreateJobRequest(
                        command="train",
                        params={"project_dir": str(project)},
                    )
                )
        self.assertEqual(blocked.exception.status_code, 409)
        self.assertEqual(blocked.exception.detail, "no_annotations")

    def test_inprocess_finalize_paths(self) -> None:
        from orcai_desktop_sidecar.job_create_route import jobs_create
        from orcai_desktop_sidecar.job_queue import JobScheduler

        sched = JobScheduler(max_concurrent=1)
        self.addCleanup(lambda: sched.stop(wait=True, timeout=1.0))
        sched_patch = patch(
            "orcai_desktop_sidecar.job_queue.get_scheduler",
            lambda max_concurrent=1: sched,
        )
        sched_patch.start()
        self.addCleanup(sched_patch.stop)

        fresh_lock = patch(
            "orcai_desktop_sidecar.job_create_route.inprocess_job_lock",
            threading.Lock(),
        )
        fresh_lock.start()
        self.addCleanup(fresh_lock.stop)

        dropped_ids: list[str] = []

        def drop(job_id: str, command: str, params: dict) -> None:
            dropped_ids.append(job_id)
            _drop_job_row(job_id)

        def cancel_only(job_id: str, command: str, params: dict) -> None:
            from orcai_desktop_sidecar.job_cancel import request_cancel

            request_cancel(job_id)

        def already_done(job_id: str, command: str, params: dict) -> None:
            set_status(job_id, JobStatus.COMPLETED, result={"done": True})

        state = {"id": None}

        def arm(job_id: str, command: str, params: dict) -> None:
            state["id"] = job_id

        def sleep_then_complete(_seconds: float) -> None:
            if state["id"]:
                set_status(state["id"], JobStatus.COMPLETED, result={"mid": True})

        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_worker.run_job_in_worker",
                side_effect=drop,
            ),
            patch("orcai_desktop_sidecar.jobs.get_job", return_value=None),
        ):
            dropped = jobs_create(CreateJobRequest(command="init", params={}))
            self._wait_until(lambda: dropped["id"] in dropped_ids)
        self.assertIn(dropped["id"], dropped_ids)

        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_worker.run_job_in_worker",
                side_effect=cancel_only,
            ),
        ):
            cancelled = jobs_create(CreateJobRequest(command="init", params={}))
            finished = self._wait_job(cancelled["id"])
        self.assertEqual(finished.status, JobStatus.CANCELLED)
        self.assertEqual(finished.exit_code, 130)
        self.assertEqual(finished.error, "Cancelled by user")

        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_worker.run_job_in_worker",
                side_effect=already_done,
            ),
        ):
            done = jobs_create(CreateJobRequest(command="init", params={}))
            finished = self._wait_job(done["id"])
        self.assertEqual(finished.result, {"done": True})
        self.assertNotIn("status recovered", "\n".join(finished.log))

        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_worker.run_job_in_worker",
                side_effect=arm,
            ),
            patch(
                "orcai_desktop_sidecar.job_create_route.time.sleep",
                side_effect=sleep_then_complete,
            ),
        ):
            mid = jobs_create(CreateJobRequest(command="init", params={}))
            finished = self._wait_job(mid["id"])
        self.assertEqual(finished.result, {"mid": True})
        self.assertNotIn("status recovered", "\n".join(finished.log))

        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_worker.run_job_in_worker",
                return_value=None,
            ),
            patch("orcai_desktop_sidecar.job_create_route.time.sleep", return_value=None),
        ):
            recovered = jobs_create(CreateJobRequest(command="init", params={}))
            finished = self._wait_job(recovered["id"])
        self.assertEqual(finished.status, JobStatus.COMPLETED)
        self.assertEqual(finished.exit_code, 0)
        self.assertIn("status recovered", "\n".join(finished.log))

    def test_inprocess_train_holds_and_releases_sleep(self) -> None:
        from orcai_desktop_sidecar.job_create_route import jobs_create

        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_worker.run_job_in_worker",
                side_effect=_complete_worker,
            ),
            patch("orcai_desktop_sidecar.sleep_prevent.hold_keep_awake") as hold,
            patch("orcai_desktop_sidecar.sleep_prevent.release_keep_awake") as release,
        ):
            payload = jobs_create(
                CreateJobRequest(command="train", params={"data_dir": str(self.home)})
            )
            finished = self._wait_job(payload["id"])
        self.assertEqual(finished.status, JobStatus.COMPLETED)
        hold.assert_called_with(payload["id"])
        release.assert_called_with(payload["id"])

    def test_start_worker_respects_cancel_before_spawn(self) -> None:
        from orcai_desktop_sidecar.job_cancel import request_cancel
        from orcai_desktop_sidecar.job_create_route import jobs_create
        from orcai_desktop_sidecar.job_queue import get_scheduler

        ctx = MagicMock()
        sched = get_scheduler()

        def submit_cancelled(job_id, command, params, start_fn, **_kwargs):
            set_status(job_id, JobStatus.CANCELLED, error="Cancelled by user")
            start_fn(job_id, command, params)

        def submit_flag(job_id, command, params, start_fn, **_kwargs):
            request_cancel(job_id)
            start_fn(job_id, command, params)

        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_create_route.multiprocessing.get_context",
                return_value=ctx,
            ),
            patch.object(sched, "submit", side_effect=submit_cancelled),
        ):
            stopped = jobs_create(
                CreateJobRequest(command="import-annotations", params={})
            )
        self.assertEqual(get_job(stopped["id"]).status, JobStatus.CANCELLED)
        ctx.Process.assert_not_called()

        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_create_route.multiprocessing.get_context",
                return_value=ctx,
            ),
            patch.object(sched, "submit", side_effect=submit_flag),
        ):
            flagged = jobs_create(
                CreateJobRequest(command="import-annotations", params={})
            )
        self.assertEqual(get_job(flagged["id"]).status, JobStatus.PENDING)
        ctx.Process.assert_not_called()

    def test_subprocess_start_failure_and_exit_codes(self) -> None:
        from orcai_desktop_sidecar.job_create_route import jobs_create

        def ctx_for(exitcode, start_error=None):
            proc = MagicMock()
            proc.exitcode = exitcode
            proc.is_alive.return_value = False
            if start_error is not None:
                proc.start.side_effect = start_error
            ctx = MagicMock()
            ctx.Process.return_value = proc
            return ctx, proc

        fail_ctx, _proc = ctx_for(1, RuntimeError("spawn denied"))
        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_create_route.multiprocessing.get_context",
                return_value=fail_ctx,
            ),
        ):
            failed = jobs_create(
                CreateJobRequest(command="import-annotations", params={})
            )
            finished = self._wait_job(failed["id"])
        self.assertEqual(finished.status, JobStatus.FAILED)
        self.assertIn("Could not start worker", finished.error)
        self.assertIn("spawn denied", "\n".join(finished.log))

        none_ctx, _proc = ctx_for(None)
        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_create_route.multiprocessing.get_context",
                return_value=none_ctx,
            ),
            patch("orcai_desktop_sidecar.job_create_route.time.sleep", return_value=None),
        ):
            quiet = jobs_create(
                CreateJobRequest(command="import-annotations", params={})
            )
            finished = self._wait_job(quiet["id"])
        self.assertEqual(finished.status, JobStatus.FAILED)
        self.assertEqual(finished.error, "Job worker exited before updating status")
        self.assertEqual(finished.exit_code, 1)
        self.assertIsNotNone(finished.started_at)

        code_ctx, _proc = ctx_for(4)
        with (
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_create_route.multiprocessing.get_context",
                return_value=code_ctx,
            ),
            patch("orcai_desktop_sidecar.job_create_route.time.sleep", return_value=None),
        ):
            coded = jobs_create(
                CreateJobRequest(command="import-annotations", params={})
            )
            finished = self._wait_job(coded["id"])
        self.assertEqual(finished.exit_code, 4)
        self.assertIn("exit code 4", finished.error)

        train_ctx, _proc = ctx_for(0)
        os.environ["ORCAI_COMPUTE_DEVICE"] = "cpu"
        with (
            patch.dict(os.environ, {"ORCAI_FORCE_INPROCESS_JOBS": ""}, clear=False),
            patch("orcai_desktop_sidecar.main.orcai_available", return_value=True),
            patch(
                "orcai_desktop_sidecar.job_create_route.multiprocessing.get_context",
                return_value=train_ctx,
            ),
            patch("orcai_desktop_sidecar.job_create_route.time.sleep", return_value=None),
            patch("orcai_desktop_sidecar.sleep_prevent.hold_keep_awake") as hold,
            patch("orcai_desktop_sidecar.sleep_prevent.release_keep_awake") as release,
        ):
            trained = jobs_create(
                CreateJobRequest(command="train", params={"data_dir": str(self.home)})
            )
            finished = self._wait_job(trained["id"])
            self._wait_prefix(f"watch-{trained['id'][:8]}")
        self.assertEqual(finished.status, JobStatus.COMPLETED)
        self.assertEqual(os.environ.get("ORCAI_COMPUTE_DEVICE"), "cpu")
        hold.assert_called_with(trained["id"])
        release.assert_called_with(trained["id"])
        train_ctx.Process.assert_called_once()


class RunnerBranchTests(_Isolated):
    def setUp(self) -> None:
        super().setUp()
        self._handlers = dict(runner._HANDLERS)

    def tearDown(self) -> None:
        runner._HANDLERS.clear()
        runner._HANDLERS.update(self._handlers)
        super().tearDown()

    def _use(self, command: str, fn) -> None:
        runner._HANDLERS[command] = fn

    def test_absolute_created_files_skips_unreadable_paths(self) -> None:
        good = self.home / "made.txt"
        good.write_text("ok", encoding="utf-8")
        secret = self.home / "noaccess"
        secret.mkdir()
        hidden = secret / "hidden.txt"
        hidden.write_text("x", encoding="utf-8")
        secret.chmod(0)
        try:
            from_list = runner._absolute_created_files(
                {"created_files": [str(hidden), str(good)]}
            )
            from_keys = runner._absolute_created_files(
                {"output_path": str(hidden), "output_dir": str(self.home)}
            )
        finally:
            secret.chmod(0o755)
        self.assertEqual(from_list, [str(good.resolve())])
        self.assertIn(str(self.home.resolve()), from_keys)
        self.assertTrue(all("hidden.txt" not in item for item in from_keys))

    def test_run_job_cancelled_nondict_and_system_exit(self) -> None:
        good = self.home / "artifact.txt"
        good.write_text("a", encoding="utf-8")
        secret = self.home / "sealed"
        secret.mkdir()
        hidden = secret / "x.txt"
        hidden.write_text("z", encoding="utf-8")
        secret.chmod(0)

        def cancelled(_job_id: str, _params: dict):
            return {"cancelled": True, "created_files": [str(hidden), str(good)]}

        def scalar(_job_id: str, _params: dict):
            return 5

        def exit_code(_job_id: str, _params: dict):
            raise SystemExit(2)

        def exit_text(_job_id: str, _params: dict):
            raise SystemExit("bye")

        try:
            self._use("predict", cancelled)
            job = create_job("predict", {"recording_path": str(self.home / "a.wav")})
            runner.run_job(job.id, "predict", job.params)
            live = get_job(job.id)
            self.assertEqual(live.status, JobStatus.CANCELLED)
            self.assertEqual(live.exit_code, 130)
            self.assertTrue(live.result["incomplete"])
            self.assertIn(str(good.resolve()), live.result["created_files"])
            self.assertIn("Cancelled by user.", live.log)

            self._use("predict", scalar)
            job = create_job("predict", {})
            runner.run_job(job.id, "predict", {})
            live = get_job(job.id)
            self.assertEqual(live.status, JobStatus.COMPLETED)
            self.assertEqual(live.result["value"], 5)

            self._use("predict", exit_code)
            job = create_job("predict", {})
            runner.run_job(job.id, "predict", {})
            live = get_job(job.id)
            self.assertEqual(live.status, JobStatus.FAILED)
            self.assertEqual(live.exit_code, 2)
            self.assertIn("sys.exit", live.error)

            self._use("predict", exit_text)
            job = create_job("predict", {})
            runner.run_job(job.id, "predict", {})
            live = get_job(job.id)
            self.assertEqual(live.exit_code, 1)
            self.assertIn("bye", live.error)
        finally:
            secret.chmod(0o755)

    def test_run_job_cancel_keeps_partial_and_survives_lookup_errors(self) -> None:
        from orcai_desktop_sidecar.job_cancel import request_cancel

        job = create_job("predict", {})
        set_status(job.id, JobStatus.RUNNING, result={"partial": 1})
        request_cancel(job.id)
        runner.run_job(job.id, "predict", {})
        live = get_job(job.id)
        self.assertEqual(live.status, JobStatus.CANCELLED)
        self.assertEqual(live.result, {"partial": 1})
        self.assertIn("Cancelled by user.", live.log)

        job = create_job("predict", {})
        request_cancel(job.id)
        with patch(
            "orcai_desktop_sidecar.jobs.get_job",
            side_effect=RuntimeError("db down"),
        ):
            runner.run_job(job.id, "predict", {})
        live = get_job(job.id)
        self.assertEqual(live.status, JobStatus.CANCELLED)
        self.assertIsNone(live.result)

    def test_pipeline_fingerprint_is_pinned_and_errors_are_ignored(self) -> None:
        project = self.home / "train-proj"
        project.mkdir()
        param = project / "orcai_parameter.json"
        param.write_text(json.dumps({"calls": ["WH"], "spectrogram": {}}), encoding="utf-8")

        def ok(_job_id: str, _params: dict):
            return {"created_files": []}

        self._use("create-spectrograms", ok)
        job = create_job(
            "create-spectrograms",
            {"project_dir": str(project), "orcai_parameter": str(param)},
        )
        runner.run_job(job.id, "create-spectrograms", job.params)
        fps = project / ".orcai_desktop" / "pipeline_param_fps.json"
        self.assertTrue(fps.is_file())
        saved = json.loads(fps.read_text(encoding="utf-8"))
        self.assertIn("create-spectrograms", saved)
        self.assertEqual(get_job(job.id).status, JobStatus.COMPLETED)

        with patch(
            "orcai_desktop_sidecar.train_pipeline.record_step_param_fingerprint",
            side_effect=RuntimeError("pin failed"),
        ):
            job = create_job(
                "create-spectrograms",
                {"project_dir": str(project), "orcai_parameter": str(param)},
            )
            runner.run_job(job.id, "create-spectrograms", job.params)
        self.assertEqual(get_job(job.id).status, JobStatus.COMPLETED)

    def test_record_prediction_skips_cancel_and_writes_both_databases(self) -> None:
        from orcai_desktop_sidecar.store import project_db_path

        job = create_job("predict", {})
        set_status(job.id, JobStatus.CANCELLED)
        self.assertIsNone(
            runner._record_prediction_result(
                "predict",
                job.id,
                {"label_path": str(self.home / "a.txt")},
                {},
            )
        )
        self.assertEqual(_prediction_labels(), [])

        project = self.home / "pred-proj"
        project.mkdir()
        job = create_job("predict", {"project_dir": str(project)})
        label = str(self.home / "pred.txt")
        self.assertIsNone(
            runner._record_prediction_result(
                "predict",
                job.id,
                {"label_path": label, "wav_path": str(self.home / "a.wav"), "model": "m"},
                {"project_dir": str(project), "recording_path": str(self.home / "a.wav")},
            )
        )
        self.assertEqual(_prediction_labels(), [label])
        self.assertEqual(_prediction_labels(project_db_path(project)), [label])

        with patch(
            "orcai_desktop_sidecar.store.record_prediction",
            side_effect=sqlite3.OperationalError("locked"),
        ):
            self.assertIsNone(
                runner._record_prediction_result(
                    "filter-predictions",
                    job.id,
                    {"label_path": str(self.home / "other.txt")},
                    {"project_dir": str(project)},
                )
            )
        self.assertEqual(_prediction_labels(), [label])

    def test_orcai_available_true_and_false(self) -> None:
        module = types.ModuleType("orcai")
        with patch.dict(sys.modules, {"orcai": module}):
            self.assertTrue(runner.orcai_available())
        with patch.dict(sys.modules, {"orcai": None}):
            self.assertFalse(runner.orcai_available())


class JobCancelTests(_Isolated):
    def test_request_and_check_cancel(self) -> None:
        self.assertFalse(job_cancel.request_cancel("missing"))
        event = job_cancel.register("flagged")
        self.assertTrue(job_cancel.request_cancel("flagged"))
        self.assertTrue(event.is_set())
        with self.assertRaises(job_cancel.JobCancelled):
            job_cancel.check("flagged")

        job = create_job("init", {})
        set_status(job.id, JobStatus.CANCELLED)
        job_cancel.clear(job.id)
        with self.assertRaises(job_cancel.JobCancelled):
            job_cancel.check(job.id)

    def test_register_worker_replaces_a_live_process(self) -> None:
        old = MagicMock()
        old.is_alive.return_value = True
        old.pid = 0
        new = MagicMock()
        new.is_alive.return_value = False
        new.pid = 0
        job_cancel.register_worker("swap", old)
        with patch("orcai_desktop_sidecar.job_cancel.os.killpg") as killpg:
            job_cancel.register_worker("swap", new)
        self.assertIs(job_cancel._workers["swap"], new)
        old.join.assert_called()
        killpg.assert_not_called()

    def test_terminate_immediate_graceful_and_command_lookup(self) -> None:
        heavy = create_job("train", {})
        proc = MagicMock()
        proc.pid = 0
        proc.is_alive.return_value = True
        job_cancel.register_worker(heavy.id, proc)
        self.assertTrue(job_cancel.terminate_worker(heavy.id))
        proc.kill.assert_called()

        light = create_job("init", {})
        self.assertFalse(job_cancel._command_wants_immediate_kill(light.id))
        graceful = MagicMock()
        graceful.pid = 0
        graceful.is_alive.return_value = True
        job_cancel.register_worker(light.id, graceful)
        self.assertTrue(job_cancel.terminate_worker(light.id, immediate=False))
        graceful.terminate.assert_called()
        graceful.kill.assert_called()

        broken = MagicMock()
        broken.pid = 0
        broken.is_alive.return_value = True
        job_cancel.register_worker("boom", broken)
        with patch(
            "orcai_desktop_sidecar.jobs.get_job",
            side_effect=RuntimeError("db"),
        ):
            self.assertTrue(job_cancel._command_wants_immediate_kill("boom"))
            self.assertTrue(job_cancel.terminate_worker("boom"))
        broken.kill.assert_called()

        waiting = MagicMock()
        state = {"n": 0}

        def alive() -> bool:
            state["n"] += 1
            return state["n"] == 1

        waiting.is_alive.side_effect = alive
        job_cancel.register_worker("wait", waiting)
        self.assertTrue(job_cancel.wait_worker_stopped("wait", timeout=0.2))
        waiting.join.assert_called()

    def test_kill_process_tree_signal_paths(self) -> None:
        with patch("orcai_desktop_sidecar.job_cancel.os.killpg") as killpg:
            with patch("orcai_desktop_sidecar.job_cancel.os.kill") as kill:
                job_cancel._kill_process_tree(None)
                job_cancel._kill_process_tree(0)
                job_cancel._kill_process_tree(-3)
                killpg.assert_not_called()
                kill.assert_not_called()
                job_cancel._kill_process_tree(424242)
                killpg.assert_called_once()
                kill.assert_not_called()

        with patch(
            "orcai_desktop_sidecar.job_cancel.os.killpg",
            side_effect=OSError("pg"),
        ):
            with patch("orcai_desktop_sidecar.job_cancel.os.kill") as kill:
                job_cancel._kill_process_tree(424242)
                kill.assert_called_once()

        with patch(
            "orcai_desktop_sidecar.job_cancel.os.killpg",
            side_effect=ProcessLookupError("gone"),
        ):
            with patch(
                "orcai_desktop_sidecar.job_cancel.os.kill",
                side_effect=ProcessLookupError("gone"),
            ):
                job_cancel._kill_process_tree(424242)


class SleepPreventTests(_Isolated):
    def test_macos_start_stop_and_reset(self) -> None:
        proc = MagicMock()
        proc.poll.return_value = None
        with patch(
            "orcai_desktop_sidecar.sleep_prevent.subprocess.Popen",
            return_value=proc,
        ) as popen:
            self.assertTrue(sleep_prevent._start_macos())
            self.assertTrue(sleep_prevent._start_macos())
            self.assertEqual(popen.call_count, 1)

        sleep_prevent._caffeinate_proc = None
        self.assertIsNone(sleep_prevent._stop_macos())

        with patch(
            "orcai_desktop_sidecar.sleep_prevent.subprocess.Popen",
            side_effect=OSError("no caffeinate"),
        ):
            self.assertFalse(sleep_prevent._start_macos())
        self.assertIsNone(sleep_prevent._caffeinate_proc)

        timed = MagicMock()
        timed.wait.side_effect = __import__("subprocess").TimeoutExpired("caffeinate", 2)
        sleep_prevent._caffeinate_proc = timed
        sleep_prevent._stop_macos()
        timed.terminate.assert_called_once()
        timed.kill.assert_called_once()
        self.assertIsNone(sleep_prevent._caffeinate_proc)

        broken = MagicMock()
        broken.terminate.side_effect = OSError("stop failed")
        sleep_prevent._caffeinate_proc = broken
        sleep_prevent._stop_macos()
        self.assertIsNone(sleep_prevent._caffeinate_proc)

        held = MagicMock()
        held.poll.return_value = None
        held.wait.side_effect = __import__("subprocess").TimeoutExpired("caffeinate", 2)
        with patch(
            "orcai_desktop_sidecar.sleep_prevent.subprocess.Popen",
            return_value=held,
        ):
            sleep_prevent.hold_keep_awake("job-hold")
            self.assertTrue(sleep_prevent.is_keep_awake_active())
            reset_keep_awake_for_tests()
        self.assertFalse(sleep_prevent.is_keep_awake_active())
        held.terminate.assert_called()

    def test_windows_execution_state(self) -> None:
        kernel = MagicMock()
        kernel.SetThreadExecutionState.return_value = 1
        windll = types.SimpleNamespace(kernel32=kernel)
        fake_ctypes = types.ModuleType("ctypes")
        fake_ctypes.windll = windll
        with patch.dict(sys.modules, {"ctypes": fake_ctypes}):
            with patch("orcai_desktop_sidecar.sleep_prevent.sys.platform", "win32"):
                self.assertTrue(sleep_prevent._start_windows())
                sleep_prevent.hold_keep_awake("win-job")
                self.assertTrue(sleep_prevent.is_keep_awake_active())
                sleep_prevent.release_keep_awake("win-job")
                self.assertFalse(sleep_prevent.is_keep_awake_active())
            self.assertGreaterEqual(kernel.SetThreadExecutionState.call_count, 2)

        kernel.SetThreadExecutionState.side_effect = OSError("state")
        with patch.dict(sys.modules, {"ctypes": fake_ctypes}):
            self.assertFalse(sleep_prevent._start_windows())
            sleep_prevent._stop_windows()

        with patch.dict(sys.modules, {"ctypes": None}):
            self.assertFalse(sleep_prevent._start_windows())
            sleep_prevent._stop_windows()


class _OrcaiIo:
    def __enter__(self):
        self._saved: dict[str, object] = {}
        try:
            import orcai.io  # noqa: F401

            self._stub = False
            return self
        except ImportError:
            self._stub = True
        sentinel = object()
        for key in ("orcai", "orcai.io"):
            self._saved[key] = sys.modules.pop(key, sentinel)
        orcai_mod = types.ModuleType("orcai")
        io_mod = types.ModuleType("orcai.io")

        def read_json(path):
            return json.loads(Path(path).read_text(encoding="utf-8"))

        io_mod.read_json = read_json
        orcai_mod.io = io_mod
        sys.modules["orcai"] = orcai_mod
        sys.modules["orcai.io"] = io_mod
        self._sentinel = sentinel
        return self

    def __exit__(self, *_exc) -> None:
        if not self._stub:
            return
        for key, previous in self._saved.items():
            if previous is self._sentinel:
                sys.modules.pop(key, None)
            else:
                sys.modules[key] = previous


def _orcai_io() -> _OrcaiIo:
    return _OrcaiIo()


if __name__ == "__main__":
    unittest.main()
