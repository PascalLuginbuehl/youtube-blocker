import {
  getTodayUsage,
  addUsageSeconds,
  getRemainingSeconds,
  addToQueue,
  removeFromQueue,
  clearQueue,
  getApproval,
  approveVideo,
  touchApproval,
  markCompleted,
} from '@/lib/storage';

/**
 * Storage helpers that read, change and write a value. Only the background runs
 * them, so writes from different tabs and pages can't overwrite each other.
 */
const STORAGE_OPERATIONS = {
  getTodayUsage,
  addUsageSeconds,
  getRemainingSeconds,
  addToQueue,
  removeFromQueue,
  clearQueue,
  getApproval,
  approveVideo,
  touchApproval,
  markCompleted,
};

type StorageOperations = typeof STORAGE_OPERATIONS;
type StorageOperation = keyof StorageOperations;

export type StorageRequest = {
  [Op in StorageOperation]: { type: 'storage'; operation: Op; args: Parameters<StorageOperations[Op]> };
}[StorageOperation];

type StorageResponse = { ok: true; value: unknown } | { ok: false; error: string };

export function isStorageRequest(value: unknown): value is StorageRequest {
  if (typeof value !== 'object' || value === null) return false;
  const { type, operation, args } = value as Partial<Record<'type' | 'operation' | 'args', unknown>>;
  return (
    type === 'storage' &&
    typeof operation === 'string' &&
    Object.hasOwn(STORAGE_OPERATIONS, operation) &&
    Array.isArray(args)
  );
}

export async function handleStorageRequest(request: StorageRequest): Promise<StorageResponse> {
  const run = STORAGE_OPERATIONS[request.operation] as (...args: unknown[]) => Promise<unknown>;
  try {
    return { ok: true, value: await run(...request.args) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Runs a storage operation in the background and resolves with its result. */
export async function requestStorage<Op extends StorageOperation>(
  operation: Op,
  ...args: Parameters<StorageOperations[Op]>
): Promise<Awaited<ReturnType<StorageOperations[Op]>>> {
  const response = (await browser.runtime.sendMessage({ type: 'storage', operation, args })) as StorageResponse;
  if (!response.ok) throw new Error(`PurposeTube storage ${operation} failed: ${response.error}`);
  return response.value as Awaited<ReturnType<StorageOperations[Op]>>;
}
