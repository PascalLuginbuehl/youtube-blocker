import { storage } from '#imports';
import { todayKey, nowInstant, plusHours } from '@/lib/time';

export interface Usage {
  /** PlainDate ISO key this counter belongs to. */
  date: string;
  /** Seconds of *active* watching accumulated today. */
  seconds: number;
}

/** One saved video in the private PurposeTube queue. */
export interface QueueEntry {
  videoId: string;
  title: string;
  channelName: string;
  thumbnailUrl?: string;
  durationText?: string;
  url: string;
  /** ISO instant when it was saved. */
  savedAt: string;
}

/** A video the user deliberately approved. Valid for 24h from {@link Approval.approvedAt}. */
export interface Approval {
  videoId: string;
  approvedAt: string;
  approvedUntil: string;
  intent: string;
  completed: boolean;
  /** Last known playback position in seconds (for resume awareness). */
  lastPosition: number;
  lastSeenAt: string;
}

/** Daily playback budget in minutes. Caps *new* approvals, never the current video. */
export const DAILY_LIMIT_MINUTES = 30;

/** Hard cap on queue size — full queue rejects new saves until the user removes something. */
export const MAX_QUEUE_SIZE = 30;

/** Hours an approval stays valid. */
export const APPROVAL_TTL_HOURS = 24;

export const usageItem = storage.defineItem<Usage>('local:usage', {
  fallback: { date: todayKey(), seconds: 0 },
  version: 1,
});

export const queueItem = storage.defineItem<QueueEntry[]>('local:queue', {
  fallback: [],
  version: 1,
});

export const approvalsItem = storage.defineItem<Record<string, Approval>>('local:approvals', {
  fallback: {},
  version: 1,
});

/** Speed last picked in the watch-page speed picker; applied to every approved video. */
export const playbackRateItem = storage.defineItem<number>('local:playbackRate', {
  fallback: 1,
  version: 1,
});

let pendingWrites: Promise<unknown> = Promise.resolve();

/** Runs read-modify-write tasks one at a time, so no task overwrites another's result. */
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = pendingWrites.then(task);
  pendingWrites = result.catch(() => undefined);
  return result;
}

/** Read today's usage, resetting the counter if we've rolled into a new day. */
export function getTodayUsage(): Promise<Usage> {
  return serialized(rollOverUsage);
}

async function rollOverUsage(): Promise<Usage> {
  const today = todayKey();
  const current = await usageItem.getValue();
  if (current.date !== today) {
    const fresh = { date: today, seconds: 0 };
    await usageItem.setValue(fresh);
    return fresh;
  }
  return current;
}

/** Add watched seconds to today's counter (handles day rollover). Returns the new total. */
export function addUsageSeconds(delta: number): Promise<number> {
  return serialized(async () => {
    const today = await rollOverUsage();
    const next = { date: today.date, seconds: today.seconds + Math.max(0, delta) };
    await usageItem.setValue(next);
    return next.seconds;
  });
}

/** Seconds of budget left today (clamped at 0). */
export async function getRemainingSeconds(): Promise<number> {
  const usage = await getTodayUsage();
  return Math.max(0, DAILY_LIMIT_MINUTES * 60 - usage.seconds);
}

// ── Queue ────────────────────────────────────────────────────────────────────

export type AddToQueueResult = 'added' | 'duplicate' | 'full';

/** Add a video to the queue. No-op success if already queued; rejects when full. */
export function addToQueue(entry: QueueEntry): Promise<AddToQueueResult> {
  return serialized(async () => {
    const queue = await queueItem.getValue();
    if (queue.some((e) => e.videoId === entry.videoId)) return 'duplicate';
    if (queue.length >= MAX_QUEUE_SIZE) return 'full';
    await queueItem.setValue([...queue, entry]);
    return 'added';
  });
}

export function removeFromQueue(videoId: string): Promise<void> {
  return serialized(async () => {
    const queue = await queueItem.getValue();
    await queueItem.setValue(queue.filter((e) => e.videoId !== videoId));
  });
}

export function clearQueue(): Promise<void> {
  return serialized(() => queueItem.setValue([]));
}

// ── Approvals ──────────────────────────────────────────────────────────────────

/** True when there's a non-expired approval for this video. Prunes expired records lazily. */
export async function isApproved(videoId: string): Promise<boolean> {
  return (await getApproval(videoId)) !== null;
}

/** Get a *valid* approval, or null if absent/expired. Prunes expired records lazily. */
export async function getApproval(videoId: string): Promise<Approval | null> {
  const all = await serialized(pruneExpired);
  return all[videoId] ?? null;
}

/** Approve a video for the next {@link APPROVAL_TTL_HOURS} hours. */
export function approveVideo(videoId: string, intent: string): Promise<Approval> {
  return serialized(async () => {
    const all = await approvalsItem.getValue();
    const approvedAt = nowInstant();
    const approval: Approval = {
      videoId,
      approvedAt,
      approvedUntil: plusHours(approvedAt, APPROVAL_TTL_HOURS),
      intent,
      completed: false,
      lastPosition: 0,
      lastSeenAt: approvedAt,
    };
    await approvalsItem.setValue({ ...all, [videoId]: approval });
    return approval;
  });
}

/** Update playback position / last-seen for an existing approval (no-op if absent). */
export function touchApproval(videoId: string, position: number): Promise<void> {
  return updateApproval(videoId, (existing) => ({ ...existing, lastPosition: position, lastSeenAt: nowInstant() }));
}

/** Mark an approved video as completed (no-op if absent). */
export function markCompleted(videoId: string): Promise<void> {
  return updateApproval(videoId, (existing) => ({ ...existing, completed: true }));
}

function updateApproval(videoId: string, change: (existing: Approval) => Approval): Promise<void> {
  return serialized(async () => {
    const all = await approvalsItem.getValue();
    const existing = all[videoId];
    if (!existing) return;
    await approvalsItem.setValue({ ...all, [videoId]: change(existing) });
  });
}

/** Drop expired approvals and persist if anything changed. Returns the live map. */
async function pruneExpired(): Promise<Record<string, Approval>> {
  const all = await approvalsItem.getValue();
  const now = nowInstant();
  const live: Record<string, Approval> = {};
  let changed = false;
  for (const [id, a] of Object.entries(all)) {
    if (a.approvedUntil > now) live[id] = a;
    else changed = true;
  }
  if (changed) await approvalsItem.setValue(live);
  return live;
}
