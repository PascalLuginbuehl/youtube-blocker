export type RuntimeMessage = { type: 'leave-youtube' } | { type: 'open-queue' };

const MESSAGE_TYPES: ReadonlySet<string> = new Set<RuntimeMessage['type']>(['leave-youtube', 'open-queue']);

export function isRuntimeMessage(value: unknown): value is RuntimeMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string' &&
    MESSAGE_TYPES.has((value as { type: string }).type)
  );
}

export async function sendRuntimeMessage(message: RuntimeMessage): Promise<void> {
  await browser.runtime.sendMessage(message);
}
