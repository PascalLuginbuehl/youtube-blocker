import { describe, it, expect } from 'vitest';
import { formatDuration, todayKey, secondsUntilMidnight } from '@/lib/time';

describe('formatDuration', () => {
  it('formats sub-minute durations in seconds', () => {
    expect(formatDuration(0)).toBe('0s');
    expect(formatDuration(45)).toBe('45s');
  });

  it('formats minutes with zero-padded seconds', () => {
    expect(formatDuration(90)).toBe('1m 30s');
    expect(formatDuration(605)).toBe('10m 05s');
  });

  it('formats hours with zero-padded minutes', () => {
    expect(formatDuration(3600)).toBe('1h 00m');
    expect(formatDuration(3725)).toBe('1h 02m');
  });

  it('clamps negatives to zero', () => {
    expect(formatDuration(-10)).toBe('0s');
  });
});

describe('todayKey', () => {
  it('returns an ISO PlainDate string', () => {
    expect(todayKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('secondsUntilMidnight', () => {
  it('is within a single day', () => {
    const s = secondsUntilMidnight();
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThanOrEqual(86_400);
  });
});
