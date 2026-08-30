import io
import json
import threading
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.database import SessionLocal
from app.main import app
from app.media_service import MEDIA_STORAGE_ROOT
from app.models import MediaAsset, RenderJob
from app.render_worker import RenderWorker, render_worker

client=TestClient(app)


def renderable_project(monkeypatch):
    project=client.post('/api/projects',json={'name':'Render API','width':320,'height':240,'fps':12,'duration':1}).json()
    buffer=io.BytesIO(); Image.new('RGB',(64,64),(200,20,30)).save(buffer,format='PNG')
    media=client.post(f"/api/projects/{project['id']}/media",files={'file':('still.png',buffer.getvalue(),'image/png')}).json()
    item={'id':'clip','clipId':'clip','mediaAssetId':media['id'],'mediaType':'image','timelineStart':0,'timelineEnd':1,'sourceStart':0,'sourceEnd':1,'start':0,'duration':1,'in':0,'out':1,'speed':1}
    saved=client.put(f"/api/projects/{project['id']}/timeline",json={'schema_version':1,'tracks':[{'id':'video','type':'video','items':[item]}],'settings':{'timelineEnd':1},'expected_version':0}).json()
    monkeypatch.setattr(render_worker,'enqueue',lambda _render_id: None)
    return project,saved


def test_create_list_get_and_cancel_queued_job(monkeypatch):
    project,timeline=renderable_project(monkeypatch)
    created=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']})
    assert created.status_code==202 and created.json()['status']=='queued' and 'output_relative_path' not in created.json()
    render_id=created.json()['id']
    assert client.get(f"/api/projects/{project['id']}/renders").json()[0]['id']==render_id
    assert client.get(f"/api/renders/{render_id}").json()['timeline_version']==timeline['timeline_version']
    cancelled=client.post(f"/api/renders/{render_id}/cancel"); assert cancelled.json()['status']=='cancelled'
    assert client.post(f"/api/renders/{render_id}/cancel").json()['status']=='cancelled'
    assert client.get(f"/api/renders/{render_id}/file").status_code==409


def test_render_version_conflict_and_empty_timeline(monkeypatch):
    project,timeline=renderable_project(monkeypatch)
    conflict=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'standard','expected_timeline_version':0})
    assert conflict.status_code==409 and conflict.json()['error']['code']=='TIMELINE_VERSION_CONFLICT'
    empty=client.post('/api/projects',json={'name':'Empty Render','width':320,'height':240,'fps':12,'duration':1}).json()
    response=client.post(f"/api/projects/{empty['id']}/renders",json={'preset':'standard','expected_timeline_version':0})
    assert response.status_code==422 and response.json()['error']['code']=='EMPTY_TIMELINE'
    invalid=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'standard','expected_timeline_version':timeline['timeline_version'],'filename':'../escape.mp4'})
    assert invalid.status_code==422


def test_queued_plan_is_unchanged_after_timeline_edit(monkeypatch):
    project,timeline=renderable_project(monkeypatch); created=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'standard','expected_timeline_version':timeline['timeline_version']}).json()
    changed=client.put(f"/api/projects/{project['id']}/timeline",json={'schema_version':1,'tracks':[],'settings':{},'expected_version':timeline['timeline_version']}); assert changed.status_code==200
    with SessionLocal() as db:
        record=db.get(RenderJob,created['id']); plan=json.loads(record.plan_json)
        assert record.timeline_version==timeline['timeline_version'] and plan['visual_segments'][0]['timeline_end']==1


def test_missing_ffmpeg_is_reported_without_creating_job(monkeypatch):
    project,timeline=renderable_project(monkeypatch)
    monkeypatch.setattr('app.main.shutil.which',lambda _name: None)
    response=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'standard','expected_timeline_version':timeline['timeline_version']})
    assert response.status_code==503 and response.json()['error']['code']=='FFMPEG_NOT_AVAILABLE'


def test_cancel_running_marks_request_and_targets_worker(monkeypatch):
    project,timeline=renderable_project(monkeypatch); job=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json()
    with SessionLocal() as db:
        record=db.get(RenderJob,job['id']); record.status='running'; db.commit()
    cancel=Mock(wraps=render_worker.cancel); monkeypatch.setattr(render_worker,'cancel',cancel); response=client.post(f"/api/renders/{job['id']}/cancel")
    assert response.status_code==200 and response.json()['current_step']=='cancelling' and response.json()['cancellation_requested_at']
    assert cancel.call_args.args==(job['id'],)


def test_cancel_does_not_rewrite_succeeded_or_failed_jobs(monkeypatch):
    project,timeline=renderable_project(monkeypatch)
    for terminal in ('succeeded','failed'):
        job=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json()
        with SessionLocal() as db:
            record=db.get(RenderJob,job['id']); record.status=terminal; record.current_step=terminal; db.commit()
        response=client.post(f"/api/renders/{job['id']}/cancel").json(); assert response['status']==terminal and response['current_step']==terminal and response['cancellation_requested_at'] is None


