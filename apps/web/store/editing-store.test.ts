import { beforeEach, describe, expect, it } from 'vitest';
import { useEditingStore } from './editing-store';
import { useTimelineStore } from './timeline-store';

const item = { id: 'clip', clipId: 'clip', mediaType: 'video' as const, timelineStart: 0, timelineEnd: 2, start: 0, duration: 2, in: 0, out: 2 };
const timeline = { schema_version: 1, timeline_version: 1, settings: {}, tracks: [{ id: 'track', type: 'video' as const, items: [item] }] };

beforeEach(() => { useEditingStore.getState().cancel(); useTimelineStore.getState().setTimeline(timeline); });

describe('editing store boundary', () => {
  it('keeps candidates transient and does not dirty the timeline', () => {
    useEditingStore.getState().begin({ operation: 'moving', clipId: 'clip', sourceTrackId: 'track', targetTrackId: 'track', originalClip: item, pointerStart: { x: 0, y: 0 } });
    useEditingStore.getState().updateCandidate({ ...item, timelineStart: 1, timelineEnd: 3 });
    expect(useTimelineStore.getState().isDirty).toBe(false);
  });
  it('commits valid timelines as dirty', () => { useTimelineStore.getState().commitTimeline({ ...timeline, settings: { edited: true } }); expect(useTimelineStore.getState().isDirty).toBe(true); });
  it('cancel and invalid candidate restore idle without dirtying', () => {
    useEditingStore.getState().begin({ operation: 'moving', clipId: 'clip', sourceTrackId: 'track', targetTrackId: 'track', originalClip: item, pointerStart: { x: 0, y: 0 } });
    useEditingStore.getState().updateCandidate(item, { invalidReason: 'CLIP_OVERLAP' }); useEditingStore.getState().cancel();
    expect(useEditingStore.getState()).toMatchObject({ operation: 'idle', candidateClip: null, invalidReason: null }); expect(useTimelineStore.getState().isDirty).toBe(false);
  });
  it('transient state is not part of the timeline save payload', () => {
    useEditingStore.getState().begin({ operation: 'moving', clipId: 'clip', sourceTrackId: 'track', targetTrackId: 'track', originalClip: item, pointerStart: { x: 1, y: 2 } });
    expect(JSON.stringify(useTimelineStore.getState().timeline)).not.toMatch(/pointerStart|candidateClip|snapGuide/);
  });
});
