import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from './api-client';

describe('api client', () => {
  it('uploads a media file and resolves the created asset', async () => {
    const originalXMLHttpRequest = globalThis.XMLHttpRequest;

    class FakeXMLHttpRequest {
      status = 201;
      readyState = 4;
      responseText = JSON.stringify({
        id: 'media-1',
        project_id: 'project-1',
        original_name: 'demo.png',
        stored_name: 'demo.png',
        media_type: 'image',
        mime_type: 'image/png',
        file_size: 16,
        relative_path: 'demo.png',
        checksum_sha256: 'abc',
        status: 'ready',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      });
      upload = { onprogress: null as ((event: any) => void) | null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      open = vi.fn();
      send = vi.fn((body: FormData) => {
        expect(body.get('file')).toBeTruthy();
        this.onload?.();
      });
      abort = vi.fn(() => {
        this.onabort?.();
      });
    }

    globalThis.XMLHttpRequest = FakeXMLHttpRequest as any;

    try {
      const client = new ApiClient('http://localhost:8000');
      const file = new File(['hello'], 'demo.png', { type: 'image/png' });
      const result = await client.uploadMedia('project-1', file);

      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('upload should succeed');
      expect(result.data.media_type).toBe('image');
      expect(result.data.id).toBe('media-1');
    } finally {
      globalThis.XMLHttpRequest = originalXMLHttpRequest;
    }
  });
});
