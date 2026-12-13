# PurposeTube — Implementation Plan (v1)

Transform the current time-only blocker into an **intent-gated** YouTube
companion. Three pillars working together:

1. **Private queue** — a deliberate, local list of things to watch.
2. **New-video gate** — a cooldown + intent prompt before an unapproved video plays.
3. **Daily budget** — caps *new* approvals, never interrupts a video already chosen.

Guiding rule that shapes every edge case: **"finish what you started."** Once a
video is approved, the extension gets out of the way completely — no pause, no
overlay, no second cooldown — for 24 hours.

> This is a Firefox-only (MV2) extension. Cross-browser support is explicitly
> out of scope for v1.

---

## Out of scope (v1)

Not implemented: account login/sync, AI categorization, channel allowlists,
schedule-based rules, a configurable daily limit, YouTube API,
browser-history analysis, complex statistics, automatic queue cleanup,
cross-browser support beyond Firefox. We also **never touch YouTube's native
Watch Later list.**

---

## Data model

All state lives in `lib/storage.ts` (single source of truth; popup, content
script, and background all read/write here via WXT storage items). Two new
typed items join the existing `usageItem`.

### Daily limit (fixed)

The budget is the hardcoded constant `DAILY_LIMIT_MINUTES = 30` in
`lib/storage.ts`. There is no `settingsItem` in v1: the limit is not
user-configurable, and the old `hardBlock` setting is gone (enforcement is the
gate, not a hard pause).

### `queueItem` — the private PurposeTube queue

```ts
interface QueueEntry {
  videoId: string;
  title: string;
  channelName: string;
  thumbnailUrl?: string;   // when scrapeable
  durationText?: string;   // when scrapeable, e.g. "12:04"
  url: string;
  savedAt: string;         // ISO instant
}

// storage key: local:queue  -> QueueEntry[]
```

- **Max 30 entries.** When full, `addToQueue` rejects and returns a
  `"full"` result so the UI can show: *"Queue is full (30). Remove something
  first."*
- Dedupe by `videoId` (saving an already-queued video is a no-op success).
- Two ways in: a floating **"Save to PurposeTube Queue"** button on every
  resolved watch page (approved path), and the gate's **"Save to Queue
  Instead"** secondary button (gate path).

### `approvalsItem` — approved-video records

```ts
interface Approval {
  videoId: string;
  approvedAt: string;      // ISO instant
  approvedUntil: string;   // approvedAt + 24h
  intent: string;
  completed: boolean;      // initially false
  lastPosition: number;    // seconds, for resume awareness
  lastSeenAt: string;      // ISO instant
}

// storage key: local:approvals -> Record<videoId, Approval>
```

- An approval is **valid** when `now < approvedUntil`. Helper
  `isApproved(videoId): Promise<boolean>`.
- `getApproval`, `upsertApproval`, `markCompleted`, `touchApproval(videoId,
  position)` keep records current.
- Expired approvals are pruned lazily on read (no background cleanup job —
  automatic queue cleanup is out of scope, but *approval expiry* is the core
  24h mechanic, so we prune those).

### `usageItem` (reuse as-is)

Already tracks `{ date, seconds }` with local-midnight rollover via
`getTodayUsage()` / `addUsageSeconds()`. Budget remaining =
`DAILY_LIMIT_MINUTES*60 − seconds`, clamped at 0.

---

## `lib/` additions

- **`storage.ts`** — add the two items above + helpers listed.
- **`youtube.ts`** (new) — pure helpers, unit-testable without the DOM:
  - `parseVideoId(url): string | null` — handles `/watch?v=`, `youtu.be/`,
    `/shorts/` paths.
  - `isWatchPage(url): boolean`.
