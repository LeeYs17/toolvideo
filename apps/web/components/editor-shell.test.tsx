// @vitest-environment jsdom

import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlaybackStore } from '@/store/playback-store';
import { EditorShell } from './editor-shell';

describe('EditorShell lifecycle', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)));
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 77));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    usePlaybackStore.setState({
      currentTime: 0,
      isPlaying: true,
      playbackRate: 1,
      selectedClipId: null,
      selectedTrackId: null,
      timelineDuration: 10,
    });
  });

  afterEach(() => {
    cleanup();
    usePlaybackStore.getState().reset();
    vi.unstubAllGlobals();
  });

  it('cancels its animation frame when playback unmounts', () => {
    const { unmount } = render(<EditorShell />);
    expect(requestAnimationFrame).toHaveBeenCalledOnce();
    unmount();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(77);
  });
});
