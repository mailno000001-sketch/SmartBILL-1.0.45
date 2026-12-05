import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useUrlHashSync } from '@/components/smartbill/useUrlHashSync';
import { KNOWN_TABS } from '@/components/smartbill/useAppShellStore';

beforeEach(() => {
  window.history.replaceState(null, '', window.location.pathname);
});
afterEach(() => {
  window.history.replaceState(null, '', window.location.pathname);
  vi.restoreAllMocks();
});

describe('useUrlHashSync — hash read on initial load (early-return branches)', () => {
  it('does NOT call setActiveTab when hash matches activeTab', () => {
    window.history.replaceState(null, '', '#ledger');
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('ledger', setActiveTab, false));
    expect(setActiveTab).not.toHaveBeenCalled();
  });

  it('does not call setActiveTab while app is loading', () => {
    window.history.replaceState(null, '', '#ledger');
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, true));
    expect(setActiveTab).not.toHaveBeenCalled();
  });

  it('does not call setActiveTab when hash is empty', () => {
    window.history.replaceState(null, '', window.location.pathname);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    expect(setActiveTab).not.toHaveBeenCalled();
  });

  it('does not call setActiveTab when hash is empty + activeTab is non-dashboard', () => {
    window.history.replaceState(null, '', window.location.pathname);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('ledger', setActiveTab, false));
    expect(setActiveTab).not.toHaveBeenCalled();
  });

  it('does not call setActiveTab when hash is empty + isAppLoading is true', () => {
    window.history.replaceState(null, '', window.location.pathname);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('ledger', setActiveTab, true));
    expect(setActiveTab).not.toHaveBeenCalled();
  });

  it('covers the initial-load hash-read branch when replaceState is mocked (hash survives effect 1)', () => {
    window.history.replaceState(null, '', '#ledger');
    const setActiveTab = vi.fn();
    const replaceSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => undefined);
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    expect(setActiveTab).toHaveBeenCalledWith('ledger');
    replaceSpy.mockRestore();
  });

  it('covers the canonicalization branch on initial load (financial-reports → financial_reports)', () => {
    expect(KNOWN_TABS.has('financial-reports')).toBe(false);
    expect(KNOWN_TABS.has('financial_reports')).toBe(true);
    window.history.replaceState(null, '', '#financial-reports');
    const setActiveTab = vi.fn();
    const replaceSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => undefined);
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    expect(setActiveTab).toHaveBeenCalledWith('financial_reports');
    replaceSpy.mockRestore();
  });

  it('covers the unknown-hash → dashboard branch on initial load', () => {
    window.history.replaceState(null, '', '#totally-unknown');
    const setActiveTab = vi.fn();
    const replaceSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => undefined);
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    expect(setActiveTab).toHaveBeenCalledWith('dashboard');
    replaceSpy.mockRestore();
  });

  it('covers the canonicalization branch with activeTab != dashboard', () => {
    window.history.replaceState(null, '', '#financial-reports');
    const setActiveTab = vi.fn();
    const replaceSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => undefined);
    renderHook(() => useUrlHashSync('gst', setActiveTab, false));
    expect(setActiveTab).toHaveBeenCalledWith('financial_reports');
    replaceSpy.mockRestore();
  });
});

