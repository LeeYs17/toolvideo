import json
import subprocess
import time
from pathlib import Path

from fastapi.testclient import TestClient

import app.main as main_module
import app.media_service as media_service
import app.render_worker as worker_module
from app.main import app

FIXTURES=Path(__file__).resolve().parents[3]/'test-runtime'/'fixtures'


def wait_for_job(client: TestClient, render_id: str, timeout=30):
    deadline=time.time()+timeout; seen=[]
    while time.time()<deadline:
        job=client.get(f'/api/renders/{render_id}').json(); seen.append(job['progress'])
        if job['status'] in {'succeeded','failed','cancelled'}:
            assert seen==sorted(seen)
            return job
        time.sleep(.1)
    raise AssertionError('render timed out')


def test_real_ffmpeg_video_image_gap_audio_mix_and_cancel(tmp_path, monkeypatch):
    storage=tmp_path/'isolated-render-storage'
    monkeypatch.setattr(main_module,'MEDIA_STORAGE_ROOT',storage)
    monkeypatch.setattr(media_service,'MEDIA_STORAGE_ROOT',storage)
    monkeypatch.setattr(worker_module,'MEDIA_STORAGE_ROOT',storage)
    with TestClient(app) as client:
        project=client.post('/api/projects',json={'name':'Real Render','width':320,'height':180,'fps':12,'duration':2}).json()
        media={}
        for kind,name,mime in [('video','phase3a-video.mp4','video/mp4'),('audio','phase3a-audio.wav','audio/wav'),('image','phase3a-image.png','image/png')]:
            response=client.post(f"/api/projects/{project['id']}/media",files={'file':(name,(FIXTURES/name).read_bytes(),mime)})
            assert response.status_code==201,response.text; media[kind]=response.json()
        version=0
        def save(tracks,end):
            nonlocal version
            response=client.put(f"/api/projects/{project['id']}/timeline",json={'schema_version':1,'tracks':tracks,'settings':{'timelineEnd':end},'expected_version':version})
            assert response.status_code==200,response.text; version=response.json()['timeline_version']
        def item(identifier,kind,start,end,source_end,speed=1):
            return {'id':identifier,'clipId':identifier,'mediaAssetId':media[kind]['id'],'mediaType':kind,'timelineStart':start,'timelineEnd':end,'sourceStart':0,'sourceEnd':source_end,'start':start,'duration':end-start,'in':0,'out':source_end,'speed':speed}
        save([{'id':'video','type':'video','items':[item('fast','video',0,.5,1,2)]}],.5)
        first=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':version}).json(); first=wait_for_job(client,first['id']); assert first['status']=='succeeded',first
        output=client.get(first['file_url']); assert output.status_code==200 and len(output.content)>0
        probe=subprocess.run(['ffprobe','-v','error','-show_entries','format=duration:stream=codec_name,pix_fmt,width,height,r_frame_rate','-of','json','-'],input=output.content,capture_output=True,check=True).stdout
        metadata=json.loads(probe); video=next(stream for stream in metadata['streams'] if stream.get('width'))
        assert video['codec_name']=='h264' and video['pix_fmt']=='yuv420p' and video['width']==320 and video['height']==180 and video['r_frame_rate']=='12/1'
        assert abs(float(metadata['format']['duration'])-.5)<.15
        save([{'id':'video','type':'video','items':[item('still','image',0,.5,.5),item('after-gap','video',.75,1.25,.5)]}],1.25)
        second=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':version}).json(); second=wait_for_job(client,second['id']); assert second['status']=='succeeded',second
        second_probe=json.loads(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','json','-'],input=client.get(second['file_url']).content,capture_output=True,check=True).stdout)
        assert abs(float(second_probe['format']['duration'])-1.25)<.15
        save([{'id':'video','type':'video','items':[item('with-audio','video',0,1,1)]},{'id':'audio','type':'audio','items':[item('external','audio',0,1,1)]}],1)
        third=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':version}).json(); third=wait_for_job(client,third['id']); assert third['status']=='succeeded',third
        streams=json.loads(subprocess.run(['ffprobe','-v','error','-show_entries','stream=codec_name','-of','json','-'],input=client.get(third['file_url']).content,capture_output=True,check=True).stdout)['streams']
        assert {'h264','aac'}.issubset({stream['codec_name'] for stream in streams})
        subprocess.run(['ffmpeg','-v','error','-i','pipe:0','-f','null','-'],input=client.get(third['file_url']).content,capture_output=True,check=True)
        save([{'id':'video','type':'video','items':[item('snapshot','image',0,2.4,2.4)]}],2.4)
        snapshot_version=version
        with monkeypatch.context() as context:
            context.setattr(worker_module.render_worker,'enqueue',lambda _render_id:None)
            snapshot=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'draft','expected_timeline_version':snapshot_version}).json()
        save([{'id':'video','type':'video','items':[item('new-version','image',0,.6,.6)]}],.6)
        worker_module.RenderWorker()._render(snapshot['id']); snapshot=client.get(f"/api/renders/{snapshot['id']}").json(); assert snapshot['status']=='succeeded' and snapshot['timeline_version']==snapshot_version
        snapshot_probe=json.loads(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','json','-'],input=client.get(snapshot['file_url']).content,capture_output=True,check=True).stdout)
        assert abs(float(snapshot_probe['format']['duration'])-2.4)<.15
        save([{'id':'video','type':'video','items':[item('long','image',0,60,60)]}],60)
        fourth=client.post(f"/api/projects/{project['id']}/renders",json={'preset':'high','expected_timeline_version':version}).json()
        deadline=time.time()+10
        while time.time()<deadline and client.get(f"/api/renders/{fourth['id']}").json()['status']=='queued': time.sleep(.02)
        assert client.get(f"/api/renders/{fourth['id']}").json()['status']=='running'
        client.post(f"/api/renders/{fourth['id']}/cancel"); fourth=wait_for_job(client,fourth['id']); assert fourth['status']=='cancelled'
        render_dir=storage/'projects'/project['id']/'exports'/fourth['id']; assert not (render_dir/'output.partial.mp4').exists() and not (render_dir/'output.mp4').exists()
