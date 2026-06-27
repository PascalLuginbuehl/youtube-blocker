import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing';

// WxtVitest wires up WXT auto-imports (#imports) and mocks the `browser.*`
// APIs in memory (via @webext-core/fake-browser) so storage tests run headless.
export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    environment: 'happy-dom',
  },
});
