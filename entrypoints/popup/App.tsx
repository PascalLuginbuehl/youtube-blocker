import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useStorageItem } from '@/lib/useStorageItem';
import { settingsItem, usageItem, getTodayUsage } from '@/lib/storage';
import { formatDuration } from '@/lib/time';

function App() {
  const [settings, setSettings] = useStorageItem(settingsItem);
  const [usage] = useStorageItem(usageItem);

  // Ensure the day rollover runs when the popup opens.
  useEffect(() => {
    void getTodayUsage();
  }, []);

  if (!settings || !usage) return <div className="w-80 p-4">Loading…</div>;

  const limitSeconds = settings.dailyLimitMinutes * 60;
  const used = usage.seconds;
  const remaining = Math.max(0, limitSeconds - used);
  const pct = Math.min(100, Math.round((used / limitSeconds) * 100));

  return (
    <div className="w-80 space-y-4 p-4">
      <header className="flex items-center justify-between">
        <h1 className="text-base font-semibold">YouTube Blocker</h1>
        <span className="text-xs text-muted-foreground">{settings.dailyLimitMinutes}m / day</span>
      </header>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-semibold">{formatDuration(used)}</span>
          <span className="text-sm text-muted-foreground">{formatDuration(remaining)} left</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full transition-all ${pct >= 100 ? 'bg-destructive' : 'bg-primary'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant={settings.hardBlock ? 'default' : 'outline'}
          size="sm"
          className="flex-1"
          onClick={() => setSettings({ ...settings, hardBlock: !settings.hardBlock })}
        >
          {settings.hardBlock ? 'Hard block: on' : 'Hard block: off'}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => browser.runtime.openOptionsPage()}
        >
          Settings
        </Button>
      </div>

      <LimitStepper
        minutes={settings.dailyLimitMinutes}
        onChange={(m) => setSettings({ ...settings, dailyLimitMinutes: m })}
      />
    </div>
  );
}

function LimitStepper({ minutes, onChange }: { minutes: number; onChange: (m: number) => void }) {
  const [value, setValue] = useState(minutes);
  useEffect(() => setValue(minutes), [minutes]);
  const clamp = (m: number) => Math.max(5, Math.min(480, m));
  return (
    <div className="flex items-center justify-between rounded-lg border p-2">
      <span className="text-sm text-muted-foreground">Daily limit</span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => onChange(clamp(value - 5))}>
          −
        </Button>
        <span className="w-14 text-center text-sm font-medium">{value}m</span>
        <Button variant="outline" size="sm" onClick={() => onChange(clamp(value + 5))}>
          +
        </Button>
      </div>
    </div>
  );
}

export default App;
