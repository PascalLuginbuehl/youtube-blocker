import type { Page, Worker } from '@playwright/test';
import {
  test,
  expect,
  todayKey,
  mockYouTube,
  FAKE_TITLE,
  FAKE_CHANNEL,
  FAKE_DURATION,
} from './fixtures';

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
const OTHER_VIDEO_ID = 'jNQXAC9IVRw';
const WATCH_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`;
const GATE_TEXT = /why are you watching this/i;
const BUDGET_TEXT = /daily budget is used/i;
const SHORTS_TEXT = /shorts are turned off/i;

interface StoredApproval {
  videoId: string;
  completed: boolean;
}

interface StoredQueueEntry {
  videoId: string;
  title: string;
  channelName: string;
  durationText?: string;
}

function validApproval(videoId: string) {
  return {
    videoId,
    approvedAt: '2999-01-01T00:00:00Z',
    approvedUntil: '2999-01-02T00:00:00Z',
    intent: 'already chose this',
    completed: false,
    lastPosition: 0,
    lastSeenAt: '2999-01-01T00:00:00Z',
  };
}

function queueEntry(videoId: string) {
  return {
    videoId,
    title: `Saved ${videoId}`,
    channelName: 'Somebody',
    url: `https://www.youtube.com/watch?v=${videoId}`,
    savedAt: '2999-01-01T00:00:00Z',
  };
}

async function seedStorage(
  background: Worker,
  {
    usageSeconds = 0,
    approvedIds = [],
    queue = [],
    playbackRate = 1,
  }: { usageSeconds?: number; approvedIds?: string[]; queue?: object[]; playbackRate?: number } = {},
) {
  const approvals = Object.fromEntries(approvedIds.map((id) => [id, validApproval(id)]));
  await background.evaluate((items) => chrome.storage.local.set(items), {
    usage: { date: todayKey(), seconds: usageSeconds },
    approvals,
    queue,
    playbackRate,
  });
}

async function readStorage<T>(background: Worker, key: string): Promise<T | undefined> {
  const items = await background.evaluate((k) => chrome.storage.local.get(k), key);
  return items[key] as T | undefined;
}

const isPaused = (page: Page) => page.locator('#player').evaluate((el: HTMLVideoElement) => el.paused);

const startButton = (page: Page) => page.getByRole('button', { name: /^start video/i });

async function spaNavigate(page: Page, path: string) {
  await page.evaluate((p) => {
    history.pushState({}, '', p);
    window.dispatchEvent(new Event('yt-navigate-finish'));
  }, path);
}

const playbackRate = (page: Page) => page.locator('#player').evaluate((el: HTMLVideoElement) => el.playbackRate);

/** Chromium pins a MediaStream source at 1×, so speed tests swap in a looping, silent WAV file. */
async function useFileBackedVideo(page: Page) {
  await page.locator('#player').evaluate((video: HTMLVideoElement) => {
    const sampleRate = 8000;
    const dataBytes = sampleRate * 2;
    const wav = new DataView(new ArrayBuffer(44 + dataBytes));
    const ascii = (offset: number, text: string) =>
      [...text].forEach((char, i) => wav.setUint8(offset + i, char.charCodeAt(0)));
    ascii(0, 'RIFF');
    wav.setUint32(4, 36 + dataBytes, true);
    ascii(8, 'WAVEfmt ');
    wav.setUint32(16, 16, true);
    wav.setUint16(20, 1, true);
    wav.setUint16(22, 1, true);
    wav.setUint32(24, sampleRate, true);
    wav.setUint32(28, sampleRate * 2, true);
    wav.setUint16(32, 2, true);
    wav.setUint16(34, 16, true);
    ascii(36, 'data');
    wav.setUint32(40, dataBytes, true);
    video.srcObject = null;
    video.loop = true;
    video.src = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
    void video.play();
  });
}

