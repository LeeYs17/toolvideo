import { create } from 'zustand';
import type { TimelineTrackItem } from '@/lib/api-client';
import type { EditingErrorCode } from '@/lib/timeline-editing';

export type EditingOperation = 'idle' | 'moving' | 'trimming-start' | 'trimming-end';

type EditingState = {
  operation: EditingOperation;
  clipId: string | null;
  sourceTrackId: string | null;
  targetTrackId: string | null;
  originalClip: TimelineTrackItem | null;
  candidateClip: TimelineTrackItem | null;
  snapGuide: number | null;
  invalidReason: EditingErrorCode | null;
  pointerStart: { x: number; y: number } | null;
  hoverTrackId: string | null;
  begin: (state: Pick<EditingState, 'operation' | 'clipId' | 'sourceTrackId' | 'targetTrackId' | 'originalClip' | 'pointerStart'>) => void;
  updateCandidate: (candidateClip: TimelineTrackItem, values?: Partial<Pick<EditingState, 'targetTrackId' | 'hoverTrackId' | 'snapGuide' | 'invalidReason'>>) => void;
  cancel: () => void;
};

const idle = { operation: 'idle' as const, clipId: null, sourceTrackId: null, targetTrackId: null, originalClip: null, candidateClip: null, snapGuide: null, invalidReason: null, pointerStart: null, hoverTrackId: null };

export const useEditingStore = create<EditingState>((set) => ({
  ...idle,
  begin: (state) => set({ ...idle, ...state, candidateClip: state.originalClip ? { ...state.originalClip } : null }),
  updateCandidate: (candidateClip, values = {}) => set({ candidateClip: { ...candidateClip }, ...values }),
  cancel: () => set(idle),
}));
