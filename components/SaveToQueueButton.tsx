import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { AddToQueueResult } from '@/lib/storage';

const FEEDBACK: Record<AddToQueueResult, string> = {
  added: 'Saved to your queue ✓',
  duplicate: 'Already in your queue',
  full: 'Queue is full (30). Remove something in the popup first.',
};

export interface SaveToQueueButtonProps {
  onSave: () => Promise<AddToQueueResult>;
}

/** Floating watch-page button that saves the current video to the private queue. */
export function SaveToQueueButton({ onSave }: SaveToQueueButtonProps) {
  const [feedback, setFeedback] = useState<AddToQueueResult | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const id = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(id);
  }, [feedback]);

  return (
    <div className="fixed right-4 bottom-4 z-[2147483647] flex flex-col items-end gap-2">
      {feedback && (
        <p className="max-w-64 rounded-md border bg-background p-2 text-xs text-foreground shadow-lg">
          {FEEDBACK[feedback]}
        </p>
      )}
      <Button
        size="sm"
        variant="outline"
        className="shadow-lg"
        onClick={async () => setFeedback(await onSave())}
      >
        Save to PurposeTube Queue
      </Button>
    </div>
  );
}
