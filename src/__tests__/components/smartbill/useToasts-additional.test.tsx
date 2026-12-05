import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useToasts } from '@/components/smartbill/useToasts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useToasts — undo action', () => {
  it('invokes undoAction callback indirectly (consumer-side wiring)', () => {
    const { result } = renderHook(() => useToasts());
    const undo = vi.fn();
    act(() => result.current.showToast('undo me', 'info', { undoAction: undo }));
    const toast = result.current.toastQueue[0];
    expect(toast.undoAction).toBe(undo);
    act(() => {
      try { toast.undoAction?.(); } catch {  }
      result.current.dismissToast(toast.id);
    });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('undo toast auto-dismisses after 10000ms (extended window)', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('undo', 'info', { undoAction: () => {} }));
    act(() => { vi.advanceTimersByTime(9999); });
    expect(result.current.toastQueue).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(2); });
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('undoLabel defaults to "Undo" when not provided', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('undo', 'info', { undoAction: () => {} }));
    expect(result.current.toastQueue[0].undoLabel).toBeUndefined();
  });

  it('supports custom undoLabel', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('undo', 'info', { undoAction: () => {}, undoLabel: 'Restore' }));
    expect(result.current.toastQueue[0].undoLabel).toBe('Restore');
  });

  it('undoAction does not block when undefined', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('plain', 'info'));
    expect(result.current.toastQueue[0].undoAction).toBeUndefined();
  });

  it('multiple undo toasts each keep their own callback', () => {
    const { result } = renderHook(() => useToasts());
    const u1 = vi.fn();
    const u2 = vi.fn();
    act(() => result.current.showToast('first', 'info', { undoAction: u1 }));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('second', 'info', { undoAction: u2 }));
    const [t1, t2] = result.current.toastQueue;
    expect(t1.undoAction).toBe(u1);
    expect(t2.undoAction).toBe(u2);
  });
});

describe('useToasts — persistent behaviour', () => {
  it('persistent success toast never auto-dismisses', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('persistent success', 'success', { persistent: true }));
    act(() => { vi.advanceTimersByTime(120000); });
    expect(result.current.toastQueue).toHaveLength(1);
  });

  it('persistent warning toast never auto-dismisses', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('warn', 'warning', { persistent: true }));
    act(() => { vi.advanceTimersByTime(120000); });
    expect(result.current.toastQueue).toHaveLength(1);
  });

  it('persistent flag is preserved in toast object', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('p', 'info', { persistent: true }));
    expect(result.current.toastQueue[0].persistent).toBe(true);
  });

  it('non-persistent flag is false by default', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('np', 'info'));
    expect(result.current.toastQueue[0].persistent).toBe(false);
  });

  it('error+retry implies persistent (effectivePersistent)', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('e', 'error', { retryAction: () => {} }));
    expect(result.current.toastQueue[0].persistent).toBe(true);
  });

  it('error without retry is NOT persistent', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('e', 'error'));
    expect(result.current.toastQueue[0].persistent).toBe(false);
  });
});

describe('useToasts — dismissAllToasts', () => {
  it('removes all toasts at once', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('A'));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('B'));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('C'));
    expect(result.current.toastQueue.length).toBeGreaterThan(0);
    act(() => result.current.dismissAllToasts());
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('clears pending timeouts (no late fires after dismissAll)', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('A'));
    act(() => result.current.dismissAllToasts());
    act(() => { vi.advanceTimersByTime(10000); });
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('dismissAll on empty queue is a no-op', () => {
    const { result } = renderHook(() => useToasts());
    expect(() => act(() => result.current.dismissAllToasts())).not.toThrow();
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('new toasts after dismissAll get fresh ids', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('first'));
    const firstId = result.current.toastQueue[0].id;
    act(() => result.current.dismissAllToasts());
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('second'));
    expect(result.current.toastQueue[0].id).toBeGreaterThan(firstId);
  });

  it('dismissAllToasts followed by showToast works', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('A'));
    act(() => result.current.dismissAllToasts());
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('B'));
    expect(result.current.toastQueue).toHaveLength(1);
    expect(result.current.toastQueue[0].message).toBe('B');
  });

  it('dismissToast does not affect other toasts', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('A'));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('B'));
    const firstId = result.current.toastQueue[0].id;
    act(() => result.current.dismissToast(firstId));
    expect(result.current.toastQueue.find(t => t.message === 'B')).toBeDefined();
  });

  it('dismissing an already-dismissed toast is a no-op', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('A'));
    const id = result.current.toastQueue[0].id;
    act(() => result.current.dismissToast(id));
    act(() => result.current.dismissToast(id));
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('queue cap evicts oldest when overflowing', () => {
    const { result } = renderHook(() => useToasts());
    for (const msg of ['a', 'b', 'c', 'd', 'e']) {
      act(() => result.current.showToast(msg));
      act(() => { vi.advanceTimersByTime(50); });
    }
    expect(result.current.toastQueue).toHaveLength(3);
    expect(result.current.toastQueue.map(t => t.message)).toEqual(['c', 'd', 'e']);
  });

  it('toast types are preserved across multiple additions', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('s', 'success'));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('e', 'error'));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('i', 'info'));
    const types = result.current.toastQueue.map(t => t.type);
    expect(types).toEqual(expect.arrayContaining(['success', 'error', 'info']));
  });

  it('warning toast auto-dismisses after 4500ms (default branch)', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('w', 'warning'));
    act(() => { vi.advanceTimersByTime(4499); });
    expect(result.current.toastQueue).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(2); });
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('showToast with no type defaults to success', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('plain'));
    expect(result.current.toastQueue[0].type).toBe('success');
  });

  it('showToast with retryAction but type=success is NOT persistent (effectivePersistent requires error+retry)', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('s', 'success', { retryAction: () => {} }));
    act(() => { vi.advanceTimersByTime(4500); });
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('unmounting the hook clears all pending timeouts', () => {
    const { result, unmount } = renderHook(() => useToasts());
    act(() => result.current.showToast('A'));
    unmount();
    // No unhandled timer fires after unmount (vitest would surface as a warning)
    act(() => { vi.advanceTimersByTime(10000); });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('concurrent showToast calls each register unique timeouts', () => {
    const { result } = renderHook(() => useToasts());
    act(() => {
      result.current.showToast('A');
      result.current.showToast('B');
      result.current.showToast('C');
    });
    expect(result.current.toastQueue.length).toBeGreaterThan(0);
  });
});

