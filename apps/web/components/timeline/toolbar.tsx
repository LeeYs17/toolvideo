'use client';

import React, { useCallback } from 'react';
import { formatTimelineTime } from '@/lib/timeline-time';

export type TimelineToolbarProps = {
  currentTime: number;
  duration: number;
  pixelsPerSecond: number;
  isPlaying: boolean;
  playbackRate: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitTimeline: () => void;
  onPlayToggle: () => void;
  onPlaybackRateChange: (rate: number) => void;
  onSplit: () => void;
  onDelete: () => void;
  canEditSelection: boolean;
  onUndo: () => void; onRedo: () => void; onCopy: () => void; onPaste: () => void; onDuplicate: () => void;
  canUndo: boolean; canRedo: boolean; canPaste: boolean;
};

export function TimelineToolbar({
  currentTime,
  duration,
  pixelsPerSecond,
  isPlaying,
  playbackRate,
  onZoomIn,
  onZoomOut,
  onFitTimeline,
  onPlayToggle,
  onPlaybackRateChange,
  onSplit,
  onDelete,
  canEditSelection,
  onUndo, onRedo, onCopy, onPaste, onDuplicate, canUndo, canRedo, canPaste,
}: TimelineToolbarProps) {
  const zoomPercent = Math.round((pixelsPerSecond / 50) * 100);

  return (
    <div className="flex items-center justify-between h-10 px-4 border-b border-slate-700 bg-slate-950/60 gap-4">
      {/* Playback controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={onPlayToggle}
          className="rounded px-2 py-1 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 transition-colors"
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? '⏸' : '▶'}
        </button>

        <select
          value={playbackRate}
          onChange={(e) => onPlaybackRateChange(parseFloat(e.target.value))}
          className="text-xs bg-slate-900 text-slate-200 border border-slate-700 rounded px-2 py-1"
          aria-label="Playback rate"
        >
          <option value={0.25}>0.25x</option>
          <option value={0.5}>0.5x</option>
          <option value={1}>1x</option>
          <option value={1.5}>1.5x</option>
          <option value={2}>2x</option>
          <option value={3}>3x</option>
        </select>
        <button disabled={!canEditSelection} onClick={onSplit} className="rounded bg-slate-800 px-2 py-1 text-xs text-slate-200 disabled:opacity-40" aria-label="Split selected clip">Split</button>
        <button disabled={!canEditSelection} onClick={onDelete} className="rounded bg-slate-800 px-2 py-1 text-xs text-slate-200 disabled:opacity-40" aria-label="Delete selected clip">Delete</button>
        <button title="Ctrl+Z" disabled={!canUndo} onClick={onUndo} className="rounded bg-slate-800 px-2 py-1 text-xs disabled:opacity-40" aria-label="Undo">Undo</button>
        <button title="Ctrl+Y / Ctrl+Shift+Z" disabled={!canRedo} onClick={onRedo} className="rounded bg-slate-800 px-2 py-1 text-xs disabled:opacity-40" aria-label="Redo">Redo</button>
        <button disabled={!canEditSelection} onClick={onCopy} className="rounded bg-slate-800 px-2 py-1 text-xs disabled:opacity-40" aria-label="Copy selected clip">Copy</button>
        <button disabled={!canPaste} onClick={onPaste} className="rounded bg-slate-800 px-2 py-1 text-xs disabled:opacity-40" aria-label="Paste clip">Paste</button>
        <button disabled={!canEditSelection} onClick={onDuplicate} className="rounded bg-slate-800 px-2 py-1 text-xs disabled:opacity-40" aria-label="Duplicate selected clip">Duplicate</button>
      </div>

      {/* Time display */}
      <div className="text-xs text-slate-300 font-mono">
        {formatTimelineTime(currentTime)} / {formatTimelineTime(duration)}
      </div>

      {/* Zoom controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={onZoomOut}
          className="rounded px-2 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 transition-colors"
          aria-label="Zoom out"
        >
          −
        </button>

        <div className="text-xs text-slate-400 w-12 text-center">{zoomPercent}%</div>

        <button
          onClick={onZoomIn}
          className="rounded px-2 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 transition-colors"
          aria-label="Zoom in"
        >
          +
        </button>

        <button
          onClick={onFitTimeline}
          className="rounded px-2 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 transition-colors"
          aria-label="Fit timeline to view"
        >
          Fit
        </button>
      </div>
    </div>
  );
}
