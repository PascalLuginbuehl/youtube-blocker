import { Button } from '@/components/ui/button';

export interface EndPanelProps {
  onReplay: () => void;
  onBackToQueue: () => void;
  onLeave: () => void;
  onDismiss: () => void;
}

/** Small non-blocking panel shown when an approved video finishes. No autoplay. */
export function EndPanel({ onReplay, onBackToQueue, onLeave, onDismiss }: EndPanelProps) {
  return (
    <div className="fixed bottom-4 right-4 z-[2147483647] w-64 space-y-2 rounded-xl border bg-background p-4 text-foreground shadow-2xl">
      <div className="flex items-start justify-between">
        <p className="text-sm font-semibold">Finished 🎉</p>
        <button
          onClick={onDismiss}
          aria-label="Dismiss"
          className="text-muted-foreground hover:text-foreground"
        >
          ✕
        </button>
      </div>
      <Button size="sm" className="w-full" onClick={onReplay}>
        Replay this video
      </Button>
      <Button size="sm" variant="outline" className="w-full" onClick={onBackToQueue}>
        Back to Queue
      </Button>
      <Button size="sm" variant="outline" className="w-full" onClick={onLeave}>
        Leave YouTube
      </Button>
    </div>
  );
}