describe('useUrlHashSync — hash write on activeTab change', () => {
  it('writes the active tab to the URL hash', () => {
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, false), {
      initialProps: { tab: 'dashboard' },
    });
    rerender({ tab: 'ledger' });
    expect(window.location.hash).toBe('#ledger');
  });

  it('clears the hash when navigating to dashboard', () => {
    window.history.replaceState(null, '', '#ledger');
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, false), {
      initialProps: { tab: 'ledger' },
    });
    rerender({ tab: 'dashboard' });
    expect(window.location.hash).toBe('');
  });

  it('does not write the hash while app is loading', () => {
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, true), {
      initialProps: { tab: 'dashboard' },
    });
    rerender({ tab: 'ledger' });
    expect(window.location.hash).toBe('');
  });

  it('does not write the hash when activeTab is empty string', () => {
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, false), {
      initialProps: { tab: 'dashboard' },
    });
    rerender({ tab: '' });
    expect(window.location.hash).toBe('');
  });

  it('clears the hash when activeTab is empty string AND a hash exists', () => {
    window.history.replaceState(null, '', '#ledger');
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, false), {
      initialProps: { tab: 'ledger' },
    });
    rerender({ tab: '' });
    expect(window.location.hash).toBe('');
  });

  it('does not clear the hash when navigating to dashboard if no hash exists', () => {
    expect(window.location.hash).toBe('');
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, false), {
      initialProps: { tab: 'dashboard' },
    });
    rerender({ tab: 'dashboard' });
    expect(window.location.hash).toBe('');
  });

  it('preserves the pathname + search when clearing the hash', () => {
    window.history.replaceState(null, '', '/some/path?foo=bar#ledger');
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, false), {
      initialProps: { tab: 'ledger' },
    });
    rerender({ tab: 'dashboard' });
    expect(window.location.pathname).toBe('/some/path');
    expect(window.location.search).toBe('?foo=bar');
    expect(window.location.hash).toBe('');
  });

  it('writes a new hash when activeTab changes from one non-dashboard tab to another', () => {
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, false), {
      initialProps: { tab: 'ledger' },
    });
    rerender({ tab: 'gst' });
    expect(window.location.hash).toBe('#gst');
  });

  it('uses replaceState (not pushState) to avoid polluting browser history', () => {
    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, false), {
      initialProps: { tab: 'dashboard' },
    });
    replaceSpy.mockClear();
    rerender({ tab: 'ledger' });
    expect(replaceSpy).toHaveBeenCalledWith(null, '', '#ledger');
    replaceSpy.mockRestore();
  });

  it('uses replaceState with pathname+search when clearing the hash', () => {
    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    window.history.replaceState(null, '', '/path?x=1#ledger');
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, false), {
      initialProps: { tab: 'ledger' },
    });
    replaceSpy.mockClear();
    rerender({ tab: 'dashboard' });
    expect(replaceSpy).toHaveBeenCalledWith(null, '', '/path?x=1');
    replaceSpy.mockRestore();
  });
});

describe('useUrlHashSync — popstate (browser back/forward)', () => {
  it('calls setActiveTab on popstate with a known hash', () => {
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#gst');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('gst');
  });

  it('falls back to dashboard on popstate with an unknown hash', () => {
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#nonsense');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('dashboard');
  });

  it('falls back to dashboard on popstate with empty hash', () => {
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('ledger', setActiveTab, false));
    window.history.replaceState(null, '', window.location.pathname);
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('dashboard');
  });

  it('canonicalizes itc-reversal to itc_reversal on popstate (pruned hyphenated alias)', () => {
    expect(KNOWN_TABS.has('itc-reversal')).toBe(false);
    expect(KNOWN_TABS.has('itc_reversal')).toBe(true);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#itc-reversal');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('itc_reversal');
  });

  it('canonicalizes gst-payment to gst_payment on popstate (pruned hyphenated alias)', () => {
    expect(KNOWN_TABS.has('gst-payment')).toBe(false);
    expect(KNOWN_TABS.has('gst_payment')).toBe(true);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#gst-payment');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('gst_payment');
  });

  it('falls back to dashboard on popstate for the pruned rcm_panel orphan (#rcm-panel)', () => {
    expect(KNOWN_TABS.has('rcm-panel')).toBe(false);
    expect(KNOWN_TABS.has('rcm_panel')).toBe(false);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#rcm-panel');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('dashboard');
  });

  it('canonicalizes gstr2b-recon to the raw form (it IS in KNOWN_TABS)', () => {
    expect(KNOWN_TABS.has('gstr2b-recon')).toBe(true);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#gstr2b-recon');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('gstr2b-recon');
  });

  it('removes the popstate listener on unmount', () => {
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useUrlHashSync('dashboard', vi.fn(), false));
    unmount();
    const types = removeSpy.mock.calls.map(c => c[0]);
    expect(types).toContain('popstate');
    removeSpy.mockRestore();
  });

  it('adds the popstate listener on mount', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    renderHook(() => useUrlHashSync('dashboard', vi.fn(), false));
    const types = addSpy.mock.calls.map(c => c[0]);
    expect(types).toContain('popstate');
    addSpy.mockRestore();
  });

  it('scrolls to top on popstate', () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo');
    renderHook(() => useUrlHashSync('dashboard', vi.fn(), false));
    window.history.replaceState(null, '', '#ledger');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
    scrollToSpy.mockRestore();
  });

  it('scrolls to top on popstate even with empty hash', () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo');
    renderHook(() => useUrlHashSync('dashboard', vi.fn(), false));
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
    scrollToSpy.mockRestore();
  });

  it('does not call setActiveTab on popstate after unmount', () => {
    const setActiveTab = vi.fn();
    const { unmount } = renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    unmount();
    window.history.replaceState(null, '', '#ledger');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).not.toHaveBeenCalled();
  });

  it('handles multiple popstate events in succession', () => {
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#ledger');
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    window.history.replaceState(null, '', '#gst');
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    window.history.replaceState(null, '', '#nonsense');
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(setActiveTab).toHaveBeenCalledTimes(3);
    expect(setActiveTab).toHaveBeenNthCalledWith(1, 'ledger');
    expect(setActiveTab).toHaveBeenNthCalledWith(2, 'gst');
    expect(setActiveTab).toHaveBeenNthCalledWith(3, 'dashboard');
  });

  it('popstate handler does not depend on isAppLoading (fires regardless)', () => {
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ loading }) => useUrlHashSync('dashboard', setActiveTab, loading), {
      initialProps: { loading: true },
    });
    rerender({ loading: false });
    rerender({ loading: true });
    window.history.replaceState(null, '', '#ledger');
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(setActiveTab).toHaveBeenCalledWith('ledger');
  });

  it('popstate with a known underscored hash returns it as-is', () => {
    expect(KNOWN_TABS.has('itc_reversal')).toBe(true);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#itc_reversal');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('itc_reversal');
  });
});

