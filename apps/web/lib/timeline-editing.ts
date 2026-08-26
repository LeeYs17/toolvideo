import type { TimelinePayload, TimelineTrack, TimelineTrackItem } from './api-client';

export const MIN_CLIP_DURATION = 0.1;
export const TIMELINE_EPSILON = 1e-6;

export type EditingErrorCode =
  | 'CLIP_NOT_FOUND'
  | 'TRACK_NOT_FOUND'
  | 'TRACK_TYPE_INCOMPATIBLE'
  | 'INVALID_CLIP_RANGE'
  | 'SOURCE_RANGE_EXCEEDED'
  | 'CLIP_OVERLAP'
  | 'SPLIT_OUTSIDE_CLIP'
  | 'CLIP_TOO_SHORT';

export type EditingResult =
  | { ok: true; timeline: TimelinePayload; clip?: TimelineTrackItem; rightClip?: TimelineTrackItem; trackId?: string }
  | { ok: false; code: EditingErrorCode; timeline: TimelinePayload };

export type SnapPoint = { time: number; kind: 'zero' | 'playhead' | 'clip-start' | 'clip-end' | 'timeline-end'; clipId?: string };
export type SnapResult = { time: number; snapped: boolean; guide: number | null; point?: SnapPoint };

const cloneTimeline = (timeline: TimelinePayload): TimelinePayload => ({
  ...timeline,
  settings: { ...timeline.settings },
  tracks: timeline.tracks.map((track) => ({ ...track, items: track.items.map((item) => ({ ...item })) })),
});

const bounds = (clip: TimelineTrackItem) => ({
  start: clip.timelineStart ?? clip.start,
  end: clip.timelineEnd ?? (clip.timelineStart ?? clip.start) + clip.duration,
});

const speedOf = (clip: TimelineTrackItem) => clip.speed && clip.speed > 0 ? clip.speed : 1;

const locate = (timeline: TimelinePayload, clipId: string) => {
  for (let trackIndex = 0; trackIndex < timeline.tracks.length; trackIndex += 1) {
    const itemIndex = timeline.tracks[trackIndex].items.findIndex((item) => item.id === clipId);
    if (itemIndex >= 0) return { trackIndex, itemIndex, track: timeline.tracks[trackIndex], clip: timeline.tracks[trackIndex].items[itemIndex] };
  }
  return null;
};

const compatible = (clip: TimelineTrackItem, track: TimelineTrack) =>
  clip.mediaType === 'audio' ? track.type === 'audio' : track.type === 'video';

const withTimelineEnd = (timeline: TimelinePayload): TimelinePayload => ({
  ...timeline,
  settings: {
    ...timeline.settings,
    timelineStart: 0,
    timelineEnd: Math.max(0, ...timeline.tracks.flatMap((track) => track.items.map((item) => bounds(item).end))),
  },
});

export function findClipOverlaps(track: TimelineTrack, candidate: TimelineTrackItem, excludeClipId = candidate.id): TimelineTrackItem[] {
  const range = bounds(candidate);
  return track.items.filter((item) => {
    if (item.id === excludeClipId) return false;
    const other = bounds(item);
    return range.start < other.end - TIMELINE_EPSILON && range.end > other.start + TIMELINE_EPSILON;
  });
}

export function validateClipPlacement(timeline: TimelinePayload, clip: TimelineTrackItem, trackId: string): EditingErrorCode | null {
  const track = timeline.tracks.find((entry) => entry.id === trackId);
  if (!track) return 'TRACK_NOT_FOUND';
  if (!compatible(clip, track)) return 'TRACK_TYPE_INCOMPATIBLE';
  const range = bounds(clip);
  if (!Number.isFinite(range.start) || !Number.isFinite(range.end) || range.start < 0 || range.end <= range.start) return 'INVALID_CLIP_RANGE';
  if (range.end - range.start < MIN_CLIP_DURATION - TIMELINE_EPSILON) return 'CLIP_TOO_SHORT';
  return findClipOverlaps(track, clip).length ? 'CLIP_OVERLAP' : null;
}

