'use client';

import React, { useCallback } from 'react';
import { TimelineClip } from './clip';
import type { TimelineTrack, TimelineClip as TimelineClipType } from './types';

export type TimelineTrackProps = {
  track: TimelineTrack;
  pixelsPerSecond: number;
  currentTime: number;
  isSelected: boolean;
  selectedClipId: string | null;
  mediaAssetMap: Record<string, { id: string; original_name: string }>;
  onSelectClip: (clipId: string | null) => void;
  onSelectTrack: (trackId: string) => void;
  onEditStart?: (operation: 'moving' | 'trimming-start' | 'trimming-end', clip: TimelineClipType, trackId: string, event: React.PointerEvent) => void;
  candidateClip?: TimelineClipType | null;
  candidateTrackId?: string | null;
  candidateInvalid?: boolean;
  isHoverTarget?: boolean;
};

const TRACK_TYPE_LABELS: Record<string, string> = {
  video: 'Video',
  audio: 'Audio',
};

export function TimelineTrack({
  track,
  pixelsPerSecond,
  currentTime,
  isSelected,
  selectedClipId,
  mediaAssetMap,
  onSelectClip,
  onSelectTrack,
  onEditStart,
  candidateClip,
  candidateTrackId,
  candidateInvalid = false,
  isHoverTarget = false,
}: TimelineTrackProps) {
  const handleTrackClick = useCallback((event?: React.SyntheticEvent) => {
    event?.stopPropagation();
    onSelectTrack(track.id);
  }, [track.id, onSelectTrack]);

  return (
    <div className={`flex border-b border-slate-700 ${isHoverTarget ? (candidateInvalid ? 'bg-red-950/30' : 'bg-sky-950/30') : ''}`} data-track-id={track.id}>
      {/* Track header */}
      <div
        className={`sticky left-0 z-20 w-20 flex-shrink-0 flex items-center justify-center border-r border-slate-700 cursor-pointer transition-colors ${
          isSelected ? 'bg-sky-900/40 border-sky-500' : 'bg-slate-950/60 hover:bg-slate-900/40'
        }`}
        data-timeline-interactive="true"
        data-testid={`track-header-${track.id}`}
        onClick={handleTrackClick}
        role="button"
        tabIndex={0}
        aria-label={`Track: ${TRACK_TYPE_LABELS[track.type]}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleTrackClick(e);
          }
        }}
      >
        <span className="text-xs font-semibold text-slate-300">{TRACK_TYPE_LABELS[track.type]}</span>
      </div>

      {/* Track clips area */}
      <div data-testid={`track-content-${track.id}`} className="relative flex-1 h-16 bg-slate-950/30 overflow-hidden">
        <div className="absolute inset-0">
          {track.items.length === 0 && !(candidateClip && candidateTrackId === track.id) ? (
            <div className="flex items-center justify-center h-full text-xs text-slate-500">Empty track</div>
          ) : (
            <>
              {/* Clips */}
              {track.items.filter((clip) => !(candidateClip?.id === clip.id && candidateTrackId !== track.id)).map((clip) => {
                const mediaAsset = clip.mediaAssetId ? mediaAssetMap[clip.mediaAssetId] : null;
                const isMissing = clip.mediaAssetId ? !mediaAsset : false;
                const renderedClip = candidateClip?.id === clip.id && candidateTrackId === track.id ? candidateClip : clip;

                return (
                  <TimelineClip
                    key={clip.id}
                    clip={renderedClip}
                    pixelsPerSecond={pixelsPerSecond}
                    isSelected={selectedClipId === clip.id}
                    isMissing={isMissing}
                    onSelect={onSelectClip}
                    onEditStart={(operation, editingClip, event) => onEditStart?.(operation, editingClip, track.id, event)}
                    isCandidate={candidateClip?.id === clip.id}
                    isInvalid={candidateClip?.id === clip.id && candidateInvalid}
                  />
                );
              })}
              {candidateClip && candidateTrackId === track.id && !track.items.some((clip) => clip.id === candidateClip.id) ? (
                <TimelineClip clip={candidateClip} pixelsPerSecond={pixelsPerSecond} isSelected isMissing={false} onSelect={onSelectClip} isCandidate isInvalid={candidateInvalid} />
              ) : null}

            </>
          )}
        </div>
      </div>
    </div>
  );
}
