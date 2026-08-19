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
}: TimelineTrackProps) {
  const handleTrackClick = useCallback((event?: React.SyntheticEvent) => {
    event?.stopPropagation();
    onSelectTrack(track.id);
  }, [track.id, onSelectTrack]);

  return (
    <div className="flex border-b border-slate-700">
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
          {track.items.length === 0 ? (
            <div className="flex items-center justify-center h-full text-xs text-slate-500">Empty track</div>
          ) : (
            <>
              {/* Clips */}
              {track.items.map((clip) => {
                const mediaAsset = clip.mediaAssetId ? mediaAssetMap[clip.mediaAssetId] : null;
                const isMissing = clip.mediaAssetId ? !mediaAsset : false;

                return (
                  <TimelineClip
                    key={clip.id}
                    clip={clip}
                    pixelsPerSecond={pixelsPerSecond}
                    isSelected={selectedClipId === clip.id}
                    isMissing={isMissing}
                    onSelect={onSelectClip}
                  />
                );
              })}

            </>
          )}
        </div>
      </div>
    </div>
  );
}
