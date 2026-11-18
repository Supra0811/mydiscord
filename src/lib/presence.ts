import { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from './firebase';

export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'offline';

const HEARTBEAT_MS = 20_000;
const STALE_TIMEOUT_MS = 50_000;
const IDLE_AFTER_MS = 5 * 60_000;
const STATUS_STORAGE_KEY = 'preferred-presence-status';

export type PresenceSnapshot = {
  status?: string;
  lastSeenAt?: unknown;
};

function toMillis(value: unknown): number {
  if (typeof value === 'number') return value;
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function getEffectiveStatus(data?: PresenceSnapshot | null): PresenceStatus {
  if (!data?.status || data.status === 'offline') return 'offline';

  const lastSeen = toMillis(data.lastSeenAt);
  // Sem lastSeenAt (sessões antigas) ou sem heartbeat recente => offline
  if (!lastSeen || Date.now() - lastSeen > STALE_TIMEOUT_MS) {
    return 'offline';
  }

  if (data.status === 'idle' || data.status === 'dnd') return data.status;
  return 'online';
}

export function loadPreferredStatus(): PresenceStatus {
  const saved = localStorage.getItem(STATUS_STORAGE_KEY);
  if (saved === 'online' || saved === 'idle' || saved === 'dnd' || saved === 'offline') {
    return saved;
  }
  return 'online';
}

export async function markUserOffline(userId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', userId), {
      status: 'offline',
      lastSeenAt: serverTimestamp(),
    });
  } catch {
    /* ignorar erro se já estiver desconectado */
  }
}

export function usePresenceHeartbeat(userId?: string) {
  const [preferredStatus, setPreferredStatusState] = useState<PresenceStatus>(() =>
    loadPreferredStatus()
  );
  const preferredRef = useRef<PresenceStatus>(preferredStatus);
  const isAutoIdleRef = useRef(false);
  const lastActivityRef = useRef(Date.now());

  preferredRef.current = preferredStatus;

  const publishStatus = async (uid: string, nextStatus: PresenceStatus) => {
    try {
      await updateDoc(doc(db, 'users', uid), {
        status: nextStatus,
        lastSeenAt: serverTimestamp(),
      });
    } catch {
      /* erro transitório de rede */
    }
  };

  const setPreferredStatus = (next: PresenceStatus) => {
    localStorage.setItem(STATUS_STORAGE_KEY, next);
    setPreferredStatusState(next);
    preferredRef.current = next;
    isAutoIdleRef.current = false;
    lastActivityRef.current = Date.now();
    if (userId) {
      void publishStatus(userId, next);
    }
  };

  useEffect(() => {
    if (!userId) return;

    const currentEffective = (): PresenceStatus => {
      if (preferredRef.current !== 'online') return preferredRef.current;
      return isAutoIdleRef.current ? 'idle' : 'online';
    };

    void publishStatus(userId, currentEffective());

    const handleActivity = () => {
      lastActivityRef.current = Date.now();
      if (isAutoIdleRef.current && preferredRef.current === 'online') {
        isAutoIdleRef.current = false;
        void publishStatus(userId, 'online');
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleActivity();
        void publishStatus(userId, currentEffective());
      }
    };

    const handleUnload = () => {
      void publishStatus(userId, 'offline');
    };

    const timer = window.setInterval(() => {
      if (
        preferredRef.current === 'online' &&
        !isAutoIdleRef.current &&
        Date.now() - lastActivityRef.current > IDLE_AFTER_MS
      ) {
        isAutoIdleRef.current = true;
      }
      void publishStatus(userId, currentEffective());
    }, HEARTBEAT_MS);

    window.addEventListener('pointerdown', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [userId]);

  return { preferredStatus, setPreferredStatus };
}