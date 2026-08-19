'use client';

import React from 'react';
import { secondsToPixels } from '@/lib/timeline-time';

export type TimelinePlayheadProps = {
  currentTime: number;
  pixelsPerSecond: number;
  headerWidth: number;
  height: string;
};

export function TimelinePlayhead({ currentTime, pixelsPerSecond, headerWidth, height }: TimelinePlayheadProps) {
  const pixelPosition = headerWidth + secondsToPixels(currentTime, pixelsPerSecond);

  return (
    <div
      data-testid="track-playhead"
      className="pointer-events-none absolute top-0 z-10 w-0.5 bg-red-500 border-l border-red-400 shadow-lg"
      style={{
        left: `${pixelPosition}px`,
        height,
      }}
    />
  );
}
