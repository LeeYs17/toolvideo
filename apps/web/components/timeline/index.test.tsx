// @vitest-environment jsdom

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Timeline, type TimelineProps } from './index';
import { useEditingStore } from '@/store/editing-store';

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
    onCommitTimeline: vi.fn(),
    onSplit: vi.fn(),
    onDelete: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onCopy: vi.fn(),
    onPaste: vi.fn(),
    onDuplicate: vi.fn(),
    onNudge: vi.fn(),
    canUndo: false,
    canRedo: false,
    canPaste: false,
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
  vi.stubGlobal('PointerEvent', MouseEvent);
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => null) });
  useEditingStore.getState().cancel();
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

  it('drags horizontally and commits only on pointerup', async () => {
    const onCommitTimeline = vi.fn();
    renderTimeline({ onCommitTimeline });
    fireEvent.pointerDown(screen.getByTestId('timeline-clip-clip-1'), { pointerId: 1, button: 0, clientX: 500, clientY: 100 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 600, clientY: 100 });
    expect(onCommitTimeline).not.toHaveBeenCalled();
    fireEvent.pointerUp(window, { pointerId: 1 });
    await waitFor(() => expect(onCommitTimeline).toHaveBeenCalledOnce());
    expect(onCommitTimeline.mock.calls[0][0].tracks[0].items[0]).toMatchObject({ timelineStart: 12, timelineEnd: 22 });
  });

  it('uses seconds delta consistently after scroll and zoom without applying header offset', async () => {
    const onCommitTimeline = vi.fn();
    renderTimeline({ onCommitTimeline, pixelsPerSecond: 100 });
    const viewport = screen.getByTestId('timeline-scroll-viewport');
    Object.defineProperty(viewport, 'scrollLeft', { configurable: true, value: 700, writable: true }); fireEvent.scroll(viewport);
    fireEvent.pointerDown(screen.getByTestId('timeline-clip-clip-1'), { pointerId: 2, button: 0, clientX: 1000, clientY: 100 });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 1100, clientY: 100, altKey: true }); fireEvent.pointerUp(window, { pointerId: 2 });
    await waitFor(() => expect(onCommitTimeline).toHaveBeenCalledOnce());
    expect(onCommitTimeline.mock.calls[0][0].tracks[0].items[0].timelineStart).toBe(11);
  });

  it('moves to a compatible track and rejects an incompatible one', async () => {
    const tracks: TimelineProps['tracks'] = [...baseTracks, { id: 'video-b', type: 'video', items: [] }, { id: 'audio-a', type: 'audio', items: [] }];
    const onCommitTimeline = vi.fn(); renderTimeline({ tracks, onCommitTimeline });
    vi.mocked(document.elementFromPoint).mockReturnValue(screen.getByTestId('track-content-video-b'));
    fireEvent.pointerDown(screen.getByTestId('timeline-clip-clip-1'), { pointerId: 3, button: 0, clientX: 500, clientY: 100 }); fireEvent.pointerMove(window, { clientX: 550, clientY: 180, altKey: true }); fireEvent.pointerUp(window);
    await waitFor(() => expect(onCommitTimeline).toHaveBeenCalledOnce());
    expect(onCommitTimeline.mock.calls[0][0].tracks.find((track: { id: string }) => track.id === 'video-b').items).toHaveLength(1);

    onCommitTimeline.mockClear(); vi.mocked(document.elementFromPoint).mockReturnValue(screen.getByTestId('track-content-audio-a'));
    fireEvent.pointerDown(screen.getByTestId('timeline-clip-clip-1'), { pointerId: 4, button: 0, clientX: 500, clientY: 100 }); fireEvent.pointerMove(window, { clientX: 550, clientY: 240, altKey: true });
    expect(useEditingStore.getState().invalidReason).toBe('TRACK_TYPE_INCOMPATIBLE'); fireEvent.pointerUp(window); expect(onCommitTimeline).not.toHaveBeenCalled();
  });

  it('trims both handles and shows a snap guide', async () => {
    const onCommitTimeline = vi.fn(); renderTimeline({ onCommitTimeline });
    fireEvent.pointerDown(screen.getByRole('button', { name: /Trim start/ }), { pointerId: 5, button: 0, clientX: 500 }); fireEvent.pointerMove(window, { clientX: 550, altKey: true }); fireEvent.pointerUp(window);
    await waitFor(() => expect(onCommitTimeline).toHaveBeenCalledOnce());
    expect(onCommitTimeline.mock.calls[0][0].tracks[0].items[0]).toMatchObject({ timelineStart: 11, timelineEnd: 20, sourceStart: 1 });

    onCommitTimeline.mockClear(); fireEvent.pointerDown(screen.getByRole('button', { name: /Trim end/ }), { pointerId: 6, button: 0, clientX: 500 }); fireEvent.pointerMove(window, { clientX: 100 });
    expect(screen.getByTestId('snap-guide')).toBeTruthy(); fireEvent.pointerCancel(window); expect(onCommitTimeline).not.toHaveBeenCalled();
  });

  it('rejects overlap and cancels with Escape or pointercancel', () => {
    const tracks: TimelineProps['tracks'] = [{ ...baseTracks[0], items: [...baseTracks[0].items, { ...baseTracks[0].items[0], id: 'clip-2', clipId: 'clip-2', timelineStart: 22, timelineEnd: 30, start: 22, duration: 8 }] }];
    const onCommitTimeline = vi.fn(); renderTimeline({ tracks, onCommitTimeline });
    fireEvent.pointerDown(screen.getByTestId('timeline-clip-clip-1'), { pointerId: 7, button: 0, clientX: 500 }); fireEvent.pointerMove(window, { clientX: 1150, altKey: true });
    expect(useEditingStore.getState().invalidReason).toBe('CLIP_OVERLAP'); fireEvent.pointerUp(window); expect(onCommitTimeline).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByTestId('timeline-clip-clip-1'), { pointerId: 8, button: 0, clientX: 500 }); fireEvent.pointerMove(window, { clientX: 600 }); fireEvent.keyDown(window, { key: 'Escape' }); expect(useEditingStore.getState().operation).toBe('idle');
  });

  it('handles split/delete shortcuts but ignores form controls', () => {
    const onSplit = vi.fn(); const onDelete = vi.fn(); renderTimeline({ selectedClipId: 'clip-1', onSplit, onDelete });
    fireEvent.keyDown(window, { key: 's' }); fireEvent.keyDown(window, { key: 'Delete' }); expect(onSplit).toHaveBeenCalledOnce(); expect(onDelete).toHaveBeenCalledOnce();
    const select = screen.getByLabelText('Playback rate'); fireEvent.keyDown(select, { key: 's' }); fireEvent.keyDown(select, { key: 'Backspace' }); expect(onSplit).toHaveBeenCalledOnce(); expect(onDelete).toHaveBeenCalledOnce();
  });

  it('handles history, clipboard, duplicate and nudge shortcuts', () => {
    const onUndo=vi.fn(),onRedo=vi.fn(),onCopy=vi.fn(),onPaste=vi.fn(),onDuplicate=vi.fn(),onNudge=vi.fn();
    renderTimeline({selectedClipId:'clip-1',onUndo,onRedo,onCopy,onPaste,onDuplicate,onNudge});
    fireEvent.keyDown(window,{key:'z',ctrlKey:true}); fireEvent.keyDown(window,{key:'z',ctrlKey:true,shiftKey:true}); fireEvent.keyDown(window,{key:'y',ctrlKey:true});
    fireEvent.keyDown(window,{key:'c',ctrlKey:true}); fireEvent.keyDown(window,{key:'v',ctrlKey:true}); fireEvent.keyDown(window,{key:'d',ctrlKey:true});
    fireEvent.keyDown(window,{key:'ArrowLeft'}); fireEvent.keyDown(window,{key:'ArrowRight',shiftKey:true});
    expect(onUndo).toHaveBeenCalledOnce(); expect(onRedo).toHaveBeenCalledTimes(2); expect(onCopy).toHaveBeenCalledOnce(); expect(onPaste).toHaveBeenCalledOnce(); expect(onDuplicate).toHaveBeenCalledOnce(); expect(onNudge).toHaveBeenNthCalledWith(1,-1,false); expect(onNudge).toHaveBeenNthCalledWith(2,1,true);
  });

  it('does not nudge during an active pointer edit', () => {
    const onNudge=vi.fn(); renderTimeline({selectedClipId:'clip-1',onNudge});
    fireEvent.pointerDown(screen.getByTestId('timeline-clip-clip-1'),{pointerId:10,button:0,clientX:500}); fireEvent.keyDown(window,{key:'ArrowRight'}); expect(onNudge).not.toHaveBeenCalled(); fireEvent.pointerCancel(window);
  });

  it('cleans pointer listeners when unmounted', () => {
    const remove = vi.spyOn(window, 'removeEventListener'); const { unmount } = renderTimeline();
    fireEvent.pointerDown(screen.getByTestId('timeline-clip-clip-1'), { pointerId: 9, button: 0, clientX: 500 }); unmount();
    expect(remove).toHaveBeenCalledWith('pointermove', expect.any(Function));
  });
});
