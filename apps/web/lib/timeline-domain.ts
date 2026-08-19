import type { MediaAssetRecord, TimelinePayload } from './api-client';

export function addMediaAssetToTimeline(asset: MediaAssetRecord, timeline: TimelinePayload): TimelinePayload {
  const nextTrackId = (type: 'video' | 'audio') => {
    const existing = timeline.tracks.find((track) => track.type === type);
    if (existing) return existing.id;
    return `${type}-track-${Math.random().toString(16).slice(2, 8)}`;
  };

  const trackType: 'video' | 'audio' = asset.media_type === 'audio' ? 'audio' : 'video';
  const existingIndex = timeline.tracks.findIndex((track) => track.type === trackType);
  const baseTrack: TimelinePayload['tracks'][number] = existingIndex >= 0 ? timeline.tracks[existingIndex] : { id: nextTrackId(trackType), type: trackType, items: [] };

  const duration = asset.duration && asset.duration > 0 ? asset.duration : asset.media_type === 'image' ? 5 : 0;
  if (duration <= 0 && asset.media_type !== 'image') {
    throw new Error('Asset is missing a usable duration for timeline insertion.');
  }

  const newItem = {
    id: `${asset.id}-${Date.now()}`,
    clipId: `${asset.original_name}-${Date.now()}`,
    mediaAssetId: asset.id,
    timelineStart: baseTrack.items.length === 0 ? 0 : baseTrack.items.reduce((max, item) => Math.max(max, (item.timelineStart ?? item.start) + item.duration), 0),
    timelineEnd: 0,
    mediaType: asset.media_type,
    start: 0,
    duration,
    in: 0,
    out: duration,
    sourceStart: 0,
    sourceEnd: asset.duration ?? duration,
  };

  newItem.timelineEnd = (newItem.timelineStart ?? 0) + newItem.duration;

  const nextTrack: TimelinePayload['tracks'][number] = {
    ...baseTrack,
    items: [...baseTrack.items, newItem],
  };

  const nextTracks = existingIndex >= 0 ? timeline.tracks.map((entry, index) => (index === existingIndex ? nextTrack : entry)) : [...timeline.tracks, nextTrack];

  const timelineEnd = Math.max(
    0,
    ...nextTracks.flatMap((entry) => entry.items.map((item) => (item.timelineStart ?? item.start) + item.duration)),
  );

  return {
    ...timeline,
    tracks: nextTracks,
    settings: {
      ...(timeline.settings ?? {}),
      timelineStart: 0,
      timelineEnd,
    },
    timeline_version: timeline.timeline_version,
  };
}
