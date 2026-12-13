import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { formatDuration } from '@/lib/time';
import type { VideoMeta } from '@/lib/youtube';

const MIN_INTENT_CHARS = 3;

export interface IntentOverlayProps {
  meta: VideoMeta;
  /** Daily budget left, in seconds. */
  remainingSeconds: number;
  /** Cooldown length in seconds (15 standard, 3 from queue). */
  cooldownSeconds: number;
  /** True once today's budget is spent — blocks approval of this new video. */
  budgetExhausted: boolean;
  onStart: (intent: string) => void;
  onSaveToQueue: () => void;
  /** Optional notice under the secondary button (e.g. "Queue is full"). */
  notice?: string;
}

/** Centered modal gate shown before an unapproved video may play. */
export function IntentOverlay({
  meta,
  remainingSeconds,
  cooldownSeconds,
  budgetExhausted,
  onStart,
  onSaveToQueue,
  notice,
}: IntentOverlayProps) {
  const [intent, setIntent] = useState('');
  const [countdown, setCountdown] = useState(cooldownSeconds);
  const inputRef = useRef<HTMLInputElement>(null);

  const countingDown = countdown > 0;

  useEffect(() => {
    if (!countingDown) return;
    const id = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [countingDown]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const intentOk = intent.replace(/\s/g, '').length >= MIN_INTENT_CHARS;
  const canStart = intentOk && countdown === 0 && !budgetExhausted;

  return (
    <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-background/95 p-4 text-foreground backdrop-blur-md">
      <div className="w-full max-w-md space-y-4 rounded-xl border bg-background p-6 shadow-2xl">
        <div className="flex gap-3">
          {meta.thumbnailUrl && (
            <img
              src={meta.thumbnailUrl}
              alt=""
              className="h-16 w-28 shrink-0 rounded-md object-cover"
            />
          )}
          <div className="min-w-0">
            <h2 className="line-clamp-2 text-sm font-semibold">{meta.title || 'This video'}</h2>
            <p className="truncate text-xs text-muted-foreground">{meta.channelName}</p>
            {meta.durationText && (
              <p className="text-xs text-muted-foreground">{meta.durationText}</p>
            )}
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          {formatDuration(remainingSeconds)} of daily budget remaining
        </p>

        {budgetExhausted ? (
          <p className="rounded-md bg-muted p-3 text-sm">
            Your daily budget is used. You can finish or replay videos you already chose, but new
            videos are available tomorrow.
          </p>
        ) : (
          <label className="block space-y-1">
            <span className="text-sm font-medium">Why are you watching this?</span>
            <input
              ref={inputRef}
              type="text"
              value={intent}
              onChange={(e) => setIntent(e.target.value)}
              placeholder="A reason, in a few words…"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            />
          </label>
        )}

        <div className="flex items-center gap-2">
          <Button className="flex-1" disabled={!canStart} onClick={() => onStart(intent.trim())}>
            {budgetExhausted
              ? 'Budget used'
              : countdown > 0
                ? `Start video (${countdown}s)`
                : 'Start video'}
          </Button>
          <Button variant="outline" onClick={onSaveToQueue}>
            Save to Queue Instead
          </Button>
        </div>

        {notice && <p className="text-xs text-destructive">{notice}</p>}
      </div>
    </div>
  );
}
