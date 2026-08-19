'use client';

import React from 'react';
import { Timeline } from './timeline';
import { useTimelineStore } from '@/store/timeline-store';
import { usePlaybackStore } from '@/store/playback-store';
import { calculateTimelineDuration } from '@/lib/timeline-time';

export type TimelinePanelProps = {
  mediaAssetMap: Record<string, { id: string; original_name: string }>;
  onZoom: (pixelsPerSecond: number) => void;
  pixelsPerSecond: number;
  onSeek?: (time: number) => void;
};

export function TimelinePanel({ mediaAssetMap, onZoom, pixelsPerSecond, onSeek }: TimelinePanelProps) {
  const { timeline } = useTimelineStore();
  const {
    currentTime,
    isPlaying,
    playbackRate,
    selectedClipId,
    selectedTrackId,
    timelineDuration,
    seek,
    selectClip,
    selectTrack,
    togglePlayback,
    setPlaybackRate,
  } = usePlaybackStore();

  // Calculate timeline duration from tracks if not set
  React.useEffect(() => {
    if (timeline) {
      const duration = calculateTimelineDuration(timeline.tracks);
      usePlaybackStore.setState({ timelineDuration: duration });
    }
  }, [timeline]);

  if (!timeline) {
    return (
      <section className="flex-1 border-t border-slate-800 bg-slate-900/90 flex items-center justify-center">
        <div className="text-slate-400">Load a project to view timeline</div>
      </section>
    );
  }

  const tracks = timeline.tracks || [];

  return (
    <Timeline
      tracks={tracks}
      pixelsPerSecond={pixelsPerSecond}
      currentTime={currentTime}
      isPlaying={isPlaying}
      playbackRate={playbackRate}
      timelineDuration={timelineDuration}
      selectedClipId={selectedClipId}
      selectedTrackId={selectedTrackId}
      mediaAssetMap={mediaAssetMap}
      onSeek={(time) => {
        seek(time);
        onSeek?.(usePlaybackStore.getState().currentTime);
      }}
      onSelectClip={selectClip}
      onSelectTrack={selectTrack}
      onZoom={onZoom}
      onPlayToggle={togglePlayback}
      onPlaybackRateChange={setPlaybackRate}
    />
  );
}