async function endVideo(page: Page) {
  await page.locator('#player').evaluate((el: HTMLVideoElement) => el.dispatchEvent(new Event('ended')));
}

test('gates an unapproved video: shows the intent overlay and pauses playback', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background);

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  await expect(page.getByText(GATE_TEXT)).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => isPaused(page), { timeout: 5_000 }).toBe(true);
});

test('does NOT gate a previously approved video (finish what you started)', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background, { approvedIds: [VIDEO_ID] });

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  await page.waitForTimeout(2_000);
  await expect(page.getByText(GATE_TEXT)).toHaveCount(0);
  await expect.poll(() => isPaused(page), { timeout: 5_000 }).toBe(false);
});

test('watch page offers a Save to PurposeTube Queue button that saves the video', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background, { approvedIds: [VIDEO_ID] });

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  const saveButton = page.getByRole('button', { name: /save to purposetube queue/i });
  await expect(saveButton).toBeVisible({ timeout: 10_000 });
  await saveButton.click();

  await expect(page.getByText(/saved to your queue/i)).toBeVisible();
  await expect
    .poll(async () => (await readStorage<StoredQueueEntry[]>(background, 'queue'))?.map((e) => e.videoId))
    .toEqual([VIDEO_ID]);

  // Saving again is a friendly no-op, not a duplicate entry.
  await saveButton.click();
  await expect(page.getByText(/already in your queue/i)).toBeVisible();
});

test('watch page speed picker sets the playback rate and follows outside rate changes', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background, { approvedIds: [VIDEO_ID] });

  const page = await context.newPage();
  await page.goto(WATCH_URL);
  const speed = page.getByRole('group', { name: /playback speed/i });
  await expect(speed).toBeVisible({ timeout: 10_000 });
  await useFileBackedVideo(page);
  await expect(speed.getByRole('button', { name: '1×', pressed: true })).toBeVisible();

  await speed.getByRole('button', { name: '1.5×' }).click();
  await expect.poll(() => playbackRate(page)).toBe(1.5);
  await expect(speed.getByRole('button', { name: '1.5×', pressed: true })).toBeVisible();
  await expect.poll(() => readStorage<number>(background, 'playbackRate')).toBe(1.5);

  await page.locator('#player').evaluate((el: HTMLVideoElement) => (el.playbackRate = 2));
  await expect(speed.getByRole('button', { name: '2×', pressed: true })).toBeVisible();
});

test('the last picked speed is applied when an approved video loads', async ({ context, background }) => {
  await mockYouTube(context);
  await seedStorage(background, { approvedIds: [VIDEO_ID], playbackRate: 1.75 });

  const page = await context.newPage();
  await page.goto(WATCH_URL);
  const speed = page.getByRole('group', { name: /playback speed/i });
  await expect(speed).toBeVisible({ timeout: 10_000 });
  await useFileBackedVideo(page);

  await expect.poll(() => playbackRate(page)).toBe(1.75);
  await expect(speed.getByRole('button', { name: '1.75×', pressed: true })).toBeVisible();
});

test('blocks approval of a new video once the daily budget is spent', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background, { usageSeconds: 99_999 });

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  await expect(page.getByText(BUDGET_TEXT)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /budget used/i })).toBeDisabled();
});

test('a standard new video gets a 15s cooldown and needs 3 non-whitespace intent chars', async ({
  context,
  background,
}) => {
  test.setTimeout(45_000);
  await mockYouTube(context);
  await seedStorage(background);

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  await expect(startButton(page)).toHaveText(/start video \(1[3-5]s\)/i, { timeout: 10_000 });
  await expect(startButton(page)).toBeDisabled();

  const intent = page.getByRole('textbox');
  await intent.fill(' a  b ');
  await expect(startButton(page)).toHaveText(/^start video$/i, { timeout: 20_000 });
  await expect(startButton(page)).toBeDisabled();

  await intent.fill(' a  b c');
  await expect(startButton(page)).toBeEnabled();
});

