import { Button } from '@/components/ui/button';

export interface ShortsBlockedOverlayProps {
  onGoBack: () => void;
  onOpenQueue: () => void;
  onLeave: () => void;
}

/** Full-screen block for `/shorts/*` pages. Deliberately has no way to play the Short. */
export function ShortsBlockedOverlay({ onGoBack, onOpenQueue, onLeave }: ShortsBlockedOverlayProps) {
  return (
    <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-background/95 p-4 text-foreground backdrop-blur-md">
      <div className="w-full max-w-md space-y-4 rounded-xl border bg-background p-6 shadow-2xl">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">Shorts are turned off</h2>
          <p className="text-sm text-muted-foreground">
            PurposeTube blocks YouTube Shorts. Pick something from your queue instead.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button className="flex-1" onClick={onOpenQueue}>
            Open Queue
          </Button>
          <Button variant="outline" onClick={onGoBack}>
            Go back
          </Button>
          <Button variant="outline" onClick={onLeave}>
            Leave YouTube
          </Button>
        </div>
      </div>
    </div>
  );
}
