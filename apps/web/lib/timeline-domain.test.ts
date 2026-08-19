import { describe, expect, it } from 'vitest';
import { addMediaAssetToTimeline } from './timeline-domain';

describe('timeline domain', () => {
  it('adds a video asset to a video track', () => {
    const timeline = { schema_version: 1, tracks: [], settings: {}, timeline_version: 0 };
    const asset = {
      id: 'asset-1',
      project_id: 'project-1',
      original_name: 'clip.mp4',
      stored_name: 'clip.mp4',
      media_type: 'video',
      mime_type: 'video/mp4',
      file_size: 1024,
      relative_path: 'projects/project-1/media/clip.mp4',
      checksum_sha256: 'abc',
      duration: 12,
      status: 'ready',
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    } as any;

    const next = addMediaAssetToTimeline(asset, timeline as any);
    expect(next.tracks).toHaveLength(1);
    expect(next.tracks[0].type).toBe('video');
    expect(next.tracks[0].items[0].mediaAssetId).toBe('asset-1');
    expect(next.tracks[0].items[0].duration).toBe(12);
  });

  it('adds an image asset with a default duration to the video track', () => {
    const timeline = { schema_version: 1, tracks: [], settings: {}, timeline_version: 0 };
    const asset = {
      id: 'img-1',
      project_id: 'project-1',
      original_name: 'cover.png',
      stored_name: 'cover.png',
      media_type: 'image',
      mime_type: 'image/png',
      file_size: 100,
      relative_path: 'projects/project-1/media/cover.png',
      checksum_sha256: 'def',
      duration: null,
      status: 'ready',
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    } as any;

    const next = addMediaAssetToTimeline(asset, timeline as any);
    expect(next.tracks[0].items[0].duration).toBe(5);
    expect(next.tracks[0].items[0].mediaType).toBe('image');
  });
});
