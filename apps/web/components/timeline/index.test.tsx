// @vitest-environment jsdom

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Timeline, type TimelineProps } from './index';

let viewportWidth = 800;
let resizeCallback: ResizeObserverCallback | null = null;
const observe = vi.fn();
const disconnect = vi.fn();

class ResizeObserverMock {
  constructor(callback: ResizeObserverCallback) {
    resizeCallback = callback;
  }

  observe = observe;
  disconnect = disconnect;
  unobserve = vi.fn();
}

const baseTracks: TimelineProps['tracks'] = [
  {
    id: 'video-track',
    type: 'video',
    items: [
      {
        id: 'clip-1',
        clipId: 'Video clip',
        mediaAssetId: 'media-1',
        mediaType: 'video',
        timelineStart: 10,
        timelineEnd: 20,
        start: 0,
        duration: 10,
        in: 0,
        out: 10,
      },
    ],
  },
];

function renderTimeline(overrides: Partial<TimelineProps> = {}) {
  const props: TimelineProps = {
    tracks: baseTracks,
    pixelsPerSecond: 50,
    currentTime: 12,
    isPlaying: false,
    playbackRate: 1,
    timelineDuration: 60,
    selectedClipId: null,
    selectedTrackId: null,
    mediaAssetMap: { 'media-1': { id: 'media-1', original_name: 'video.mp4' } },
    onSeek: vi.fn(),
    onSelectClip: vi.fn(),
    onSelectTrack: vi.fn(),
    onZoom: vi.fn(),
    onPlayToggle: vi.fn(),
    onPlaybackRateChange: vi.fn(),
    ...overrides,
  };
  return { ...render(<Timeline {...props} />), props };
}

beforeEach(() => {
  viewportWidth = 800;
  resizeCallback = null;
  observe.mockClear();
  disconnect.mockClear();
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => viewportWidth,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Timeline coordinates and interactions', () => {
  it('measures wide viewports, renders ticks beyond 1200px, and updates on resize', async () => {
    viewportWidth = 1600;
    const { container } = renderTimeline();

    await waitFor(() => {
      const times = Array.from(container.querySelectorAll('[data-ruler-tick]')).map((element) => Number(element.getAttribute('data-ruler-tick')));
      expect(times.some((time) => time > 24)).toBe(true);
    });
    expect(observe).toHaveBeenCalledOnce();

    viewportWidth = 320;
    act(() => resizeCallback?.([], {} as ResizeObserver));
    await waitFor(() => {
      const times = Array.from(container.querySelectorAll('[data-ruler-tick]')).map((element) => Number(element.getAttribute('data-ruler-tick')));
      expect(Math.max(...times)).toBeLessThan(24);
    });
  });

  it('uses header and scroll offsets exactly once for seek, clips, and playheads', async () => {
    const onSeek = vi.fn();
    renderTimeline({ onSeek });
    const viewport = screen.getByTestId('timeline-scroll-viewport');
    Object.defineProperty(viewport, 'scrollLeft', { configurable: true, value: 500, writable: true });
    fireEvent.scroll(viewport);

    const ruler = screen.getByRole('slider');
    vi.spyOn(ruler, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, right: 800, bottom: 48, width: 800, height: 48, x: 0, y: 0, toJSON: () => ({}),
    });
    fireEvent.click(ruler, { clientX: 180 });
    expect(onSeek).toHaveBeenCalledWith(12);

    expect(screen.getByTestId('timeline-clip-clip-1').style.left).toBe('500px');
    expect(screen.getByTestId('track-playhead').style.left).toBe('680px');
    await waitFor(() => expect(screen.getByTestId('ruler-playhead').style.left).toBe('180px'));
  });

  it('fits using measured content width and keeps the header sticky', async () => {
    viewportWidth = 1580;
    const onZoom = vi.fn();
    renderTimeline({ onZoom, timelineDuration: 60 });
    await waitFor(() => expect(observe).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Fit timeline to view' }));
    expect(onZoom).toHaveBeenCalledWith(25);
    expect(screen.getByTestId('track-header-video-track').className).toContain('sticky');
    expect(screen.getByTestId('track-header-video-track').className).toContain('left-0');
  });

  it('distinguishes clips, headers, and empty timeline regions', () => {
    const onSelectClip = vi.fn();
    const onSelectTrack = vi.fn();
    renderTimeline({ onSelectClip, onSelectTrack });

    fireEvent.click(screen.getByTestId('timeline-clip-clip-1'));
    expect(onSelectClip).toHaveBeenLastCalledWith('clip-1');

    fireEvent.click(screen.getByTestId('track-header-video-track'));
    expect(onSelectTrack).toHaveBeenLastCalledWith('video-track');

    fireEvent.click(screen.getByTestId('track-content-video-track'));
    expect(onSelectClip).toHaveBeenLastCalledWith(null);
  });

  it('renders empty timelines and missing-media fallback without crashing', () => {
    const { rerender, props } = renderTimeline({ tracks: [] });
    expect(screen.getByText(/No tracks/)).toBeTruthy();

    rerender(<Timeline {...props} tracks={baseTracks} mediaAssetMap={{}} />);
    expect(screen.getByLabelText(/missing media/)).toBeTruthy();
  });

  it('disconnects ResizeObserver on unmount', () => {
    const { unmount } = renderTimeline();
    unmount();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