export function moveClip(timeline: TimelinePayload, clipId: string, timelineStart: number): EditingResult {
  const found = locate(timeline, clipId);
  if (!found) return { ok: false, code: 'CLIP_NOT_FOUND', timeline };
  return moveClipToTrack(timeline, clipId, found.track.id, timelineStart);
}

export function moveClipToTrack(timeline: TimelinePayload, clipId: string, targetTrackId: string, timelineStart: number): EditingResult {
  const found = locate(timeline, clipId);
  if (!found) return { ok: false, code: 'CLIP_NOT_FOUND', timeline };
  const target = timeline.tracks.find((track) => track.id === targetTrackId);
  if (!target) return { ok: false, code: 'TRACK_NOT_FOUND', timeline };
  const duration = bounds(found.clip).end - bounds(found.clip).start;
  const start = Math.max(0, timelineStart);
  const candidate = { ...found.clip, timelineStart: start, timelineEnd: start + duration, start, duration };
  const error = validateClipPlacement(timeline, candidate, targetTrackId);
  if (error) return { ok: false, code: error, timeline };
  const next = cloneTimeline(timeline);
  next.tracks[found.trackIndex].items.splice(found.itemIndex, 1);
  next.tracks.find((track) => track.id === targetTrackId)!.items.push(candidate);
  return { ok: true, timeline: withTimelineEnd(next), clip: candidate, trackId: targetTrackId };
}

export function trimClipStart(timeline: TimelinePayload, clipId: string, timelineStart: number): EditingResult {
  const found = locate(timeline, clipId);
  if (!found) return { ok: false, code: 'CLIP_NOT_FOUND', timeline };
  const old = bounds(found.clip);
  const delta = timelineStart - old.start;
  const sourceStart = (found.clip.sourceStart ?? found.clip.in) + delta * speedOf(found.clip);
  if (timelineStart < 0 || timelineStart >= old.end) return { ok: false, code: 'INVALID_CLIP_RANGE', timeline };
  if (old.end - timelineStart < MIN_CLIP_DURATION - TIMELINE_EPSILON) return { ok: false, code: 'CLIP_TOO_SHORT', timeline };
  if (found.clip.mediaType !== 'image' && (sourceStart < -TIMELINE_EPSILON || (found.clip.sourceEnd != null && sourceStart >= found.clip.sourceEnd))) return { ok: false, code: 'SOURCE_RANGE_EXCEEDED', timeline };
  const candidate = { ...found.clip, timelineStart, timelineEnd: old.end, start: timelineStart, duration: old.end - timelineStart, sourceStart: found.clip.mediaType === 'image' ? found.clip.sourceStart : sourceStart };
  const error = validateClipPlacement(timeline, candidate, found.track.id);
  if (error) return { ok: false, code: error, timeline };
  const next = cloneTimeline(timeline); next.tracks[found.trackIndex].items[found.itemIndex] = candidate;
  return { ok: true, timeline: withTimelineEnd(next), clip: candidate, trackId: found.track.id };
}

export function trimClipEnd(timeline: TimelinePayload, clipId: string, timelineEnd: number): EditingResult {
  const found = locate(timeline, clipId);
  if (!found) return { ok: false, code: 'CLIP_NOT_FOUND', timeline };
  const old = bounds(found.clip);
  const sourceStart = found.clip.sourceStart ?? found.clip.in;
  const sourceEnd = sourceStart + (timelineEnd - old.start) * speedOf(found.clip);
  if (timelineEnd <= old.start) return { ok: false, code: 'INVALID_CLIP_RANGE', timeline };
  if (timelineEnd - old.start < MIN_CLIP_DURATION - TIMELINE_EPSILON) return { ok: false, code: 'CLIP_TOO_SHORT', timeline };
  const maximumSourceEnd = found.clip.sourceEnd ?? found.clip.out;
  if (found.clip.mediaType !== 'image' && sourceEnd > maximumSourceEnd + TIMELINE_EPSILON) return { ok: false, code: 'SOURCE_RANGE_EXCEEDED', timeline };
  const candidate = { ...found.clip, timelineStart: old.start, timelineEnd, start: old.start, duration: timelineEnd - old.start, sourceEnd: found.clip.mediaType === 'image' ? found.clip.sourceEnd : sourceEnd };
  const error = validateClipPlacement(timeline, candidate, found.track.id);
  if (error) return { ok: false, code: error, timeline };
  const next = cloneTimeline(timeline); next.tracks[found.trackIndex].items[found.itemIndex] = candidate;
  return { ok: true, timeline: withTimelineEnd(next), clip: candidate, trackId: found.track.id };
}