test('a queue-opened video gets a 3s cooldown, starts on approval and is not re-gated on reload', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background);

  const page = await context.newPage();
  await page.goto(`${WATCH_URL}#pt=q`);

  await expect(startButton(page)).toHaveText(/start video \([1-3]s\)/i, { timeout: 10_000 });
  await page.getByRole('textbox').fill('learn geology');
  await expect(startButton(page)).toBeEnabled({ timeout: 5_000 });
  await startButton(page).click();

  await expect(page.getByText(GATE_TEXT)).toHaveCount(0);
  await expect.poll(() => isPaused(page), { timeout: 5_000 }).toBe(false);
  await expect
    .poll(async () => (await readStorage<Record<string, StoredApproval>>(background, 'approvals'))?.[VIDEO_ID])
    .toBeTruthy();

  await page.reload();
  await expect(page.getByRole('button', { name: /save to purposetube queue/i })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByText(GATE_TEXT)).toHaveCount(0);
  await expect.poll(() => isPaused(page), { timeout: 5_000 }).toBe(false);
});

test('an already-approved video still plays when the budget is spent', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background, { usageSeconds: 99_999, approvedIds: [VIDEO_ID] });

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  await expect(page.getByRole('button', { name: /save to purposetube queue/i })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByText(GATE_TEXT)).toHaveCount(0);
  await expect(page.getByText(BUDGET_TEXT)).toHaveCount(0);
  await expect.poll(() => isPaused(page), { timeout: 5_000 }).toBe(false);
});

test('Save to Queue Instead stores the scraped video and leaves without playing it', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background);

  const page = await context.newPage();
  await page.goto('https://www.youtube.com/');
  await page.goto(WATCH_URL);

  await expect(page.getByText(GATE_TEXT)).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /save to queue instead/i }).click();

  await expect(page).toHaveURL('https://www.youtube.com/');
  const queue = await readStorage<StoredQueueEntry[]>(background, 'queue');
  expect(queue).toEqual([
    expect.objectContaining({
      videoId: VIDEO_ID,
      title: FAKE_TITLE,
      channelName: FAKE_CHANNEL,
      durationText: FAKE_DURATION,
    }),
  ]);
  const approvals = await readStorage<Record<string, StoredApproval>>(background, 'approvals');
  expect(approvals?.[VIDEO_ID]).toBeUndefined();
});

test('Save to Queue Instead shows a notice and stays when the queue is full', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  const fullQueue = Array.from({ length: 30 }, (_, i) => queueEntry(`queued${String(i).padStart(5, '0')}`));
  await seedStorage(background, { queue: fullQueue });

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  await expect(page.getByText(GATE_TEXT)).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /save to queue instead/i }).click();

  await expect(page.getByText(/queue is full/i)).toBeVisible();
  await expect(page).toHaveURL(WATCH_URL);
  await expect(page.getByText(GATE_TEXT)).toBeVisible();
  expect(await readStorage<StoredQueueEntry[]>(background, 'queue')).toHaveLength(30);
});

test('the end of an approved video marks it completed and offers replay and the queue', async ({
  context,
  background,
  extensionId,
}) => {
  await mockYouTube(context);
  await seedStorage(background, { approvedIds: [VIDEO_ID] });

  const page = await context.newPage();
  await page.goto(WATCH_URL);
  await expect(page.getByRole('button', { name: /save to purposetube queue/i })).toBeVisible({
    timeout: 10_000,
  });

  await endVideo(page);
  await expect(page.getByText(/finished/i)).toBeVisible();
  await expect
    .poll(async () => (await readStorage<Record<string, StoredApproval>>(background, 'approvals'))?.[VIDEO_ID]?.completed)
    .toBe(true);

  await page.getByRole('button', { name: /replay this video/i }).click();
  await expect(page.getByText(/finished/i)).toHaveCount(0);
  await expect(page.getByText(GATE_TEXT)).toHaveCount(0);
  await expect.poll(() => isPaused(page), { timeout: 5_000 }).toBe(false);

  await endVideo(page);
  await page.getByRole('button', { name: /back to queue/i }).click();
  await expect(page).toHaveURL(`chrome-extension://${extensionId}/popup.html`);
});

