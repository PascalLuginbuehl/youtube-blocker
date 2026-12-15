import ReactDOM from 'react-dom/client';
import { useEffect, useState } from 'react';
import { IntentOverlay } from '@/components/IntentOverlay';
import { EndPanel } from '@/components/EndPanel';
import { SaveToQueueButton } from '@/components/SaveToQueueButton';
import { ShortsBlockedOverlay } from '@/components/ShortsBlockedOverlay';
import { SubscriptionsLink } from '@/components/SubscriptionsLink';
import { PlaybackSpeedPicker } from '@/components/PlaybackSpeedPicker';
import { playbackRateItem, type AddToQueueResult } from '@/lib/storage';
import { requestStorage } from '@/lib/storageRequests';
import { parseVideoId, isWatchPage, isQueueOpen, thumbnailFor, type VideoMeta } from '@/lib/youtube';
import { nowInstant } from '@/lib/time';
import { installDistractionStyles, isHomePage, isShortsPage } from '@/lib/distractions';
import { sendRuntimeMessage } from '@/lib/messages';
import '@/assets/tailwind.css';

const FLUSH_EVERY_SECONDS = 5;
const STANDARD_COOLDOWN = 15;
const QUEUE_COOLDOWN = 3;
const QUEUE_FULL_NOTICE = 'Queue is full (30). Remove something in the popup first.';
const KEYBOARD_EVENTS = ['keydown', 'keyup', 'keypress'] as const;

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

function isBrowserShortcut(e: KeyboardEvent): boolean {
  return e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab' || /^F\d+$/.test(e.key);
}

type WatchUi = {
  kind: 'watch';
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
  onSave: () => Promise<AddToQueueResult>;
};

type GateUi = {
  kind: 'gate';
  meta: VideoMeta;
  remainingSeconds: number;
  cooldownSeconds: number;
  budgetExhausted: boolean;
  notice?: string;
  onStart: (intent: string) => void;
  onSaveToQueue: () => void;
};