export function splitClip(timeline: TimelinePayload, clipId: string, splitTime: number, createId: () => string = () => crypto.randomUUID()): EditingResult {
  const found = locate(timeline, clipId);
  if (!found) return { ok: false, code: 'CLIP_NOT_FOUND', timeline };
  const range = bounds(found.clip);
  if (splitTime <= range.start + TIMELINE_EPSILON || splitTime >= range.end - TIMELINE_EPSILON) return { ok: false, code: 'SPLIT_OUTSIDE_CLIP', timeline };
  if (splitTime - range.start < MIN_CLIP_DURATION || range.end - splitTime < MIN_CLIP_DURATION) return { ok: false, code: 'CLIP_TOO_SHORT', timeline };
  const sourceStart = found.clip.sourceStart ?? found.clip.in;
  const sourceSplit = sourceStart + (splitTime - range.start) * speedOf(found.clip);
  const left = { ...found.clip, timelineEnd: splitTime, duration: splitTime - range.start, sourceEnd: found.clip.mediaType === 'image' ? found.clip.sourceEnd : sourceSplit };
  const rightId = createId();
  const right = { ...found.clip, id: rightId, clipId: rightId, timelineStart: splitTime, start: splitTime, duration: range.end - splitTime, sourceStart: found.clip.mediaType === 'image' ? found.clip.sourceStart : sourceSplit };
  const next = cloneTimeline(timeline); next.tracks[found.trackIndex].items.splice(found.itemIndex, 1, left, right);
  return { ok: true, timeline: withTimelineEnd(next), clip: left, rightClip: right, trackId: found.track.id };
}

export function deleteClip(timeline: TimelinePayload, clipId: string): EditingResult {
  const found = locate(timeline, clipId);
  if (!found) return { ok: false, code: 'CLIP_NOT_FOUND', timeline };
  const next = cloneTimeline(timeline); next.tracks[found.trackIndex].items.splice(found.itemIndex, 1);
  return { ok: true, timeline: withTimelineEnd(next), trackId: found.track.id };
}

export function calculateSnapPoints(timeline: TimelinePayload, playhead: number, excludeClipId?: string): SnapPoint[] {
  const result: SnapPoint[] = [{ time: 0, kind: 'zero' }, { time: playhead, kind: 'playhead' }];
  for (const track of timeline.tracks) for (const clip of track.items) if (clip.id !== excludeClipId) {
    const range = bounds(clip); result.push({ time: range.start, kind: 'clip-start', clipId: clip.id }, { time: range.end, kind: 'clip-end', clipId: clip.id });
  }
  const timelineEnd = Number(timeline.settings.timelineEnd);
  if (Number.isFinite(timelineEnd)) result.push({ time: timelineEnd, kind: 'timeline-end' });
  return result;
}

export function applySnap(time: number, points: SnapPoint[], snapThresholdPixels: number, pixelsPerSecond: number): SnapResult {
  if (!Number.isFinite(time) || !Number.isFinite(pixelsPerSecond) || pixelsPerSecond <= 0 || snapThresholdPixels < 0) return { time, snapped: false, guide: null };
  const threshold = snapThresholdPixels / pixelsPerSecond;
  let closest: SnapPoint | undefined; let distance = Number.POSITIVE_INFINITY;
  for (const point of points) { const nextDistance = Math.abs(point.time - time); if (nextDistance <= threshold && nextDistance < distance) { closest = point; distance = nextDistance; } }
  return closest ? { time: closest.time, snapped: true, guide: closest.time, point: closest } : { time, snapped: false, guide: null };
}
