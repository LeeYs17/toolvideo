'use client';

import React, { useCallback, useMemo } from 'react';
import { secondsToPixels } from '@/lib/timeline-time';
import type { TimelineClip } from './types';

const MEDIA_TYPE_COLORS: Record<string, string> = {
  video: 'bg-sky-600',
  audio: 'bg-emerald-600',
  image: 'bg-amber-600',
};

export type TimelineClipProps = {
  clip: TimelineClip;
  pixelsPerSecond: number;
  isSelected: boolean;
  isMissing: boolean;
  onSelect: (clipId: string) => void;
  onEditStart?: (operation: 'moving' | 'trimming-start' | 'trimming-end', clip: TimelineClip, event: React.PointerEvent) => void;
  isCandidate?: boolean;
  isInvalid?: boolean;
};

export function TimelineClip({ clip, pixelsPerSecond, isSelected, isMissing, onSelect, onEditStart, isCandidate = false, isInvalid = false }: TimelineClipProps) {
  const timelineStart = clip.timelineStart ?? 0;
  const timelineEnd = clip.timelineEnd ?? 0;
  const duration = timelineEnd - timelineStart;

  const style = useMemo(() => {
    const startPx = secondsToPixels(timelineStart, pixelsPerSecond);
    const widthPx = Math.max(4, secondsToPixels(duration, pixelsPerSecond));

    return {
      left: `${startPx}px`,
      width: `${widthPx}px`,
    };
  }, [timelineStart, duration, pixelsPerSecond]);

  const colorClass = MEDIA_TYPE_COLORS[clip.mediaType ?? 'video'] || 'bg-slate-600';

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onSelect(clip.id);
    },
    [clip.id, onSelect],
  );

  return (
    <div
      className={`absolute top-1 h-12 rounded border-2 cursor-grab touch-none transition-[border-color,opacity] ${
        isSelected ? 'border-white shadow-lg' : 'border-slate-500'
      } ${isMissing ? 'bg-slate-700 opacity-50' : colorClass} ${isCandidate ? 'z-10 opacity-70' : 'opacity-90'} ${isInvalid ? 'border-red-500 ring-2 ring-red-500/60' : ''}`}
      style={style}
      data-timeline-interactive="true"
      data-testid={`timeline-clip-${clip.id}`}
      onClick={handleClick}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        onSelect(clip.id);
        onEditStart?.('moving', clip, event);
      }}
      role="button"
      tabIndex={0}
      aria-label={`Clip: ${clip.clipId}${isMissing ? ' (missing media)' : ''}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(clip.id);
        }
      }}
    >
      <button
        type="button"
        aria-label={`Trim start: ${clip.clipId}`}
        className="absolute -left-1 top-0 z-20 h-full w-3 cursor-ew-resize rounded-l focus:outline-none focus:ring-2 focus:ring-white"
        data-timeline-interactive="true"
        onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); onEditStart?.('trimming-start', clip, event); }}
      />
      <div className="flex items-center justify-center h-full px-2 text-xs font-medium text-white truncate pointer-events-none">
        {isMissing ? '❌' : clip.clipId}
      </div>
      <button
        type="button"
        aria-label={`Trim end: ${clip.clipId}`}
        className="absolute -right-1 top-0 z-20 h-full w-3 cursor-ew-resize rounded-r focus:outline-none focus:ring-2 focus:ring-white"
        data-timeline-interactive="true"
        onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); onEditStart?.('trimming-end', clip, event); }}
      />
    </div>
  );
}
