import { test as base, chromium, type BrowserContext, type Worker } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTENSION_PATH = path.resolve(__dirname, '../.output/chrome-mv3');

/**
 * Loads the built MV3 extension into a persistent Chromium context and exposes
 * the background service worker (for seeding `chrome.storage.local`).
 */
export const test = base.extend<{
  context: BrowserContext;
  background: Worker;
  extensionId: string;
}>({
  context: async ({ headless }, use) => {
    const context = await chromium.launchPersistentContext('', {
      // The headless shell can't load extensions; the full Chromium build in new headless mode can.
      channel: 'chromium',
      headless,
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
        '--no-first-run',
      ],
    });
    await use(context);
    await context.close();
  },

  background: async ({ context }, use) => {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker');
    await use(sw);
  },

  extensionId: async ({ background }, use) => {
    const id = new URL(background.url()).host;
    await use(id);
  },
});

export const expect = test.expect;

export { todayKey } from '../lib/time';

export const FAKE_TITLE = 'How Rivers Shape Valleys';
export const FAKE_CHANNEL = 'Field Geology';
export const FAKE_DURATION = '12:04';

/**
 * Serve a deterministic stand-in for a YouTube page (the content script still
 * injects because the URL is youtube.com). It carries the watch metadata the
 * content script scrapes plus the distraction elements it hides. The <video> is
 * driven by a canvas captureStream so it genuinely plays without any media file.
 */
const FAKE_YOUTUBE_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>${FAKE_TITLE} - YouTube</title><style>html{font-size:10px}</style></head>
<body style="margin:0;background:#111;color:#eee">
  <ytd-browse page-subtype="home">
    <ytd-rich-grid-renderer>Recommended for you</ytd-rich-grid-renderer>
  </ytd-browse>
  <ytd-watch-flexy>
    <div id="primary">
      <div id="movie_player" class="html5-video-player">
        <video id="player" muted playsinline style="width:100vw;height:60vh;background:#000"></video>
        <span class="ytp-time-duration">${FAKE_DURATION}</span>
      </div>
      <h1 class="ytd-watch-metadata"><yt-formatted-string>${FAKE_TITLE}</yt-formatted-string></h1>
      <div id="owner"><ytd-channel-name id="channel-name"><a href="/@fieldgeology">${FAKE_CHANNEL}</a></ytd-channel-name></div>
      <ytd-reel-shelf-renderer>Shorts shelf</ytd-reel-shelf-renderer>
    </div>
    <div id="secondary">
      <ytd-playlist-panel-renderer>Playlist panel</ytd-playlist-panel-renderer>
      <div id="related">Up next recommendations</div>
    </div>
  </ytd-watch-flexy>
  <script>
    const v = document.getElementById('player');
    const c = document.createElement('canvas'); c.width = 320; c.height = 180;
    const ctx = c.getContext('2d'); let i = 0;
    setInterval(() => { ctx.fillStyle = 'hsl(' + ((i++ * 7) % 360) + ',70%,50%)'; ctx.fillRect(0, 0, 320, 180); }, 100);
    v.srcObject = c.captureStream(30);
    v.play().catch(() => {});
    window.__ytShortcuts = [];
    const onYtKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      window.__ytShortcuts.push(e.type + ':' + e.key);
      if (e.type === 'keydown' && (e.key === 'k' || e.key === ' ')) v.play().catch(() => {});
    };
    document.addEventListener('keydown', onYtKey);
    document.addEventListener('keyup', onYtKey);
    document.addEventListener('keypress', onYtKey);
  </script>
</body></html>`;

export async function mockYouTube(context: BrowserContext) {
  await context.route(/https?:\/\/(www\.)?youtube\.com\/.*/, (route) =>
    route.fulfill({ contentType: 'text/html', body: FAKE_YOUTUBE_HTML }),
  );
}
