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

describe('useToasts — showToast', () => {
  it('adds a success toast', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('Saved!', 'success'));
    expect(result.current.toastQueue).toHaveLength(1);
    expect(result.current.toastQueue[0].message).toBe('Saved!');
    expect(result.current.toastQueue[0].type).toBe('success');
  });

  it('defaults to success type when type omitted', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('Hi'));
    expect(result.current.toastQueue[0].type).toBe('success');
  });

  it('increments toast id for each new toast', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('one'));
    act(() => result.current.showToast('two'));
    const ids = result.current.toastQueue.map(t => t.id);
    expect(ids[1]).toBeGreaterThan(ids[0]);
  });

  it('stores retryAction when provided', () => {
    const { result } = renderHook(() => useToasts());
    const retry = () => {};
    act(() => result.current.showToast('Failed', 'error', { retryAction: retry }));
    expect(result.current.toastQueue[0].retryAction).toBe(retry);
  });

  it('marks error+retryAction toasts as persistent', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('err', 'error', { retryAction: () => {} }));
    expect(result.current.toastQueue[0].persistent).toBe(true);
  });

  it('marks explicitly persistent toasts as persistent', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('p', 'info', { persistent: true }));
    expect(result.current.toastQueue[0].persistent).toBe(true);
  });

  it('stores undoAction + undoLabel', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('undo me', 'info', { undoAction: () => {}, undoLabel: 'Restore' }));
    expect(result.current.toastQueue[0].undoAction).toBeTypeOf('function');
    expect(result.current.toastQueue[0].undoLabel).toBe('Restore');
  });
});

describe('useToasts — dismissToast', () => {
  it('removes the toast with the given id', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('A'));
    act(() => result.current.showToast('B'));
    const firstId = result.current.toastQueue[0].id;
    act(() => result.current.dismissToast(firstId));
    expect(result.current.toastQueue.find(t => t.id === firstId)).toBeUndefined();
  });

  it('is a no-op for unknown id', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('A'));
    act(() => result.current.dismissToast(99999));
    expect(result.current.toastQueue).toHaveLength(1);
  });
});

describe('useToasts — dedup', () => {
  it('suppresses identical messages within 1 second', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('dup'));
    act(() => result.current.showToast('dup'));
    expect(result.current.toastQueue).toHaveLength(1);
  });

  it('allows the same message after 1 second', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('dup'));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('dup'));
    expect(result.current.toastQueue).toHaveLength(2);
  });

  it('allows different messages immediately', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('one'));
    act(() => result.current.showToast('two'));
    expect(result.current.toastQueue).toHaveLength(2);
  });
});

describe('useToasts — auto-dismiss', () => {
  it('auto-dismisses success toasts after 4500ms (SCAN-D HIGH-8 bumped from 3000ms)', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('ok', 'success'));
    expect(result.current.toastQueue).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(result.current.toastQueue).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(1500); });
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('auto-dismisses error toasts after 15000ms', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('err', 'error'));
    act(() => { vi.advanceTimersByTime(14000); });
    expect(result.current.toastQueue).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('auto-dismisses info toasts after 4500ms', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('info', 'info'));
    act(() => { vi.advanceTimersByTime(4500); });
    expect(result.current.toastQueue).toHaveLength(0);
  });

  it('auto-dismisses undo toasts after 10000ms', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('undo', 'info', { undoAction: () => {} }));
    act(() => { vi.advanceTimersByTime(9999); });
    expect(result.current.toastQueue).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(2); });
    expect(result.current.toastQueue).toHaveLength(0);
  });
});

describe('useToasts — persistent', () => {
  it('does not auto-dismiss persistent toasts', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('stay', 'info', { persistent: true }));
    act(() => { vi.advanceTimersByTime(60000); });
    expect(result.current.toastQueue).toHaveLength(1);
  });

  it('does not auto-dismiss error+retryAction toasts', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('err', 'error', { retryAction: () => {} }));
    act(() => { vi.advanceTimersByTime(60000); });
    expect(result.current.toastQueue).toHaveLength(1);
  });
});

describe('useToasts — queue cap', () => {
  it('caps the queue at 3 (newest 3)', () => {
    const { result } = renderHook(() => useToasts());
    act(() => result.current.showToast('A'));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('B'));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('C'));
    act(() => { vi.advanceTimersByTime(1100); });
    act(() => result.current.showToast('D'));
    expect(result.current.toastQueue).toHaveLength(3);
    expect(result.current.toastQueue.map(t => t.message)).toEqual(['B', 'C', 'D']);
  });
});
