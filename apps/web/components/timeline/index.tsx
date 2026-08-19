'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TimelineToolbar } from './toolbar';
import { TimelineRuler } from './ruler';
import { TimelineTrack } from './track';
import { TimelinePlayhead } from './playhead';
import { calculateFitZoom } from '@/lib/timeline-time';
import type { TimelineTrack as TimelineTrackType } from './types';

const MIN_PIXELS_PER_SECOND = 10;
const MAX_PIXELS_PER_SECOND = 500;
const TRACK_HEADER_WIDTH = 80;

export type TimelineProps = {
  tracks: TimelineTrackType[];
  pixelsPerSecond: number;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
  timelineDuration: number;
  selectedClipId: string | null;
  selectedTrackId: string | null;
  mediaAssetMap: Record<string, { id: string; original_name: string }>;
  onSeek: (time: number) => void;
  onSelectClip: (clipId: string | null) => void;
  onSelectTrack: (trackId: string | null) => void;
  onZoom: (pixelsPerSecond: number) => void;
  onPlayToggle: () => void;
  onPlaybackRateChange: (rate: number) => void;
};

export function Timeline({
  tracks,
  pixelsPerSecond,
  currentTime,
  isPlaying,
  playbackRate,
  timelineDuration,
  selectedClipId,
  selectedTrackId,
  mediaAssetMap,
  onSeek,
  onSelectClip,
  onSelectTrack,
  onZoom,
  onPlayToggle,
  onPlaybackRateChange,
}: TimelineProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);

  useEffect(() => {
    const viewport = scrollContainerRef.current;
    if (!viewport) return;

    const measure = () => setViewportWidth(viewport.clientWidth);
    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  // Handle scroll synchronization between ruler and tracks
  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget as HTMLDivElement;
    setScrollLeft(target.scrollLeft);
  }, []);

  const handleZoomIn = useCallback(() => {
    const nextZoom = Math.min(MAX_PIXELS_PER_SECOND, pixelsPerSecond * 1.3);
    onZoom(nextZoom);
  }, [pixelsPerSecond, onZoom]);

  const handleZoomOut = useCallback(() => {
    const nextZoom = Math.max(MIN_PIXELS_PER_SECOND, pixelsPerSecond / 1.3);
    onZoom(nextZoom);
  }, [pixelsPerSecond, onZoom]);

  const handleFitTimeline = useCallback(() => {
    const availableWidth = viewportWidth - TRACK_HEADER_WIDTH;
    if (availableWidth <= 0) return;
    const nextZoom = calculateFitZoom(timelineDuration, availableWidth, MIN_PIXELS_PER_SECOND);
    onZoom(Math.min(MAX_PIXELS_PER_SECOND, nextZoom));
  }, [timelineDuration, onZoom, viewportWidth]);

  // Click empty area to deselect
  const handleTimelineClick = useCallback(
    (e: React.MouseEvent) => {
      const target = e.target;
      if (target instanceof Element && target.closest('[data-timeline-interactive="true"]')) return;
      onSelectClip(null);
    },
    [onSelectClip],
  );

  const totalContentWidth = Math.max(
    viewportWidth,
    TRACK_HEADER_WIDTH + (timelineDuration * pixelsPerSecond) + 100,
  );

  return (
    <section className="flex h-full min-w-0 flex-col border-t border-slate-800 bg-slate-900/90">
      <TimelineToolbar
        currentTime={currentTime}
        duration={timelineDuration}
        pixelsPerSecond={pixelsPerSecond}
        isPlaying={isPlaying}
        playbackRate={playbackRate}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFitTimeline={handleFitTimeline}
        onPlayToggle={onPlayToggle}
        onPlaybackRateChange={onPlaybackRateChange}
      />

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Ruler - does not scroll horizontally but content width matches */}
        <TimelineRuler
          duration={timelineDuration}
          pixelsPerSecond={pixelsPerSecond}
          currentTime={currentTime}
          onSeek={onSeek}
          scrollLeft={scrollLeft}
          headerWidth={TRACK_HEADER_WIDTH}
          viewportWidth={viewportWidth}
        />

        {/* Scrollable tracks area */}
        <div
          ref={scrollContainerRef}
          data-testid="timeline-scroll-viewport"
          className="flex-1 overflow-x-auto overflow-y-auto"
          onScroll={handleScroll}
          onClick={handleTimelineClick}
        >
          <div style={{ width: `${totalContentWidth}px` }}>
            {tracks.length === 0 ? (
              <div className="flex items-center justify-center h-full text-slate-400">
                No tracks. Add media to the timeline to get started.
              </div>
            ) : (
              <div className="relative">
                {tracks.map((track) => (
                  <TimelineTrack
                    key={track.id}
                    track={track}
                    pixelsPerSecond={pixelsPerSecond}
                    currentTime={currentTime}
                    isSelected={selectedTrackId === track.id}
                    selectedClipId={selectedClipId}
                    mediaAssetMap={mediaAssetMap}
                    onSelectClip={onSelectClip}
                    onSelectTrack={onSelectTrack}
                  />
                ))}

                {/* Global playhead overlay */}
                <TimelinePlayhead
                  currentTime={currentTime}
                  pixelsPerSecond={pixelsPerSecond}
                  headerWidth={TRACK_HEADER_WIDTH}
                  height={`${tracks.length * 64}px`}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
