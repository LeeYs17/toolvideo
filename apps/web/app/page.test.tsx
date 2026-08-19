import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EditorShell, shouldFollowActiveClip } from '../components/editor-shell';

describe('web app smoke test', () => {
  it('renders the editor shell contract', () => {
    const html = renderToStaticMarkup(React.createElement(EditorShell));
    expect(html).toContain('Projects');
    expect(html).toContain('Status');
    expect(html).toContain('Media Library');
  });

  it('only follows the active clip during playback', () => {
    expect(shouldFollowActiveClip(false, 'video-1', 'image-1')).toBe(false);
    expect(shouldFollowActiveClip(true, 'video-1', 'image-1')).toBe(true);
    expect(shouldFollowActiveClip(true, null, 'image-1')).toBe(false);
  });
});