/** What the shadow-root React app is currently showing. */
type UiState =
  | { kind: 'none' }
  | { kind: 'home' }
  | WatchUi
  | GateUi
  | { kind: 'shorts'; onGoBack: () => void; onOpenQueue: () => void; onLeave: () => void }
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

  if (s.kind === 'home') {
    return <SubscriptionsLink />;
  }
  if (s.kind === 'watch') {
    return (
      <div className="fixed right-4 bottom-4 z-[2147483647] flex flex-col items-end gap-2">
        <PlaybackSpeedPicker rate={s.playbackRate} onChange={s.onPlaybackRateChange} />
        <SaveToQueueButton onSave={s.onSave} />
      </div>
    );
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
  if (s.kind === 'shorts') {
    return <ShortsBlockedOverlay onGoBack={s.onGoBack} onOpenQueue={s.onOpenQueue} onLeave={s.onLeave} />;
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
    installDistractionStyles();

    const getPlayer = () => document.querySelector('#movie_player');
    const getVideo = () => getPlayer()?.querySelector('video') ?? null;

    /** True while a YouTube ad is on the player. */
    const inAd = () => {
      const p = getPlayer();
      return !!p && (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting'));
    };

    const pauseAllVideos = () => document.querySelectorAll('video').forEach((v) => v.pause());

    /** A blocking overlay (gate or Shorts block) is up — we keep every video paused behind it. */
    let gateActive = false;
    /** Approved video currently playing, so seek/refresh/duplicate navigations don't re-gate it. */
    let resolvedFor: string | null = null;
    /** Video the gate is currently shown for. */
    let gatedFor: string | null = null;
    /** Have we already shown the end panel for the current play-through? */
    let endShownFor: string | null = null;
    /** Off the watch page, while YouTube's miniplayer may still hold the gated or approved video. */
    let awayFromWatchPage = false;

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

    const isBlockingOverlayVisible = () => uiState.kind === 'gate' || uiState.kind === 'shorts';

    // Shadow DOM retargets key events to the host element, so YouTube mistakes them for page shortcuts.
    for (const type of KEYBOARD_EVENTS) {
      ctx.addEventListener(ui.shadow, type, (e) => {
        if (isBlockingOverlayVisible() || isEditableTarget(e.target)) {
          e.stopPropagation();
        }
      });
      ctx.addEventListener(
        window,
        type,
        (e) => {
          if (!isBlockingOverlayVisible()) return;
          if (e.composedPath().includes(ui.shadowHost)) return;
          if (isBrowserShortcut(e)) return;
          e.stopPropagation();
          e.preventDefault();
        },
        { capture: true },
      );
    }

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

    const sameMeta = (a: VideoMeta, b: VideoMeta) =>
      a.title === b.title && a.channelName === b.channelName && a.durationText === b.durationText;

    // ── Navigation away helpers ────────────────────────────────────────────────
    const goBackOrHome = () => {
      if (history.length > 1) history.back();
      else location.assign('https://www.youtube.com');
    };
    const openQueue = () => void sendRuntimeMessage({ type: 'open-queue' });
    const leaveYouTube = () => void sendRuntimeMessage({ type: 'leave-youtube' });

    function disableAutoplay() {
      const toggle = document.querySelector<HTMLElement>(
        '.ytp-autonav-toggle-button[aria-checked="true"]',
      );
      toggle?.click();
    }

    let preferredRate = await playbackRateItem.getValue();
    playbackRateItem.watch((rate) => (preferredRate = rate));

    function applyPreferredRate() {
      const v = getVideo();
      if (v) v.playbackRate = preferredRate;
    }

    /** Resolved watch page: show the floating speed picker and Save-to-Queue button. */
    function showWatchUi(videoId: string) {
      applyPreferredRate();
      // Meta is scraped at click time so the title/duration are fully loaded.
      setUi({
        kind: 'watch',
        playbackRate: getVideo()?.playbackRate ?? preferredRate,
        onPlaybackRateChange: (rate) => {
          preferredRate = rate;
          void playbackRateItem.setValue(rate);
          applyPreferredRate();
        },
        onSave: () => requestStorage('addToQueue', { ...scrapeMeta(videoId), savedAt: nowInstant() }),
      });
    }

    // ── Approved path: video finished ──────────────────────────────────────────
    function onEnded() {
      const videoId = resolvedFor;
      if (!videoId || endShownFor === videoId) return;
      if (!awayFromWatchPage && parseVideoId(location.href) !== videoId) return;
      endShownFor = videoId;
      void requestStorage('markCompleted', videoId);
      disableAutoplay();
      if (awayFromWatchPage) return;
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
        onBackToQueue: openQueue,
        onLeave: leaveYouTube,
        onDismiss: () => showWatchUi(videoId),
      });
    }

    // ── The gate decision ───────────────────────────────────────────────────────
    function patchGate(videoId: string, patch: Partial<Omit<GateUi, 'kind'>>) {
      if (uiState.kind === 'gate' && uiState.meta.videoId === videoId) setUi({ ...uiState, ...patch });
    }

    /** YouTube hydrates title/channel/duration after navigation, so the gate re-reads them. */
    function refreshGateMeta(videoId: string) {
      if (uiState.kind !== 'gate') return;
      const meta = scrapeMeta(videoId);
      if (!sameMeta(meta, uiState.meta)) patchGate(videoId, { meta });
    }

    async function showGate(videoId: string, fromQueue: boolean) {
      resolvedFor = null;
      endShownFor = null;
      gatedFor = videoId;
      gateActive = true;
      pauseAllVideos();
      const remainingSeconds = await requestStorage('getRemainingSeconds');
      // The user may have navigated away while we awaited — don't gate the wrong page.
      if (parseVideoId(location.href) !== videoId) return;

      setUi({
        kind: 'gate',
        meta: scrapeMeta(videoId),
        remainingSeconds,
        cooldownSeconds: fromQueue ? QUEUE_COOLDOWN : STANDARD_COOLDOWN,
        budgetExhausted: remainingSeconds <= 0,
        onStart: async (intent) => {
          await requestStorage('approveVideo', videoId, intent);
          gateActive = false;
          gatedFor = null;
          resolvedFor = videoId;
          showWatchUi(videoId);
          void getVideo()?.play();
        },
        onSaveToQueue: async () => {
          const result = await requestStorage('addToQueue', { ...scrapeMeta(videoId), savedAt: nowInstant() });
          if (result === 'full') {
            patchGate(videoId, { notice: QUEUE_FULL_NOTICE });
            return;
          }
          gateActive = false;
          gatedFor = null;
          setUi({ kind: 'none' });
          goBackOrHome();
        },
      });
    }

    function showShortsBlock() {
      resolvedFor = null;
      gatedFor = null;
      endShownFor = null;
      gateActive = true;
      pauseAllVideos();
      setUi({ kind: 'shorts', onGoBack: goBackOrHome, onOpenQueue: openQueue, onLeave: leaveYouTube });
    }

    /** The gated or approved video stays bound to the player, since the miniplayer can keep playing it. */
    function showNonWatchPage(href: string) {
      awayFromWatchPage = true;
      if (gatedFor === null) gateActive = false;
      const idleUi = isHomePage(href) ? 'home' : 'none';
      if (uiState.kind !== idleUi) setUi({ kind: idleUi });
    }

    // ── Route on load + every SPA navigation ────────────────────────────────────
    async function route() {
      const href = location.href;
      if (isShortsPage(href)) {
        showShortsBlock();
        return;
      }

      const videoId = isWatchPage(href) ? parseVideoId(href) : null;
      if (!videoId) {
        showNonWatchPage(href);
        return;
      }

      const backFromMiniplayer = awayFromWatchPage;
      awayFromWatchPage = false;
      if (resolvedFor === videoId) {
        if (backFromMiniplayer) showWatchUi(videoId);
        return;
      }
      if (gatedFor === videoId && gateActive) {
        if (backFromMiniplayer) await showGate(videoId, false);
        else refreshGateMeta(videoId);
        return;
      }

      const approval = await requestStorage('getApproval', videoId);
      // The user may have navigated again while we awaited — a newer route() owns the UI.
      if (parseVideoId(location.href) !== videoId) return;
      if (approval) {
        // Previously approved within 24h: get out of the way (just the save button).
        const pausedByUs = gateActive;
        resolvedFor = videoId;
        gatedFor = null;
        gateActive = false;
        endShownFor = null;
        showWatchUi(videoId);
        if (pausedByUs) void getVideo()?.play();
        return;
      }

      const fromQueue = isQueueOpen(href);
      if (fromQueue) {
        // Consume the marker so a later refresh doesn't keep the 3s shortcut.
        history.replaceState(history.state, '', href.replace(/#.*$/, ''));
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
      if (e.target === getVideo() && !inAd()) onEnded();
    }, true);

    // While the gate is up, kill playback instantly (keyboard shortcuts like
    // space/k reach the player behind the overlay; the 1s loop is too slow).
    document.addEventListener('play', () => {
      if (gateActive) pauseAllVideos();
    }, true);

    // A newly loaded source starts at the element's default rate, so re-apply the stored one.
    document.addEventListener('loadedmetadata', (e) => {
      if (e.target === getVideo() && resolvedFor !== null) applyPreferredRate();
    }, true);

    // Mirrors speed changes from YouTube's own menu and shortcuts into the picker.
    document.addEventListener('ratechange', (e) => {
      if (e.target instanceof HTMLVideoElement && uiState.kind === 'watch') {
        setUi({ ...uiState, playbackRate: e.target.playbackRate });
      }
    }, true);

    // ── Budget tracking loop ─────────────────────────────────────────────────────
    let pending = 0;
    const flushPending = () => {
      if (pending === 0) return;
      const delta = pending;
      pending = 0; // Zero before the async write so a concurrent flush can't double-count.
      void requestStorage('addUsageSeconds', delta);
    };

    ctx.setInterval(() => {
      if (gateActive) {
        pauseAllVideos();
        if (gatedFor) refreshGateMeta(gatedFor);
        return;
      }
      if (resolvedFor === null) return;
      const v = getVideo();
      const watching = !!v && !v.paused && !v.ended && document.visibilityState === 'visible' && !inAd();
      if (!watching) return;

      pending += 1;
      if (pending >= FLUSH_EVERY_SECONDS) {
        // Piggyback the approval's position update on the flush cadence.
        void requestStorage('touchApproval', resolvedFor, Math.round(v.currentTime));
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