test('a Shorts page is blocked: video paused, no way to play, Open Queue leads to the queue', async ({
  context,
  background,
  extensionId,
}) => {
  await mockYouTube(context);
  await seedStorage(background);

  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/shorts/${VIDEO_ID}`);

  await expect(page.getByText(SHORTS_TEXT)).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => isPaused(page), { timeout: 5_000 }).toBe(true);
  await expect(page.getByRole('button', { name: /start|play/i })).toHaveCount(0);
  await expect(page.getByText(GATE_TEXT)).toHaveCount(0);

  await page.waitForTimeout(2_000);
  expect(await readStorage<{ seconds: number }>(background, 'usage')).toMatchObject({ seconds: 0 });

  await page.getByRole('button', { name: /open queue/i }).click();
  await expect(page).toHaveURL(`chrome-extension://${extensionId}/popup.html`);
});

test('Shorts shelves, the Home feed and watch recommendations are hidden; the playlist panel stays', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background, { approvedIds: [VIDEO_ID] });

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  await expect(page.locator('ytd-reel-shelf-renderer')).toHaveCSS('display', 'none', { timeout: 10_000 });
  await expect(page.locator('ytd-browse[page-subtype="home"] ytd-rich-grid-renderer')).toHaveCSS(
    'display',
    'none',
  );
  await expect(page.locator('#secondary #related')).toHaveCSS('display', 'none');
  await expect(page.locator('#secondary ytd-playlist-panel-renderer')).toBeVisible();
});

test('the Home page offers a link to Subscriptions in place of the hidden feed', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background);

  const page = await context.newPage();
  await page.goto('https://www.youtube.com/');

  const link = page.getByRole('link', { name: /go to subscriptions/i });
  await expect(link).toBeVisible({ timeout: 10_000 });
  await link.click();
  await expect(page).toHaveURL('https://www.youtube.com/feed/subscriptions');
  await expect(page.getByRole('link', { name: /go to subscriptions/i })).toHaveCount(0, { timeout: 5_000 });
});

test('going back from a gated video to an approved one removes the gate and plays', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background, { approvedIds: [VIDEO_ID] });

  const page = await context.newPage();
  await page.goto(WATCH_URL);
  await expect(page.getByRole('button', { name: /save to purposetube queue/i })).toBeVisible({
    timeout: 10_000,
  });

  await spaNavigate(page, `/watch?v=${OTHER_VIDEO_ID}`);
  await expect(page.getByText(GATE_TEXT)).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => isPaused(page), { timeout: 5_000 }).toBe(true);

  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(WATCH_URL);
  await page.evaluate(() => window.dispatchEvent(new Event('yt-navigate-finish')));

  await expect(page.getByText(GATE_TEXT)).toHaveCount(0, { timeout: 5_000 });
  await expect(page.getByRole('button', { name: /save to purposetube queue/i })).toBeVisible();
  await expect.poll(() => isPaused(page), { timeout: 5_000 }).toBe(false);
});

test('an unapproved video left playing in the miniplayer stays paused and is gated again on return', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background);

  const page = await context.newPage();
  await page.goto(WATCH_URL);
  await expect(page.getByText(GATE_TEXT)).toBeVisible({ timeout: 10_000 });

  await spaNavigate(page, '/');
  await expect(page.getByText(GATE_TEXT)).toHaveCount(0, { timeout: 5_000 });
  await expect(page.getByRole('link', { name: /go to subscriptions/i })).toBeVisible();

  await page.evaluate(() => void document.querySelector('video')!.play());
  await expect.poll(() => isPaused(page), { timeout: 5_000 }).toBe(true);

  await spaNavigate(page, `/watch?v=${VIDEO_ID}`);
  await expect(page.getByText(GATE_TEXT)).toBeVisible({ timeout: 5_000 });
});

