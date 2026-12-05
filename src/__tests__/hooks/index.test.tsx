import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  useDebouncedIdb,
  useDebounce,
  useFocusTrap,
  useStableHandlers} from '@/hooks';
import * as idbModule from '@/services/idb';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useDebouncedIdb', () => {
  it('writes value to IDB after 300ms debounce', async () => {
    const setSpy = vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    renderHook(() => useDebouncedIdb('k1', { a: 1 }, false, [{ a: 1 }]));
    expect(setSpy).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(300); });
    expect(setSpy).toHaveBeenCalledWith('k1', { a: 1 });
    setSpy.mockRestore();
  });

  it('skips the write when skip=true', async () => {
    const setSpy = vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    renderHook(() => useDebouncedIdb('k2', { b: 2 }, true, [{ b: 2 }]));
    act(() => { vi.advanceTimersByTime(500); });
    expect(setSpy).not.toHaveBeenCalled();
    setSpy.mockRestore();
  });

  it('clears the timer when value changes before debounce fires', async () => {
    const setSpy = vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    const { rerender } = renderHook(({ v }) => useDebouncedIdb('k3', v, false, [v]), {
      initialProps: { v: 1 }});
    act(() => { vi.advanceTimersByTime(150); });
    rerender({ v: 2 });
    act(() => { vi.advanceTimersByTime(300); });
    expect(setSpy).toHaveBeenCalledTimes(1);
    expect(setSpy).toHaveBeenCalledWith('k3', 2);
    setSpy.mockRestore();
  });

  it('registers a pending write via registerPendingWrite', () => {
    const regSpy = vi.spyOn(idbModule, 'registerPendingWrite');
    vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    renderHook(() => useDebouncedIdb('k4', { c: 3 }, false, [{ c: 3 }]));
    expect(regSpy).toHaveBeenCalledWith('k4', { c: 3 });
    regSpy.mockRestore();
  });

  it('calls markFlushed after a successful write', async () => {
    const markSpy = vi.spyOn(idbModule, 'markFlushed');
    vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    renderHook(() => useDebouncedIdb('k5', { d: 4 }, false, [{ d: 4 }]));
    act(() => { vi.advanceTimersByTime(300); });
    await Promise.resolve();
    await Promise.resolve();
    expect(markSpy).toHaveBeenCalled();
    markSpy.mockRestore();
  });

  it('shows toast on QuotaExceededError', async () => {
    const showToast = vi.fn();
    const err = new Error('quota');
    err.name = 'QuotaExceededError';
    vi.spyOn(idbModule.idb, 'set').mockRejectedValue(err);
    renderHook(() => useDebouncedIdb('k6', { e: 5 }, false, [{ e: 5 }], showToast));
    act(() => { vi.advanceTimersByTime(300); });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(showToast).toHaveBeenCalledWith(
      'Storage limit reached! Export your data and clear old records.',
      'error',
      { persistent: true },
    );
  });

  it('does NOT call showToast when the error is NOT QuotaExceededError', async () => {
    const showToast = vi.fn();
    const err = new Error('some other error');
    vi.spyOn(idbModule.idb, 'set').mockRejectedValue(err);
    renderHook(() => useDebouncedIdb('k7', { f: 6 }, false, [{ f: 6 }], showToast));
    act(() => { vi.advanceTimersByTime(300); });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('does NOT call showToast when showToastFn is undefined (even on QuotaExceededError)', async () => {
    const err = new Error('quota');
    err.name = 'QuotaExceededError';
    vi.spyOn(idbModule.idb, 'set').mockRejectedValue(err);
    renderHook(() => useDebouncedIdb('k8', { g: 7 }, false, [{ g: 7 }]));
    act(() => { vi.advanceTimersByTime(300); });
    await Promise.resolve();
    await Promise.resolve();
  });

  it('does NOT call showToast when the error is a non-Error object', async () => {
    const showToast = vi.fn();
    vi.spyOn(idbModule.idb, 'set').mockRejectedValue('string error' as unknown as Error);
    renderHook(() => useDebouncedIdb('k9', { h: 8 }, false, [{ h: 8 }], showToast));
    act(() => { vi.advanceTimersByTime(300); });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('does NOT call idb.set when skip=true (even after 300ms)', async () => {
    const setSpy = vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    renderHook(() => useDebouncedIdb('k10', { i: 9 }, true, [{ i: 9 }]));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(setSpy).not.toHaveBeenCalled();
    setSpy.mockRestore();
  });

  it('does NOT register a pending write when skip=true', () => {
    const regSpy = vi.spyOn(idbModule, 'registerPendingWrite');
    renderHook(() => useDebouncedIdb('k11', { j: 10 }, true, [{ j: 10 }]));
    expect(regSpy).not.toHaveBeenCalled();
    regSpy.mockRestore();
  });

  it('passes the registeredAt timestamp from registerPendingWrite to markFlushed', async () => {
    const fakeTimestamp = 12345;
    vi.spyOn(idbModule, 'registerPendingWrite').mockReturnValue(fakeTimestamp);
    const markSpy = vi.spyOn(idbModule, 'markFlushed');
    vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    renderHook(() => useDebouncedIdb('k12', { k: 11 }, false, [{ k: 11 }]));
    act(() => { vi.advanceTimersByTime(300); });
    await Promise.resolve();
    await Promise.resolve();
    expect(markSpy).toHaveBeenCalledWith('k12', fakeTimestamp);
    markSpy.mockRestore();
  });

  it('clears the timer on unmount (no write fires after unmount)', async () => {
    const setSpy = vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    const { unmount } = renderHook(() => useDebouncedIdb('k13', { l: 12 }, false, [{ l: 12 }]));
    unmount();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(setSpy).not.toHaveBeenCalled();
    setSpy.mockRestore();
  });

  it('does NOT call markFlushed on cleanup (intentional — next render re-registers)', async () => {
    const markSpy = vi.spyOn(idbModule, 'markFlushed');
    vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    const { rerender } = renderHook(({ v }) => useDebouncedIdb('k14', v, false, [v]), {
      initialProps: { v: 1 }});
    rerender({ v: 2 });
    act(() => { vi.advanceTimersByTime(300); });
    await Promise.resolve();
    await Promise.resolve();
    expect(markSpy).toHaveBeenCalledTimes(1);
    markSpy.mockRestore();
  });

  it('handles a value that is undefined', async () => {
    const setSpy = vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    renderHook(() => useDebouncedIdb('k15', undefined, false, [undefined]));
    act(() => { vi.advanceTimersByTime(300); });
    expect(setSpy).toHaveBeenCalledWith('k15', undefined);
    setSpy.mockRestore();
  });

  it('handles a value that is null', async () => {
    const setSpy = vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    renderHook(() => useDebouncedIdb('k16', null, false, [null]));
    act(() => { vi.advanceTimersByTime(300); });
    expect(setSpy).toHaveBeenCalledWith('k16', null);
    setSpy.mockRestore();
  });

  it('handles a value that is a string', async () => {
    const setSpy = vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    renderHook(() => useDebouncedIdb('k17', 'hello', false, ['hello']));
    act(() => { vi.advanceTimersByTime(300); });
    expect(setSpy).toHaveBeenCalledWith('k17', 'hello');
    setSpy.mockRestore();
  });

  it('handles a value that is a number', async () => {
    const setSpy = vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    renderHook(() => useDebouncedIdb('k18', 42, false, [42]));
    act(() => { vi.advanceTimersByTime(300); });
    expect(setSpy).toHaveBeenCalledWith('k18', 42);
    setSpy.mockRestore();
  });

  it('re-registers a pending write when value changes (newer write supersedes)', () => {
    const regSpy = vi.spyOn(idbModule, 'registerPendingWrite');
    vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined as never);
    const { rerender } = renderHook(({ v }) => useDebouncedIdb('k19', v, false, [v]), {
      initialProps: { v: 1 }});
    expect(regSpy).toHaveBeenCalledTimes(1);
    expect(regSpy).toHaveBeenLastCalledWith('k19', 1);
    rerender({ v: 2 });
    expect(regSpy).toHaveBeenCalledTimes(2);
    expect(regSpy).toHaveBeenLastCalledWith('k19', 2);
    regSpy.mockRestore();
  });
});

describe('useDebounce', () => {
  it('returns initial value immediately', () => {
    const { result } = renderHook(({ v }) => useDebounce(v, 300), { initialProps: { v: 'first' } });
    expect(result.current).toBe('first');
  });

  it('updates value after delay', () => {
    const { result, rerender } = renderHook(({ v }) => useDebounce(v, 300), { initialProps: { v: 'first' } });
    rerender({ v: 'second' });
    expect(result.current).toBe('first');
    act(() => { vi.advanceTimersByTime(300); });
    expect(result.current).toBe('second');
  });

  it('resets timer on rapid changes', () => {
    const { result, rerender } = renderHook(({ v }) => useDebounce(v, 300), { initialProps: { v: 'a' } });
    rerender({ v: 'b' });
    act(() => { vi.advanceTimersByTime(200); });
    rerender({ v: 'c' });
    act(() => { vi.advanceTimersByTime(200); });
    expect(result.current).toBe('a');
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current).toBe('c');
  });

  it('handles delay=0 (immediate debounce)', () => {
    const { result, rerender } = renderHook(({ v }) => useDebounce(v, 0), { initialProps: { v: 'a' } });
    rerender({ v: 'b' });
    act(() => { vi.advanceTimersByTime(0); });
    expect(result.current).toBe('b');
  });

  it('handles value of type number', () => {
    const { result, rerender } = renderHook(({ v }) => useDebounce(v, 100), { initialProps: { v: 1 } });
    rerender({ v: 2 });
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current).toBe(2);
  });

  it('handles value of type object (reference equality)', () => {
    const obj1 = { a: 1 };
    const obj2 = { a: 2 };
    const { result, rerender } = renderHook(({ v }) => useDebounce(v, 100), { initialProps: { v: obj1 } });
    rerender({ v: obj2 });
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current).toBe(obj2);
  });

  it('clears the timer on unmount (no setState after unmount)', () => {
    const { result, unmount, rerender } = renderHook(({ v }) => useDebounce(v, 100), { initialProps: { v: 'a' } });
    rerender({ v: 'b' });
    unmount();
    act(() => { vi.advanceTimersByTime(200); });
    expect(result.current).toBe('a');
  });

  it('handles delay change (resets timer with new delay)', () => {
    const { result, rerender } = renderHook(({ v, d }) => useDebounce(v, d), { initialProps: { v: 'a', d: 100 } });
    rerender({ v: 'b', d: 200 });
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current).toBe('a');
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current).toBe('b');
  });
});

