import { describe, expect, it } from 'vitest';
import type { TimelinePayload } from './api-client';
import { duplicateClip, pasteClip } from './timeline-clipboard';
const base=():TimelinePayload=>({schema_version:1,timeline_version:1,settings:{timelineEnd:4},tracks:[{id:'video',type:'video',items:[{id:'c1',clipId:'c1',mediaAssetId:'m1',mediaType:'video',timelineStart:0,timelineEnd:2,start:0,duration:2,in:0,out:2},{id:'c2',clipId:'c2',mediaAssetId:'m1',mediaType:'video',timelineStart:2,timelineEnd:4,start:2,duration:2,in:0,out:2}]},{id:'audio',type:'audio',items:[]}]});
describe('timeline clipboard domain',()=>{
 it('pastes with a new id and keeps media reference',()=>{const t=base();const result=pasteClip(t,t.tracks[0].items[0],'video',6,new Set(['m1']),()=> 'new');expect(result.ok&&result.clip).toMatchObject({id:'new',mediaAssetId:'m1',timelineStart:6});expect(t.tracks[0].items).toHaveLength(2);});
 it('rejects incompatible tracks and unavailable media',()=>{const t=base();expect(pasteClip(t,t.tracks[0].items[0],'audio',5,new Set(['m1']))).toMatchObject({ok:false,code:'TRACK_TYPE_INCOMPATIBLE'});expect(pasteClip(t,t.tracks[0].items[0],'video',5,new Set())).toMatchObject({ok:false,code:'MEDIA_NOT_AVAILABLE'});});
 it('finds the next placement after overlap',()=>{const t=base();const result=pasteClip(t,t.tracks[0].items[0],'video',1,new Set(['m1']),()=> 'new');expect(result.ok&&result.clip.timelineStart).toBe(4);});
 it('duplicates directly after the source or next gap',()=>{const result=duplicateClip(base(),'c1',new Set(['m1']),()=> 'copy');expect(result.ok&&result.clip).toMatchObject({id:'copy',timelineStart:4});});
 it('generates a unique id for every paste',()=>{const t=base();const first=pasteClip(t,t.tracks[0].items[0],'video',5,new Set(['m1']));const second=pasteClip(t,t.tracks[0].items[0],'video',5,new Set(['m1']));expect(first.ok&&second.ok&&first.clip.id).not.toBe(second.ok&&second.clip.id);});
});
