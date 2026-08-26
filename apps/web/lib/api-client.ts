export type ApiErrorCode =
  | 'PROJECT_NOT_FOUND'
  | 'MEDIA_NOT_FOUND'
  | 'MEDIA_FILE_TOO_LARGE'
  | 'MEDIA_TYPE_UNSUPPORTED'
  | 'MEDIA_PROBE_FAILED'
  | 'TIMELINE_VERSION_CONFLICT'
  | 'MEDIA_ASSET_IN_USE'
  | 'EMPTY_TIMELINE'
  | 'UNSUPPORTED_VISUAL_OVERLAP'
  | 'UNSUPPORTED_TIMELINE_FEATURE'
  | 'RENDER_NOT_FOUND'
  | 'RENDER_NOT_READY'
  | 'FFMPEG_NOT_AVAILABLE'
  | 'API_ERROR'
  | 'UNKNOWN';

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status?: number; code?: ApiErrorCode };

export type TimelineTrackItem = {
  id: string;
  clipId: string;
  mediaAssetId?: string | null;
  timelineStart?: number | null;
  timelineEnd?: number | null;
  mediaType?: 'video' | 'audio' | 'image' | null;
  start: number;
  duration: number;
  in: number;
  out: number;
  sourceStart?: number | null;
  sourceEnd?: number | null;
  speed?: number | null;
};

export type TimelineTrack = {
  id: string;
  type: 'video' | 'audio';
  items: TimelineTrackItem[];
};

export type TimelinePayload = {
  project_id?: string;
  schema_version: number;
  tracks: TimelineTrack[];
  settings: Record<string, unknown>;
  timeline_version: number;
};

export type MediaStatus = 'uploading' | 'processing' | 'ready' | 'failed';

export type MediaAssetRecord = {
  id: string;
  project_id: string;
  original_name: string;
  stored_name: string;
  media_type: 'video' | 'audio' | 'image';
  mime_type: string;
  file_size: number;
  relative_path: string;
  checksum_sha256: string;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
  fps?: number | null;
  video_codec?: string | null;
  audio_codec?: string | null;
  sample_rate?: number | null;
  channels?: number | null;
  thumbnail_path?: string | null;
  status: MediaStatus;
  error_message?: string | null;
  created_at: string;
  updated_at: string;
};

export type ProjectSummary = {
  id: string;
  name: string;
  description?: string | null;
  aspect_ratio?: string;
  width?: number;
  height?: number;
  fps?: number;
  duration?: number;
  status: string;
  timeline_version: number;
  created_at: string;
  updated_at: string;
  is_archived?: boolean;
};

export type ProjectRecord = ProjectSummary & {
  media?: Array<Record<string, unknown>>;
};

export type UploadProgress = {
  loaded: number;
  total: number;
  percent: number;
};

export type RenderJobRecord = {
  id: string; project_id: string; timeline_version: number;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  progress: number; current_step: string; output_size_bytes?: number | null;
  duration_seconds: number; preset: 'draft' | 'standard' | 'high';
  error_code?: string | null; error_message?: string | null; file_url?: string | null;
};

export function normalizeApiError(payload: unknown, fallback = 'Request failed'): { message: string; code?: ApiErrorCode } {
  if (typeof payload === 'object' && payload && 'error' in payload) {
    const error = (payload as { error?: { message?: string; code?: string } }).error;
    if (error) {
      const code = typeof error.code === 'string' ? (error.code as ApiErrorCode) : 'API_ERROR';
      return { message: error.message ?? fallback, code };
    }
  }

  if (typeof payload === 'object' && payload && 'message' in payload) {
    const message = (payload as { message?: string }).message;
    if (typeof message === 'string' && message.trim()) {
      return { message, code: 'API_ERROR' };
    }
  }

  return { message: fallback, code: 'API_ERROR' };
}

