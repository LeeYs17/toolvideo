import { describe, expect, it, vi } from 'vitest';
import { buildRecoveryRecord, getRecovery, isRecoveryRecord, putRecovery, shouldOfferRecovery } from './recovery-storage';
const timeline={schema_version:1,timeline_version:2,settings:{timelineEnd:0},tracks:[]};
describe('recovery storage',()=>{
 it('builds a project-scoped payload without transient state',()=>{vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));const record=buildRecoveryRecord('p',timeline,'saved');expect(record).toMatchObject({formatVersion:1,projectId:'p',serverTimelineVersion:2,savedRevision:'saved'});expect(JSON.stringify(record)).not.toMatch(/history|clipboard|selectedClip|playback|snapGuide/);vi.useRealTimers();});
 it('handles unavailable/storage errors without crashing',async()=>{vi.stubGlobal('indexedDB',undefined);await expect(putRecovery(buildRecoveryRecord('p',timeline,'x'))).resolves.toBe(false);await expect(getRecovery('p')).resolves.toBeNull();vi.unstubAllGlobals();});
 it('rejects corrupt, cross-project, and incompatible-schema records',()=>{const record=buildRecoveryRecord('p',timeline,'x');expect(isRecoveryRecord(record,'p')).toBe(true);expect(isRecoveryRecord({...record,projectId:'other'},'p')).toBe(false);expect(isRecoveryRecord({...record,updatedAt:'invalid'},'p')).toBe(false);expect(shouldOfferRecovery({...record,schemaVersion:2},{...timeline,tracks:[{id:'v',type:'video',items:[]}]})).toBe(false);});
 it('does not prompt for a draft identical to the server timeline',()=>{const record=buildRecoveryRecord('p',timeline,'x');expect(shouldOfferRecovery(record,structuredClone(timeline))).toBe(false);expect(shouldOfferRecovery({...record,timeline:{...timeline,settings:{timelineEnd:2}}},timeline)).toBe(true);});
});
