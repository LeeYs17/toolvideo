import { describe, expect, it } from 'vitest';
import {
  secondsToPixels,
  pixelsToSeconds,
  clampTime,
  formatTimelineTime,
  formatRulerTime,
  calculateTimelineDuration,
  chooseRulerInterval,
  calculateRulerTicks,
  findActiveClip,
  findActiveVisualClip,
  sourceTimeFromTimelineTime,
  calculateFitZoom,
} from './timeline-time';

describe('timeline time utilities', () => {
  describe('secondsToPixels', () => {
    it('converts seconds to pixels', () => {
      expect(secondsToPixels(1, 50)).toBe(50);
      expect(secondsToPixels(2, 50)).toBe(100);
      expect(secondsToPixels(0.5, 50)).toBe(25);
    });

    it('handles infinity and NaN by returning 0', () => {
      expect(secondsToPixels(Infinity, 50)).toBe(0);
      expect(secondsToPixels(NaN, 50)).toBe(0);
      expect(secondsToPixels(1, Infinity)).toBe(0);
      expect(secondsToPixels(1, NaN)).toBe(0);
    });

    it('handles zero', () => {
      expect(secondsToPixels(0, 50)).toBe(0);
    });

    it('clamps negative to 0', () => {
      expect(secondsToPixels(-1, 50)).toBe(0);
    });
  });

  describe('pixelsToSeconds', () => {
    it('converts pixels to seconds', () => {
      expect(pixelsToSeconds(50, 50)).toBe(1);
      expect(pixelsToSeconds(100, 50)).toBe(2);
      expect(pixelsToSeconds(25, 50)).toBe(0.5);
    });

    it('handles invalid inputs', () => {
      expect(pixelsToSeconds(100, 0)).toBe(0);
      expect(pixelsToSeconds(100, Infinity)).toBe(0);
      expect(pixelsToSeconds(Infinity, 50)).toBe(0);
      expect(pixelsToSeconds(NaN, 50)).toBe(0);
    });

    it('clamps negative to 0', () => {
      expect(pixelsToSeconds(-50, 50)).toBe(0);
    });
  });

  describe('clampTime', () => {
    it('clamps time within range', () => {
      expect(clampTime(5, 0, 10)).toBe(5);
      expect(clampTime(-1, 0, 10)).toBe(0);
      expect(clampTime(11, 0, 10)).toBe(10);
    });

    it('returns min for non-finite time', () => {
      expect(clampTime(NaN, 0, 10)).toBe(0);
      expect(clampTime(Infinity, 0, 10)).toBe(10);
    });
  });

  describe('formatTimelineTime', () => {
    it('formats MM:SS', () => {
      expect(formatTimelineTime(0)).toBe('00:00');
      expect(formatTimelineTime(5)).toBe('00:05');
      expect(formatTimelineTime(65)).toBe('01:05');
    });

    it('formats HH:MM:SS', () => {
      expect(formatTimelineTime(3661)).toBe('01:01:01');
      expect(formatTimelineTime(7325)).toBe('02:02:05');
    });

    it('handles invalid input', () => {
      expect(formatTimelineTime(NaN)).toBe('00:00');
      expect(formatTimelineTime(-5)).toBe('00:00');
    });
  });

  describe('calculateTimelineDuration', () => {
    it('calculates max end time with 10% padding', () => {
      const tracks = [
        {
          items: [{ timelineEnd: 10 }],
        },
      ];
      const result = calculateTimelineDuration(tracks as any);
      expect(result).toBeCloseTo(11, 1);
    });

    it('returns 0 for empty tracks', () => {
      expect(calculateTimelineDuration([])).toBe(0);
      expect(calculateTimelineDuration([{ items: [] }])).toBe(0);
    });

    it('finds max end across multiple tracks', () => {
      const tracks = [
        { items: [{ timelineEnd: 5 }] },
        { items: [{ timelineEnd: 10 }] },
        { items: [{ timelineEnd: 8 }] },
      ];
      const result = calculateTimelineDuration(tracks as any);
      expect(result).toBeCloseTo(11, 1);
    });

    it('handles null/undefined timelineEnd', () => {
      const tracks = [
        { items: [{ timelineEnd: null }, { timelineEnd: 10 }] },
      ];
      const result = calculateTimelineDuration(tracks as any);
      expect(result).toBeCloseTo(11, 1);
    });
  });

  describe('chooseRulerInterval', () => {
    it('chooses appropriate interval based on zoom', () => {
      const low = chooseRulerInterval(10); // Very zoomed out
      expect(low.majorSeconds).toBe(10);

      const mid = chooseRulerInterval(50); // Normal
      expect(mid.majorSeconds).toBe(5);

      const high = chooseRulerInterval(200); // Zoomed in
      expect(high.majorSeconds).toBe(0.5);
    });

    it('returns fallback for extreme zoom', () => {
      const extreme = chooseRulerInterval(1000);
      // At 1000 px/s with 80px minimum, we need 0.08s intervals
      // The first interval >= 0.08 is 0.1 seconds
      expect(extreme.majorSeconds).toBe(0.1);
    });

    it('has minor counts defined', () => {
      const interval = chooseRulerInterval(50);
      expect(interval.minorCount).toBeGreaterThan(0);
    });

    it('handles invalid zoom inputs', () => {
      expect(chooseRulerInterval(0)).toEqual({ majorSeconds: 10, minorCount: 4 });
      expect(chooseRulerInterval(Number.NaN)).toEqual({ majorSeconds: 10, minorCount: 4 });
    });
  });

  describe('formatRulerTime', () => {
    it('shows fractional labels only for sub-second ruler intervals', () => {
      expect(formatRulerTime(0.5, 0.5)).toBe('00:00.5');
      expect(formatRulerTime(1.5, 0.5)).toBe('00:01.5');
      expect(formatRulerTime(1.5, 1)).toBe('00:01');
    });
  });

  describe('calculateRulerTicks', () => {
    it('covers small and wide viewports without a fixed width assumption', () => {
      const small = calculateRulerTicks(60, 50, 0, 320);
      const wide = calculateRulerTicks(60, 50, 0, 1800);
      expect(small.at(-1)?.time).toBeLessThan(wide.at(-1)?.time ?? 0);
      expect(wide.some((tick) => tick.time > 24)).toBe(true);
    });

    it('responds to scroll and zoom', () => {
      const scrolled = calculateRulerTicks(120, 20, 800, 600);
      const zoomed = calculateRulerTicks(120, 200, 800, 600);
      expect(scrolled[0].time).toBeGreaterThan(0);
      expect(zoomed[0].time).toBeLessThan(scrolled[0].time);
      expect(zoomed[1].time - zoomed[0].time).toBeLessThan(scrolled[1].time - scrolled[0].time);
    });

    it('handles empty timelines and invalid widths safely', () => {
      expect(calculateRulerTicks(0, 50, 0, 500).length).toBeGreaterThan(0);
      expect(calculateRulerTicks(10, 50, 0, 0)).toEqual([]);
      expect(calculateRulerTicks(10, 50, 0, Number.NaN)).toEqual([]);
    });

    it('bounds tick generation for extreme inputs', () => {
      expect(calculateRulerTicks(1_000_000, 500, 0, 1_000_000).length).toBeLessThanOrEqual(10_000);
      expect(calculateRulerTicks(10, -1, 0, 500)).toEqual([]);
    });
  });

  describe('findActiveClip', () => {
    it('finds clip at current time', () => {
      const items = [
        { id: '1', timelineStart: 0, timelineEnd: 5 },
        { id: '2', timelineStart: 5, timelineEnd: 10 },
      ];
      expect(findActiveClip(items as any, 2.5)?.id).toBe('1');
      expect(findActiveClip(items as any, 7)?.id).toBe('2');
    });

    it('returns null when no clip active', () => {
      const items = [{ id: '1', timelineStart: 0, timelineEnd: 5 }];
      expect(findActiveClip(items as any, 10)).toBeNull();
      expect(findActiveClip(items as any, -1)).toBeNull();
    });

    it('handles empty items', () => {
      expect(findActiveClip([], 5)).toBeNull();
    });

    it('uses 0 as default for null timelineStart', () => {
      const items = [{ id: '1', timelineStart: null, timelineEnd: 5 }];
      expect(findActiveClip(items as any, 2)?.id).toBe('1');
    });

    it('uses exclusive end boundary (< not <=)', () => {
      const items = [{ id: '1', timelineStart: 0, timelineEnd: 5 }];
      expect(findActiveClip(items as any, 5)).toBeNull();
      expect(findActiveClip(items as any, 4.9)?.id).toBe('1');
    });
  });

  describe('findActiveVisualClip', () => {
    it('ignores overlapping audio clips', () => {
      const items = [
        { id: 'audio', mediaType: 'audio', timelineStart: 0, timelineEnd: 10 },
        { id: 'video', mediaType: 'video', timelineStart: 0, timelineEnd: 10 },
      ];
      expect(findActiveVisualClip(items, 5)?.id).toBe('video');
    });

    it('switches between video and image and respects exclusive ends', () => {
      const items = [
        { id: 'video', mediaType: 'video', timelineStart: 0, timelineEnd: 5 },
        { id: 'image', mediaType: 'image', timelineStart: 5, timelineEnd: 10 },
      ];
      expect(findActiveVisualClip(items, 4.99)?.id).toBe('video');
      expect(findActiveVisualClip(items, 5)?.id).toBe('image');
      expect(findActiveVisualClip(items, 10)).toBeNull();
    });
  });

  describe('sourceTimeFromTimelineTime', () => {
    it('converts timeline time to source time', () => {
      const item = { start: 0, duration: 5, sourceStart: 0 };
      // currentTime=2, timelineStart=0 -> sourceTime = 0 + 2 = 2
      expect(sourceTimeFromTimelineTime(item, 0, 2)).toBe(2);
    });

    it('applies source offset', () => {
      const item = { start: 0, duration: 5, sourceStart: 10 };
      // currentTime=2, timelineStart=0 -> sourceTime = 10 + 2 = 12
      expect(sourceTimeFromTimelineTime(item, 0, 2)).toBe(12);
    });

    it('handles null/undefined fields', () => {
      const item = { start: 0, duration: 5, sourceStart: null };
      const result = sourceTimeFromTimelineTime(item, 0, 2);
      expect(result).toBe(2);
    });

    it('returns non-negative value', () => {
      const item = { start: 0, duration: 5, sourceStart: 0 };
      expect(sourceTimeFromTimelineTime(item, 0, -5)).toBe(0);
    });
  });

  describe('calculateFitZoom', () => {
    it('calculates zoom to fit timeline', () => {
      const zoom = calculateFitZoom(10, 500);
      expect(zoom).toBe(50);
    });

    it('respects minimum zoom', () => {
      const zoom = calculateFitZoom(1000, 100);
      expect(zoom).toBeGreaterThanOrEqual(10);
    });

    it('handles zero duration', () => {
      const zoom = calculateFitZoom(0, 500);
      expect(zoom).toBe(10);
    });

    it('handles zero width', () => {
      const zoom = calculateFitZoom(10, 0);
      expect(zoom).toBe(10);
    });

    it('handles invalid inputs', () => {
      expect(calculateFitZoom(NaN, 500)).toBe(10);
      expect(calculateFitZoom(10, NaN)).toBe(10);
    });
  });
});
