from pathlib import Path
from types import SimpleNamespace

import pytest

from app.render_engine import RenderPlan, RenderValidationError, Segment, atempo_chain, build_ffmpeg_args, compile_render_plan, progress_percent


def project(**values):
    return SimpleNamespace(**{'id':'p1','width':640,'height':360,'fps':24,'duration':4,'timeline_version':7,**values})


def asset(root: Path, media_id='m1', media_type='video', duration=5, project_id='p1', status='ready', audio_codec='aac'):
    relative=f'projects/{project_id}/media/{media_id}.dat'; path=root/relative; path.parent.mkdir(parents=True,exist_ok=True); path.write_bytes(b'x')
    return SimpleNamespace(id=media_id, project_id=project_id, relative_path=relative, media_type=media_type, duration=duration, status=status, audio_codec=audio_codec)


def clip(media_id='m1', media_type='video', start=0, end=2, source_start=0, source_end=2, speed=1, **extra):
    return {'id':f'c-{media_id}-{start}','clipId':'c','mediaAssetId':media_id,'mediaType':media_type,'timelineStart':start,'timelineEnd':end,'sourceStart':source_start,'sourceEnd':source_end,'start':start,'duration':end-start,'in':source_start,'out':source_end,'speed':speed,**extra}


def compile(root: Path, tracks, assets, settings=None):
    return compile_render_plan('r1',project(),{'tracks':tracks,'settings':settings or {}},assets,root,'standard')


def test_empty_timeline_rejected(tmp_path):
    with pytest.raises(RenderValidationError,match='no renderable') as error: compile(tmp_path,[],{})
    assert error.value.code=='EMPTY_TIMELINE'


def test_video_snapshot_trim_speed_and_embedded_audio(tmp_path):
    media=asset(tmp_path); plan=compile(tmp_path,[{'id':'v','type':'video','items':[clip(source_start=1,source_end=3,speed=2,end=1)]}],{'m1':media})
    assert plan.timeline_version==7 and plan.visual_segments[0].source_start==1 and plan.visual_segments[0].speed==2
    assert plan.audio_segments[0].embedded is True


def test_plan_is_an_independent_non_one_second_snapshot(tmp_path):
    media=asset(tmp_path); tracks=[{'id':'v','type':'video','items':[clip(end=2.5,source_end=2.5)]}]
    plan=compile(tmp_path,tracks,{'m1':media},{'timelineEnd':3.5}); tracks[0]['items'][0]['timelineEnd']=99
    assert plan.duration==3.5 and plan.visual_segments[0].timeline_end==2.5 and plan.timeline_version==7


@pytest.mark.parametrize('settings',[{'width':641},{'height':361},{'fps':0},{'fps':-1},{'fps':float('nan')},{'fps':float('inf')}])
def test_invalid_or_odd_output_settings_are_rejected(tmp_path,settings):
    media=asset(tmp_path)
    with pytest.raises(RenderValidationError) as error:
        compile_render_plan('r',project(**settings),{'tracks':[{'id':'v','type':'video','items':[clip()]}],'settings':{}},{'m1':media},tmp_path,'standard')
    assert error.value.code=='INVALID_OUTPUT_SETTINGS'


def test_image_and_audio_segments_and_audio_overlap(tmp_path):
    image=asset(tmp_path,'img','image',duration=None,audio_codec=None); audio=asset(tmp_path,'aud','audio')
    plan=compile(tmp_path,[{'id':'v','type':'video','items':[clip('img','image',1,3,0,2)]},{'id':'a','type':'audio','items':[clip('aud','audio',0,3,0,3),clip('aud','audio',1,4,0,3)]}],{'img':image,'aud':audio})
    assert plan.visual_segments[0].media_type=='image' and len(plan.audio_segments)==2 and plan.duration==4


def test_audio_only_project_gets_a_black_visual_stream(tmp_path):
    audio=asset(tmp_path,'aud','audio'); plan=compile(tmp_path,[{'id':'a','type':'audio','items':[clip('aud','audio',0,2,0,2)]}],{'aud':audio})
    args=build_ffmpeg_args(plan,tmp_path,tmp_path/'audio-only.mp4','ffmpeg'); graph=args[args.index('-filter_complex')+1]
    assert not plan.visual_segments and 'color=c=black' in graph and '[vout]' in graph and '[aout]' in graph


def test_visual_overlap_rejected_but_touching_allowed(tmp_path):
    one=asset(tmp_path,'one'); two=asset(tmp_path,'two')
    tracks=[{'id':'v1','type':'video','items':[clip('one',end=2)]},{'id':'v2','type':'video','items':[clip('two',start=2,end=4)]}]
    assert len(compile(tmp_path,tracks,{'one':one,'two':two}).visual_segments)==2
    tracks[1]['items'][0].update({'timelineStart':1,'timelineEnd':3,'start':1,'duration':2})
    with pytest.raises(RenderValidationError) as error: compile(tmp_path,tracks,{'one':one,'two':two})
    assert error.value.code=='UNSUPPORTED_VISUAL_OVERLAP'


@pytest.mark.parametrize(('assets','code'),[({},'MEDIA_NOT_FOUND'),({'m1':SimpleNamespace(project_id='other',status='ready')},'MEDIA_PROJECT_MISMATCH')])
def test_missing_and_wrong_project_media(tmp_path,assets,code):
    with pytest.raises(RenderValidationError) as error: compile(tmp_path,[{'id':'v','type':'video','items':[clip()]}],assets)
    assert error.value.code==code


