import { defineConfig } from '@playwright/test';

// Runs headless by default; pass `--headed` to watch. Run `wxt build` first to
// produce .output/chrome-mv3.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure',
  },
});
