# PurposeTube

A Firefox-first browser extension that makes YouTube intentional instead of
blocking it outright.

- **Intent gate.** A video you haven't approved is paused behind a cooldown
  (15 s, or 3 s when opened from your queue) and a short "why are you watching
  this?" prompt.
- **Daily budget.** 30 minutes of active watch time per day, counted only while
  the tab is visible, the video is playing and no ad is showing. Resets at local
  midnight.
- **Finish what you started.** An approved video is never paused, re-gated or
  interrupted for 24 hours, even after the budget runs out.
- **Private queue.** Save videos for later from the gate or the watch page, and
  start them from the toolbar popup.
- **No Shorts or algorithmic feeds.** Shorts are blocked; the home and sidebar
  recommendation feeds are hidden.

All state lives in `browser.storage.local`; nothing leaves the browser.

## Run it

The repo pins Node with [mise](https://mise.jdx.dev). If mise isn't activated
in your shell, prefix commands with `mise exec --`.

```bash
npm install
npm run dev:firefox     # launch Firefox with the extension and hot reload
npm run build:firefox   # production build in .output/firefox-mv2/
```

To load a build by hand, open `about:debugging#/runtime/this-firefox`, click
"Load Temporary Add-on" and pick `.output/firefox-mv2/manifest.json`.

## Test it

```bash
npm run compile    # type-check
npm run test:run   # Vitest unit and integration tests
npm run test:e2e   # build chrome-mv3 and run Playwright against it
```

The E2E suite uses Chromium because Playwright only loads extensions there; the
content script is the same in both browsers.
