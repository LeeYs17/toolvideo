'use client';

import React from 'react';
import { Timeline } from './timeline';
import { useTimelineStore } from '@/store/timeline-store';
import { usePlaybackStore } from '@/store/playback-store';
import { calculateTimelineDuration } from '@/lib/timeline-time';
import { deleteClip, splitClip } from '@/lib/timeline-editing';
import { useProjectStore } from '@/store/project-store';

export type TimelinePanelProps = {
  mediaAssetMap: Record<string, { id: string; original_name: string }>;
  onZoom: (pixelsPerSecond: number) => void;
  pixelsPerSecond: number;
  onSeek?: (time: number) => void;
};

export function TimelinePanel({ mediaAssetMap, onZoom, pixelsPerSecond, onSeek }: TimelinePanelProps) {
  const setSaveState = useProjectStore((state) => state.setSaveState);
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

  const commitTimeline = (nextTimeline: typeof timeline) => {
    useTimelineStore.getState().commitTimeline({ ...timeline, tracks: nextTimeline.tracks, settings: { ...timeline.settings, ...nextTimeline.settings } });
    setSaveState('dirty', 'Unsaved changes');
  };
  const splitSelected = () => {
    if (!selectedClipId) return;
    const result = splitClip(timeline, selectedClipId, currentTime);
    if (!result.ok) return;
    commitTimeline(result.timeline);
    selectClip(result.rightClip?.id ?? null);
  };
  const deleteSelected = () => {
    if (!selectedClipId) return;
    const result = deleteClip(timeline, selectedClipId);
    if (!result.ok) return;
    commitTimeline(result.timeline);
    selectClip(null);
  };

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
      onCommitTimeline={commitTimeline}
      onSplit={splitSelected}
      onDelete={deleteSelected}
    />
  );
}
