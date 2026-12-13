import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'PurposeTube',
    description: 'Intent-gated YouTube companion: daily budget, private queue, no Shorts or algorithmic feeds',
    permissions: ['storage', 'alarms', 'tabs'],
    // Host permission so the content script can run + we can redirect on block.
    host_permissions: ['*://*.youtube.com/*'],
    browser_specific_settings: {
      gecko: {
        id: 'youtube-blocker@pascal.luginbuehl',
        update_url: 'https://github.com/PascalLuginbuehl/youtube-blocker/releases/latest/download/updates.json',
        data_collection_permissions: { required: ['none'] },
      },
    },
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