- **`distractions.ts`** (new) — Shorts and feed hiding (see
  [Shorts & feed blocking](#5-shorts--feed-blocking)):
  - `DISTRACTION_CSS` / `DISTRACTION_STYLE_ID` and
    `installDistractionStyles(doc)`, which idempotently injects one `<style>`.
  - `isShortsPage(url)`, `isHomePage(url)`.
- **`time.ts`** (reuse) — `formatDuration`, `secondsUntilMidnight`, `todayKey`.
  Add `plus24h(instant)` for `approvedUntil`.

---

## Content script — `entrypoints/youtube.content.tsx`

The heart of the rework. Runs on `*.youtube.com`. Responsibilities:

### 1. Detect the current video & decide the gate

On load **and** on SPA navigation (YouTube is a SPA — listen for
`yt-navigate-finish` / poll `location.href`):

```
videoId = parseVideoId(location.href)
if not a watch page -> tear down any overlay, do nothing
approval = getApproval(videoId)

if approval is valid (now < approvedUntil):
    -> APPROVED PATH (no cooldown, no overlay)
    touchApproval; let it play; attach end-of-video handling
else:
    -> GATE PATH
    pause the player immediately
    mount the intent overlay
```

### 2. The intent overlay (GATE PATH)

Mounted in an **isolated shadow root** (reuse the existing `BlockOverlay`
shadow-root pattern). Centered modal above the page. Shows:

- Video **title**, **channel name**, **duration** (scraped from the DOM /
  `document.title`; degrade gracefully if missing).
- **Remaining daily budget** (`X minutes remaining today`).
- Text field: **"Why are you watching this?"**
- A **countdown**.

**`Start video` enabled only when** intent has ≥3 non-whitespace chars **AND**
countdown == 0 **AND** budget > 0.

**Cooldown duration:**

| Situation | Cooldown |
| --- | --- |
| Standard new video | 15s |
| Opened from PurposeTube Queue (see below) | 3s |
| Previously approved (within 24h) | none — no overlay at all |

> "Opened from queue" is signaled by the popup's Watch button appending a
> marker to the URL (e.g. `#pt=q`) or writing a short-lived
> `pendingQueueOpen` storage flag the content script consumes once. The
> hash-marker approach is simpler and survives the navigation.

**Budget-exhausted state:** if budget == 0 and the video is *not* already
approved, the overlay shows the message instead of an enabled Start button:

> *"Your daily budget is used. You can finish or replay videos you already
> chose, but new videos are available tomorrow."*

`Start video` stays disabled; only `Save to Queue Instead` / leaving is offered.

**On `Start video`:**
- `upsertApproval({ videoId, approvedAt: now, approvedUntil: now+24h, intent,
  completed: false, ... })`
- unmount overlay, un-pause the player.

**Secondary button — `Save to Queue Instead`:**
- `addToQueue(currentVideoMeta)` (respecting the 30 cap → toast if full).
- Navigate back (`history.back()`, falling back to `youtube.com`) **without**
  starting playback.

### 3. Approved-video behavior (APPROVED PATH)

Show only the floating **"Save to PurposeTube Queue"** button (bottom-right,
same shadow root; transient saved/duplicate/full feedback). Otherwise do
**nothing intrusive**. Explicitly allowed without re-triggering the gate:
pause/resume, rewind, seek, replay after completion, refresh, navigate away and
return, reopen the same URL. All of these are naturally fine because the gate
only fires when an approval is *absent or expired* — we just make sure the
SPA-navigation handler re-checks approval and finds it valid.

Periodically `touchApproval(videoId, currentTime)` (every flush tick) so
`lastPosition` / `lastSeenAt` stay fresh.

**On video `ended`:**
- `markCompleted(videoId)`.
- Disable YouTube autoplay if possible (toggle the autoplay control / cancel the
  "up next" timer; best-effort, no guarantees).
- Mount a **small non-blocking end panel** (not the modal) with:
  `Replay this video` · `Back to Queue` · `Leave YouTube`.
- Never auto-start another video.

`Back to Queue` and `Leave YouTube` (here and on the Shorts block) send a
message to the background script, which opens the queue page or closes the tab
(blanking it when it can't be closed). The content script can't do either
itself.

### 4. Budget tracking (reuse + refine)

Count a second only when **all** hold: tab visible (`visibilityState`), video
actually `playing`, and **not** in an ad state (detect via
`.ad-showing` / `.ad-interrupting` classes on the player). Flush to
`addUsageSeconds` every 5s (existing cadence).

**Budget exhaustion never interrupts the current approved video** — tracking
just keeps counting (or we stop counting once over; either is fine since it only
gates *new* approvals). Replaying an approved video is always allowed.

### 5. Shorts & feed blocking

Shorts and algorithmic feeds are removed outright rather than gated: there is
no intent prompt or budget for them. `installDistractionStyles()` injects one
`<style id="purposetube-distractions">` at content-script start, so hidden
elements never flash in, and it keeps working across SPA navigation.

**Hide Shorts everywhere in the UI** (desktop and mobile):

- Sidebar and mini-guide entries (`ytd-guide-entry-renderer` /
  `ytd-mini-guide-entry-renderer` linking to Shorts).
- Shorts shelves on Home, Search and Subscriptions (`ytd-reel-shelf-renderer`,
  `ytd-rich-shelf-renderer[is-shorts]`, `ytm-reel-shelf-renderer`,
  `grid-shelf-view-model` with Shorts links).
- The channel page's Shorts tab (`yt-tab-shape[tab-title="Shorts"]`).
- Individual Shorts cards and lockups in search, grids and sidebars
  (`ytm-shorts-lockup-view-model*`, and video renderers linking to
  `/shorts/`).

**Block direct `/shorts/*` navigation.** When `isShortsPage(location.href)`,
the content script pauses playback and mounts the full-screen
`ShortsBlockedOverlay`: a short "Shorts are turned off" message with
`Open Queue` (primary), `Go back` and `Leave YouTube`. There is no play or
bypass button. A blocked Shorts page never counts against the daily budget and
never creates an approval.

**Hide algorithmic feeds:**

- Home feed: `ytd-browse[page-subtype="home"]` (its grid / `#primary`) and
  `ytm-browse[page-subtype="home"]`. The header, search bar and sidebar
  navigation stay.
- Watch page sidebar recommendations: `#secondary #related`,
  `ytd-watch-next-secondary-results-renderer`. The playlist panel
  (`ytd-playlist-panel-renderer`) is not targeted and stays visible.
- End-screen cards and walls: `.ytp-ce-element`, `.ytp-endscreen-content`,
  `.ytp-videowall-still`, `.ytp-suggestion-set`,
  `.ytp-autonav-endscreen-upnext-container`.

Search results, Subscriptions and channel pages (minus their Shorts) keep
working normally.

---

## Popup — `entrypoints/popup/App.tsx`

Reads `usageItem`, `queueItem` via `useStorageItem`.

- **Remaining daily playback time** — `formatDuration(remaining)` /
  "X minutes remaining today".
- **Saved queue** list — each row: thumbnail (if any), title, channel,
  durationText, with:
  - **Watch** → opens `entry.url` in a new/active tab with the queue marker
    (`#pt=q`) so the content script uses the 3s cooldown.
  - **Remove** → drop from `queueItem`.
- **Clear queue** button with a confirm step (Base UI dialog/`window.confirm`).
- **Reset today's usage** button (dev/testing) → `usageItem.setValue({ date:
  todayKey(), seconds: 0 })`.

The existing usage-bar / stepper components carry over; we add the queue list +
clear/reset actions.

---

## Options page — `entrypoints/options/App.tsx`

Keep minimal for v1: an info page showing the fixed daily limit and today's
usage. No settings; everything functional lives in the popup and content
script.

---

## Background — `entrypoints/background.ts`

Reuse the existing periodic `alarms` job that triggers daily rollover via
`getTodayUsage()` so the counter resets at local midnight even with YouTube
closed. No new alarms required (approval expiry is checked lazily on read).

It also handles the content script's `Back to Queue` / `Open Queue` (open the
queue page) and `Leave YouTube` (close the tab, or blank it as a fallback)
messages.

---

## Testing

**Unit/integration (Vitest + `WxtVitest`, in `test/`):**
- `parseVideoId` across URL shapes.
- Queue: add, dedupe, 30-cap rejection, remove, clear.
- Approvals: validity window, 24h expiry, `markCompleted`, lazy prune.
- Budget: remaining calc, midnight rollover (reuse existing usage tests).
- `isShortsPage` / `isHomePage` across hosts and paths; `installDistractionStyles`
  injects one style tag and stays idempotent.

**E2E (Playwright + chrome-mv3 build, in `e2e/`):**
> Built as chrome-mv3 only because Playwright supports extensions only in
> Chromium; the content script is identical. (Per existing test convention.)
- Opening an unapproved video → player paused + modal shown; Start disabled
  until intent≥3 chars AND countdown 0.
- Approving → playback resumes; reload/seek/replay → **no** second overlay.
- Queue-opened video → 3s cooldown (not 15s).
- Budget exhausted → new video blocked with the budget message; an
  already-approved video still plays/replays.
- `Save to Queue Instead` → entry added, returns without playback.
- End-of-video → end panel appears, no autoplay.
- Back-navigation to an approved video (watch A approved → navigate away →
  browser Back) → plays with **no** overlay.
- `/shorts/<id>` → `ShortsBlockedOverlay` shown, video paused, no play button,
  and the usage counter does not move.
- Shorts shelves, sidebar entry and channel Shorts tab are hidden.
- Home feed and watch-page recommendations are hidden; a playlist panel and
  Search / Subscriptions results stay visible.

---

## Build order (small, reviewable steps)

1. **Storage layer** — extend `settingsItem`, add `queueItem` + `approvalsItem`
   + helpers; `lib/youtube.ts` parsers. Unit tests alongside.
2. **Gate core** — content-script approval check + pause + intent overlay with
   cooldown matrix (15s / 3s / none) and budget-exhausted message.
3. **Approved path & end panel** — non-intrusive behavior, `ended` handling,
   best-effort autoplay disable, end panel.
4. **Popup** — remaining time, limit field, queue list (Watch/Remove),
   Clear-queue confirm, Reset-usage.
5. **Queue→gate wiring** — `#pt=q` marker → 3s cooldown; `Save to Queue
   Instead`.
6. **Shorts & feed blocking** — `lib/distractions.ts` styles,
   `ShortsBlockedOverlay` on `/shorts/*`, background routing for queue/leave.
7. **E2E** + polish.

Each step compiles (`npm run compile`), keeps tests green (`npm run test:run`),
and leaves the extension loadable.
