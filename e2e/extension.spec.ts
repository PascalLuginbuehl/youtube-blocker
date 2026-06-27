import { test, expect, todayKey, mockYouTube } from './fixtures';

const OVERLAY_TEXT = /out of YouTube time/i;
const WATCH_URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

test('hard-blocks YouTube immediately when already over the daily budget', async ({
  context,
  background,
}) => {
  await mockYouTube(context);

  // Seed today's usage well past a normal 30-minute budget.
  await background.evaluate(async (date) => {
    await chrome.storage.local.set({
      usage: { date, seconds: 99_999 },
      settings: { dailyLimitMinutes: 30, hardBlock: true },
    });
  }, todayKey());

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  // The shadow-root overlay should appear (Playwright pierces open shadow DOM).
  await expect(page.getByText(OVERLAY_TEXT)).toBeVisible({ timeout: 10_000 });

  // ...and the blocker should have paused the video.
  await expect
    .poll(() => page.locator('#player').evaluate((el: HTMLVideoElement) => el.paused), {
      timeout: 5_000,
    })
    .toBe(true);
});

test('does NOT block while still under budget', async ({ context, background }) => {
  await mockYouTube(context);

  await background.evaluate(async (date) => {
    await chrome.storage.local.set({
      usage: { date, seconds: 0 },
      settings: { dailyLimitMinutes: 30, hardBlock: true },
    });
  }, todayKey());

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  // Give the content script time to evaluate; overlay must stay absent.
  await page.waitForTimeout(2_000);
  await expect(page.getByText(OVERLAY_TEXT)).toHaveCount(0);
});

test('counts active watch time and blocks once a tiny budget is spent', async ({
  context,
  background,
}) => {
  await mockYouTube(context);

  // ~3s budget (0.05 min). First 5s flush pushes usage past it.
  await background.evaluate(async (date) => {
    await chrome.storage.local.set({
      usage: { date, seconds: 0 },
      settings: { dailyLimitMinutes: 0.05, hardBlock: true },
    });
  }, todayKey());

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  // Ensure the video is actually playing so time accrues.
  await page.waitForFunction(
    () => {
      const v = document.querySelector('video');
      return !!v && !v.paused;
    },
    { timeout: 5_000 },
  );

  // Tracking flushes every 5s; the overlay should appear within ~2 flushes.
  await expect(page.getByText(OVERLAY_TEXT)).toBeVisible({ timeout: 20_000 });
});
