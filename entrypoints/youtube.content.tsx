import ReactDOM from 'react-dom/client';
import { useEffect, useState } from 'react';
import { IntentOverlay } from '@/components/IntentOverlay';
import { EndPanel } from '@/components/EndPanel';
import { SaveToQueueButton } from '@/components/SaveToQueueButton';
import {
  addUsageSeconds,
  getRemainingSeconds,
  getApproval,
  approveVideo,
  touchApproval,
  markCompleted,
  addToQueue,
  type AddToQueueResult,
} from '@/lib/storage';
import { parseVideoId, isWatchPage, isQueueOpen, thumbnailFor, type VideoMeta } from '@/lib/youtube';
import { nowInstant } from '@/lib/time';
import '@/assets/tailwind.css';

const FLUSH_EVERY_SECONDS = 5;
const STANDARD_COOLDOWN = 15;
const QUEUE_COOLDOWN = 3;

/** What the shadow-root React app is currently showing. */
type UiState =
  | { kind: 'none' }
  | { kind: 'watch'; onSave: () => Promise<AddToQueueResult> }
  | {
      kind: 'gate';
      meta: VideoMeta;
      remainingSeconds: number;
      cooldownSeconds: number;
      budgetExhausted: boolean;
      notice?: string;
      onStart: (intent: string) => void;
      onSaveToQueue: () => void;
    }
  | { kind: 'end'; onReplay: () => void; onBackToQueue: () => void; onLeave: () => void; onDismiss: () => void };

// Bridge: the imperative orchestrator pushes UI state into the mounted React app.
let pushUi: ((s: UiState) => void) | null = null;
let uiState: UiState = { kind: 'none' };
function setUi(s: UiState) {
  uiState = s;
  pushUi?.(s);
}

function GateApp() {
  const [s, set] = useState<UiState>(uiState);
  useEffect(() => {
    pushUi = set;
    set(uiState); // Catch up on state pushed before this app committed.
    return () => {
      pushUi = null;
    };
  }, []);

  if (s.kind === 'watch') {
    return <SaveToQueueButton onSave={s.onSave} />;
  }
  if (s.kind === 'gate') {
    return (
      <IntentOverlay
        // Keyed so navigating between two gated videos resets the countdown + intent field.
        key={s.meta.videoId}
        meta={s.meta}
        remainingSeconds={s.remainingSeconds}
        cooldownSeconds={s.cooldownSeconds}
        budgetExhausted={s.budgetExhausted}
        notice={s.notice}
        onStart={s.onStart}
        onSaveToQueue={s.onSaveToQueue}
      />
    );
  }
  if (s.kind === 'end') {
    return (
      <EndPanel
        onReplay={s.onReplay}
        onBackToQueue={s.onBackToQueue}
        onLeave={s.onLeave}
        onDismiss={s.onDismiss}
      />
    );
  }
  return null;
}

