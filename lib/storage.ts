import { storage } from '#imports';
import { todayKey } from '@/lib/time';

export interface Settings {
  /** Daily watch budget in minutes. */
  dailyLimitMinutes: number;
  /** Hard block (overlay + pause) once the budget is exceeded. */
  hardBlock: boolean;
}

export interface Usage {
  /** PlainDate ISO key this counter belongs to. */
  date: string;
  /** Seconds of *active* watching accumulated today. */
  seconds: number;
}

export const DEFAULT_SETTINGS: Settings = {
  dailyLimitMinutes: 30,
  hardBlock: true,
};

export const settingsItem = storage.defineItem<Settings>('local:settings', {
  fallback: DEFAULT_SETTINGS,
  version: 1,
});

export const usageItem = storage.defineItem<Usage>('local:usage', {
  fallback: { date: todayKey(), seconds: 0 },
  version: 1,
});

/** Read today's usage, resetting the counter if we've rolled into a new day. */
export async function getTodayUsage(): Promise<Usage> {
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
export async function addUsageSeconds(delta: number): Promise<number> {
  const today = await getTodayUsage();
  const next = { date: today.date, seconds: today.seconds + Math.max(0, delta) };
  await usageItem.setValue(next);
  return next.seconds;
}
