import { useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useStorageItem } from '@/lib/useStorageItem';
import { usageItem, DAILY_LIMIT_MINUTES } from '@/lib/storage';
import { requestStorage } from '@/lib/storageRequests';
import { formatDuration } from '@/lib/time';

function App() {
  const [usage] = useStorageItem(usageItem);

  useEffect(() => {
    void requestStorage('getTodayUsage');
  }, []);

  return (
    <div className="mx-auto max-w-xl space-y-6 p-8">
      <header>
        <h1 className="text-xl font-semibold">PurposeTube</h1>
        <p className="text-sm text-muted-foreground">
          New videos need an intent + cooldown; videos you already chose are never interrupted.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Daily limit</CardTitle>
          <CardDescription>How much active watch time you allow yourself each day.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-semibold">{DAILY_LIMIT_MINUTES} minutes</p>
          <p className="text-xs text-muted-foreground">Fixed — the budget resets at local midnight.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Focus protections</CardTitle>
          <CardDescription>Always on, nothing to configure.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Shorts are blocked.</li>
            <li>Recommendation feeds on the home page and watch sidebar are hidden.</li>
            <li>A video you approve stays approved for 24 hours: it is never paused or re-gated.</li>
          </ul>
        </CardContent>
      </Card>

      {usage && (
        <p className="text-sm text-muted-foreground">
          Watched today: <span className="font-medium text-foreground">{formatDuration(usage.seconds)}</span>
        </p>
      )}
    </div>
  );
}

export default App;
