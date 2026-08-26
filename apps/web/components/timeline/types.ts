export type TimelineTrackType = 'video' | 'audio';

export type TimelineClip = {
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
};

export type TimelineTrack = {
  id: string;
  type: TimelineTrackType;
  items: TimelineClip[];
};

export type TimelineViewProps = {
  pixelsPerSecond: number;
  currentTime: number;
  timelineDuration: number;
  selectedClipId: string | null;
  selectedTrackId: string | null;
  onSeek: (time: number) => void;
  onSelectClip: (clipId: string | null) => void;
  onSelectTrack: (trackId: string | null) => void;
  onZoom: (delta: number) => void;
  onFitTimeline: () => void;
};
