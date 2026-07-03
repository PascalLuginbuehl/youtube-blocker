# PurposeTube (YouTube Blocker)

A Firefox-first browser extension that makes YouTube intentional. Instead of a
plain hard block, it gates **unapproved** videos behind a cooldown + an intent
prompt, tracks a daily, timezone-aware budget on **active** watch time, and
follows a **"finish what you started"** rule: once a video is approved it's never
paused, re-gated, or interrupted for 24h. See `docs/purposetube-plan.md`.

## Stack

- **[WXT](https://wxt.dev)** — extension framework (manifest gen, dev server, HMR, Firefox + Chrome from one codebase)
- **React 19** + **TypeScript 6**
- **Tailwind CSS 4** via `@tailwindcss/vite`
- **shadcn/ui** components built on **Base UI** (`@base-ui/react`)
- **Temporal API** (`temporal-polyfill`) for all date/time math
- **mise** pins the Node version (see `mise.toml`)

## Commands

The repo pins Node via mise. If `mise` isn't activated in your shell
(`eval "$(mise activate zsh)"`), prefix commands with `mise exec --`.

| Command | What it does |
| --- | --- |
| `npm run dev:firefox` | Launch Firefox with the extension + HMR |
| `npm run dev` | Same, for Chrome |
| `npm run build:firefox` | Production build → `.output/firefox-mv2/` |
| `npm run compile` | `tsc --noEmit` type-check |
| `npm run test` | Vitest unit/integration (watch) |
| `npm run test:run` | Vitest once (CI) |
| `npm run test:e2e` | Build chrome-mv3 + Playwright E2E |
| `npm run zip:firefox` | Package for distribution |

## Testing

- **Unit/integration** (`test/`, Vitest + `WxtVitest`): runs `lib/` against an
  in-memory `browser.storage` mock — Temporal math, URL parsing, and the
  queue/approvals/budget storage logic. (Vitest excludes `e2e/`.)
- **E2E** (`e2e/`, Playwright): loads the built **chrome-mv3** extension into a
  headed Chromium, route-mocks `youtube.com` with a canvas-driven `<video>`, and
  asserts the real content script gates an unapproved video (intent overlay +
  paused video), stays out of the way for a pre-approved video, and shows the
  budget-used message (Start disabled) when the budget is spent. Chromium is used
  because Playwright only supports extensions there; the content script is
  identical across browsers.

## Architecture

Entrypoints live in `entrypoints/`:

- **`youtube.content.tsx`** — runs on `*.youtube.com`. On load + every SPA
  navigation it resolves the current video: a **valid approval** (within 24h) →
  show only the floating **`SaveToQueueButton`** ("Save to PurposeTube Queue",
  bottom-right); otherwise pause the `<video>` and mount the
  **`IntentOverlay`** gate (cooldown 15s standard / 3s when opened from the
  queue via the `#pt=q` marker, plus a ≥3-char intent field). Budget-exhausted +
  unapproved shows the "budget used" message and disables Start. Counts a second
  of budget only when the tab is visible, the video is playing, and it's **not**
  an ad; flushes every 5s. On `ended` it marks the approval completed, best-effort
  disables autoplay, and shows the non-blocking **`EndPanel`**. All overlays live
  in one isolated shadow root (state pushed in via a `setUi` bridge).
- **`background.ts`** — service worker. A periodic `alarms` job triggers the
  daily rollover so the counter resets at local midnight even if YouTube is closed.
- **`popup/`** — toolbar UI: minutes remaining, the private queue (Watch /
  Remove per item, Clear-queue with confirm), reset-usage (dev).
- **`options/`** — info page (the fixed daily limit + today's usage).

Shared code in `lib/`:

- **`time.ts`** — Temporal helpers: `todayKey()`, `formatDuration()`,
  `secondsUntilMidnight()`, `nowInstant()` (UTC instant string), `plusHours()`.
- **`youtube.ts`** — pure, DOM-free URL helpers: `parseVideoId()`,
  `isWatchPage()`, `isQueueOpen()` / `QUEUE_OPEN_HASH`, `thumbnailFor()`, `VideoMeta`.
- **`storage.ts`** — typed WXT storage items (`usageItem`, `queueItem`,
  `approvalsItem`) + the hardcoded `DAILY_LIMIT_MINUTES` budget + helpers:
  budget (`getRemainingSeconds`), queue
  (`addToQueue` 30-cap/dedupe, `removeFromQueue`, `clearQueue`), approvals
  (`approveVideo`, `getApproval`/`isApproved` with lazy 24h-expiry prune,
  `touchApproval`, `markCompleted`). **Single source of truth**; all contexts
  read/write here.
- **`useStorageItem.ts`** — React hook subscribing a component to a storage item.

## Conventions

- **Path alias `@/`** maps to the project root (`tsconfig.json` + WXT). Import as `@/lib/...`, `@/components/...`.
- **Adding UI components:** `npx shadcn@latest add <name>` — it writes to `components/ui/` in-project. (Note: `shadcn init` doesn't recognize WXT as a framework; only `add` is needed now that the project is set up.)
- **Cross-context state** must go through `lib/storage.ts`, never component-local
  state that needs to persist or sync between popup/content/background.
- **Time math** uses Temporal, never the legacy `Date`. The daily budget resets at
  the user's **local** midnight.
- Firefox builds target **MV2** (WXT default for Firefox). The Gecko extension ID
  is set in `wxt.config.ts` under `browser_specific_settings`.