describe('useUrlHashSync — canonicalizeTab edge cases (via popstate)', () => {
  it('returns null → dashboard for a completely unknown hash', () => {
    expect(KNOWN_TABS.has('totally-unknown')).toBe(false);
    expect(KNOWN_TABS.has('totally_unknown')).toBe(false);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#totally-unknown');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('dashboard');
  });

  it('handles hashes with multiple hyphens (all replaced with underscores)', () => {
    expect(KNOWN_TABS.has('a-b-c')).toBe(false);
    expect(KNOWN_TABS.has('a_b_c')).toBe(false);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#a-b-c');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('dashboard');
  });

  it('returns the raw hash for a non-hyphenated known tab', () => {
    expect(KNOWN_TABS.has('ledger')).toBe(true);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#ledger');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('ledger');
  });

  it('falls back to dashboard for the pruned advance-receipt orphan', () => {
    expect(KNOWN_TABS.has('advance-receipt')).toBe(false);
    expect(KNOWN_TABS.has('advance_receipt')).toBe(false);
    expect(KNOWN_TABS.has('advance')).toBe(true);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#advance-receipt');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('dashboard');
  });

  it('falls back to dashboard for the pruned e-waybill alias (canonical is ewaybill)', () => {
    expect(KNOWN_TABS.has('e-waybill')).toBe(false);
    expect(KNOWN_TABS.has('e_waybill')).toBe(false);
    expect(KNOWN_TABS.has('ewaybill')).toBe(true);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#e-waybill');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('dashboard');
  });

  it('returns ewaybill as-is (non-hyphenated, in KNOWN_TABS)', () => {
    expect(KNOWN_TABS.has('ewaybill')).toBe(true);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#ewaybill');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('ewaybill');
  });

  it('returns financial_reports as-is (underscored, in KNOWN_TABS)', () => {
    expect(KNOWN_TABS.has('financial_reports')).toBe(true);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#financial_reports');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('financial_reports');
  });

  it('returns user_management as-is (legacy Purchase Orders alias, in KNOWN_TABS)', () => {
    expect(KNOWN_TABS.has('user_management')).toBe(true);
    expect(KNOWN_TABS.has('purchase_orders')).toBe(true);
    const setActiveTab = vi.fn();
    renderHook(() => useUrlHashSync('dashboard', setActiveTab, false));
    window.history.replaceState(null, '', '#user_management');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(setActiveTab).toHaveBeenCalledWith('user_management');
  });
});

