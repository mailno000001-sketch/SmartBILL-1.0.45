'use client';
import { useState, useRef, useCallback, useEffect } from 'react';
import type { Toast } from '@/types';
import { SB_TOAST_EVENT, type SbToastPayload } from './toastBridge';
import { useNotificationStore, type NotificationKind } from './useNotificationStore';

const DURATION_SUCCESS = 4500;
const DURATION_DEFAULT = 4500; 
const DURATION_ERROR = 15000;
const DURATION_UNDO = 10000;

const DEDUP_WINDOW_MS = 1000;

const MAX_TOASTS = 3;

type TimeoutHandle = ReturnType<typeof setTimeout>;

type ToastTimer = { handle: TimeoutHandle | null; expiresAt: number; remaining: number };

export function useToasts() {
  const [toastQueue, setToastQueue] = useState<Toast[]>([]);

  const toastIdRef = useRef(0);
  const lastToastRef = useRef<{ message: string; ts: number } | null>(null);
  const toastTimeouts = useRef<Map<number, ToastTimer>>(new Map());

  useEffect(() => {
    const timers = toastTimeouts.current;
    return () => {
      timers.forEach(t => { if (t.handle) clearTimeout(t.handle); });
      timers.clear();
    };
  }, []);

  const showToast = useCallback((message: string, type: string = 'success', opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => {
    const now = Date.now();
    const last = lastToastRef.current;
    if (last && last.message === message && now - last.ts < DEDUP_WINDOW_MS) {
      return;
    }
    lastToastRef.current = { message, ts: now };
    const kind: NotificationKind =
      type === 'success' || type === 'info' || type === 'warning' || type === 'error'
        ? (type as NotificationKind)
        : 'info';
    useNotificationStore.getState().push(message, kind);
    const id = ++toastIdRef.current;
    const { retryAction, retryLabel, persistent, undoAction, undoLabel } = opts ?? {};
    const isErrorWithRetry = type === 'error' && retryAction;
    const effectivePersistent = persistent || isErrorWithRetry;
    setToastQueue(prev => {
      const next = [...prev, { id, message, type: type as Toast['type'], retryAction, retryLabel, persistent: Boolean(effectivePersistent), undoAction, undoLabel }];
      if (next.length > MAX_TOASTS) {
        const dropped = next.slice(0, next.length - MAX_TOASTS);
        for (const d of dropped) {
          const t = toastTimeouts.current.get(d.id);
          if (t?.handle) { clearTimeout(t.handle); }
          toastTimeouts.current.delete(d.id);
        }
      }
      return next.slice(-MAX_TOASTS);
    });
    if (effectivePersistent) return;
    const duration = undoAction ? DURATION_UNDO : type === 'error' ? DURATION_ERROR : type === 'success' ? DURATION_SUCCESS : DURATION_DEFAULT;
    const expiresAt = Date.now() + duration;
    const handle = setTimeout(() => {
      toastTimeouts.current.delete(id);
      setToastQueue(prev => prev.filter(toast => toast.id !== id));
    }, duration);
    toastTimeouts.current.set(id, { handle, expiresAt, remaining: duration });
  }, []);

  useEffect(() => {
    const onBridgeToast = (e: Event) => {
      const detail = (e as CustomEvent<SbToastPayload>).detail;
      if (!detail || typeof detail.message !== 'string' || detail.message.length === 0) return;
      const type = typeof detail.type === 'string' && detail.type.length > 0 ? detail.type : 'info';
      showToast(detail.message, type);
    };
    window.addEventListener(SB_TOAST_EVENT, onBridgeToast as EventListener);
    return () => window.removeEventListener(SB_TOAST_EVENT, onBridgeToast as EventListener);
  }, [showToast]);

  const dismissToast = useCallback((id: number) => {
    const t = toastTimeouts.current.get(id);
    if (t?.handle) { clearTimeout(t.handle); }
    toastTimeouts.current.delete(id);
    setToastQueue(prev => prev.filter(toast => toast.id !== id));
  }, []);

  const dismissAllToasts = useCallback(() => {
    toastTimeouts.current.forEach(t => { if (t.handle) clearTimeout(t.handle); });
    toastTimeouts.current.clear();
    setToastQueue([]);
  }, []);

  const pauseToast = useCallback((id: number) => {
    const t = toastTimeouts.current.get(id);
    if (!t || !t.handle) return;
    clearTimeout(t.handle);
    const remaining = Math.max(0, t.expiresAt - Date.now());
    t.handle = null;
    t.remaining = remaining;
  }, []);

  const resumeToast = useCallback((id: number) => {
    const t = toastTimeouts.current.get(id);
    if (!t || t.handle) return;
    const remaining = t.remaining > 0 ? t.remaining : 0;
    if (remaining <= 0) {
      toastTimeouts.current.delete(id);
      setToastQueue(prev => prev.filter(toast => toast.id !== id));
      return;
    }
    t.expiresAt = Date.now() + remaining;
    t.handle = setTimeout(() => {
      toastTimeouts.current.delete(id);
      setToastQueue(prev => prev.filter(toast => toast.id !== id));
    }, remaining);
  }, []);

  return { toastQueue, showToast, dismissToast, dismissAllToasts, pauseToast, resumeToast };
}
