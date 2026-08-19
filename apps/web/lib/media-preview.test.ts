import { describe, expect, it } from 'vitest';
import { buildMediaFileUrl, buildMediaThumbnailUrl, getMediaPreviewKind, shouldReplacePreview } from './media-preview';

describe('media preview helpers', () => {
  it('detects preview kinds for image, video, and audio assets', () => {
    expect(getMediaPreviewKind({ media_type: 'video' })).toBe('video');
    expect(getMediaPreviewKind({ media_type: 'audio' })).toBe('audio');
    expect(getMediaPreviewKind({ media_type: 'image' })).toBe('image');
    expect(getMediaPreviewKind({ media_type: 'unknown' })).toBe('empty');
  });

  it('builds API URLs with project and media ids', () => {
    expect(buildMediaFileUrl('http://localhost:8000', 'project-1', 'asset-1')).toBe('http://localhost:8000/api/projects/project-1/media/asset-1/file');
    expect(buildMediaThumbnailUrl('http://localhost:8000', 'project-1', 'asset-1')).toBe('http://localhost:8000/api/projects/project-1/media/asset-1/thumbnail');
  });

  it('only retries preview images when the fallback is different', () => {
    expect(shouldReplacePreview('http://localhost:8000/file.png', 'http://localhost:8000/thumb.png')).toBe(true);
    expect(shouldReplacePreview('http://localhost:8000/thumb.png', 'http://localhost:8000/thumb.png')).toBe(false);
  });
});
