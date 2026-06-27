# YouTube Blocker

A Firefox (+ Chrome) browser extension that enforces a daily, timezone-aware
budget on **active** YouTube watch time and hard-blocks the page once it's spent.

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
  in-memory `browser.storage` mock — Temporal math and the daily-rollover/storage
  logic.
- **E2E** (`e2e/`, Playwright): loads the built **chrome-mv3** extension into a
  headed Chromium, route-mocks `youtube.com` with a canvas-driven `<video>`, and
  asserts the real content script hard-blocks (overlay + paused video), stays out
  of the way under budget, and blocks after tracked watch time crosses the limit.
  Chromium is used because Playwright only supports extensions there; the content
  script is identical across browsers.

## Architecture

Entrypoints live in `entrypoints/`:

- **`youtube.content.tsx`** — runs on `*.youtube.com`. Counts a second only when
  the tab is visible and the `<video>` is playing; flushes to storage every 5s.
  Once over budget (and hard-block is on) it pauses the video and mounts the
  `BlockOverlay` in an isolated shadow root.
- **`background.ts`** — service worker. A periodic `alarms` job triggers the
  daily rollover so the counter resets at local midnight even if YouTube is closed.
- **`popup/`** — toolbar UI: today's usage bar, daily-limit stepper, hard-block toggle.
- **`options/`** — full settings page (limit presets, enforcement).

Shared code in `lib/`:

- **`time.ts`** — Temporal helpers: `todayKey()` (local PlainDate), `formatDuration()`, `secondsUntilMidnight()`.
- **`storage.ts`** — typed WXT storage items (`settingsItem`, `usageItem`) + day-rollover helpers. **Single source of truth** for state; all contexts read/write here.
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