def test_download_succeeded_and_reject_path_traversal(monkeypatch):
    project,timeline=renderable_project(monkeypatch)
    job=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'high','expected_timeline_version':timeline['timeline_version']}).json()
    with SessionLocal() as db:
        record=db.get(RenderJob,job['id']); output=MEDIA_STORAGE_ROOT/record.output_relative_path; output.parent.mkdir(parents=True,exist_ok=True); output.write_bytes(b'mp4'); record.status='succeeded'; record.progress=100; db.commit()
    response=client.get(f"/api/renders/{job['id']}/file"); assert response.status_code==200 and response.headers['content-type'].startswith('video/mp4')
    with SessionLocal() as db:
        record=db.get(RenderJob,job['id']); record.output_relative_path='../outside.mp4'; db.commit()
    response=client.get(f"/api/renders/{job['id']}/file"); assert response.status_code==422 and response.json()['error']['code']=='INVALID_MEDIA_PATH'


def test_download_cannot_point_at_another_jobs_output(monkeypatch):
    project,timeline=renderable_project(monkeypatch); first=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json(); second=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json()
    with SessionLocal() as db:
        one=db.get(RenderJob,first['id']); two=db.get(RenderJob,second['id']); output=MEDIA_STORAGE_ROOT/two.output_relative_path; output.parent.mkdir(parents=True,exist_ok=True); output.write_bytes(b'other'); one.status='succeeded'; one.output_relative_path=two.output_relative_path; db.commit()
    response=client.get(f"/api/renders/{first['id']}/file"); assert response.status_code==422 and response.json()['error']['code']=='INVALID_MEDIA_PATH'


def test_worker_ffmpeg_failure_and_restart_interruption(monkeypatch):
    project,timeline=renderable_project(monkeypatch); job=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json()
    class FailedProcess:
        stdout=iter(['out_time_us=1000\n']); stderr=iter(['bounded diagnostic\n']);
        def wait(self,timeout=None): return 1
        def poll(self): return 1
    popen=Mock(side_effect=lambda *args,**kwargs: FailedProcess()); monkeypatch.setattr('app.render_worker.subprocess.Popen',popen)
    worker=RenderWorker(); worker._render(job['id'])
    with SessionLocal() as db:
        record=db.get(RenderJob,job['id']); assert record.status=='failed' and record.error_code=='FFMPEG_FAILED'
    worker._render(job['id']); assert popen.call_count==1
    with SessionLocal() as db:
        record=db.get(RenderJob,job['id'])
        record.status='running'; record.error_code=None; db.commit()
    worker.start(recover_interrupted=True); worker.stop()
    with SessionLocal() as db:
        record=db.get(RenderJob,job['id']); assert record.status=='failed' and record.error_code=='RENDER_INTERRUPTED'


def test_media_removed_after_queue_fails_with_specific_code(monkeypatch):
    project,timeline=renderable_project(monkeypatch); job=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json()
    with SessionLocal() as db:
        media=db.query(MediaAsset).filter(MediaAsset.project_id==project['id']).one(); (MEDIA_STORAGE_ROOT/media.relative_path).unlink()
    RenderWorker()._render(job['id'])
    with SessionLocal() as db:
        record=db.get(RenderJob,job['id']); assert record.status=='failed' and record.error_code=='MEDIA_FILE_MISSING'


def test_startup_recovery_preserves_terminal_jobs_and_start_is_idempotent(monkeypatch):
    project,timeline=renderable_project(monkeypatch); ids=[]
    for status in ('succeeded','failed','cancelled'):
        job=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json(); ids.append((job['id'],status))
    with SessionLocal() as db:
        for render_id,status in ids: db.get(RenderJob,render_id).status=status
        db.commit()
    worker=RenderWorker(); worker.start(recover_interrupted=True); thread=worker._thread; worker.start(recover_interrupted=True); assert worker._thread is thread; worker.stop()
    with SessionLocal() as db:
        assert [(db.get(RenderJob,render_id).status) for render_id,_status in ids]==[status for _render_id,status in ids]


def test_worker_loop_continues_after_job_exception(monkeypatch):
    project,timeline=renderable_project(monkeypatch); ids=[client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json()['id'] for _ in range(2)]
    worker=RenderWorker(); completed=threading.Event(); calls=[]
    def render(render_id):
        calls.append(render_id)
        if render_id==ids[0]: raise RuntimeError('controlled failure')
        completed.set()
    monkeypatch.setattr(worker,'_render',render); worker.start(); worker.enqueue(ids[0]); worker.enqueue(ids[1]); assert completed.wait(2); worker.stop(); assert calls==ids
    with SessionLocal() as db: assert db.get(RenderJob,ids[0]).status=='failed'


