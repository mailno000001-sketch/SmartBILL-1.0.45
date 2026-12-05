import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useIdleTimeout } from '@/components/smartbill/useIdleTimeout';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useIdleTimeout — timer', () => {
  it('fires the timeout callback after the default 30 minutes', () => {
    const onTimeout = vi.fn();
    const showToast = vi.fn();
    renderHook(() => useIdleTimeout(false, showToast, onTimeout));
    act(() => { vi.advanceTimersByTime(30 * 60 * 1000 - 100); });
    expect(onTimeout).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(200); });
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(
      'Signed out of Google Drive after inactivity (your data is safe on this machine).',
      'warning',
      { persistent: true },
    );
  });

  it('honors a custom timeout from localStorage (smartbill_idle_timeout_ms)', () => {
    localStorage.setItem('smartbill_idle_timeout_ms', String(60_000)); 
    const onTimeout = vi.fn();
    renderHook(() => useIdleTimeout(false, vi.fn(), onTimeout));
    act(() => { vi.advanceTimersByTime(59_000); });
    expect(onTimeout).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it('does NOT fire when timeout is 0 (disabled)', () => {
    localStorage.setItem('smartbill_idle_timeout_ms', '0');
    const onTimeout = vi.fn();
    renderHook(() => useIdleTimeout(false, vi.fn(), onTimeout));
    act(() => { vi.advanceTimersByTime(60 * 60 * 1000); });
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('does NOT install the timer while isAppLoading=true', () => {
    const onTimeout = vi.fn();
    renderHook(() => useIdleTimeout(true, vi.fn(), onTimeout));
    act(() => { vi.advanceTimersByTime(60 * 60 * 1000); });
    expect(onTimeout).not.toHaveBeenCalled();
  });
});

describe('useIdleTimeout — reset on activity', () => {
  it('resets the timer on mousedown', () => {
    const onTimeout = vi.fn();
    renderHook(() => useIdleTimeout(false, vi.fn(), onTimeout));
    act(() => { vi.advanceTimersByTime(29 * 60 * 1000); }); 
    act(() => { window.dispatchEvent(new Event('mousedown')); });
    act(() => { vi.advanceTimersByTime(29 * 60 * 1000); }); 
    expect(onTimeout).not.toHaveBeenCalled(); 
  });

  it('resets the timer on keydown', () => {
    const onTimeout = vi.fn();
    renderHook(() => useIdleTimeout(false, vi.fn(), onTimeout));
    act(() => { vi.advanceTimersByTime(29 * 60 * 1000); });
    act(() => { window.dispatchEvent(new Event('keydown')); });
    act(() => { vi.advanceTimersByTime(29 * 60 * 1000); });
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('resets the timer on touchstart', () => {
    const onTimeout = vi.fn();
    renderHook(() => useIdleTimeout(false, vi.fn(), onTimeout));
    act(() => { vi.advanceTimersByTime(29 * 60 * 1000); });
    act(() => { window.dispatchEvent(new Event('touchstart')); });
    act(() => { vi.advanceTimersByTime(29 * 60 * 1000); });
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('resets the timer on scroll', () => {
    const onTimeout = vi.fn();
    renderHook(() => useIdleTimeout(false, vi.fn(), onTimeout));
    act(() => { vi.advanceTimersByTime(29 * 60 * 1000); });
    act(() => { window.dispatchEvent(new Event('scroll')); });
    act(() => { vi.advanceTimersByTime(29 * 60 * 1000); });
    expect(onTimeout).not.toHaveBeenCalled();
  });
});

describe('useIdleTimeout — cleanup', () => {
  it('removes event listeners on unmount', () => {
    const onTimeout = vi.fn();
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useIdleTimeout(false, vi.fn(), onTimeout));
    unmount();
    const calls = removeSpy.mock.calls.map(c => c[0]);
    expect(calls).toEqual(expect.arrayContaining(['mousedown', 'keydown', 'touchstart', 'scroll']));
    removeSpy.mockRestore();
  });

  it('does not fire timeout after unmount', () => {
    const onTimeout = vi.fn();
    const { unmount } = renderHook(() => useIdleTimeout(false, vi.fn(), onTimeout));
    unmount();
    act(() => { vi.advanceTimersByTime(60 * 60 * 1000); });
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('uses the latest onTimeout callback (ref pattern)', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      ({ cb }) => useIdleTimeout(false, vi.fn(), cb),
      { initialProps: { cb: first } },
    );
    rerender({ cb: second });
    act(() => { vi.advanceTimersByTime(31 * 60 * 1000); });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe('useIdleTimeout — SSR guard (typeof window === "undefined")', () => {
  it('effect returns early when window is undefined (SSR)', async () => {
    const capturedCallbacks: Array<() => void> = [];
    const actualReact = await vi.importActual('react');
    vi.resetModules();
    vi.doMock('react', () => ({
      ...actualReact,
      useEffect: (cb: () => void) => { capturedCallbacks.push(cb); },
      useRef: (v: unknown) => ({ current: v }),
    }));
    const { useIdleTimeout: ssrHook } = await import('@/components/smartbill/useIdleTimeout');
    const origDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { get: () => undefined, configurable: true });
    try {
      ssrHook(false, vi.fn(), vi.fn());
      expect(capturedCallbacks.length).toBeGreaterThanOrEqual(2);
      expect(() => capturedCallbacks[1]()).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, 'window', origDescriptor as PropertyDescriptor);
      vi.doUnmock('react');
      vi.resetModules();
    }
  });
});

describe('useIdleTimeout — triggerIdle catch blocks', () => {
  it('does not crash when onTimeout throws (try/catch)', () => {
    vi.useFakeTimers();
    const onTimeout = vi.fn(() => { throw new Error('onTimeout crashed'); });
    const showToast = vi.fn();
    renderHook(() => useIdleTimeout(false, showToast, onTimeout));
    expect(() => act(() => { vi.advanceTimersByTime(31 * 60 * 1000); })).not.toThrow();
    expect(showToast).toHaveBeenCalledWith(
      'Signed out of Google Drive after inactivity (your data is safe on this machine).',
      'warning',
      { persistent: true },
    );
    vi.useRealTimers();
  });

  it('does not crash when showToast throws (try/catch)', () => {
    vi.useFakeTimers();
    const onTimeout = vi.fn();
    const showToast = vi.fn(() => { throw new Error('showToast crashed'); });
    renderHook(() => useIdleTimeout(false, showToast, onTimeout));
    expect(() => act(() => { vi.advanceTimersByTime(31 * 60 * 1000); })).not.toThrow();
    expect(onTimeout).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