describe('useFocusTrap', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (_this: HTMLElement) {
      if (this.style.display === 'none') return [] as unknown as DOMRectList;
      return [{ width: 10, height: 10 }] as unknown as DOMRectList;
    });
  });

  it('does not attach keydown listener when inactive', () => {
    const addSpy = vi.spyOn(document, 'addEventListener');
    const ref = { current: document.createElement('div') };
    renderHook(() => useFocusTrap(ref, false));
    const keydownCalls = addSpy.mock.calls.filter(([evt]) => evt === 'keydown');
    expect(keydownCalls.length).toBe(0);
    addSpy.mockRestore();
  });

  it('restores focus to previously focused element on cleanup', () => {
    const previousBtn = document.createElement('button');
    document.body.appendChild(previousBtn);
    previousBtn.focus();
    const ref = { current: document.createElement('div') };
    const { unmount } = renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    unmount();
    act(() => { vi.runAllTimers(); });
    expect(document.activeElement).toBe(previousBtn);
    document.body.removeChild(previousBtn);
  });

  it('wraps focus from last to first element on Tab', () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const last = document.createElement('button');
    container.appendChild(first);
    container.appendChild(last);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    last.focus();
    expect(document.activeElement).toBe(last);
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(tabEvent);
    expect(document.activeElement).toBe(first);
    document.body.removeChild(container);
  });

  it('wraps focus from first to last element on Shift+Tab', () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const last = document.createElement('button');
    container.appendChild(first);
    container.appendChild(last);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    first.focus();
    expect(document.activeElement).toBe(first);
    const shiftTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(shiftTab);
    expect(document.activeElement).toBe(last);
    document.body.removeChild(container);
  });

  it('filters hidden elements (display:none) from focusable set', () => {
    const container = document.createElement('div');
    const hiddenBtn = document.createElement('button');
    hiddenBtn.style.display = 'none';
    const visibleBtn = document.createElement('button');
    container.appendChild(hiddenBtn);
    container.appendChild(visibleBtn);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    expect(document.activeElement).toBe(visibleBtn);
    document.body.removeChild(container);
  });

  it('does NOT prevent default on non-Tab keys', () => {
    const container = document.createElement('div');
    const btn = document.createElement('button');
    container.appendChild(btn);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    btn.focus();
    const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    const preventDefaultSpy = vi.spyOn(enterEvent, 'preventDefault');
    document.dispatchEvent(enterEvent);
    expect(preventDefaultSpy).not.toHaveBeenCalled();
    document.body.removeChild(container);
  });

  it('does NOT wrap focus when Tab is pressed on a middle element (not first/last)', () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const middle = document.createElement('button');
    const last = document.createElement('button');
    container.appendChild(first);
    container.appendChild(middle);
    container.appendChild(last);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    middle.focus();
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    const preventDefaultSpy = vi.spyOn(tabEvent, 'preventDefault');
    document.dispatchEvent(tabEvent);
    expect(preventDefaultSpy).not.toHaveBeenCalled();
    document.body.removeChild(container);
  });

  it('focuses the first focusable element when the trap activates', () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const second = document.createElement('button');
    container.appendChild(first);
    container.appendChild(second);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    expect(document.activeElement).toBe(first);
    document.body.removeChild(container);
  });

  it('handles an empty container (no focusable elements)', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const ref = { current: container };
    expect(() => {
      renderHook(() => useFocusTrap(ref, true));
      act(() => { vi.runAllTimers(); });
    }).not.toThrow();
    document.body.removeChild(container);
  });

  it('handles container ref being null on rAF (no crash)', () => {
    const ref = { current: null };
    expect(() => {
      renderHook(() => useFocusTrap(ref, true));
      act(() => { vi.runAllTimers(); });
    }).not.toThrow();
  });

  it('includes anchor, textarea, input, select, and tabindex elements as focusable', () => {
    const container = document.createElement('div');
    const anchor = document.createElement('a');
    anchor.href = '#';
    const textarea = document.createElement('textarea');
    const input = document.createElement('input');
    const select = document.createElement('select');
    const tabindex = document.createElement('div');
    tabindex.setAttribute('tabindex', '0');
    container.append(anchor, textarea, input, select, tabindex);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    expect(document.activeElement).toBe(anchor);
    document.body.removeChild(container);
  });

  it('excludes disabled buttons from the focusable set', () => {
    const container = document.createElement('div');
    const disabledBtn = document.createElement('button');
    disabledBtn.disabled = true;
    const enabledBtn = document.createElement('button');
    container.append(disabledBtn, enabledBtn);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    expect(document.activeElement).toBe(enabledBtn);
    document.body.removeChild(container);
  });

  it('excludes elements with tabindex="-1" via the [tabindex]:not([tabindex="-1"]) selector', () => {
    const container = document.createElement('div');
    const negOneDiv = document.createElement('div');
    negOneDiv.setAttribute('tabindex', '-1');
    const zeroDiv = document.createElement('div');
    zeroDiv.setAttribute('tabindex', '0');
    container.append(negOneDiv, zeroDiv);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    expect(document.activeElement).toBe(zeroDiv);
    document.body.removeChild(container);
  });

  it('handles isActive transitioning from true to false (cleanup)', () => {
    const container = document.createElement('div');
    const btn = document.createElement('button');
    container.appendChild(btn);
    document.body.appendChild(container);
    const ref = { current: container };
    const { rerender } = renderHook(({ active }) => useFocusTrap(ref, active), {
      initialProps: { active: true }});
    act(() => { vi.runAllTimers(); });
    expect(document.activeElement).toBe(btn);
    rerender({ active: false });
    act(() => { vi.runAllTimers(); });
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    const preventDefaultSpy = vi.spyOn(tabEvent, 'preventDefault');
    document.dispatchEvent(tabEvent);
    expect(preventDefaultSpy).not.toHaveBeenCalled();
    document.body.removeChild(container);
  });

  it('cancelAnimationFrame cancels the rAF on cleanup (no keydown listener added after unmount)', () => {
    const ref = { current: document.createElement('div') };
    const addSpy = vi.spyOn(document, 'addEventListener');
    const { unmount } = renderHook(() => useFocusTrap(ref, true));
    unmount();
    act(() => { vi.runAllTimers(); });
    const keydownCalls = addSpy.mock.calls.filter(([evt]) => evt === 'keydown');
    expect(keydownCalls.length).toBe(0);
    addSpy.mockRestore();
  });

  it('does NOT wrap focus when Shift+Tab is pressed on a non-first element (L136 false branch)', () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const middle = document.createElement('button');
    const last = document.createElement('button');
    container.append(first, middle, last);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    middle.focus();
    expect(document.activeElement).toBe(middle);
    const shiftTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    const preventDefaultSpy = vi.spyOn(shiftTab, 'preventDefault');
    document.dispatchEvent(shiftTab);
    expect(preventDefaultSpy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(middle);
    document.body.removeChild(container);
  });

  it('does NOT wrap focus when Shift+Tab is pressed on the LAST element (L136 false branch, last element)', () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const last = document.createElement('button');
    container.append(first, last);
    document.body.appendChild(container);
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    last.focus();
    expect(document.activeElement).toBe(last);
    const shiftTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    const preventDefaultSpy = vi.spyOn(shiftTab, 'preventDefault');
    document.dispatchEvent(shiftTab);
    expect(preventDefaultSpy).not.toHaveBeenCalled();
    document.body.removeChild(container);
  });

  it('includes a hidden (display:none) element in the focusable set when it is document.activeElement (filter third OR condition)', () => {
    const container = document.createElement('div');
    const hiddenFocused = document.createElement('button');
    const visibleBtn = document.createElement('button');
    container.append(hiddenFocused, visibleBtn);
    document.body.appendChild(container);
    hiddenFocused.focus();
    expect(document.activeElement).toBe(hiddenFocused);
    hiddenFocused.style.display = 'none';
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    expect(document.activeElement).toBe(hiddenFocused);
    document.body.removeChild(container);
  });

  it('excludes a hidden element that is NOT the activeElement from the focusable set (filter all-false branch)', () => {
    const container = document.createElement('div');
    const hidden = document.createElement('button');
    hidden.style.display = 'none';
    const visible = document.createElement('button');
    container.append(hidden, visible);
    document.body.appendChild(container);
    visible.focus();
    const ref = { current: container };
    renderHook(() => useFocusTrap(ref, true));
    act(() => { vi.runAllTimers(); });
    expect(document.activeElement).toBe(visible);
    document.body.removeChild(container);
  });
});

