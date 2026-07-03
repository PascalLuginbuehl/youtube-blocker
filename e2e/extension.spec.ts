import { test, expect, todayKey, mockYouTube } from './fixtures';

// `chrome` is the extension global available inside background.evaluate() callbacks,
// which run in the service-worker context (not typed by WXT's `browser` types).
declare const chrome: {
  storage: {
    local: {
      set(items: object): Promise<void>;
      get(keys: string | string[]): Promise<Record<string, unknown>>;
    };
  };
};

const VIDEO_ID = 'dQw4w9WgXcQ';
const WATCH_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`;
const GATE_TEXT = /why are you watching this/i;
const BUDGET_TEXT = /daily budget is used/i;

test('gates an unapproved video: shows the intent overlay and pauses playback', async ({
  context,
  background,
}) => {
  await mockYouTube(context);

  await background.evaluate(async (date) => {
    await chrome.storage.local.set({
      usage: { date, seconds: 0 },
      approvals: {},
    });
  }, todayKey());

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  await expect(page.getByText(GATE_TEXT)).toBeVisible({ timeout: 10_000 });

  await expect
    .poll(() => page.locator('#player').evaluate((el: HTMLVideoElement) => el.paused), {
      timeout: 5_000,
    })
    .toBe(true);
});

test('does NOT gate a previously approved video (finish what you started)', async ({
  context,
  background,
}) => {
  await mockYouTube(context);

  await background.evaluate(
    async ({ date, videoId }) => {
      await chrome.storage.local.set({
        usage: { date, seconds: 0 },
        approvals: {
          [videoId]: {
            videoId,
            approvedAt: '2999-01-01T00:00:00Z',
            approvedUntil: '2999-01-02T00:00:00Z',
            intent: 'already chose this',
            completed: false,
            lastPosition: 0,
            lastSeenAt: '2999-01-01T00:00:00Z',
          },
        },
      });
    },
    { date: todayKey(), videoId: VIDEO_ID },
  );

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  await page.waitForTimeout(2_000);
  await expect(page.getByText(GATE_TEXT)).toHaveCount(0);
  // Video is allowed to play.
  await expect
    .poll(() => page.locator('#player').evaluate((el: HTMLVideoElement) => el.paused), {
      timeout: 5_000,
    })
    .toBe(false);
});

test('watch page offers a Save to PurposeTube Queue button that saves the video', async ({
  context,
  background,
}) => {
  await mockYouTube(context);

  await background.evaluate(
    async ({ date, videoId }) => {
      await chrome.storage.local.set({
        usage: { date, seconds: 0 },
        queue: [],
        approvals: {
          [videoId]: {
            videoId,
            approvedAt: '2999-01-01T00:00:00Z',
            approvedUntil: '2999-01-02T00:00:00Z',
            intent: 'already chose this',
            completed: false,
            lastPosition: 0,
            lastSeenAt: '2999-01-01T00:00:00Z',
          },
        },
      });
    },
    { date: todayKey(), videoId: VIDEO_ID },
  );

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  const saveButton = page.getByRole('button', { name: /save to purposetube queue/i });
  await expect(saveButton).toBeVisible({ timeout: 10_000 });
  await saveButton.click();

  await expect(page.getByText(/saved to your queue/i)).toBeVisible();
  await expect
    .poll(async () => {
      const { queue } = await background.evaluate(() => chrome.storage.local.get('queue'));
      return (queue as { videoId: string }[] | undefined)?.map((e) => e.videoId) ?? [];
    })
    .toEqual([VIDEO_ID]);

  // Saving again is a friendly no-op, not a duplicate entry.
  await saveButton.click();
  await expect(page.getByText(/already in your queue/i)).toBeVisible();
});

test('blocks approval of a new video once the daily budget is spent', async ({
  context,
  background,
}) => {
  await mockYouTube(context);

  await background.evaluate(async (date) => {
    await chrome.storage.local.set({
      usage: { date, seconds: 99_999 },
      approvals: {},
    });
  }, todayKey());

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  // The overlay shows the budget-used message...
  await expect(page.getByText(BUDGET_TEXT)).toBeVisible({ timeout: 10_000 });
  // ...and "Start video" stays disabled (no intent field, budget exhausted).
  await expect(page.getByRole('button', { name: /budget used/i })).toBeDisabled();
});
