'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TimelineToolbar } from './toolbar';
import { TimelineRuler } from './ruler';
import { TimelineTrack } from './track';
import { TimelinePlayhead } from './playhead';
import { calculateFitZoom } from '@/lib/timeline-time';
import type { TimelineTrack as TimelineTrackType } from './types';
import type { TimelinePayload, TimelineTrackItem } from '@/lib/api-client';
import { applySnap, calculateSnapPoints, moveClipToTrack, trimClipEnd, trimClipStart, type EditingResult } from '@/lib/timeline-editing';
import { useEditingStore } from '@/store/editing-store';
import type { HistoryOperation } from '@/store/history-store';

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
  onCommitTimeline: (timeline: TimelinePayload, operation?: HistoryOperation) => void;
  onSplit: () => void;
  onDelete: () => void;
  onUndo: () => void; onRedo: () => void; onCopy: () => void; onPaste: () => void; onDuplicate: () => void; onNudge: (direction: -1 | 1, large: boolean) => void;
  canUndo: boolean; canRedo: boolean; canPaste: boolean;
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
  onCommitTimeline,
  onSplit,
  onDelete,
  onUndo, onRedo, onCopy, onPaste, onDuplicate, onNudge, canUndo, canRedo, canPaste,
}: TimelineProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);
  const editing = useEditingStore();
  const pendingResult = useRef<EditingResult | null>(null);
  const capturedPointer = useRef<{ element: Element; pointerId: number } | null>(null);

  const asTimeline = useCallback((): TimelinePayload => ({ schema_version: 1, timeline_version: 0, settings: { timelineEnd: timelineDuration }, tracks }), [tracks, timelineDuration]);

  const startEditing = useCallback((operation: 'moving' | 'trimming-start' | 'trimming-end', clip: TimelineTrackItem, trackId: string, event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    capturedPointer.current = { element: event.currentTarget, pointerId: event.pointerId };
    pendingResult.current = null;
    useEditingStore.getState().begin({ operation, clipId: clip.id, sourceTrackId: trackId, targetTrackId: trackId, originalClip: { ...clip }, pointerStart: { x: event.clientX, y: event.clientY } });
  }, []);

  useEffect(() => {
    if (editing.operation === 'idle' || !editing.originalClip || !editing.pointerStart || !editing.clipId || !editing.sourceTrackId) return;
    const sourceTimeline = asTimeline();
    const originalStart = editing.originalClip.timelineStart ?? editing.originalClip.start;
    const originalEnd = editing.originalClip.timelineEnd ?? originalStart + editing.originalClip.duration;
    const points = calculateSnapPoints(sourceTimeline, currentTime, editing.clipId);

    const onPointerMove = (event: PointerEvent) => {
      const rawDelta = (event.clientX - editing.pointerStart!.x) / pixelsPerSecond;
      let targetTime = editing.operation === 'trimming-end' ? originalEnd + rawDelta : originalStart + rawDelta;
      let snap = event.altKey ? { time: targetTime, snapped: false, guide: null } : applySnap(targetTime, points, 8, pixelsPerSecond);
      if (editing.operation === 'moving' && !event.altKey) {
        const endSnap = applySnap(targetTime + (originalEnd - originalStart), points, 8, pixelsPerSecond);
        if (endSnap.snapped && (!snap.snapped || Math.abs(endSnap.time - (targetTime + originalEnd - originalStart)) < Math.abs(snap.time - targetTime))) {
          targetTime = endSnap.time - (originalEnd - originalStart); snap = { ...endSnap, time: targetTime };
        } else targetTime = snap.time;
      } else targetTime = snap.time;
      let targetTrackId = editing.sourceTrackId!;
      if (editing.operation === 'moving') {
        const element = document.elementFromPoint?.(event.clientX, event.clientY);
        targetTrackId = element?.closest<HTMLElement>('[data-track-id]')?.dataset.trackId ?? editing.sourceTrackId!;
      }
      const result = editing.operation === 'moving'
        ? moveClipToTrack(sourceTimeline, editing.clipId!, targetTrackId, targetTime)
        : editing.operation === 'trimming-start'
          ? trimClipStart(sourceTimeline, editing.clipId!, targetTime)
          : trimClipEnd(sourceTimeline, editing.clipId!, targetTime);
      pendingResult.current = result;
      const candidate = result.ok && result.clip ? result.clip : {
        ...editing.originalClip!,
        timelineStart: editing.operation === 'trimming-end' ? originalStart : Math.max(0, targetTime),
        timelineEnd: editing.operation === 'trimming-start' ? originalEnd : editing.operation === 'moving' ? Math.max(0, targetTime) + (originalEnd - originalStart) : targetTime,
      };
      useEditingStore.getState().updateCandidate(candidate, { targetTrackId, hoverTrackId: targetTrackId, snapGuide: snap.guide, invalidReason: result.ok ? null : result.code });
    };
    const finish = () => {
      const result = pendingResult.current;
      if (result?.ok) onCommitTimeline(result.timeline, editing.operation === 'moving' ? (editing.targetTrackId !== editing.sourceTrackId ? 'move-track' : 'move') : editing.operation === 'trimming-start' ? 'trim-start' : 'trim-end');
      pendingResult.current = null;
      if (capturedPointer.current) { const { element, pointerId } = capturedPointer.current; if ('releasePointerCapture' in element) (element as Element & { releasePointerCapture: (id: number) => void }).releasePointerCapture(pointerId); capturedPointer.current = null; }
      useEditingStore.getState().cancel();
    };
    const cancel = () => { pendingResult.current = null; if (capturedPointer.current) { const { element, pointerId } = capturedPointer.current; if ('releasePointerCapture' in element) (element as Element & { releasePointerCapture: (id: number) => void }).releasePointerCapture(pointerId); capturedPointer.current = null; } useEditingStore.getState().cancel(); };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finish, { once: true });
    window.addEventListener('pointercancel', cancel, { once: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [asTimeline, currentTime, editing.clipId, editing.operation, editing.originalClip, editing.pointerStart, editing.sourceTrackId, editing.targetTrackId, onCommitTimeline, pixelsPerSecond]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof Element && target.matches('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'Escape') { pendingResult.current = null; useEditingStore.getState().cancel(); return; }
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? onRedo() : onUndo(); return; }
      if (modifier && event.key.toLowerCase() === 'y') { event.preventDefault(); onRedo(); return; }
      if (modifier && event.key.toLowerCase() === 'c' && selectedClipId) { event.preventDefault(); onCopy(); return; }
      if (modifier && event.key.toLowerCase() === 'v') { event.preventDefault(); onPaste(); return; }
      if (modifier && event.key.toLowerCase() === 'd' && selectedClipId) { event.preventDefault(); onDuplicate(); return; }
      if (editing.operation === 'idle' && selectedClipId && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { event.preventDefault(); onNudge(event.key === 'ArrowLeft' ? -1 : 1, event.shiftKey); return; }
      if ((event.key === 's' || event.key === 'S') && selectedClipId) { event.preventDefault(); onSplit(); }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedClipId) { event.preventDefault(); onDelete(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing.operation, onCopy, onDelete, onDuplicate, onNudge, onPaste, onRedo, onSplit, onUndo, selectedClipId]);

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
        onSplit={onSplit}
        onDelete={onDelete}
        canEditSelection={Boolean(selectedClipId)}
        onUndo={onUndo} onRedo={onRedo} onCopy={onCopy} onPaste={onPaste} onDuplicate={onDuplicate}
        canUndo={canUndo} canRedo={canRedo} canPaste={canPaste}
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
                    onEditStart={startEditing}
                    candidateClip={editing.candidateClip}
                    candidateTrackId={editing.targetTrackId}
                    candidateInvalid={Boolean(editing.invalidReason)}
                    isHoverTarget={editing.hoverTrackId === track.id}
                  />
                ))}

                {/* Global playhead overlay */}
                <TimelinePlayhead
                  currentTime={currentTime}
                  pixelsPerSecond={pixelsPerSecond}
                  headerWidth={TRACK_HEADER_WIDTH}
                  height={`${tracks.length * 64}px`}
                />
                {editing.snapGuide != null ? <div data-testid="snap-guide" className="pointer-events-none absolute top-0 z-30 w-px bg-fuchsia-400" style={{ left: `${TRACK_HEADER_WIDTH + editing.snapGuide * pixelsPerSecond}px`, height: `${tracks.length * 64}px` }} /> : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