describe('useStableHandlers', () => {
  it('returns handlers with stable identity across re-renders', () => {
    const handlers1 = { foo: vi.fn(() => 1), bar: vi.fn(() => 2) };
    const { result, rerender } = renderHook(({ h }) => useStableHandlers(h), {
      initialProps: { h: handlers1 }});
    const first = result.current;
    const handlers2 = { foo: vi.fn(() => 3), bar: vi.fn(() => 4) };
    rerender({ h: handlers2 });
    expect(result.current).toBe(first);
  });

  it('delegates calls to the latest handler', () => {
    const fn1 = vi.fn(() => 'a');
    const fn2 = vi.fn(() => 'b');
    const { result, rerender } = renderHook(({ h }) => useStableHandlers(h), {
      initialProps: { h: { go: fn1 } }});
    expect(result.current.go()).toBe('a');
    expect(fn1).toHaveBeenCalledTimes(1);
    rerender({ h: { go: fn2 } });
    expect(result.current.go()).toBe('b');
    expect(fn2).toHaveBeenCalledTimes(1);
    expect(fn1).toHaveBeenCalledTimes(1);
  });

  it('passes through arguments to the underlying handler', () => {
    const fn = vi.fn((x: number, y: number) => x + y);
    const { result } = renderHook(() => useStableHandlers({ add: fn }));
    expect(result.current.add(2, 3)).toBe(5);
    expect(fn).toHaveBeenCalledWith(2, 3);
  });

  it('handles empty handlers object', () => {
    const { result } = renderHook(() => useStableHandlers({}));
    expect(result.current).toEqual({});
  });

  it('supports multiple keys each delegating independently', () => {
    const a = vi.fn(() => 'A');
    const b = vi.fn(() => 'B');
    const { result } = renderHook(() => useStableHandlers({ a, b }));
    expect(result.current.a()).toBe('A');
    expect(result.current.b()).toBe('B');
  });

  it('handler identity stays stable even when other handlers in the object change', () => {
    const fn1 = vi.fn(() => 1);
    const fn2 = vi.fn(() => 2);
    const { result, rerender } = renderHook(({ h }) => useStableHandlers(h), {
      initialProps: { h: { a: fn1, b: fn2 } }});
    const stableA = result.current.a;
    const stableB = result.current.b;
    const fn3 = vi.fn(() => 3);
    rerender({ h: { a: fn3, b: fn2 } });
    expect(result.current.a).toBe(stableA);
    expect(result.current.b).toBe(stableB);
    expect(result.current.a()).toBe(3);
    expect(fn3).toHaveBeenCalledTimes(1);
    expect(fn1).not.toHaveBeenCalled();
  });

  it('handler returns undefined when the underlying handler returns undefined', () => {
    const fn = vi.fn(() => undefined);
    const { result } = renderHook(() => useStableHandlers({ noop: fn }));
    expect(result.current.noop()).toBeUndefined();
  });

  it('handler returns null when the underlying handler returns null', () => {
    const fn = vi.fn(() => null);
    const { result } = renderHook(() => useStableHandlers({ getNull: fn }));
    expect(result.current.getNull()).toBeNull();
  });

  it('handler passes 0 arguments correctly', () => {
    const fn = vi.fn(() => 'ok');
    const { result } = renderHook(() => useStableHandlers({ go: fn }));
    result.current.go();
    expect(fn).toHaveBeenCalledWith();
  });

  it('handler passes multiple arguments correctly', () => {
    const fn = vi.fn((a: number, b: number, c: number) => a + b + c);
    const { result } = renderHook(() => useStableHandlers({ sum: fn }));
    expect(result.current.sum(1, 2, 3)).toBe(6);
    expect(fn).toHaveBeenCalledWith(1, 2, 3);
  });

  it('creates the proxy ONLY once (useMemo with empty deps)', () => {
    const fn1 = vi.fn(() => 1);
    const { result, rerender } = renderHook(({ h }) => useStableHandlers(h), {
      initialProps: { h: { go: fn1 } }});
    const first = result.current;
    rerender({ h: { go: fn1 } });
    rerender({ h: { go: fn1 } });
    rerender({ h: { go: fn1 } });
    expect(result.current).toBe(first);
  });
});
