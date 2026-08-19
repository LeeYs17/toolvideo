export type MediaPreviewKind = 'video' | 'audio' | 'image' | 'empty';

export function getMediaPreviewKind(asset: { media_type?: string | null }): MediaPreviewKind {
  switch (asset.media_type) {
    case 'video':
      return 'video';
    case 'audio':
      return 'audio';
    case 'image':
      return 'image';
    default:
      return 'empty';
  }
}

export function buildMediaFileUrl(baseUrl: string, projectId: string, mediaId: string): string {
  const normalizedBase = baseUrl.replace(/\/$/, '');
  return `${normalizedBase}/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(mediaId)}/file`;
}

export function buildMediaThumbnailUrl(baseUrl: string, projectId: string, mediaId: string): string {
  const normalizedBase = baseUrl.replace(/\/$/, '');
  return `${normalizedBase}/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(mediaId)}/thumbnail`;
}

export function shouldReplacePreview(currentSrc: string, fallbackSrc: string): boolean {
  return currentSrc !== fallbackSrc;
}
