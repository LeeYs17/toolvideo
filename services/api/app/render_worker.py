from __future__ import annotations

import json
import os
import queue
import shutil
import subprocess
import threading
from collections import deque
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import update

from app.database import SessionLocal
from app.media_service import MEDIA_STORAGE_ROOT
from app.models import RenderJob
from app.render_engine import RenderPlan, RenderValidationError, build_ffmpeg_args, progress_percent


def now() -> datetime:
    return datetime.now(timezone.utc)


class RenderWorker:
    def __init__(self) -> None:
        self._queue: queue.Queue[str | None] = queue.Queue()
        self._thread: threading.Thread | None = None
        self._processes: dict[str, subprocess.Popen[str]] = {}
        self._lock = threading.Lock()

    def start(self, recover_interrupted: bool = False) -> None:
        if self._thread and self._thread.is_alive():
            return
        if recover_interrupted:
            with SessionLocal() as db:
                for job in db.query(RenderJob).filter(RenderJob.status.in_(("queued", "running"))).all():
                    job.status = "failed"; job.current_step = "interrupted"; job.error_code = "RENDER_INTERRUPTED"; job.error_message = "Render was interrupted by a backend restart."; job.finished_at = now()
                db.commit()
        self._thread = threading.Thread(target=self._run, name="local-render-worker", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        with self._lock:
            processes = list(self._processes.values())
        for process in processes:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=2)
        self._queue.put(None)
        if self._thread:
            self._thread.join(timeout=3)

    def enqueue(self, render_id: str) -> None:
        self.start(); self._queue.put(render_id)

    def cancel(self, render_id: str) -> None:
        with self._lock:
            process = self._processes.get(render_id)
        if process and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=2)

    def _run(self) -> None:
        while True:
            render_id = self._queue.get()
            if render_id is None:
                return
            try:
                self._render(render_id)
            except Exception:  # worker isolation: never crash the API or queue
                with SessionLocal() as db:
                    job = db.get(RenderJob, render_id)
                    if job and job.status in {"queued", "running"}:
                        job.status = "failed"; job.current_step = "failed"; job.error_code = "RENDER_WORKER_ERROR"; job.error_message = "The local render worker failed."; job.finished_at = now(); db.commit()

    def _render(self, render_id: str) -> None:
        with SessionLocal() as db:
            claimed = db.execute(
                update(RenderJob)
                .where(RenderJob.id == render_id, RenderJob.status == "queued")
                .values(status="running", progress=1, current_step="encoding", started_at=now())
            ).rowcount
            db.commit()
            if claimed != 1:
                return
            job = db.get(RenderJob, render_id)
            plan = RenderPlan.from_dict(json.loads(job.plan_json))
        ffmpeg = os.getenv("FFMPEG_PATH") or shutil.which("ffmpeg")
        if not ffmpeg:
            self._fail(render_id, "FFMPEG_NOT_AVAILABLE", "FFmpeg is not available.")
            return
        final_path = (MEDIA_STORAGE_ROOT / plan.output_relative_path).resolve()
        root = MEDIA_STORAGE_ROOT.resolve()
        try:
            final_path.relative_to(root)
        except ValueError:
            self._fail(render_id, "RENDER_STORAGE_ERROR", "Render output path is invalid.")
            return
        final_path.parent.mkdir(parents=True, exist_ok=True)
        temp_path = final_path.with_name("output.partial.mp4")
        self._remove_partial(temp_path)
        try:
            args = build_ffmpeg_args(plan, MEDIA_STORAGE_ROOT, temp_path, ffmpeg)
        except RenderValidationError as exc:
            self._fail(render_id, exc.code, str(exc))
            return
        if self._cancel_requested(render_id):
            self._cancelled(render_id, temp_path)
            return
        stderr_lines: deque[str] = deque(maxlen=40)
        process = subprocess.Popen(args, shell=False, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
        with self._lock:
            self._processes[render_id] = process
        if self._cancel_requested(render_id):
            self.cancel(render_id)
        stderr_thread = threading.Thread(target=lambda: stderr_lines.extend(process.stderr or []), daemon=True)
        stderr_thread.start()
        progress = 1.0
        assert process.stdout is not None
        for line in process.stdout:
            progress = progress_percent(line.strip(), plan.duration, progress)
            with SessionLocal() as db:
                current = db.get(RenderJob, render_id)
                if current and current.status == "running" and progress > current.progress:
                    current.progress = progress; db.commit()
        exit_code = process.wait()
        stderr_thread.join(timeout=1)
        with self._lock:
            self._processes.pop(render_id, None)
        with SessionLocal() as db:
            db.connection().exec_driver_sql("BEGIN IMMEDIATE")
            current = db.get(RenderJob, render_id)
            if not current:
                self._remove_partial(temp_path); db.rollback(); return
            if current.status != "running":
                self._remove_partial(temp_path); db.rollback(); return
            current.ffmpeg_exit_code = exit_code
            if current.cancellation_requested_at is not None or current.status == "cancelled":
                current.status = "cancelled"; current.current_step = "cancelled"; current.finished_at = now(); self._remove_partial(temp_path); db.commit(); return
            if exit_code != 0 or not temp_path.is_file() or temp_path.stat().st_size <= 0:
                current.status = "failed"; current.current_step = "failed"; current.error_code = "FFMPEG_FAILED"; current.error_message = "FFmpeg failed to render the timeline."; current.finished_at = now(); self._remove_partial(temp_path); db.commit(); return
            if final_path.exists():
                current.status = "failed"; current.error_code = "RENDER_STORAGE_ERROR"; current.error_message = "Render output already exists."; current.finished_at = now(); self._remove_partial(temp_path); db.commit(); return
            try:
                resolved_temp = temp_path.resolve()
                resolved_final = final_path.resolve()
                resolved_temp.relative_to(root); resolved_final.relative_to(root)
                if resolved_temp != temp_path.absolute() or resolved_final != final_path.absolute():
                    raise ValueError("Render path changed during execution")
                temp_path.replace(final_path)
                current.status = "succeeded"; current.progress = 100; current.current_step = "complete"; current.output_size_bytes = final_path.stat().st_size; current.finished_at = now(); db.commit()
            except ValueError:
                db.rollback()
                self._remove_partial(temp_path)
                self._remove_partial(final_path)
                self._fail(render_id, "RENDER_STORAGE_ERROR", "Render output path became invalid during execution.")
                return
            except Exception:
                db.rollback()
                self._remove_partial(temp_path)
                self._remove_partial(final_path)
                raise

    @staticmethod
    def _cancel_requested(render_id: str) -> bool:
        with SessionLocal() as db:
            job = db.get(RenderJob, render_id)
            return bool(job and (job.status == "cancelled" or job.cancellation_requested_at is not None))

    def _cancelled(self, render_id: str, temp_path: Path) -> None:
        with SessionLocal() as db:
            job = db.get(RenderJob, render_id)
            if job and job.status in {"queued", "running", "cancelled"}:
                job.status = "cancelled"; job.current_step = "cancelled"; job.finished_at = job.finished_at or now(); db.commit()
        self._remove_partial(temp_path)

    def _fail(self, render_id: str, code: str, message: str) -> None:
        with SessionLocal() as db:
            job = db.get(RenderJob, render_id)
            if job and job.status in {"queued", "running"}:
                job.status = "failed"; job.current_step = "failed"; job.error_code = code; job.error_message = message; job.finished_at = now(); db.commit()

    @staticmethod
    def _remove_partial(path: Path) -> None:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass


render_worker = RenderWorker()
