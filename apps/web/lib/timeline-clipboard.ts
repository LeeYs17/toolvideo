import type { TimelinePayload, TimelineTrackItem } from './api-client';
import { findClipOverlaps, validateClipPlacement } from './timeline-editing';

export type PasteResult = { ok: true; timeline: TimelinePayload; clip: TimelineTrackItem; trackId: string } | { ok: false; code: 'CLIPBOARD_EMPTY' | 'MEDIA_NOT_AVAILABLE' | 'TRACK_NOT_FOUND' | 'TRACK_TYPE_INCOMPATIBLE' | 'NO_VALID_PLACEMENT' };
const makeId = () => crypto.randomUUID();
const range = (clip: TimelineTrackItem) => ({ start: clip.timelineStart ?? clip.start, end: clip.timelineEnd ?? (clip.timelineStart ?? clip.start) + clip.duration });

export function pasteClip(timeline: TimelinePayload, template: TimelineTrackItem | null, targetTrackId: string, preferredStart: number, mediaIds: Set<string>, createId: () => string = makeId): PasteResult {
  if (!template) return { ok: false, code: 'CLIPBOARD_EMPTY' };
  if (!template.mediaAssetId || !mediaIds.has(template.mediaAssetId)) return { ok: false, code: 'MEDIA_NOT_AVAILABLE' };
  const track = timeline.tracks.find((item) => item.id === targetTrackId); if (!track) return { ok: false, code: 'TRACK_NOT_FOUND' };
  const duration = range(template).end - range(template).start; let start = Math.max(0, preferredStart); const id = createId();
  for (let attempts = 0; attempts <= track.items.length + 1; attempts += 1) {
    const candidate = { ...template, id, clipId: id, timelineStart: start, timelineEnd: start + duration, start, duration };
    const validation = validateClipPlacement(timeline, candidate, targetTrackId);
    if (!validation) { const next = structuredClone(timeline); next.tracks.find((item) => item.id === targetTrackId)!.items.push(candidate); next.settings.timelineEnd = Math.max(Number(next.settings.timelineEnd) || 0, start + duration); return { ok: true, timeline: next, clip: candidate, trackId: targetTrackId }; }
    if (validation === 'TRACK_TYPE_INCOMPATIBLE') return { ok: false, code: validation };
    const overlaps = findClipOverlaps(track, candidate); if (!overlaps.length) return { ok: false, code: 'NO_VALID_PLACEMENT' };
    start = Math.max(...overlaps.map((item) => range(item).end));
  }
  return { ok: false, code: 'NO_VALID_PLACEMENT' };
}

export function duplicateClip(timeline: TimelinePayload, clipId: string, mediaIds: Set<string>, createId?: () => string): PasteResult {
  for (const track of timeline.tracks) { const clip = track.items.find((item) => item.id === clipId); if (clip) return pasteClip(timeline, clip, track.id, range(clip).end, mediaIds, createId); }
  return { ok: false, code: 'CLIPBOARD_EMPTY' };
}
