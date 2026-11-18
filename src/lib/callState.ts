export const CALL_STALE_AFTER_MS = 90_000;
export const CALL_HEARTBEAT_INTERVAL_MS = 25_000;

export type CallState = {
  callId: string;
  callerId: string;
  kind: 'audio' | 'video';
  status: 'ringing' | 'accepted' | 'declined' | 'ended';
  createdAt?: unknown;
  heartbeatAt?: unknown;
};

function timestampMillis(value: unknown): number {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function isCallStale(call: CallState | null | undefined, now = Date.now()): boolean {
  if (!call || !['ringing', 'accepted'].includes(call.status)) return false;
  const lastActivity = timestampMillis(call.heartbeatAt) || timestampMillis(call.createdAt);
  return lastActivity > 0 && now - lastActivity > CALL_STALE_AFTER_MS;
}
