'use client';
import { useEffect } from 'react';
import { useAppLockStore } from '../useAppLockStore';
import type { AppLockStatus } from '../useAppLockStore';

export function useAutoLockIdle(status: AppLockStatus, minutes: number): void {
  useEffect(() => {
    if (status !== 'unlocked') return undefined;
    if (typeof window === 'undefined') return undefined;
    if (!Number.isFinite(minutes) || minutes <= 0) return undefined;
    const timeoutMs = minutes * 60_000;

    const lockNow = useAppLockStore.getState().lockNow;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        try { lockNow(); } catch {  }
      }, timeoutMs);
    };

    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((evt) => {
      if (evt === 'scroll') window.addEventListener(evt, schedule, { passive: true });
      else window.addEventListener(evt, schedule);
    });
    schedule();

    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((evt) => window.removeEventListener(evt, schedule));
    };
  }, [status, minutes]);
}
