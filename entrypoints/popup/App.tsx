import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useStorageItem } from '@/lib/useStorageItem';
import {
  usageItem,
  queueItem,
  getTodayUsage,
  removeFromQueue,
  clearQueue,
  DAILY_LIMIT_MINUTES,
  type QueueEntry,
} from '@/lib/storage';
import { todayKey, formatDuration } from '@/lib/time';
import { QUEUE_OPEN_HASH } from '@/lib/youtube';

function App() {
  const [usage] = useStorageItem(usageItem);
  const [queue] = useStorageItem(queueItem);
  const [confirmingClear, setConfirmingClear] = useState(false);

  // Ensure the day rollover runs when the popup opens.
  useEffect(() => {
    void getTodayUsage();
  }, []);

  if (!usage || !queue) return <div className="mx-auto w-80 max-w-full p-4">Loading…</div>;

  const limitSeconds = DAILY_LIMIT_MINUTES * 60;
  const remaining = Math.max(0, limitSeconds - usage.seconds);

  // Opening from the queue counts as an intentional pick → 3s cooldown via the marker.
  const watch = async (entry: QueueEntry) => {
    const url = `${entry.url}#${QUEUE_OPEN_HASH}`;
    const openedAsTab = await browser.tabs.getCurrent?.();
    if (openedAsTab?.id !== undefined) await browser.tabs.update(openedAsTab.id, { url });
    else await browser.tabs.create({ url });
  };

  const resetUsage = () => void usageItem.setValue({ date: todayKey(), seconds: 0 });

  return (
    <div className="mx-auto w-80 max-w-full space-y-4 p-4">
      <header className="flex items-center justify-between">
        <h1 className="text-base font-semibold">PurposeTube</h1>
        <Button variant="outline" size="sm" onClick={() => browser.runtime.openOptionsPage()}>
          Settings
        </Button>
      </header>

      <div className="rounded-lg border p-3">
        <p className="text-2xl font-semibold">
          {Math.ceil(remaining / 60)} <span className="text-base font-normal text-muted-foreground">min remaining today</span>
        </p>
        <p className="text-xs text-muted-foreground">Watched {formatDuration(usage.seconds)} of {DAILY_LIMIT_MINUTES}m</p>
      </div>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Queue ({queue.length}/30)</h2>
          {queue.length > 0 &&
            (confirmingClear ? (
              <span className="flex items-center gap-1">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    void clearQueue();
                    setConfirmingClear(false);
                  }}
                >
                  Confirm
                </Button>
                <Button variant="outline" size="sm" onClick={() => setConfirmingClear(false)}>
                  Cancel
                </Button>
              </span>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setConfirmingClear(true)}>
                Clear queue
              </Button>
            ))}
        </div>

        {queue.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Empty. Save videos from a YouTube watch page to plan what's worth your time.
          </p>
        ) : (
          <ul className="space-y-2">
            {queue.map((entry) => (
              <li key={entry.videoId} className="flex gap-2 rounded-lg border p-2">
                {entry.thumbnailUrl && (
                  <img src={entry.thumbnailUrl} alt="" className="h-12 w-20 shrink-0 rounded object-cover" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-xs font-medium">{entry.title || entry.videoId}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {entry.channelName}
                    {entry.durationText ? ` · ${entry.durationText}` : ''}
                  </p>
                  <div className="mt-1 flex gap-1">
                    <Button size="sm" className="h-6 px-2 text-xs" onClick={() => void watch(entry)}>
                      Watch
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-xs"
                      onClick={() => void removeFromQueue(entry.videoId)}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <button onClick={resetUsage} className="text-xs text-muted-foreground underline">
        Reset today's usage (dev)
      </button>
    </div>
  );
}

export default App;
