import ReactDOM from 'react-dom/client';
import { BlockOverlay } from '@/components/BlockOverlay';
import { settingsItem, addUsageSeconds, getTodayUsage } from '@/lib/storage';
import '@/assets/tailwind.css';

const FLUSH_EVERY_SECONDS = 5;

export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  cssInjectionMode: 'ui',
  async main(ctx) {
    let blocked = false;
    let pending = 0;

    const first = await settingsItem.getValue();
    let limitSeconds = first.dailyLimitMinutes * 60;
    let hardBlock = first.hardBlock;

    const ui = await createShadowRootUi<ReactDOM.Root>(ctx, {
      name: 'yt-blocker-overlay',
      position: 'overlay',
      anchor: 'body',
      onMount(container) {
        const root = ReactDOM.createRoot(container);
        root.render(<BlockOverlay />);
        return root;
      },
      onRemove(root) {
        root?.unmount();
      },
    });

    const getVideo = () => document.querySelector<HTMLVideoElement>('video');

    const isActivelyWatching = () => {
      const v = getVideo();
      return !!v && !v.paused && !v.ended && document.visibilityState === 'visible';
    };

    function block() {
      if (blocked) return;
      blocked = true;
      getVideo()?.pause();
      ui.mount();
    }

    function unblock() {
      if (!blocked) return;
      blocked = false;
      ui.remove();
    }

    async function evaluate() {
      const usage = await getTodayUsage();
      if (hardBlock && usage.seconds >= limitSeconds) block();
      else unblock();
    }

    settingsItem.watch((s) => {
      limitSeconds = s.dailyLimitMinutes * 60;
      hardBlock = s.hardBlock;
      void evaluate();
    });

    ctx.setInterval(async () => {
      if (blocked) {
        // Keep the video paused if the user tries to resume from behind the overlay.
        getVideo()?.pause();
        return;
      }
      if (isActivelyWatching()) {
        pending += 1;
        if (pending >= FLUSH_EVERY_SECONDS) {
          await addUsageSeconds(pending);
          pending = 0;
          await evaluate();
        }
      }
    }, 1000);

    await evaluate();
  },
});
