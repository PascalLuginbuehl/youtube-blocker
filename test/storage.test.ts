import { describe, it, expect, beforeEach } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import {
  usageItem,
  queueItem,
  approvalsItem,
  getTodayUsage,
  addUsageSeconds,
  getRemainingSeconds,
  addToQueue,
  removeFromQueue,
  clearQueue,
  approveVideo,
  touchApproval,
  markCompleted,
  isApproved,
  getApproval,
  MAX_QUEUE_SIZE,
  DAILY_LIMIT_MINUTES,
  type QueueEntry,
} from '@/lib/storage';
import { todayKey } from '@/lib/time';

describe('storage', () => {
  beforeEach(() => {
    // Reset in-memory browser.storage between tests.
    fakeBrowser.reset();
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

  it('computes remaining budget seconds, clamped at zero', async () => {
    await addUsageSeconds(10 * 60);
    expect(await getRemainingSeconds()).toBe((DAILY_LIMIT_MINUTES - 10) * 60);
    await addUsageSeconds(24 * 60 * 60);
    expect(await getRemainingSeconds()).toBe(0);
  });
});

describe('queue', () => {
  beforeEach(() => fakeBrowser.reset());

  const entry = (videoId: string): QueueEntry => ({
    videoId,
    title: `Video ${videoId}`,
    channelName: 'Chan',
    url: `https://www.youtube.com/watch?v=${videoId}`,
    savedAt: '2026-06-30T00:00:00Z',
  });

  it('adds, dedupes, and removes', async () => {
    expect(await addToQueue(entry('aaaaaaaaaaa'))).toBe('added');
    expect(await addToQueue(entry('aaaaaaaaaaa'))).toBe('duplicate');
    expect((await queueItem.getValue()).length).toBe(1);

    await addToQueue(entry('bbbbbbbbbbb'));
    await removeFromQueue('aaaaaaaaaaa');
    const q = await queueItem.getValue();
    expect(q.map((e) => e.videoId)).toEqual(['bbbbbbbbbbb']);
  });

  it('rejects once the queue is full', async () => {
    for (let i = 0; i < MAX_QUEUE_SIZE; i++) {
      expect(await addToQueue(entry(`v${String(i).padStart(10, '0')}`))).toBe('added');
    }
    expect(await addToQueue(entry('overflow0001'))).toBe('full');
    expect((await queueItem.getValue()).length).toBe(MAX_QUEUE_SIZE);
  });

  it('clears', async () => {
    await addToQueue(entry('aaaaaaaaaaa'));
    await clearQueue();
    expect(await queueItem.getValue()).toEqual([]);
  });
});

describe('approvals', () => {
  beforeEach(() => fakeBrowser.reset());

  it('approves a video for 24h and reports it approved', async () => {
    const a = await approveVideo('aaaaaaaaaaa', 'learning rust');
    expect(a.completed).toBe(false);
    expect(a.intent).toBe('learning rust');
    expect(await isApproved('aaaaaaaaaaa')).toBe(true);
    expect(await isApproved('bbbbbbbbbbb')).toBe(false);
  });

  it('treats expired approvals as not approved and prunes them', async () => {
    await approvalsItem.setValue({
      old: {
        videoId: 'old',
        approvedAt: '2000-01-01T00:00:00Z',
        approvedUntil: '2000-01-02T00:00:00Z',
        intent: 'stale',
        completed: false,
        lastPosition: 0,
        lastSeenAt: '2000-01-01T00:00:00Z',
      },
    });
    expect(await isApproved('old')).toBe(false);
    expect(await approvalsItem.getValue()).toEqual({});
  });

  it('touches position and marks completed', async () => {
    await approveVideo('aaaaaaaaaaa', 'why');
    await touchApproval('aaaaaaaaaaa', 42);
    await markCompleted('aaaaaaaaaaa');
    const a = await getApproval('aaaaaaaaaaa');
    expect(a?.lastPosition).toBe(42);
    expect(a?.completed).toBe(true);
  });

  it('keeps every write when updates to the same item overlap', async () => {
    await Promise.all([addUsageSeconds(5), addUsageSeconds(5), addUsageSeconds(5)]);
    expect((await usageItem.getValue()).seconds).toBe(15);

    await Promise.all([approveVideo('aaaaaaaaaaa', 'one'), approveVideo('bbbbbbbbbbb', 'two')]);
    expect(Object.keys(await approvalsItem.getValue()).sort()).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']);
  });
});
