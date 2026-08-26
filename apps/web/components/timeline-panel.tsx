'use client';

import React from 'react';
import { Timeline } from './timeline';
import { useTimelineStore } from '@/store/timeline-store';
import { usePlaybackStore } from '@/store/playback-store';
import { calculateTimelineDuration } from '@/lib/timeline-time';
import { deleteClip, moveClip, splitClip } from '@/lib/timeline-editing';
import { useProjectStore } from '@/store/project-store';
import { historyIsDirty, useHistoryStore, type HistoryOperation } from '@/store/history-store';
import { duplicateClip, pasteClip } from '@/lib/timeline-clipboard';

export type TimelinePanelProps = {
  mediaAssetMap: Record<string, { id: string; original_name: string }>;
  onZoom: (pixelsPerSecond: number) => void;
  pixelsPerSecond: number;
  onSeek?: (time: number) => void;
  projectFps?: number;
};

export function TimelinePanel({ mediaAssetMap, onZoom, pixelsPerSecond, onSeek, projectFps }: TimelinePanelProps) {
  const setSaveState = useProjectStore((state) => state.setSaveState);
  const activeProjectId = useProjectStore((state) => state.activeProjectId);
  const { past, future, clipboard } = useHistoryStore();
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

  const applyTimeline = (nextTimeline: typeof timeline) => {
    const merged = { ...timeline, tracks: nextTimeline.tracks, settings: { ...timeline.settings, ...nextTimeline.settings } };
    const dirty = historyIsDirty(merged);
    useTimelineStore.setState({ timeline: merged, isDirty: dirty });
    setSaveState(dirty ? 'dirty' : 'saved', dirty ? 'Unsaved changes' : null);
    const ids = new Set(merged.tracks.flatMap((track) => track.items.map((item) => item.id)));
    if (selectedClipId && !ids.has(selectedClipId)) selectClip(null);
  };
  const commitTimeline = (nextTimeline: typeof timeline, operation: HistoryOperation = 'move') => {
    const merged = { ...timeline, tracks: nextTimeline.tracks, settings: { ...timeline.settings, ...nextTimeline.settings } };
    useHistoryStore.getState().record({ operation, before: timeline, after: merged, metadata: { clipId: selectedClipId ?? undefined, trackId: selectedTrackId ?? undefined } });
    useTimelineStore.setState({ timeline: merged, isDirty: true });
    setSaveState('dirty', 'Unsaved changes');
  };
  const splitSelected = () => {
    if (!selectedClipId) return;
    const result = splitClip(timeline, selectedClipId, currentTime);
    if (!result.ok) return;
    commitTimeline(result.timeline, 'split');
    selectClip(result.rightClip?.id ?? null);
  };
  const deleteSelected = () => {
    if (!selectedClipId) return;
    const result = deleteClip(timeline, selectedClipId);
    if (!result.ok) return;
    commitTimeline(result.timeline, 'delete');
    selectClip(null);
  };
  const undo = () => { const value = useHistoryStore.getState().undo(); if (value) applyTimeline(value); };
  const redo = () => { const value = useHistoryStore.getState().redo(); if (value) applyTimeline(value); };
  const findSelected = () => timeline.tracks.flatMap((track) => track.items.map((clip) => ({ clip, trackId: track.id }))).find((item) => item.clip.id === selectedClipId);
  const copySelected = () => { const found = findSelected(); if (found && activeProjectId) useHistoryStore.getState().copy(activeProjectId, found.trackId, found.clip); };
  const paste = () => { if (!clipboard || clipboard.projectId !== activeProjectId) return; const target = selectedTrackId ?? clipboard.sourceTrackId; const result = pasteClip(timeline, clipboard.clip, target, currentTime, new Set(Object.keys(mediaAssetMap))); if (result.ok) { commitTimeline(result.timeline, 'paste'); selectTrack(result.trackId); selectClip(result.clip.id); } };
  const duplicate = () => { if (!selectedClipId) return; const result = duplicateClip(timeline, selectedClipId, new Set(Object.keys(mediaAssetMap))); if (result.ok) { commitTimeline(result.timeline, 'duplicate'); selectTrack(result.trackId); selectClip(result.clip.id); } };
  const nudge = (direction: -1 | 1, large: boolean) => { if (!selectedClipId) return; const found=findSelected(); if(!found)return; const frame=projectFps&&Number.isFinite(projectFps)&&projectFps>0?1/projectFps:0.1; const start=found.clip.timelineStart??found.clip.start; const result=moveClip(timeline,selectedClipId,start+direction*frame*(large?10:1)); if(result.ok) commitTimeline(result.timeline,'nudge'); };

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
      onUndo={undo}
      onRedo={redo}
      onCopy={copySelected}
      onPaste={paste}
      onDuplicate={duplicate}
      onNudge={nudge}
      canUndo={past.length > 0}
      canRedo={future.length > 0}
      canPaste={Boolean(clipboard && clipboard.projectId === activeProjectId)}
    />
  );
}
