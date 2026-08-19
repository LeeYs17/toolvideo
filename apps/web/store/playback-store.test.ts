import { describe, expect, it, beforeEach } from 'vitest';
import { usePlaybackStore } from './playback-store';

describe('playback store', () => {
  beforeEach(() => {
    // Reset store before each test
    usePlaybackStore.setState({
      currentTime: 0,
      isPlaying: false,
      playbackRate: 1,
      selectedClipId: null,
      selectedTrackId: null,
      timelineDuration: 0,
    });
  });

  describe('seek', () => {
    it('updates current time', () => {
      usePlaybackStore.setState({ timelineDuration: 20 });
      usePlaybackStore.getState().seek(5);
      expect(usePlaybackStore.getState().currentTime).toBe(5);
    });

    it('clamps to duration', () => {
      usePlaybackStore.setState({ timelineDuration: 10 });
      usePlaybackStore.getState().seek(15);
      expect(usePlaybackStore.getState().currentTime).toBe(10);
    });

    it('clamps negative to 0', () => {
      usePlaybackStore.getState().seek(-5);
      expect(usePlaybackStore.getState().currentTime).toBe(0);
    });
  });

  describe('play and pause', () => {
    it('sets isPlaying to true', () => {
      usePlaybackStore.setState({ timelineDuration: 10 });
      usePlaybackStore.getState().play();
      expect(usePlaybackStore.getState().isPlaying).toBe(true);
    });

    it('resets to 0 if at end', () => {
      usePlaybackStore.setState({ currentTime: 10, timelineDuration: 10 });
      usePlaybackStore.getState().play();
      expect(usePlaybackStore.getState().currentTime).toBe(0);
      expect(usePlaybackStore.getState().isPlaying).toBe(true);
    });

    it('pause sets isPlaying to false', () => {
      usePlaybackStore.setState({ isPlaying: true });
      usePlaybackStore.getState().pause();
      expect(usePlaybackStore.getState().isPlaying).toBe(false);
    });

    it('does not play an empty timeline', () => {
      usePlaybackStore.getState().play();
      expect(usePlaybackStore.getState().isPlaying).toBe(false);
    });
  });

  describe('togglePlayback', () => {
    it('toggles playing state', () => {
      usePlaybackStore.setState({ isPlaying: false, timelineDuration: 10 });
      usePlaybackStore.getState().togglePlayback();
      expect(usePlaybackStore.getState().isPlaying).toBe(true);

      usePlaybackStore.getState().togglePlayback();
      expect(usePlaybackStore.getState().isPlaying).toBe(false);
    });
  });

  describe('setPlaybackRate', () => {
    it('updates playback rate', () => {
      usePlaybackStore.getState().setPlaybackRate(1.5);
      expect(usePlaybackStore.getState().playbackRate).toBe(1.5);
    });

    it('clamps to min and max', () => {
      usePlaybackStore.getState().setPlaybackRate(0.1);
      expect(usePlaybackStore.getState().playbackRate).toBe(0.25);

      usePlaybackStore.getState().setPlaybackRate(5);
      expect(usePlaybackStore.getState().playbackRate).toBe(3);
    });
  });

  describe('selectClip and selectTrack', () => {
    it('sets selected clip', () => {
      usePlaybackStore.getState().selectClip('clip-1');
      expect(usePlaybackStore.getState().selectedClipId).toBe('clip-1');

      usePlaybackStore.getState().selectClip(null);
      expect(usePlaybackStore.getState().selectedClipId).toBeNull();
    });

    it('sets selected track', () => {
      usePlaybackStore.getState().selectTrack('track-1');
      expect(usePlaybackStore.getState().selectedTrackId).toBe('track-1');

      usePlaybackStore.getState().selectTrack(null);
      expect(usePlaybackStore.getState().selectedTrackId).toBeNull();
    });
  });

  describe('setTimelineDuration', () => {
    it('updates duration', () => {
      usePlaybackStore.getState().setTimelineDuration(60);
      expect(usePlaybackStore.getState().timelineDuration).toBe(60);
    });

    it('clamps current time to new duration', () => {
      usePlaybackStore.setState({ currentTime: 100 });
      usePlaybackStore.getState().setTimelineDuration(50);
      expect(usePlaybackStore.getState().currentTime).toBe(50);
    });

    it('handles invalid duration', () => {
      usePlaybackStore.getState().setTimelineDuration(NaN);
      expect(usePlaybackStore.getState().timelineDuration).toBe(0);

      usePlaybackStore.getState().setTimelineDuration(-5);
      expect(usePlaybackStore.getState().timelineDuration).toBe(0);
    });
  });

  describe('reset', () => {
    it('resets all state to defaults', () => {
      usePlaybackStore.setState({
        currentTime: 50,
        isPlaying: true,
        playbackRate: 2,
        selectedClipId: 'clip-1',
        selectedTrackId: 'track-1',
        timelineDuration: 100,
      });

      usePlaybackStore.getState().reset();

      const state = usePlaybackStore.getState();
      expect(state.currentTime).toBe(0);
      expect(state.isPlaying).toBe(false);
      expect(state.playbackRate).toBe(1);
      expect(state.selectedClipId).toBeNull();
      expect(state.selectedTrackId).toBeNull();
      expect(state.timelineDuration).toBe(0);
    });
  });

  describe('advanceTime', () => {
    it('advances current time', () => {
      usePlaybackStore.setState({ currentTime: 5, timelineDuration: 20 });
      usePlaybackStore.getState().advanceTime(2);
      expect(usePlaybackStore.getState().currentTime).toBe(7);
    });

    it('stops playback at end', () => {
      usePlaybackStore.setState({ currentTime: 9, timelineDuration: 10, isPlaying: true });
      usePlaybackStore.getState().advanceTime(5);
      expect(usePlaybackStore.getState().currentTime).toBe(10);
      expect(usePlaybackStore.getState().isPlaying).toBe(false);
    });

    it('clamps to non-negative', () => {
      usePlaybackStore.setState({ currentTime: 0 });
      usePlaybackStore.getState().advanceTime(-5);
      expect(usePlaybackStore.getState().currentTime).toBe(0);
    });

    it('ignores invalid deltas', () => {
      usePlaybackStore.setState({ currentTime: 2, timelineDuration: 10 });
      usePlaybackStore.getState().advanceTime(Number.NaN);
      expect(usePlaybackStore.getState().currentTime).toBe(2);
    });
  });
});
