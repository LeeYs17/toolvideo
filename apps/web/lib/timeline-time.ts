/**
 * Time coordinate utilities for timeline.
 * All time values are in seconds (floating point).
 * Pixel positions are derived from time × pixelsPerSecond.
 */

export type TimelineCoordinates = {
  pixelsPerSecond: number;
  pixelWidth: number; // viewport width available for clips
};

export function secondsToPixels(seconds: number, pixelsPerSecond: number): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(pixelsPerSecond)) {
    return 0;
  }
  return Math.max(0, seconds * pixelsPerSecond);
}

export function pixelsToSeconds(pixels: number, pixelsPerSecond: number): number {
  if (!Number.isFinite(pixels) || !Number.isFinite(pixelsPerSecond) || pixelsPerSecond <= 0) {
    return 0;
  }
  return Math.max(0, pixels / pixelsPerSecond);
}

export function clampTime(time: number, min: number, max: number): number {
  if (!Number.isFinite(time)) {
    // For Infinity, return the appropriate bound
    return time > 0 ? max : min;
  }
  return Math.max(min, Math.min(max, time));
}

export function formatTimelineTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '00:00';
  }

  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  if (hours > 0) {
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function calculateTimelineDuration(tracks: Array<{ items: Array<{ timelineEnd?: number | null }> }>): number {
  if (!tracks || tracks.length === 0) return 0;
  let maxEnd = 0;
  for (const track of tracks) {
    if (!track.items) continue;
    for (const item of track.items) {
      const end = item.timelineEnd ?? 0;
      if (Number.isFinite(end) && end > maxEnd) {
        maxEnd = end;
      }
    }
  }
  // Add 10% padding to give room for editing
  return Math.max(0, maxEnd * 1.1);
}

export type RulerInterval = {
  majorSeconds: number; // interval between major ticks
  minorCount: number; // minor ticks per major interval
};

export function chooseRulerInterval(pixelsPerSecond: number, minPixelsBetweenLabels: number = 80): RulerInterval {
  if (!Number.isFinite(pixelsPerSecond) || pixelsPerSecond <= 0 || !Number.isFinite(minPixelsBetweenLabels) || minPixelsBetweenLabels <= 0) {
    return { majorSeconds: 10, minorCount: 4 };
  }
  // Target: at least minPixelsBetweenLabels pixels between major tick labels
  const secondsBetweenLabels = minPixelsBetweenLabels / pixelsPerSecond;

  // Predefined intervals in ascending order
  const intervals: RulerInterval[] = [
    { majorSeconds: 0.1, minorCount: 4 },
    { majorSeconds: 0.5, minorCount: 4 },
    { majorSeconds: 1, minorCount: 4 },
    { majorSeconds: 5, minorCount: 4 },
    { majorSeconds: 10, minorCount: 4 },
    { majorSeconds: 30, minorCount: 5 },
    { majorSeconds: 60, minorCount: 4 },
    { majorSeconds: 300, minorCount: 5 }, // 5 minutes
    { majorSeconds: 600, minorCount: 4 }, // 10 minutes
  ];

  // Find the first interval that fits
  for (const interval of intervals) {
    if (interval.majorSeconds >= secondsBetweenLabels) {
      return interval;
    }
  }

  // Fallback for very large zoom-outs
  return { majorSeconds: 600, minorCount: 4 };
}

export function findActiveClip<T extends { id: string; timelineStart?: number | null; timelineEnd?: number | null; mediaAssetId?: string | null }>(
  trackItems: T[],
  currentTime: number,
): T | null {
  if (!trackItems || trackItems.length === 0) return null;

  for (const item of trackItems) {
    const start = item.timelineStart ?? 0;
    const end = item.timelineEnd ?? 0;

    // Check if currentTime falls within this clip's timeline range
    if (currentTime >= start && currentTime < end) {
      return item;
    }
  }

  return null;
}

export function sourceTimeFromTimelineTime(
  item: { start: number; duration: number; sourceStart?: number | null; sourceEnd?: number | null },
  timelineStart: number | null | undefined,
  currentTime: number,
): number {
  const start = timelineStart ?? 0;
  const sourceStart = item.sourceStart ?? 0;
  const speed = 1; // No speed multiplier in Phase 3A

  // Convert timeline time to source time
  // timelineTime - timelineStart gives offset within the clip on timeline
  // sourceTime = sourceStart + offset / speed
  const timelineOffset = currentTime - start;
  const sourceTime = sourceStart + timelineOffset / speed;

  return Math.max(0, sourceTime);
}

export function calculateFitZoom(timelineDuration: number, availablePixelWidth: number, minPixelsPerSecond: number = 10): number {
  if (!Number.isFinite(timelineDuration) || !Number.isFinite(availablePixelWidth) || timelineDuration <= 0 || availablePixelWidth <= 0) {
    return minPixelsPerSecond;
  }

  const requiredPixelsPerSecond = availablePixelWidth / timelineDuration;
  return Math.max(minPixelsPerSecond, requiredPixelsPerSecond);
}
