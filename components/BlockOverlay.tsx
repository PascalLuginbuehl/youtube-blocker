import { useEffect, useState } from 'react';
import { formatDuration, secondsUntilMidnight } from '@/lib/time';

/** Full-screen overlay shown once the daily YouTube budget is spent. */
export function BlockOverlay() {
  const [resetIn, setResetIn] = useState(secondsUntilMidnight());

  useEffect(() => {
    const id = setInterval(() => setResetIn(secondsUntilMidnight()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="fixed inset-0 z-[2147483647] flex flex-col items-center justify-center gap-4 bg-background/95 text-foreground backdrop-blur-md">
      <div className="text-6xl">⏳</div>
      <h1 className="text-2xl font-semibold">You're out of YouTube time today</h1>
      <p className="text-muted-foreground">
        Your budget resets in <span className="font-medium text-foreground">{formatDuration(resetIn)}</span>.
      </p>
    </div>
  );
}
