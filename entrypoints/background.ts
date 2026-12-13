import type { Browser } from 'wxt/browser';
import { getTodayUsage } from '@/lib/storage';
import { isRuntimeMessage, type RuntimeMessage } from '@/lib/messages';
import { handleStorageRequest, isStorageRequest } from '@/lib/storageRequests';

async function openQueue(sender: Browser.runtime.MessageSender) {
  const url = browser.runtime.getURL('/popup.html');
  if (sender.tab?.id !== undefined) await browser.tabs.update(sender.tab.id, { url });
  else await browser.tabs.create({ url });
}

async function leaveYouTube(sender: Browser.runtime.MessageSender) {
  const tab = sender.tab;
  if (tab?.id === undefined) return;
  const tabsInWindow = await browser.tabs.query({ windowId: tab.windowId });
  if (tabsInWindow.length > 1) await browser.tabs.remove(tab.id);
  else await browser.tabs.update(tab.id, { url: 'about:blank' });
}

function handleMessage(message: RuntimeMessage, sender: Browser.runtime.MessageSender) {
  switch (message.type) {
    case 'open-queue':
      return openQueue(sender);
    case 'leave-youtube':
      return leaveYouTube(sender);
  }
}

/**
 * The content script does the per-second tracking; the background guarantees a
 * daily rollover even if YouTube isn't open at midnight, runs every storage
 * write, and performs tab actions the content script can't.
 */
export default defineBackground(() => {
  // Created on every startup, not in onInstalled: alarms don't survive a browser restart.
  browser.alarms.create('daily-rollover', { periodInMinutes: 5 });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'daily-rollover') {
      // getTodayUsage() resets the counter when the local date has changed.
      void getTodayUsage();
    }
  });

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (isStorageRequest(message)) {
      void handleStorageRequest(message).then(sendResponse);
      return true;
    }
    // Fire-and-forget: no response is sent, since the sender tab may be closed or navigated away.
    if (!isRuntimeMessage(message)) return;
    handleMessage(message, sender).catch((error: unknown) => {
      console.error(`PurposeTube: ${message.type} failed`, error);
    });
  });
});
