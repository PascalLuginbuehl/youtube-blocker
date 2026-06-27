import { describe, it, expect, beforeEach } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import {
  settingsItem,
  usageItem,
  getTodayUsage,
  addUsageSeconds,
  DEFAULT_SETTINGS,
} from '@/lib/storage';
import { todayKey } from '@/lib/time';

describe('storage', () => {
  beforeEach(() => {
    // Reset in-memory browser.storage between tests.
    fakeBrowser.reset();
  });

  it('falls back to default settings', async () => {
    expect(await settingsItem.getValue()).toEqual(DEFAULT_SETTINGS);
  });

  it('accumulates watched seconds', async () => {
    expect(await addUsageSeconds(10)).toBe(10);
    expect(await addUsageSeconds(5)).toBe(15);
    expect((await usageItem.getValue()).seconds).toBe(15);
  });

  it('ignores negative deltas', async () => {
    await addUsageSeconds(20);
    expect(await addUsageSeconds(-100)).toBe(20);
  });

  it('resets the counter when the local day rolls over', async () => {
    // Simulate yesterday's leftover usage.
    await usageItem.setValue({ date: '2000-01-01', seconds: 999 });

    const usage = await getTodayUsage();
    expect(usage.date).toBe(todayKey());
    expect(usage.seconds).toBe(0);
  });

  it('persists settings changes', async () => {
    await settingsItem.setValue({ dailyLimitMinutes: 60, hardBlock: false });
    const s = await settingsItem.getValue();
    expect(s.dailyLimitMinutes).toBe(60);
    expect(s.hardBlock).toBe(false);
  });
});
