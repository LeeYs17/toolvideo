import { describe, expect, it } from 'vitest';
import type { TimelinePayload, TimelineTrackItem } from './api-client';
import { applySnap, calculateSnapPoints, deleteClip, findClipOverlaps, MIN_CLIP_DURATION, moveClip, moveClipToTrack, splitClip, trimClipEnd, trimClipStart, validateClipPlacement } from './timeline-editing';

const clip = (overrides: Partial<TimelineTrackItem> = {}): TimelineTrackItem => ({ id: 'clip-1', clipId: 'clip-1', mediaAssetId: 'media-1', mediaType: 'video', timelineStart: 1, timelineEnd: 5, start: 1, duration: 4, in: 0, out: 10, sourceStart: 0, sourceEnd: 10, speed: 1, ...overrides });
const timeline = (): TimelinePayload => ({ schema_version: 1, timeline_version: 1, settings: { timelineEnd: 10 }, tracks: [{ id: 'video-a', type: 'video', items: [clip()] }, { id: 'video-b', type: 'video', items: [] }, { id: 'audio-a', type: 'audio', items: [] }] });

describe('timeline editing domain', () => {
  it('moves without changing duration and clamps at zero', () => {
    const moved = moveClip(timeline(), 'clip-1', 8); expect(moved.ok && moved.clip?.duration).toBe(4); expect(moved.ok && moved.clip?.timelineEnd).toBe(12);
    const clamped = moveClip(timeline(), 'clip-1', -3); expect(clamped.ok && clamped.clip?.timelineStart).toBe(0);
  });
  it('moves to a compatible track and rejects incompatible tracks', () => {
    const moved = moveClipToTrack(timeline(), 'clip-1', 'video-b', 2); expect(moved.ok && moved.trackId).toBe('video-b');
    const rejected = moveClipToTrack(timeline(), 'clip-1', 'audio-a', 2); expect(rejected).toMatchObject({ ok: false, code: 'TRACK_TYPE_INCOMPATIBLE' });
  });
  it('returns stable not-found codes', () => {
    expect(moveClip(timeline(), 'missing', 1)).toMatchObject({ ok: false, code: 'CLIP_NOT_FOUND' });
    expect(moveClipToTrack(timeline(), 'clip-1', 'missing', 1)).toMatchObject({ ok: false, code: 'TRACK_NOT_FOUND' });
  });
  it('trims start and end with source mapping', () => {
    const start = trimClipStart(timeline(), 'clip-1', 2); expect(start.ok && start.clip).toMatchObject({ timelineStart: 2, timelineEnd: 5, sourceStart: 1, duration: 3 });
    const end = trimClipEnd(timeline(), 'clip-1', 4); expect(end.ok && end.clip).toMatchObject({ timelineStart: 1, timelineEnd: 4, sourceEnd: 3, duration: 3 });
  });
  it('trims at non-unit speed', () => {
    const source = timeline(); source.tracks[0].items[0] = clip({ speed: 2, sourceStart: 2, sourceEnd: 12, in: 2, out: 12 });
    const start = trimClipStart(source, 'clip-1', 2); const end = trimClipEnd(source, 'clip-1', 4);
    expect(start.ok ? start.clip?.sourceStart : null).toBe(4);
    expect(end.ok ? end.clip?.sourceEnd : null).toBe(8);
  });
  it('rejects source bounds and minimum duration', () => {
    expect(trimClipEnd(timeline(), 'clip-1', 12)).toMatchObject({ ok: false, code: 'SOURCE_RANGE_EXCEEDED' });
    expect(trimClipStart(timeline(), 'clip-1', 5 - MIN_CLIP_DURATION / 2)).toMatchObject({ ok: false, code: 'CLIP_TOO_SHORT' });
  });
  it('trims images without inventing source bounds', () => {
    const source = timeline(); source.tracks[0].items[0] = clip({ mediaType: 'image', sourceStart: null, sourceEnd: null, out: 5 });
    const result = trimClipEnd(source, 'clip-1', 20); expect(result.ok && result.clip?.sourceEnd).toBeNull();
  });
  it('splits in the middle with unique ids and conserved duration', () => {
    const result = splitClip(timeline(), 'clip-1', 3, () => 'right');
    expect(result.ok && result.clip).toMatchObject({ id: 'clip-1', duration: 2, sourceEnd: 2 });
    expect(result.ok && result.rightClip).toMatchObject({ id: 'right', duration: 2, sourceStart: 2 });
  });
  it('splits with source offset and speed', () => {
    const source = timeline(); source.tracks[0].items[0] = clip({ sourceStart: 4, sourceEnd: 12, in: 4, out: 12, speed: 2 });
    const result = splitClip(source, 'clip-1', 3, () => 'right'); expect(result.ok && result.rightClip?.sourceStart).toBe(8);
  });
  it('rejects split at boundaries', () => {
    expect(splitClip(timeline(), 'clip-1', 1)).toMatchObject({ ok: false, code: 'SPLIT_OUTSIDE_CLIP' });
    expect(splitClip(timeline(), 'clip-1', 5)).toMatchObject({ ok: false, code: 'SPLIT_OUTSIDE_CLIP' });
  });
  it('deletes clips but keeps tracks', () => {
    const result = deleteClip(timeline(), 'clip-1'); expect(result.ok && result.timeline.tracks).toHaveLength(3); expect(result.ok && result.timeline.tracks[0].items).toEqual([]);
  });
  it('detects overlap but permits touching edges and other tracks', () => {
    const source = timeline(); source.tracks[0].items.push(clip({ id: 'clip-2', clipId: 'clip-2', timelineStart: 5, timelineEnd: 8, start: 5, duration: 3 }));
    expect(findClipOverlaps(source.tracks[0], clip({ timelineStart: 4, timelineEnd: 6 }))).toHaveLength(1);
    expect(findClipOverlaps(source.tracks[0], clip({ timelineStart: 8, timelineEnd: 9 }))).toHaveLength(0);
    expect(validateClipPlacement(source, clip({ timelineStart: 5.5, timelineEnd: 6.5, duration: 1 }), 'video-b')).toBeNull();
  });
  it('snaps to zero, playhead and clip edges', () => {
    const points = calculateSnapPoints(timeline(), 7, 'editing');
    expect(applySnap(0.05, points, 5, 50)).toMatchObject({ time: 0, snapped: true });
    expect(applySnap(7.05, points, 5, 50)).toMatchObject({ time: 7, snapped: true });
    expect(applySnap(5.05, points, 5, 50)).toMatchObject({ time: 5, snapped: true });
  });
  it('excludes the edited clip from snap points', () => {
    expect(calculateSnapPoints(timeline(), 7, 'clip-1').filter((point) => point.clipId === 'clip-1')).toEqual([]);
  });
  it('uses a pixel threshold independent of zoom', () => {
    const point = [{ time: 1, kind: 'playhead' as const }];
    expect(applySnap(1.09, point, 5, 50).snapped).toBe(true);
    expect(applySnap(1.09, point, 5, 100).snapped).toBe(false);
  });
  it('never mutates its input', () => {
    const source = timeline(); const before = JSON.stringify(source);
    moveClip(source, 'clip-1', 2); trimClipStart(source, 'clip-1', 2); trimClipEnd(source, 'clip-1', 4); splitClip(source, 'clip-1', 3, () => 'right'); deleteClip(source, 'clip-1');
    expect(JSON.stringify(source)).toBe(before);
  });
});
