/**
 * Pure YouTube URL helpers — no DOM access so they're unit-testable headless.
 * The content script feeds these `location.href` on load and SPA navigation.
 */

/** True for a standard watch page (`/watch?v=…`) — where the new-video gate applies. */
export function isWatchPage(url: string): boolean {
  try {
    const u = new URL(url);
    return /(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === '/watch' && u.searchParams.has('v');
  } catch {
    return false;
  }
}

/**
 * Extract the 11-char video id from any YouTube URL shape we care about:
 * `/watch?v=ID`, `youtu.be/ID`, `/shorts/ID`, `/embed/ID`, `/live/ID`.
 * Returns null when there's no video (home, search, channel pages).
 */
export function parseVideoId(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }

  const host = u.hostname;
  if (host === 'youtu.be') {
    return normalizeId(u.pathname.slice(1));
  }
  if (!/(^|\.)youtube\.com$/.test(host)) return null;

  if (u.pathname === '/watch') return normalizeId(u.searchParams.get('v'));

  const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/);
  if (m) return normalizeId(m[1]);

  return null;
}

/** Best-effort metadata scraped for a watch page (thumbnail is always derivable from the id). */
export interface VideoMeta {
  videoId: string;
  title: string;
  channelName: string;
  thumbnailUrl?: string;
  durationText?: string;
  url: string;
}

/** Canonical thumbnail URL — derivable from the id alone, so always available. */
export function thumbnailFor(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/** Queue-open marker: the popup's Watch button appends `#pt=q` so the gate uses the 3s cooldown. */
export const QUEUE_OPEN_HASH = 'pt=q';

/** True when a URL carries the queue-open marker. Consumed once by the content script. */
export function isQueueOpen(url: string): boolean {
  try {
    return new URL(url).hash.replace(/^#/, '') === QUEUE_OPEN_HASH;
  } catch {
    return false;
  }
}

function normalizeId(id: string | null): string | null {
  if (!id) return null;
  return /^[\w-]{11}$/.test(id) ? id : null;
}