def test_worker_shutdown_terminates_registered_process():
    class Process:
        terminated=False
        def poll(self): return None if not self.terminated else 1
        def terminate(self): self.terminated=True
        def wait(self,timeout=None): return 1
    worker=RenderWorker(); process=Process(); worker._processes['job']=process; worker.stop(); assert process.terminated is True


def test_cancel_requested_during_plan_build_prevents_ffmpeg_start(monkeypatch):
    project,timeline=renderable_project(monkeypatch); job=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json()
    def cancel_during_build(*_args,**_kwargs):
        with SessionLocal() as db:
            record=db.get(RenderJob,job['id']); record.cancellation_requested_at=record.created_at; record.current_step='cancelling'; db.commit()
        return ['ffmpeg']
    popen=Mock(); monkeypatch.setattr('app.render_worker.build_ffmpeg_args',cancel_during_build); monkeypatch.setattr('app.render_worker.subprocess.Popen',popen)
    RenderWorker()._render(job['id'])
    with SessionLocal() as db: assert db.get(RenderJob,job['id']).status=='cancelled'
    popen.assert_not_called()


def test_worker_and_download_reject_output_symlink_escape(monkeypatch,tmp_path):
    project,timeline=renderable_project(monkeypatch); job=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json()
    with SessionLocal() as db:
        record=db.get(RenderJob,job['id']); output=MEDIA_STORAGE_ROOT/record.output_relative_path; output.parent.mkdir(parents=True,exist_ok=True)
    outside=tmp_path/'outside.mp4'; outside.write_bytes(b'outside')
    try:
        output.symlink_to(outside)
    except OSError as exc:
        pytest.skip(f'symlink fixture is unavailable: {exc}')
    try:
        RenderWorker()._render(job['id'])
        with SessionLocal() as db:
            record=db.get(RenderJob,job['id']); assert record.status=='failed' and record.error_code=='RENDER_STORAGE_ERROR'; record.status='succeeded'; db.commit()
        response=client.get(f"/api/renders/{job['id']}/file"); assert response.status_code==422 and response.json()['error']['code']=='INVALID_MEDIA_PATH'
    finally:
        output.unlink(missing_ok=True)


@pytest.mark.parametrize(('terminal','error_code'),[('failed','CONTROLLED_FAILURE'),('cancelled',None),('succeeded',None)])
def test_finalization_never_overwrites_terminal_state(monkeypatch,terminal,error_code):
    project,timeline=renderable_project(monkeypatch); job=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json()
    def arguments(_plan,_root,temp_path,_ffmpeg):
        temp_path.parent.mkdir(parents=True,exist_ok=True); temp_path.write_bytes(b'complete'); return ['ffmpeg']
    class Process:
        stdout=iter(()); stderr=iter(())
        def poll(self): return 0
        def wait(self,timeout=None):
            with SessionLocal() as db:
                record=db.get(RenderJob,job['id']); record.status=terminal; record.current_step=terminal; record.error_code=error_code; db.commit()
            return 0
    monkeypatch.setattr('app.render_worker.build_ffmpeg_args',arguments); monkeypatch.setattr('app.render_worker.subprocess.Popen',lambda *_args,**_kwargs:Process())
    RenderWorker()._render(job['id'])
    with SessionLocal() as db:
        record=db.get(RenderJob,job['id']); output=MEDIA_STORAGE_ROOT/record.output_relative_path
        assert record.status==terminal and record.error_code==error_code and not output.exists() and not output.with_name('output.partial.mp4').exists()


def test_cancel_after_ffmpeg_exit_before_rename_removes_partial(monkeypatch):
    project,timeline=renderable_project(monkeypatch); job=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':timeline['timeline_version']}).json()
    def arguments(_plan,_root,temp_path,_ffmpeg):
        temp_path.parent.mkdir(parents=True,exist_ok=True); temp_path.write_bytes(b'complete'); return ['ffmpeg']
    class Process:
        stdout=iter(()); stderr=iter(())
        def poll(self): return 0
        def wait(self,timeout=None):
            with SessionLocal() as db:
                record=db.get(RenderJob,job['id']); record.cancellation_requested_at=record.created_at; record.current_step='cancelling'; db.commit()
            return 0
    monkeypatch.setattr('app.render_worker.build_ffmpeg_args',arguments); monkeypatch.setattr('app.render_worker.subprocess.Popen',lambda *_args,**_kwargs:Process())
    RenderWorker()._render(job['id'])
    with SessionLocal() as db:
        record=db.get(RenderJob,job['id']); output=MEDIA_STORAGE_ROOT/record.output_relative_path
        assert record.status=='cancelled' and not output.exists() and not output.with_name('output.partial.mp4').exists()
