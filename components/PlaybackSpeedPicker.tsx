import { Button } from '@/components/ui/button';

export const PLAYBACK_RATES = [1, 1.25, 1.5, 1.75, 2] as const;

export interface PlaybackSpeedPickerProps {
  rate: number;
  onChange: (rate: number) => void;
}

export function PlaybackSpeedPicker({ rate, onChange }: PlaybackSpeedPickerProps) {
  return (
    <div role="group" aria-label="Playback speed" className="flex gap-1 rounded-lg border bg-background p-1 shadow-lg">
      {PLAYBACK_RATES.map((option) => (
        <Button
          key={option}
          size="xs"
          variant={option === rate ? 'default' : 'ghost'}
          aria-pressed={option === rate}
          onClick={() => onChange(option)}
        >
          {option}×
        </Button>
      ))}
    </div>
  );
}