describe('useUrlHashSync — effect lifecycle', () => {
  it('re-runs the hash-write effect when activeTab changes', () => {
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ tab }) => useUrlHashSync(tab, setActiveTab, false), {
      initialProps: { tab: 'dashboard' },
    });
    expect(window.location.hash).toBe('');
    rerender({ tab: 'ledger' });
    expect(window.location.hash).toBe('#ledger');
    rerender({ tab: 'gst' });
    expect(window.location.hash).toBe('#gst');
  });

  it('re-runs the hash-write effect when isAppLoading changes', () => {
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ loading }) => useUrlHashSync('ledger', setActiveTab, loading), {
      initialProps: { loading: true },
    });
    expect(window.location.hash).toBe('');
    rerender({ loading: false });
    expect(window.location.hash).toBe('#ledger');
  });

  it('hash-write effect clears hash when isAppLoading goes from true to false with activeTab=dashboard + existing hash', () => {
    window.history.replaceState(null, '', '#ledger');
    const setActiveTab = vi.fn();
    const { rerender } = renderHook(({ loading }) => useUrlHashSync('dashboard', setActiveTab, loading), {
      initialProps: { loading: true },
    });
    expect(window.location.hash).toBe('#ledger');
    rerender({ loading: false });
    expect(window.location.hash).toBe('');
  });

  it('popstate effect registers exactly once (does not re-register on re-render)', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const { rerender } = renderHook(() => useUrlHashSync('dashboard', vi.fn(), false));
    rerender();
    rerender();
    const popstateAdds = addSpy.mock.calls.filter(c => (c[0] as string) === 'popstate');
    expect(popstateAdds.length).toBe(1);
    addSpy.mockRestore();
  });

  it('popstate listener is removed on unmount and re-added on re-mount', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useUrlHashSync('dashboard', vi.fn(), false));
    unmount();
    const popstateRemoves = removeSpy.mock.calls.filter(c => (c[0] as string) === 'popstate');
    expect(popstateRemoves.length).toBe(1);
    addSpy.mockClear();
    renderHook(() => useUrlHashSync('dashboard', vi.fn(), false));
    const popstateAdds = addSpy.mock.calls.filter(c => (c[0] as string) === 'popstate');
    expect(popstateAdds.length).toBe(1);
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });
});

describe('useUrlHashSync — SSR guards (typeof window === "undefined")', () => {
  async function setupSsrHook(): Promise<{ ssrHook: typeof useUrlHashSync; capturedCallbacks: Array<() => void> }> {
    const capturedCallbacks: Array<() => void> = [];
    const actualReact = await vi.importActual('react');
    vi.resetModules();
    vi.doMock('react', () => ({
      ...actualReact,
      useEffect: (cb: () => void) => { capturedCallbacks.push(cb); },
    }));
    const mod = await import('@/components/smartbill/useUrlHashSync');
    return { ssrHook: mod.useUrlHashSync, capturedCallbacks };
  }

  it('hash-write effect returns early when window is undefined (SSR)', async () => {
    const { ssrHook, capturedCallbacks } = await setupSsrHook();
    const origDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { get: () => undefined, configurable: true });
    try {
      ssrHook('dashboard', vi.fn(), false);
      expect(capturedCallbacks.length).toBeGreaterThanOrEqual(1);
      expect(() => capturedCallbacks[0]()).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, 'window', origDescriptor as PropertyDescriptor);
      vi.doUnmock('react');
      vi.resetModules();
    }
  });

  it('hash-read effect returns early when window is undefined (SSR)', async () => {
    const { ssrHook, capturedCallbacks } = await setupSsrHook();
    const origDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { get: () => undefined, configurable: true });
    try {
      ssrHook('dashboard', vi.fn(), false);
      expect(capturedCallbacks.length).toBeGreaterThanOrEqual(2);
      expect(() => capturedCallbacks[1]()).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, 'window', origDescriptor as PropertyDescriptor);
      vi.doUnmock('react');
      vi.resetModules();
    }
  });

  it('popstate effect returns early when window is undefined (SSR)', async () => {
    const { ssrHook, capturedCallbacks } = await setupSsrHook();
    const origDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { get: () => undefined, configurable: true });
    try {
      ssrHook('dashboard', vi.fn(), false);
      expect(capturedCallbacks.length).toBeGreaterThanOrEqual(3);
      expect(() => capturedCallbacks[2]()).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, 'window', origDescriptor as PropertyDescriptor);
      vi.doUnmock('react');
      vi.resetModules();
    }
  });
});
