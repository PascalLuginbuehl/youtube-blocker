import { Temporal } from 'temporal-polyfill';

/**
 * Time helpers built on the Temporal API. We use the polyfill for TS types +
 * cross-browser safety; modern Firefox (139+) / Chrome (144+) have it natively.
 */

/** Local calendar-day key, e.g. "2026-06-27". The daily budget resets at local midnight. */
export function todayKey(): string {
  return Temporal.Now.plainDateISO().toString();
}

/** Format a number of seconds as a compact human string, e.g. "1h 04m" or "12m 30s". */
export function formatDuration(totalSeconds: number): string {
  const d = Temporal.Duration.from({ seconds: Math.max(0, Math.round(totalSeconds)) }).round({
    largestUnit: 'hour',
    smallestUnit: 'second',
  });
  if (d.hours > 0) return `${d.hours}h ${String(d.minutes).padStart(2, '0')}m`;
  if (d.minutes > 0) return `${d.minutes}m ${String(d.seconds).padStart(2, '0')}s`;
  return `${d.seconds}s`;
}

/** Current UTC instant as an ISO string. Instants are UTC (`…Z`), so they compare lexicographically. */
export function nowInstant(): string {
  return Temporal.Now.instant().toString();
}

/** An ISO instant `hours` after the given instant. Used for approval expiry. */
export function plusHours(instant: string, hours: number): string {
  return Temporal.Instant.from(instant).add({ hours }).toString();
}

/** Seconds remaining until local midnight — useful for "resets in …" messaging. */
export function secondsUntilMidnight(): number {
  const now = Temporal.Now.plainDateTimeISO();
  const midnight = now.toPlainDate().add({ days: 1 }).toPlainDateTime();
  return Math.round(now.until(midnight).total({ unit: 'seconds' }));
}
