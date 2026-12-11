import { useEffect } from 'react';

/** A short vibration, on phones that support it (Android; iPhones ignore it). */
export function buzz(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

/**
 * Keeps the screen on while `active`, so a phone does not lock while other players take
 * their turns. The browser drops the lock when the page is hidden, so it is taken again
 * each time the page becomes visible.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> } }).wakeLock;
    if (!active || !wl) return;
    let lock: WakeLockSentinelLike | null = null;
    let stopped = false;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      wl.request('screen').then(
        (l) => {
          if (stopped) void l.release();
          else lock = l;
        },
        () => {
          /* refused (e.g. battery saver): the screen just locks as normal */
        },
      );
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
