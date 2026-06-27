import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useStorageItem } from '@/lib/useStorageItem';
import { settingsItem, usageItem } from '@/lib/storage';
import { formatDuration } from '@/lib/time';

const PRESETS = [15, 30, 60, 90, 120];

function App() {
  const [settings, setSettings] = useStorageItem(settingsItem);
  const [usage] = useStorageItem(usageItem);

  if (!settings) return <div className="p-8">Loading…</div>;

  return (
    <div className="mx-auto max-w-xl space-y-6 p-8">
      <header>
        <h1 className="text-xl font-semibold">YouTube Blocker</h1>
        <p className="text-sm text-muted-foreground">Set your daily budget and how strictly it's enforced.</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Daily limit</CardTitle>
          <CardDescription>How much active watch time you allow yourself each day.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {PRESETS.map((m) => (
            <Button
              key={m}
              variant={settings.dailyLimitMinutes === m ? 'default' : 'outline'}
              size="sm"
              onClick={() => setSettings({ ...settings, dailyLimitMinutes: m })}
            >
              {m}m
            </Button>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Enforcement</CardTitle>
          <CardDescription>
            Hard block pauses the video and covers the page once you're over budget.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant={settings.hardBlock ? 'default' : 'outline'}
            onClick={() => setSettings({ ...settings, hardBlock: !settings.hardBlock })}
          >
            {settings.hardBlock ? 'Hard block enabled' : 'Hard block disabled'}
          </Button>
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
