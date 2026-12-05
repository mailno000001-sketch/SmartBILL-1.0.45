'use client';
import { useEffect, useRef } from 'react';

export function useIdleTimeout(isAppLoading: boolean, showToast: (_msg: string, _type?: string, _opts?: { persistent?: boolean }) => void, onTimeout: () => void) {
  const onTimeoutRef = useRef(onTimeout);
  useEffect(() => { onTimeoutRef.current = onTimeout; }, [onTimeout]);
  useEffect(() => {
    if (isAppLoading) return;
    if (typeof window === 'undefined') return;
    let timeoutMs = 30 * 60 * 1000; 
    try {
      const stored = parseInt(window.localStorage.getItem('smartbill_idle_timeout_ms') || '', 10);
      if (Number.isFinite(stored) && stored >= 0) timeoutMs = stored;
    } catch {  }
    if (timeoutMs === 0) return; 
    let timer: ReturnType<typeof setTimeout> | null = null;
    const reset = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(triggerIdle, timeoutMs);
    };
    const triggerIdle = () => {
      try { onTimeoutRef.current(); } catch {  }
      try {
        showToast('Signed out of Google Drive after inactivity (your data is safe on this machine).', 'warning', { persistent: true });
      } catch {  }
    };
    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach(evt => {
      if (evt === 'scroll') window.addEventListener(evt, reset, { passive: true });
      else window.addEventListener(evt, reset);
    });
    reset();
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach(evt => window.removeEventListener(evt, reset));
    };
  }, [isAppLoading, showToast]);
}
