
import { useState, useEffect, useRef } from 'react';
import { idb, registerPendingWrite, markFlushed } from '@/services/idb';

export function useDebouncedIdb(
  key: string,
  value: unknown,
  skip: boolean,
  deps: React.DependencyList,
  showToastFn?: (_msg: string, _type: string, _opts?: { retryAction?: () => void; persistent?: boolean }) => void
): void {
  useEffect(() => {
    if (skip) return;
    const registeredAt = registerPendingWrite(key, value);
    const t = setTimeout(() => {
      idb.set(key, value)
        .then(() => markFlushed(key, registeredAt))
        .catch((err: unknown) => {
          if (err instanceof Error && err.name === 'QuotaExceededError' && typeof showToastFn === 'function')
            showToastFn('Storage limit reached! Export your data and clear old records.', 'error', { persistent: true });
        });
    }, 300);
    return () => {
      clearTimeout(t);
    };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
}

export function useFocusTrap(
  ref: React.RefObject<HTMLElement | null>,
  isActive: boolean
): void {
  useEffect(() => {
    if (!isActive) return;
    let previouslyFocused: HTMLElement | null = null;
    let handleKeyDown: ((_e: KeyboardEvent) => void) | null = null;
    const raf = requestAnimationFrame(() => {
      if (!ref.current) return;
      previouslyFocused = document.activeElement as HTMLElement | null;
      const focusableSelectors =
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
      const focusableElements = Array.from(ref.current.querySelectorAll<HTMLElement>(
        focusableSelectors
      )).filter(el =>
        el.offsetParent !== null || el.getClientRects().length > 0 || el === document.activeElement
      );
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (firstElement) firstElement.focus();
      handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Tab') return;
        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            lastElement?.focus();
            e.preventDefault();
          }
        } else {
          if (document.activeElement === lastElement) {
            firstElement?.focus();
            e.preventDefault();
          }
        }
      };
      document.addEventListener('keydown', handleKeyDown);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (handleKeyDown) document.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function')
        setTimeout(() => previouslyFocused?.focus(), 0);
    };
  }, [isActive, ref]);
}

export function useStableHandlers<T extends Record<string, (..._args: never[]) => unknown>>(
  handlers: T
): T {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  const [stable] = useState<T>(() => {
    const keys = Object.keys(handlers) as (keyof T & string)[];
    const stableObj = {} as Record<string, (..._args: never[]) => unknown>;
    for (const key of keys) {
      stableObj[key] = (...args: never[]) => {
        const latestHandler = handlersRef.current[key] as ((..._a: never[]) => unknown) | undefined;
        return latestHandler?.(...args);
      };
    }
    return stableObj as T;
  });
  return stable;
}
