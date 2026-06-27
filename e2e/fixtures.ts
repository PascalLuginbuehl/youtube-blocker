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
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      // Extensions require a headed browser. Set PWDEBUG/HEADED=0 envs upstream
      // if you ever need to flip this.
      headless: false,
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

/** Local calendar-day key matching lib/time.ts `todayKey()`. */
export function todayKey(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Serve a deterministic stand-in for a YouTube watch page (the content script
 * still injects because the URL is youtube.com). The <video> is driven by a
 * canvas captureStream so it genuinely plays without any media file.
 */
const FAKE_YOUTUBE_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>Fake YouTube</title></head>
<body style="margin:0;background:#111">
  <video id="player" muted playsinline style="width:100vw;height:60vh;background:#000"></video>
  <script>
    const v = document.getElementById('player');
    const c = document.createElement('canvas'); c.width = 320; c.height = 180;
    const ctx = c.getContext('2d'); let i = 0;
    setInterval(() => { ctx.fillStyle = 'hsl(' + ((i++ * 7) % 360) + ',70%,50%)'; ctx.fillRect(0, 0, 320, 180); }, 100);
    v.srcObject = c.captureStream(30);
    v.play().catch(() => {});
  </script>
</body></html>`;

export async function mockYouTube(context: BrowserContext) {
  await context.route(/https?:\/\/(www\.)?youtube\.com\/.*/, (route) =>
    route.fulfill({ contentType: 'text/html', body: FAKE_YOUTUBE_HTML }),
  );
}