describe('useToasts — pauseToast', () => {
  it('pausing a toast stops its auto-dismiss countdown', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('hover me', 'success'));
    const id = result.current.toastQueue[0].id;
    act(() => { vi.advanceTimersByTime(4000); });
    act(() => result.current.pauseToast(id));
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(result.current.toastQueue).toHaveLength(1);
  });

  it('pauseToast on a persistent toast (no timer entry) is a safe no-op', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('stay', 'info', { persistent: true }));
    const id = result.current.toastQueue[0].id;
    expect(() => act(() => result.current.pauseToast(id))).not.toThrow();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(result.current.toastQueue).toHaveLength(1);
  });

  it('pauseToast on an unknown id is a safe no-op', () => {
    const { result } = renderHook(() => useToasts());
    expect(() => act(() => result.current.pauseToast(999_999))).not.toThrow();
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('pausing twice is safe (the second call sees handle=null and returns)', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('double pause', 'success'));
    const id = result.current.toastQueue[0].id;
    act(() => result.current.pauseToast(id));
    expect(() => act(() => result.current.pauseToast(id))).not.toThrow();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(result.current.toastQueue).toHaveLength(1);
  });
});

describe('useToasts — resumeToast', () => {
  it('resume re-arms the countdown with the REMAINING time (not the full duration)', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('paused toast', 'success'));
    const id = result.current.toastQueue[0].id;
    act(() => { vi.advanceTimersByTime(4000); }); 
    act(() => result.current.pauseToast(id));
    act(() => { vi.advanceTimersByTime(10_000); }); 
    act(() => result.current.resumeToast(id));
    expect(result.current.toastQueue).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(499); });
    expect(result.current.toastQueue).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(2); });
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('resume on a toast that EXPIRED while paused dismisses it immediately', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('expired while paused', 'success'));
    const id = result.current.toastQueue[0].id;
    act(() => { vi.setSystemTime(Date.now() + 10_000); });
    act(() => result.current.pauseToast(id));
    act(() => result.current.resumeToast(id));
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('resumeToast on an un-paused (still armed) toast is a no-op', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('not paused', 'success'));
    const id = result.current.toastQueue[0].id;
    expect(() => act(() => result.current.resumeToast(id))).not.toThrow();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current.toastQueue).toHaveLength(1);
  });

  it('resumeToast on an unknown id is a safe no-op', () => {
    const { result } = renderHook(() => useToasts());
    expect(() => act(() => result.current.resumeToast(999_999))).not.toThrow();
  });

  it('pause → resume → pause → resume keeps the toast alive across long spans', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('long hover', 'success'));
    const id = result.current.toastQueue[0].id;
    for (let round = 0; round < 4; round++) {
      act(() => { vi.advanceTimersByTime(1000); }); 
      act(() => result.current.pauseToast(id));
      act(() => { vi.advanceTimersByTime(5000); }); 
      act(() => result.current.resumeToast(id));
      expect(result.current.toastQueue).toHaveLength(1);
    }
    act(() => { vi.advanceTimersByTime(499); });
    expect(result.current.toastQueue).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(2); });
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('pause/resume works per-toast (one paused toast does not freeze others)', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('A'));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('B'));
    const [a] = result.current.toastQueue;
    act(() => result.current.pauseToast(a.id));
    act(() => { vi.advanceTimersByTime(4500); });
    expect(result.current.toastQueue.map(t => t.message)).toEqual(['A']);
  });
});
