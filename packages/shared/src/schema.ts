export type SchemaVersion = 1;

export interface MediaAsset {
  id: string;
  path: string;
  kind: 'video' | 'audio' | 'image';
  source: 'imported' | 'generated';
}

export interface TimelineItem {
  id: string;
  clipId: string;
  start: number;
  duration: number;
  in: number;
  out: number;
}

export interface TimelineTrack {
  id: string;
  type: 'video' | 'audio';
  items: TimelineItem[];
}

export interface Timeline {
  tracks: TimelineTrack[];
  markers: Array<{ id: string; time: number; label: string }>;
}

export interface ProjectDocument {
  schemaVersion: SchemaVersion;
  projectId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  media: MediaAsset[];
  timeline: Timeline;
  undoStack: string[];
  redoStack: string[];
}

export function validateProjectDocument(value: unknown): value is ProjectDocument {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const project = value as Record<string, unknown>;
  const timeline = typeof project.timeline === 'object' && project.timeline !== null ? project.timeline as Record<string, unknown> : null;

  return (
    project.schemaVersion === 1 &&
    typeof project.projectId === 'string' &&
    typeof project.name === 'string' &&
    typeof project.createdAt === 'string' &&
    typeof project.updatedAt === 'string' &&
    Array.isArray(project.media) &&
    timeline !== null &&
    Array.isArray(timeline.tracks) &&
    Array.isArray(timeline.markers) &&
    Array.isArray(project.undoStack) &&
    Array.isArray(project.redoStack)
  );
}
