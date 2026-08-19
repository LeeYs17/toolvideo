import { describe, expect, it } from 'vitest';
import { validateProjectDocument, type ProjectDocument } from '../src/schema';

describe('project schema validation', () => {
  it('accepts a valid project document', () => {
    const doc: ProjectDocument = {
      schemaVersion: 1,
      projectId: 'p_001',
      name: 'Demo',
      createdAt: '2026-08-18T00:00:00Z',
      updatedAt: '2026-08-18T00:00:00Z',
      media: [
        { id: 'clip_01', path: '/media/clip_01.mp4', kind: 'video', source: 'imported' },
      ],
      timeline: {
        tracks: [{ id: 'track_01', type: 'video', items: [{ id: 'item_01', clipId: 'clip_01', start: 0, duration: 5, in: 0, out: 5 }] }],
        markers: [],
      },
      undoStack: [],
      redoStack: [],
    };

    expect(validateProjectDocument(doc)).toBe(true);
  });

  it('rejects invalid schema version', () => {
    const doc = {
      schemaVersion: 99,
      projectId: 'p_001',
      name: 'Demo',
      createdAt: '2026-08-18T00:00:00Z',
      updatedAt: '2026-08-18T00:00:00Z',
      media: [],
      timeline: { tracks: [], markers: [] },
      undoStack: [],
      redoStack: [],
    };

    expect(validateProjectDocument(doc)).toBe(false);
  });
});
