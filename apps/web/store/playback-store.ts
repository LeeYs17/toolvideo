import { create } from 'zustand';
import { clampTime } from '@/lib/timeline-time';

export type PlaybackState = {
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  selectedClipId: string | null;
  selectedTrackId: string | null;
};

type PlaybackStore = PlaybackState & {
  timelineDuration: number;
  seek: (time: number) => void;
  play: () => void;
  pause: () => void;
  togglePlayback: () => void;
  setPlaybackRate: (rate: number) => void;
  selectClip: (clipId: string | null) => void;
  selectTrack: (trackId: string | null) => void;
  setTimelineDuration: (duration: number) => void;
  reset: () => void;
  advanceTime: (deltaSeconds: number) => void;
};

const DEFAULT_PLAYBACK_RATE = 1;
const MAX_PLAYBACK_RATE = 3;
const MIN_PLAYBACK_RATE = 0.25;

export const usePlaybackStore = create<PlaybackStore>((set, get) => ({
  currentTime: 0,
  isPlaying: false,
  playbackRate: DEFAULT_PLAYBACK_RATE,
  selectedClipId: null,
  selectedTrackId: null,
  timelineDuration: 0,

  seek: (time: number) => {
    const duration = get().timelineDuration;
    const clamped = clampTime(time, 0, duration);
    set({ currentTime: clamped });
  },

  play: () => {
    const duration = get().timelineDuration;
    const currentTime = get().currentTime;
    if (duration <= 0) {
      set({ currentTime: 0, isPlaying: false });
      return;
    }
    // Don't play if already at the end
    if (currentTime >= duration) {
      set({ currentTime: 0, isPlaying: true });
      return;
    }
    set({ isPlaying: true });
  },

  pause: () => {
    set({ isPlaying: false });
  },

  togglePlayback: () => {
    const isPlaying = get().isPlaying;
    if (isPlaying) {
      set({ isPlaying: false });
    } else {
      get().play();
    }
  },

  setPlaybackRate: (rate: number) => {
    const clamped = clampTime(rate, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE);
    set({ playbackRate: clamped });
  },

  selectClip: (clipId: string | null) => {
    set({ selectedClipId: clipId });
  },

  selectTrack: (trackId: string | null) => {
    set({ selectedTrackId: trackId });
  },

  setTimelineDuration: (duration: number) => {
    if (!Number.isFinite(duration) || duration < 0) {
      set({ timelineDuration: 0 });
      return;
    }
    set({ timelineDuration: duration });
    // Clamp current time to new duration
    const currentTime = get().currentTime;
    if (currentTime > duration) {
      set({ currentTime: Math.max(0, duration) });
    }
  },

  reset: () => {
    set({
      currentTime: 0,
      isPlaying: false,
      playbackRate: DEFAULT_PLAYBACK_RATE,
      selectedClipId: null,
      selectedTrackId: null,
      timelineDuration: 0,
    });
  },

  advanceTime: (deltaSeconds: number) => {
    if (!Number.isFinite(deltaSeconds)) return;
    const currentTime = get().currentTime;
    const duration = get().timelineDuration;
    const nextTime = currentTime + deltaSeconds;

    if (nextTime >= duration) {
      // Stop playback at end
      set({ currentTime: Math.max(0, duration), isPlaying: false });
    } else {
      set({ currentTime: Math.max(0, nextTime) });
    }
  },
}));
