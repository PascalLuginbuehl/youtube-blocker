import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'YouTube Blocker',
    description: 'Manage and hard-limit your time on YouTube',
    permissions: ['storage', 'alarms', 'tabs'],
    // Host permission so the content script can run + we can redirect on block.
    host_permissions: ['*://*.youtube.com/*'],
    browser_specific_settings: {
      gecko: { id: 'youtube-blocker@pascal.luginbuehl' },
    },
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