const ytShortcuts = (page: Page) =>
  page.evaluate(() => (window as unknown as { __ytShortcuts: string[] }).__ytShortcuts);

test('overlay and watch-page controls keep 16px-scale sizing despite YouTube 10px html font-size', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background);

  const page = await context.newPage();
  await page.goto(WATCH_URL);
  await expect(page.getByText(GATE_TEXT)).toBeVisible({ timeout: 10_000 });

  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('10px');

  const textbox = page.getByRole('textbox');
  await expect(textbox).toHaveCSS('font-size', '14px');
  await expect(startButton(page)).toHaveCSS('font-size', '14px');
  expect((await startButton(page).boundingBox())?.height).toBeCloseTo(32, 0);

  const cardWidth = await textbox.evaluate((el) => el.closest('div')?.getBoundingClientRect().width ?? 0);
  expect(cardWidth).toBeCloseTo(448, 0);

  await seedStorage(background, { approvedIds: [VIDEO_ID] });
  await page.reload();

  const saveButton = page.getByRole('button', { name: /save to purposetube queue/i });
  await expect(saveButton).toBeVisible({ timeout: 10_000 });
  await expect(saveButton).toHaveCSS('font-size', '12.8px');
  expect((await saveButton.boundingBox())?.height).toBeCloseTo(28, 0);

  const speedButton = page.getByRole('group', { name: /playback speed/i }).getByRole('button', { name: '1×' });
  await expect(speedButton).toHaveCSS('font-size', '12px');
  expect((await speedButton.boundingBox())?.height).toBeCloseTo(24, 0);
});

test('typing a reason in the intent gate does not trigger YouTube keyboard shortcuts', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background);

  const page = await context.newPage();
  await page.goto(WATCH_URL);

  const textbox = page.getByRole('textbox');
  await expect(textbox).toBeVisible({ timeout: 10_000 });
  await textbox.click();
  await textbox.pressSequentially('finish making a talk / jelly');

  await expect(textbox).toHaveValue('finish making a talk / jelly');
  expect(await ytShortcuts(page)).toEqual([]);
  await expect.poll(() => isPaused(page)).toBe(true);
});

test('background YouTube shortcuts are blocked while gated, and work once approved or off the watch page', async ({
  context,
  background,
}) => {
  await mockYouTube(context);
  await seedStorage(background, { usageSeconds: 99_999 });

  const page = await context.newPage();
  await page.goto(WATCH_URL);
  await expect(page.getByText(BUDGET_TEXT)).toBeVisible({ timeout: 10_000 });

  await page.keyboard.press('k');
  await page.keyboard.press('f');
  await page.keyboard.press('Space');
  await page.keyboard.press('/');
  expect(await ytShortcuts(page)).toEqual([]);
  await expect.poll(() => isPaused(page)).toBe(true);

  await spaNavigate(page, '/');
  await expect(page.getByRole('link', { name: /go to subscriptions/i })).toBeVisible({ timeout: 5_000 });
  await page.keyboard.press('/');
  expect(await ytShortcuts(page)).toContain('keydown:/');

  await seedStorage(background, { approvedIds: [VIDEO_ID] });
  await page.goto(WATCH_URL);
  const speed = page.getByRole('group', { name: /playback speed/i });
  await expect(speed).toBeVisible({ timeout: 10_000 });
  await speed.getByRole('button', { name: '1.5×' }).click();

  await page.keyboard.press('f');
  await page.keyboard.press('m');
  expect(await ytShortcuts(page)).toEqual(expect.arrayContaining(['keydown:f', 'keydown:m']));
});
