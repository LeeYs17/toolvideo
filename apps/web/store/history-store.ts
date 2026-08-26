import { create } from 'zustand';
import type { TimelinePayload, TimelineTrackItem } from '@/lib/api-client';

export type HistoryOperation = 'move' | 'move-track' | 'trim-start' | 'trim-end' | 'split' | 'delete' | 'paste' | 'duplicate' | 'nudge' | 'add';
export type HistoryEntry = { operation: HistoryOperation; timestamp: number; projectId: string; before: TimelinePayload; after: TimelinePayload; metadata?: { clipId?: string; trackId?: string } };
export type ClipClipboard = { projectId: string; sourceTrackId: string; clip: TimelineTrackItem };
const LIMIT = 100;
const clone = (timeline: TimelinePayload): TimelinePayload => structuredClone(timeline);
export const timelineFingerprint = (timeline: TimelinePayload | null) => timeline ? JSON.stringify({ schema_version: timeline.schema_version, tracks: timeline.tracks, settings: timeline.settings }) : '';

type HistoryStore = {
  projectId: string | null; past: HistoryEntry[]; future: HistoryEntry[]; lastOperation: HistoryOperation | null; savedFingerprint: string; clipboard: ClipClipboard | null;
  baseline: (projectId: string, timeline: TimelinePayload) => void; record: (entry: Omit<HistoryEntry, 'timestamp' | 'projectId'>) => void;
  undo: () => TimelinePayload | null; redo: () => TimelinePayload | null; markSaved: (timeline: TimelinePayload) => void;
  copy: (projectId: string, trackId: string, clip: TimelineTrackItem) => void; clearClipboard: () => void; reset: () => void;
};

export const useHistoryStore = create<HistoryStore>((set, get) => ({
  projectId: null, past: [], future: [], lastOperation: null, savedFingerprint: '', clipboard: null,
  baseline: (projectId, timeline) => set({ projectId, past: [], future: [], lastOperation: null, savedFingerprint: timelineFingerprint(timeline), clipboard: null }),
  record: (entry) => { const projectId = get().projectId; if (!projectId || timelineFingerprint(entry.before) === timelineFingerprint(entry.after)) return; const full = { ...entry, projectId, timestamp: Date.now(), before: clone(entry.before), after: clone(entry.after) }; set((state) => ({ past: [...state.past, full].slice(-LIMIT), future: [], lastOperation: entry.operation })); },
  undo: () => { const state = get(); const entry = state.past.at(-1); if (!entry) return null; set({ past: state.past.slice(0, -1), future: [entry, ...state.future], lastOperation: entry.operation }); return clone(entry.before); },
  redo: () => { const state = get(); const entry = state.future[0]; if (!entry) return null; set({ past: [...state.past, entry], future: state.future.slice(1), lastOperation: entry.operation }); return clone(entry.after); },
  markSaved: (timeline) => set({ savedFingerprint: timelineFingerprint(timeline) }),
  copy: (projectId, sourceTrackId, clip) => set({ clipboard: { projectId, sourceTrackId, clip: { ...clip } } }), clearClipboard: () => set({ clipboard: null }),
  reset: () => set({ projectId: null, past: [], future: [], lastOperation: null, savedFingerprint: '', clipboard: null }),
}));

export const historyIsDirty = (timeline: TimelinePayload | null) => timelineFingerprint(timeline) !== useHistoryStore.getState().savedFingerprint;
