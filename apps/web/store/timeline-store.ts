import { create } from 'zustand';

export type TimelineShape = {
  schema_version: number;
  tracks: Array<{
    id: string;
    type: 'video' | 'audio';
    items: Array<{
      id: string;
      clipId: string;
      mediaAssetId?: string | null;
      timelineStart?: number | null;
      timelineEnd?: number | null;
      mediaType?: 'video' | 'audio' | 'image' | null;
      start: number;
      duration: number;
      in: number;
      out: number;
      sourceStart?: number | null;
      sourceEnd?: number | null;
      speed?: number | null;
    }>;
  }>;
  settings: Record<string, unknown>;
  timeline_version: number;
};

type TimelineStore = {
  timeline: TimelineShape | null;
  isDirty: boolean;
  setTimeline: (timeline: TimelineShape | null) => void;
  setDirty: (value: boolean) => void;
  updateTrack: (trackId: string, nextTrack: TimelineShape['tracks'][number]) => void;
  commitTimeline: (timeline: TimelineShape) => void;
};

export const useTimelineStore = create<TimelineStore>((set, get) => ({
  timeline: null,
  isDirty: false,
  setTimeline: (timeline) => set({ timeline, isDirty: false }),
  setDirty: (isDirty) => set({ isDirty }),
  commitTimeline: (timeline) => set({ timeline, isDirty: true }),
  updateTrack: (trackId, nextTrack) => {
    const timeline = get().timeline;
    if (!timeline) return;
    const tracks = timeline.tracks.map((track) => (track.id === trackId ? nextTrack : track));
    set({ timeline: { ...timeline, tracks }, isDirty: true });
  },
}));