export class ApiClient {
  constructor(private readonly baseUrl: string = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8000') {}

  private buildUrl(path: string): string {
    const normalizedBaseUrl = this.baseUrl.replace(/\/$/, '');
    return `${normalizedBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
    const response = await fetch(this.buildUrl(path), {
      ...init,
      headers: {
        ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(init.headers ?? {}),
      },
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const normalized = normalizeApiError(body, 'Request failed');
      return {
        ok: false,
        error: normalized.message,
        status: response.status,
        code: normalized.code,
      };
    }

    if (response.status === 204 || response.headers.get('content-length') === '0') {
      return { ok: true, data: undefined as T };
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const data = (await response.json()) as T;
      return { ok: true, data };
    }

    return { ok: true, data: (await response.text()) as T };
  }

  async listProjects(): Promise<ApiResult<ProjectSummary[]>> {
    return this.request<ProjectSummary[]>('/api/projects');
  }

  async createProject(payload: Record<string, unknown>): Promise<ApiResult<ProjectRecord>> {
    return this.request<ProjectRecord>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getProject(projectId: string): Promise<ApiResult<ProjectRecord>> {
    return this.request<ProjectRecord>(`/api/projects/${encodeURIComponent(projectId)}`);
  }

  async getTimeline(projectId: string): Promise<ApiResult<TimelinePayload>> {
    return this.request<TimelinePayload>(`/api/projects/${encodeURIComponent(projectId)}/timeline`);
  }

  async saveTimeline(projectId: string, payload: Record<string, unknown>): Promise<ApiResult<TimelinePayload>> {
    return this.request<TimelinePayload>(`/api/projects/${encodeURIComponent(projectId)}/timeline`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async listMedia(projectId: string): Promise<ApiResult<MediaAssetRecord[]>> {
    return this.request<MediaAssetRecord[]>(`/api/projects/${encodeURIComponent(projectId)}/media`);
  }

  async uploadMedia(
    projectId: string,
    file: File,
    options: { onProgress?: (progress: UploadProgress) => void; signal?: AbortSignal } = {},
  ): Promise<ApiResult<MediaAssetRecord>> {
    const formData = new FormData();
    formData.append('file', file, file.name);

    return new Promise<ApiResult<MediaAssetRecord>>((resolve) => {
      const xhr = new XMLHttpRequest();
      const url = this.buildUrl(`/api/projects/${encodeURIComponent(projectId)}/media`);

      xhr.open('POST', url, true);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && options.onProgress) {
          options.onProgress({
            loaded: event.loaded,
            total: event.total,
            percent: Math.round((event.loaded / event.total) * 100),
          });
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const data = JSON.parse(xhr.responseText) as MediaAssetRecord;
            resolve({ ok: true, data });
          } catch {
            resolve({ ok: false, error: 'Upload failed to parse response.' });
          }
          return;
        }

        const body = (() => {
          try {
            return JSON.parse(xhr.responseText);
          } catch {
            return null;
          }
        })();
        const normalized = normalizeApiError(body, 'Upload failed');
        resolve({
          ok: false,
          error: normalized.message,
          status: xhr.status,
          code: normalized.code,
        });
      };

      xhr.onerror = () => resolve({ ok: false, error: 'Network error during upload.' });
      xhr.onabort = () => resolve({ ok: false, error: 'Upload cancelled.', status: 0, code: 'API_ERROR' });

      const signal = options.signal;
      if (signal) {
        const abortHandler = () => xhr.abort();
        signal.addEventListener('abort', abortHandler);
        xhr.onreadystatechange = () => {
          if (xhr.readyState === 4 && (xhr.status >= 200 || xhr.status === 0)) {
            signal.removeEventListener('abort', abortHandler);
          }
        };
      }

      xhr.send(formData);
    });
  }

  async deleteMedia(projectId: string, mediaId: string): Promise<ApiResult<{ id: string; deleted: boolean; status: string }>> {
    return this.request<{ id: string; deleted: boolean; status: string }>(`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE',
    });
  }

  async createRender(projectId: string, preset: RenderJobRecord['preset'], expectedTimelineVersion: number): Promise<ApiResult<RenderJobRecord>> {
    return this.request<RenderJobRecord>(`/api/projects/${encodeURIComponent(projectId)}/renders`, { method: 'POST', body: JSON.stringify({ preset, expected_timeline_version: expectedTimelineVersion }) });
  }

  async getRender(renderId: string): Promise<ApiResult<RenderJobRecord>> {
    return this.request<RenderJobRecord>(`/api/renders/${encodeURIComponent(renderId)}`);
  }

  async cancelRender(renderId: string): Promise<ApiResult<RenderJobRecord>> {
    return this.request<RenderJobRecord>(`/api/renders/${encodeURIComponent(renderId)}/cancel`, { method: 'POST' });
  }

  getRenderFileUrl(renderId: string): string {
    return this.buildUrl(`/api/renders/${encodeURIComponent(renderId)}/file`);
  }

  getMediaFileUrl(projectId: string, mediaId: string): string {
    return this.buildUrl(`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(mediaId)}/file`);
  }

  getMediaThumbnailUrl(projectId: string, mediaId: string): string {
    return this.buildUrl(`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(mediaId)}/thumbnail`);
  }
}
