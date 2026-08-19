import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EditorShell, resolveActiveVisualMediaId, shouldFollowActiveClip } from '../components/editor-shell';

describe('web app smoke test', () => {
  it('renders the editor shell contract', () => {
    const html = renderToStaticMarkup(React.createElement(EditorShell));
    expect(html).toContain('Projects');
    expect(html).toContain('Status');
    expect(html).toContain('Media Library');
  });

  it('resolves paused-seek preview across video, image, audio overlap, and gaps', () => {
    const timeline = {
      schema_version: 1,
      timeline_version: 1,
      settings: {},
      tracks: [
        {
          id: 'audio-track',
          type: 'audio' as const,
          items: [{ id: 'audio', clipId: 'audio', mediaAssetId: 'audio-media', mediaType: 'audio' as const, timelineStart: 0, timelineEnd: 20, start: 0, duration: 20, in: 0, out: 20 }],
        },
        {
          id: 'video-track',
          type: 'video' as const,
          items: [
            { id: 'video', clipId: 'video', mediaAssetId: 'video-media', mediaType: 'video' as const, timelineStart: 0, timelineEnd: 5, start: 0, duration: 5, in: 0, out: 5 },
            { id: 'image', clipId: 'image', mediaAssetId: 'image-media', mediaType: 'image' as const, timelineStart: 5, timelineEnd: 10, start: 0, duration: 5, in: 0, out: 5 },
          ],
        },
      ],
    };

    expect(resolveActiveVisualMediaId(timeline, 2)).toBe('video-media');
    expect(resolveActiveVisualMediaId(timeline, 5)).toBe('image-media');
    expect(resolveActiveVisualMediaId(timeline, 10)).toBeNull();
  });

  it('only follows the active clip during playback', () => {
    expect(shouldFollowActiveClip(false, 'video-1', 'image-1')).toBe(false);
    expect(shouldFollowActiveClip(true, 'video-1', 'image-1')).toBe(true);
    expect(shouldFollowActiveClip(true, null, 'image-1')).toBe(true);
  });
});
