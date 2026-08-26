import type { TimelinePayload } from './api-client';
import { timelineFingerprint } from '@/store/history-store';

export type RecoveryRecord = { formatVersion: 1; projectId: string; schemaVersion: number; serverTimelineVersion: number; timeline: TimelinePayload; savedRevision: string; updatedAt: string };
const DB_NAME = 'ai-video-editor-recovery'; const STORE = 'drafts';
const openDb = () => new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open(DB_NAME, 1); request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'projectId' }); }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
const transact = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) => { const db = await openDb(); try { return await new Promise<T>((resolve, reject) => { const request = action(db.transaction(STORE, mode).objectStore(STORE)); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); } finally { db.close(); } };
export const buildRecoveryRecord = (projectId: string, timeline: TimelinePayload, savedRevision: string): RecoveryRecord => ({ formatVersion: 1, projectId, schemaVersion: timeline.schema_version, serverTimelineVersion: timeline.timeline_version, timeline: structuredClone(timeline), savedRevision, updatedAt: new Date().toISOString() });
export function isRecoveryRecord(value: unknown, projectId: string): value is RecoveryRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<RecoveryRecord>;
  return record.formatVersion === 1 && record.projectId === projectId
    && Number.isInteger(record.schemaVersion) && Number.isInteger(record.serverTimelineVersion)
    && typeof record.savedRevision === 'string' && !Number.isNaN(Date.parse(record.updatedAt ?? ''))
    && !!record.timeline && record.timeline.schema_version === record.schemaVersion
    && Number.isInteger(record.timeline.timeline_version) && Array.isArray(record.timeline.tracks)
    && !!record.timeline.settings && typeof record.timeline.settings === 'object';
}
export const shouldOfferRecovery = (record: RecoveryRecord, serverTimeline: TimelinePayload) =>
  record.schemaVersion === serverTimeline.schema_version
  && timelineFingerprint(record.timeline) !== timelineFingerprint(serverTimeline);
export async function putRecovery(record: RecoveryRecord) { try { await transact('readwrite', (store) => store.put(record)); return true; } catch { return false; } }
export async function getRecovery(projectId: string): Promise<RecoveryRecord | null> { try { const value = await transact<unknown>('readonly', (store) => store.get(projectId)); return isRecoveryRecord(value, projectId) ? value : null; } catch { return null; } }
export async function deleteRecovery(projectId: string) { try { await transact('readwrite', (store) => store.delete(projectId)); return true; } catch { return false; } }
