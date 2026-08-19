'use client';

import React, { useCallback, useMemo } from 'react';
import { calculateRulerTicks, chooseRulerInterval, formatRulerTime, secondsToPixels } from '@/lib/timeline-time';

export type TimelineRulerProps = {
  duration: number;
  pixelsPerSecond: number;
  currentTime: number;
  onSeek: (time: number) => void;
  scrollLeft: number;
  headerWidth: number;
  viewportWidth: number;
};

export function TimelineRuler({ duration, pixelsPerSecond, currentTime, onSeek, scrollLeft, headerWidth, viewportWidth }: TimelineRulerProps) {
  const rulerInterval = useMemo(() => chooseRulerInterval(pixelsPerSecond), [pixelsPerSecond]);
  const ticks = useMemo(
    () => calculateRulerTicks(duration, pixelsPerSecond, scrollLeft, viewportWidth),
    [duration, pixelsPerSecond, scrollLeft, viewportWidth],
  );

  const handleRulerClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      const pixelPos = event.clientX - rect.left - headerWidth + scrollLeft;
      const time = pixelPos / pixelsPerSecond;
      onSeek(Math.max(0, time));
    },
    [headerWidth, pixelsPerSecond, scrollLeft, onSeek],
  );

  return (
    <div
      className="relative h-12 border-b border-slate-700 bg-slate-950/60 cursor-pointer select-none"
      onClick={handleRulerClick}
      role="slider"
      aria-label="Timeline ruler - click to seek"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, duration)}
      aria-valuenow={Math.min(Math.max(0, currentTime), Math.max(0, duration))}
      tabIndex={0}
    >
      {/* Tick marks and labels */}
      <div className="absolute inset-0 overflow-hidden">
        {ticks.map((tick) => {
          const px = headerWidth + secondsToPixels(tick.time, pixelsPerSecond) - scrollLeft;

          if (tick.isMajor) {
            return (
              <div key={tick.time} data-ruler-tick={tick.time} className="absolute flex flex-col items-center" style={{ left: `${px}px` }}>
                <div className="h-2 w-0.5 bg-slate-300" />
                <div className="mt-1 text-[10px] font-medium text-slate-300">{formatRulerTime(tick.time, rulerInterval.majorSeconds)}</div>
              </div>
            );
          } else {
            return <div key={tick.time} data-ruler-tick={tick.time} className="absolute h-1 w-0.5 bg-slate-600" style={{ left: `${px}px`, top: '2px' }} />;
          }
        })}
      </div>

      {/* Playhead indicator line */}
      <div
        data-testid="ruler-playhead"
        className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-red-500 border-l border-red-400"
        style={{ left: `${headerWidth + secondsToPixels(currentTime, pixelsPerSecond) - scrollLeft}px` }}
      />
    </div>
  );
}
