import { getTodayUsage } from '@/lib/storage';

/**
 * Background service worker. The content script does the per-second tracking;
 * the background just guarantees a daily rollover happens even if YouTube
 * isn't open at midnight, using a periodic alarm (survives MV3 idle).
 */
export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    // Re-evaluate (and reset if needed) roughly every 5 minutes.
    browser.alarms.create('daily-rollover', { periodInMinutes: 5 });
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'daily-rollover') {
      // getTodayUsage() resets the counter when the local date has changed.
      void getTodayUsage();
    }
  });
});