export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  cssInjectionMode: 'ui',
  async main(ctx) {
    const getVideo = () => document.querySelector<HTMLVideoElement>('video');
    const getPlayer = () => document.querySelector('#movie_player, .html5-video-player');

    /** True while a YouTube ad is on the player. */
    const inAd = () => {
      const p = getPlayer();
      return !!p && (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting'));
    };

    /** The gate (modal) is up — we keep the video paused behind it. */
    let gateActive = false;
    /** Video id we've already resolved (gate shown or approved) so we don't re-gate on seek/refresh. */
    let resolvedFor: string | null = null;
    /** Have we already shown the end panel for the current play-through? */
    let endShownFor: string | null = null;

    // ── Shadow-root React app (mounted once; content swaps via setUi) ──────────
    const ui = await createShadowRootUi<ReactDOM.Root>(ctx, {
      name: 'purposetube-overlay',
      position: 'overlay',
      anchor: 'body',
      onMount(container) {
        const root = ReactDOM.createRoot(container);
        root.render(<GateApp />);
        return root;
      },
      onRemove(root) {
        root?.unmount();
      },
    });
    ui.mount();

    // ── Metadata scraping (best-effort; thumbnail is always derivable) ─────────
    function scrapeMeta(videoId: string): VideoMeta {
      const title =
        document.querySelector('h1.ytd-watch-metadata yt-formatted-string')?.textContent?.trim() ||
        document.querySelector('meta[name="title"]')?.getAttribute('content') ||
        document.title.replace(/ - YouTube$/, '').trim();
      const channelName =
        document.querySelector('#owner #channel-name a, ytd-channel-name a')?.textContent?.trim() || '';
      const durationText =
        document.querySelector('.ytp-time-duration')?.textContent?.trim() || undefined;
      return {
        videoId,
        title,
        channelName,
        durationText,
        thumbnailUrl: thumbnailFor(videoId),
        url: `https://www.youtube.com/watch?v=${videoId}`,
      };
    }

    // ── Navigation away helpers ────────────────────────────────────────────────
    const goBackOrHome = () => {
      if (history.length > 1) history.back();
      else location.assign('https://www.youtube.com');
    };
    const leaveYouTube = () => location.assign('about:blank');

    function disableAutoplay() {
      const toggle = document.querySelector<HTMLElement>(
        '.ytp-autonav-toggle-button[aria-checked="true"]',
      );
      toggle?.click();
    }

    /** Resolved watch page: show the floating Save-to-Queue button. */
    function showWatchUi(videoId: string) {
      // Meta is scraped at click time so the title/duration are fully loaded.
      setUi({
        kind: 'watch',
        onSave: () => addToQueue({ ...scrapeMeta(videoId), savedAt: nowInstant() }),
      });
    }

    // ── Approved path: video finished ──────────────────────────────────────────
    function onEnded() {
      const videoId = parseVideoId(location.href);
      if (!videoId || resolvedFor !== videoId) return;
      if (endShownFor === videoId) return;
      endShownFor = videoId;
      void markCompleted(videoId);
      disableAutoplay();
      setUi({
        kind: 'end',
        onReplay: () => {
          const v = getVideo();
          if (v) {
            v.currentTime = 0;
            void v.play();
          }
          endShownFor = null;
          showWatchUi(videoId);
        },
        onBackToQueue: goBackOrHome,
        onLeave: leaveYouTube,
        onDismiss: () => showWatchUi(videoId),
      });
    }

    // ── The gate decision ───────────────────────────────────────────────────────
    async function showGate(videoId: string, fromQueue: boolean) {
      gateActive = true;
      getVideo()?.pause();
      const remainingSeconds = await getRemainingSeconds();
      // The user may have navigated away while we awaited — don't gate the wrong page.
      if (parseVideoId(location.href) !== videoId) return;
      const meta = scrapeMeta(videoId);

      const buildGate = (notice?: string): UiState => ({
        kind: 'gate',
        meta,
        remainingSeconds,
        cooldownSeconds: fromQueue ? QUEUE_COOLDOWN : STANDARD_COOLDOWN,
        budgetExhausted: remainingSeconds <= 0,
        notice,
        onStart: async (intent) => {
          await approveVideo(videoId, intent);
          gateActive = false;
          resolvedFor = videoId;
          showWatchUi(videoId);
          void getVideo()?.play();
        },
        onSaveToQueue: async () => {
          const result = await addToQueue({ ...meta, savedAt: nowInstant() });
          if (result === 'full') {
            setUi(buildGate('Queue is full (30). Remove something in the popup first.'));
            return;
          }
          gateActive = false;
          goBackOrHome();
        },
      });

      setUi(buildGate());
    }

    // ── Route on load + every SPA navigation ────────────────────────────────────
    async function route() {
      const href = location.href;
      const videoId = isWatchPage(href) ? parseVideoId(href) : null;

      if (!videoId) {
        // Left the watch page entirely.
        gateActive = false;
        resolvedFor = null;
        endShownFor = null;
        if (uiState.kind !== 'none') setUi({ kind: 'none' });
        return;
      }

      // Same video we've already resolved → don't re-gate (seek/replay/refresh/return).
      if (resolvedFor === videoId) return;

      const approval = await getApproval(videoId);
      // The user may have navigated again while we awaited — a newer route() owns the UI.
      if (parseVideoId(location.href) !== videoId) return;
      if (approval) {
        // Previously approved within 24h: get out of the way (just the save button).
        resolvedFor = videoId;
        gateActive = false;
        endShownFor = null;
        showWatchUi(videoId);
        return;
      }

      const fromQueue = isQueueOpen(href);
      if (fromQueue) {
        // Consume the marker so a later refresh doesn't keep the 3s shortcut.
        history.replaceState(null, '', href.replace(/#.*$/, ''));
      }
      await showGate(videoId, fromQueue);
    }

    // SPA navigations: YouTube fires yt-navigate-finish; also poll href as a fallback.
    window.addEventListener('yt-navigate-finish', () => void route());
    let lastHref = location.href;
    ctx.setInterval(() => {
      if (location.href !== lastHref) {
        lastHref = location.href;
        void route();
      }
    }, 500);

    // Attach end-of-video handling once (the <video> element persists across navigations).
    document.addEventListener('ended', (e) => {
      if (e.target instanceof HTMLVideoElement) onEnded();
    }, true);

    // While the gate is up, kill playback instantly (keyboard shortcuts like
    // space/k reach the player behind the overlay; the 1s loop is too slow).
    document.addEventListener('play', (e) => {
      if (gateActive && e.target instanceof HTMLVideoElement) e.target.pause();
    }, true);

    // ── Budget tracking loop ─────────────────────────────────────────────────────
    let pending = 0;
    const flushPending = () => {
      if (pending === 0) return;
      const delta = pending;
      pending = 0; // Zero before the async write so a concurrent flush can't double-count.
      void addUsageSeconds(delta);
    };

    ctx.setInterval(() => {
      if (gateActive) {
        getVideo()?.pause();
        return;
      }
      const v = getVideo();
      const watching = !!v && !v.paused && !v.ended && document.visibilityState === 'visible' && !inAd();
      if (!watching) return;

      pending += 1;
      if (pending >= FLUSH_EVERY_SECONDS) {
        // Piggyback the approval's position update on the flush cadence.
        if (resolvedFor) void touchApproval(resolvedFor, Math.round(v.currentTime));
        flushPending();
      }
    }, 1000);

    // Don't lose the sub-flush remainder when the tab is hidden or closed.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushPending();
    });
    window.addEventListener('pagehide', flushPending);

    await route();
  },
});
