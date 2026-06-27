import { useEffect, useState } from 'react';
import type { WxtStorageItem } from '#imports';

/** Subscribe a React component to a WXT storage item. Re-renders on external changes. */
export function useStorageItem<T>(
  item: WxtStorageItem<T, Record<string, unknown>>,
): [T | null, (value: T) => Promise<void>] {
  const [value, setValue] = useState<T | null>(null);

  useEffect(() => {
    let active = true;
    item.getValue().then((v) => active && setValue(v));
    const unwatch = item.watch((v) => setValue(v));
    return () => {
      active = false;
      unwatch();
    };
  }, [item]);

  return [value, (v: T) => item.setValue(v)];
}