def test_invalid_path_missing_file_source_range_and_feature(tmp_path):
    media=asset(tmp_path); media.relative_path='../escape.mp4'
    with pytest.raises(RenderValidationError) as error: compile(tmp_path,[{'id':'v','type':'video','items':[clip()]}],{'m1':media})
    assert error.value.code=='INVALID_MEDIA_PATH'
    media.relative_path='missing.mp4'
    with pytest.raises(RenderValidationError) as error: compile(tmp_path,[{'id':'v','type':'video','items':[clip()]}],{'m1':media})
    assert error.value.code=='MEDIA_FILE_MISSING'
    media=asset(tmp_path);
    with pytest.raises(RenderValidationError) as error: compile(tmp_path,[{'id':'v','type':'video','items':[clip(source_end=8)]}],{'m1':media})
    assert error.value.code=='SOURCE_RANGE_EXCEEDED'
    with pytest.raises(RenderValidationError) as error: compile(tmp_path,[{'id':'v','type':'video','items':[clip(effect={'x':1})]}],{'m1':media})
    assert error.value.code=='UNSUPPORTED_TIMELINE_FEATURE'
    with pytest.raises(RenderValidationError) as error: compile(tmp_path,[{'id':'v','type':'video','items':[clip(speed=0)]}],{'m1':media})
    assert error.value.code=='INVALID_SPEED'


def sample_plan(tmp_path: Path, image=False, audio=True):
    media_type='image' if image else 'video'; source=f'projects/p1/media/source file.{"png" if image else "mp4"}'; path=tmp_path/source; path.parent.mkdir(parents=True,exist_ok=True); path.write_bytes(b'x')
    visual=Segment('c','m',media_type,source,1,3,0,2,1,2)
    audios=(Segment('a','a','audio',source,0.5,3,0,2.5,4,2.5),) if audio else ()
    return RenderPlan('r','p1',1,640,360,24,4,'black',(visual,),audios,'standard','projects/p1/exports/r/output.mp4')


def test_builder_is_argument_array_with_visual_gap_trim_scale_concat_and_output(tmp_path):
    args=build_ffmpeg_args(sample_plan(tmp_path),tmp_path,tmp_path/'partial output.mp4','ffmpeg')
    graph=args[args.index('-filter_complex')+1]
    assert args[0]=='ffmpeg' and any(value.endswith('source file.mp4') for value in args) and 'trim=start=0:end=2' in graph
    assert 'color=c=black' in graph and 'scale=640:360' in graph and 'pad=640:360' in graph and 'fps=24' in graph and 'concat=' in graph
    assert args[-1].endswith('partial output.mp4') and ['-c:v','libx264']==args[args.index('-c:v'):args.index('-c:v')+2]
    assert args[args.index('-t')+1]=='4' and '-c:a' in args and 'aac' in args and '+faststart' in args and 'yuv420p' in args and 'pipe:1' in args


def test_builder_image_audio_delay_mix_and_silence(tmp_path):
    args=build_ffmpeg_args(sample_plan(tmp_path,image=True),tmp_path,tmp_path/'x.mp4','ffmpeg'); graph=args[args.index('-filter_complex')+1]
    assert '-loop' in args and 'trim=duration=2' in graph and 'atrim=start=0:end=2.5' in graph and 'adelay=500|500' in graph and 'amix=' in graph and 'alimiter=limit=0.95' in graph
    args=build_ffmpeg_args(sample_plan(tmp_path,audio=False),tmp_path,tmp_path/'y.mp4','ffmpeg'); assert 'anullsrc=' in args[args.index('-filter_complex')+1]


def test_builder_revalidates_media_at_render_time(tmp_path):
    plan=sample_plan(tmp_path); source=tmp_path/plan.visual_segments[0].source_relative_path; source.unlink()
    with pytest.raises(RenderValidationError) as error: build_ffmpeg_args(plan,tmp_path,tmp_path/'x.mp4','ffmpeg')
    assert error.value.code=='MEDIA_FILE_MISSING'


def test_builder_rejects_source_resolved_outside_root_after_queue(tmp_path,monkeypatch):
    plan=sample_plan(tmp_path); original=Path.resolve
    def resolve(path,*args,**kwargs):
        if path.name.startswith('source file'): return tmp_path.parent/'retargeted-outside.mp4'
        return original(path,*args,**kwargs)
    monkeypatch.setattr(Path,'resolve',resolve)
    with pytest.raises(RenderValidationError) as error: build_ffmpeg_args(plan,tmp_path,tmp_path/'x.mp4','ffmpeg')
    assert error.value.code=='INVALID_MEDIA_PATH'


def test_atempo_chain_and_progress_are_safe_monotonic():
    assert atempo_chain(4)=='atempo=2,atempo=2' and atempo_chain(.25)=='atempo=0.5,atempo=0.5'
    assert progress_percent('out_time_us=2000000',4,10)==50
    assert progress_percent('out_time_us=1000000',4,50)==50
    assert progress_percent('out_time_us=999999999',4,50)==99
    assert progress_percent('out_time_us=bad',4,20)==20
    assert progress_percent('out_time_us=nan',4,20)==20
    assert progress_percent('out_time_us=inf',4,20)==20
