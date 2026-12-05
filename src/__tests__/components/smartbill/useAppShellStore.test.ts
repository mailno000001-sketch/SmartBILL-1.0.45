import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  useAppShellStore,
  KNOWN_TABS,
  initHistorySync,
  NAV_COMMANDS,
  KEYBOARD_SHORTCUTS,
  type SearchRecord,
} from '@/components/smartbill/useAppShellStore';
import { EXPLICIT_THEME_CYCLE } from '@/utils/theme';

const RECENT_KEY = 'smartbill_recent_opened';

function makeStub(overrides: Partial<{
  id: string; invoiceNumber: string; buyerName: string; date: string;
  grandTotal: number; status: string; openedAt: number; openCount: number;
}> = {}) {
  return {
    id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'Buyer', date: '2024-01-01',
    grandTotal: 100, status: 'Unpaid', openedAt: 1, openCount: 1,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  useAppShellStore.setState({
    activeTab: 'dashboard',
    companyName: 'My Business',
    invoiceCount: 0,
    totalRevenue: 0,
    totalOutstanding: 0,
    paidCount: 0,
    recentInvoices: [],
    monthlyRevenue: [],
    isDirty: false,
    lastSavedAt: null,
    searchRecords: [],
    navigate: null,
    createNewInvoice: null,
    openInvoice: null,
    goToParty: null,
    saveAndNewInvoice: null,
    paletteOpen: false,
    shortcutsOpen: false,
    openedStubs: [],
    darkMode: false,
    setDarkMode: null,
    tourOpen: false,
    breadcrumb: [],
    undoStack: [],
  });
  useAppShellStore.getState().recordBreadcrumb('__clear_token__');
  useAppShellStore.setState({ breadcrumb: [] });
  if (typeof window !== 'undefined') {
    try {
      history.replaceState(null, '', '/');
    } catch {  }
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useFakeTimers();
  vi.runAllTimers();
  vi.useRealTimers();
});

describe('useAppShellStore — setRuntime', () => {
  it('merges a partial snapshot into the runtime state', () => {
    useAppShellStore.getState().setRuntime({ invoiceCount: 42 });
    expect(useAppShellStore.getState().invoiceCount).toBe(42);
  });

  it('preserves other fields when updating one', () => {
    useAppShellStore.getState().setRuntime({ totalRevenue: 1000 });
    useAppShellStore.getState().setRuntime({ invoiceCount: 5 });
    expect(useAppShellStore.getState().totalRevenue).toBe(1000);
    expect(useAppShellStore.getState().invoiceCount).toBe(5);
  });

  it('normalizes unknown activeTab to "dashboard"', () => {
    useAppShellStore.getState().setRuntime({ activeTab: 'unknown-tab-xyz' });
    expect(useAppShellStore.getState().activeTab).toBe('dashboard');
  });

  it('accepts a known activeTab as-is', () => {
    useAppShellStore.getState().setRuntime({ activeTab: 'ledger' });
    expect(useAppShellStore.getState().activeTab).toBe('ledger');
  });

  it('updates multiple fields in one call', () => {
    useAppShellStore.getState().setRuntime({
      invoiceCount: 10,
      totalRevenue: 5000,
      totalOutstanding: 1500,
      paidCount: 7,
    });
    const s = useAppShellStore.getState();
    expect(s.invoiceCount).toBe(10);
    expect(s.totalRevenue).toBe(5000);
    expect(s.totalOutstanding).toBe(1500);
    expect(s.paidCount).toBe(7);
  });

  it('updates isDirty + lastSavedAt', () => {
    useAppShellStore.getState().setRuntime({ isDirty: true, lastSavedAt: 12345 });
    const s = useAppShellStore.getState();
    expect(s.isDirty).toBe(true);
    expect(s.lastSavedAt).toBe(12345);
  });

  it('updates companyName', () => {
    useAppShellStore.getState().setRuntime({ companyName: 'Acme Corp' });
    expect(useAppShellStore.getState().companyName).toBe('Acme Corp');
  });

  it('takes the else-branch (set(snap)) when activeTab is undefined', () => {
    useAppShellStore.getState().setRuntime({ invoiceCount: 99 });
    expect(useAppShellStore.getState().activeTab).toBe('dashboard'); 
    expect(useAppShellStore.getState().invoiceCount).toBe(99);
  });

  it('updates recentInvoices array (reference identity)', () => {
    const arr = [{ id: 'r1', invoiceNumber: 'I1', buyerName: 'B', date: '2024-01-01', grandTotal: 100, status: 'Unpaid' }];
    useAppShellStore.getState().setRuntime({ recentInvoices: arr });
    expect(useAppShellStore.getState().recentInvoices).toBe(arr);
  });

  it('updates monthlyRevenue array', () => {
    const arr = [{ month: '2024-01', total: 500 }];
    useAppShellStore.getState().setRuntime({ monthlyRevenue: arr });
    expect(useAppShellStore.getState().monthlyRevenue).toEqual(arr);
  });

  it('updates searchRecords array', () => {
    const arr: SearchRecord[] = [{ id: 's1', kind: 'invoice', title: 't', subtitle: 's', meta: 'm', raw: null }];
    useAppShellStore.getState().setRuntime({ searchRecords: arr });
    expect(useAppShellStore.getState().searchRecords).toEqual(arr);
  });

  it('publishes isDirty=false + lastSavedAt=null', () => {
    useAppShellStore.getState().setRuntime({ isDirty: false, lastSavedAt: null });
    const s = useAppShellStore.getState();
    expect(s.isDirty).toBe(false);
    expect(s.lastSavedAt).toBeNull();
  });

  it('publishes paidCount independently of totalOutstanding', () => {
    useAppShellStore.getState().setRuntime({ paidCount: 3, totalOutstanding: 12 });
    const s = useAppShellStore.getState();
    expect(s.paidCount).toBe(3);
    expect(s.totalOutstanding).toBe(12);
  });
});

describe('useAppShellStore — palette', () => {
  it('defaults paletteOpen=false', () => {
    expect(useAppShellStore.getState().paletteOpen).toBe(false);
  });

  it('setPaletteOpen flips the state', () => {
    useAppShellStore.getState().setPaletteOpen(true);
    expect(useAppShellStore.getState().paletteOpen).toBe(true);
  });

  it('togglePalette-style toggle is reached via setPaletteOpen (toggle action removed as caller-less)', () => {
    useAppShellStore.getState().setPaletteOpen(!useAppShellStore.getState().paletteOpen);
    expect(useAppShellStore.getState().paletteOpen).toBe(true);
    useAppShellStore.getState().setPaletteOpen(!useAppShellStore.getState().paletteOpen);
    expect(useAppShellStore.getState().paletteOpen).toBe(false);
  });

  it('setPaletteOpen(false) sets false', () => {
    useAppShellStore.getState().setPaletteOpen(true);
    useAppShellStore.getState().setPaletteOpen(false);
    expect(useAppShellStore.getState().paletteOpen).toBe(false);
  });

  it('shortcutsOpen defaults to false', () => {
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
  });

  it('setShortcutsOpen toggles both directions', () => {
    useAppShellStore.getState().setShortcutsOpen(true);
    expect(useAppShellStore.getState().shortcutsOpen).toBe(true);
    useAppShellStore.getState().setShortcutsOpen(false);
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
    useAppShellStore.getState().setShortcutsOpen(!useAppShellStore.getState().shortcutsOpen);
    expect(useAppShellStore.getState().shortcutsOpen).toBe(true);
  });
});

describe('useAppShellStore — navigate / registerNavigator', () => {
  it('navigate defaults to null', () => {
    expect(useAppShellStore.getState().navigate).toBeNull();
  });

  it('registerNavigator stores the navigate callback', () => {
    const nav = vi.fn();
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    expect(typeof useAppShellStore.getState().navigate).toBe('function');
  });

  it('registered navigate wraps the raw nav and pushes history', () => {
    const nav = vi.fn();
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    useAppShellStore.getState().navigate!('ledger');
    expect(nav).toHaveBeenCalledWith('ledger');
  });

  it('registered navigate normalizes unknown tab to "dashboard"', () => {
    const nav = vi.fn();
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    useAppShellStore.getState().navigate!('nonsense-tab');
    expect(nav).toHaveBeenCalledWith('dashboard');
  });

  it('registerNavigator stores createNewInvoice / openInvoice / goToParty', () => {
    const cni = vi.fn();
    const oi = vi.fn();
    const gtp = vi.fn();
    useAppShellStore.getState().registerNavigator(vi.fn(), cni, oi, gtp);
    const s = useAppShellStore.getState();
    expect(s.createNewInvoice).toBe(cni);
    expect(s.openInvoice).toBe(oi);
    expect(s.goToParty).toBe(gtp);
  });

  it('registerNavigator with null navigate stores null', () => {
    useAppShellStore.getState().registerNavigator(null as unknown as (_tab: string) => void, () => {}, () => {}, () => {});
    expect(useAppShellStore.getState().navigate).toBeNull();
  });

  it('navigate pushes #ledger to history when current hash is empty', () => {
    const nav = vi.fn();
    history.replaceState(null, '', '/');
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    useAppShellStore.getState().navigate!('ledger');
    expect(window.location.hash).toBe('#ledger');
  });

  it('navigate does NOT pushState when current hash equals target', () => {
    const nav = vi.fn();
    history.replaceState(null, '', '/#ledger');
    const pushSpy = vi.spyOn(history, 'pushState');
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    useAppShellStore.getState().navigate!('ledger');
    expect(pushSpy).not.toHaveBeenCalled();
    expect(nav).toHaveBeenCalledWith('ledger');
  });

  it('navigate to dashboard clears the hash when current hash is set', () => {
    const nav = vi.fn();
    history.replaceState(null, '', '/#ledger');
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    useAppShellStore.getState().navigate!('dashboard');
    expect(window.location.hash).toBe('');
    expect(nav).toHaveBeenCalledWith('dashboard');
  });

  it('navigate to dashboard does NOT clear hash when hash is already empty', () => {
    const nav = vi.fn();
    history.replaceState(null, '', '/');
    const pushSpy = vi.spyOn(history, 'pushState');
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    useAppShellStore.getState().navigate!('dashboard');
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('navigate ignores pushState errors (catch block)', () => {
    const nav = vi.fn();
    history.replaceState(null, '', '/');
    vi.spyOn(history, 'pushState').mockImplementation(() => {
      throw new Error('cross-origin');
    });
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    expect(() => useAppShellStore.getState().navigate!('ledger')).not.toThrow();
    expect(nav).toHaveBeenCalledWith('ledger');
  });

  it('navigate skips pushState when _isHandlingPopstate is set', () => {
    vi.useFakeTimers();
    try {
      const nav = vi.fn();
      history.replaceState(null, '', '/');
      useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
      history.replaceState(null, '', '/#gst');
      window.dispatchEvent(new PopStateEvent('popstate'));
      vi.runAllTimers();
      expect(nav).toHaveBeenCalledWith('gst');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('useAppShellStore — registerSaveAndNew', () => {
  it('saveAndNewInvoice defaults to null', () => {
    expect(useAppShellStore.getState().saveAndNewInvoice).toBeNull();
  });

  it('registerSaveAndNew stores the callback', () => {
    const fn = vi.fn();
    useAppShellStore.getState().registerSaveAndNew(fn);
    expect(useAppShellStore.getState().saveAndNewInvoice).toBe(fn);
  });

  it('registerSaveAndNew overwrites a prior callback', () => {
    const fn1 = vi.fn();
    const fn2 = vi.fn();
    useAppShellStore.getState().registerSaveAndNew(fn1);
    useAppShellStore.getState().registerSaveAndNew(fn2);
    expect(useAppShellStore.getState().saveAndNewInvoice).toBe(fn2);
  });
});

describe('useAppShellStore — breadcrumb', () => {
  it('defaults to empty', () => {
    expect(useAppShellStore.getState().breadcrumb).toEqual([]);
  });

  it('recordBreadcrumb adds the tab', () => {
    useAppShellStore.getState().recordBreadcrumb('ledger');
    expect(useAppShellStore.getState().breadcrumb).toEqual(['ledger']);
  });

  it('recordBreadcrumb appends in order', () => {
    useAppShellStore.getState().recordBreadcrumb('ledger');
    useAppShellStore.getState().recordBreadcrumb('gst');
    expect(useAppShellStore.getState().breadcrumb).toEqual(['ledger', 'gst']);
  });

  it('recordBreadcrumb skips consecutive duplicates', () => {
    useAppShellStore.getState().recordBreadcrumb('ledger');
    useAppShellStore.getState().recordBreadcrumb('ledger');
    expect(useAppShellStore.getState().breadcrumb).toEqual(['ledger']);
  });

  it('recordBreadcrumb allows non-consecutive duplicates', () => {
    useAppShellStore.getState().recordBreadcrumb('ledger');
    useAppShellStore.getState().recordBreadcrumb('gst');
    useAppShellStore.getState().recordBreadcrumb('ledger');
    expect(useAppShellStore.getState().breadcrumb).toEqual(['ledger', 'gst', 'ledger']);
  });

  it('keeps the breadcrumb trail UNBOUNDED (v1.0.18: no cap — Back never cuts off)', () => {
    const tabs = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q'];
    tabs.forEach((t) => useAppShellStore.getState().recordBreadcrumb(t));
    expect(useAppShellStore.getState().breadcrumb).toEqual(tabs);
    expect(useAppShellStore.getState().breadcrumb).toHaveLength(17);
  });

  it('navigateBack does nothing when breadcrumb has < 2 entries', () => {
    useAppShellStore.getState().recordBreadcrumb('ledger');
    useAppShellStore.getState().navigateBack();
    expect(useAppShellStore.getState().breadcrumb).toEqual(['ledger']);
  });

  it('navigateBack does nothing when breadcrumb is empty', () => {
    useAppShellStore.getState().navigateBack();
    expect(useAppShellStore.getState().breadcrumb).toEqual([]);
  });

  it('navigateBack pops the last breadcrumb and navigates to previous', () => {
    const nav = vi.fn();
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    useAppShellStore.getState().recordBreadcrumb('ledger');
    useAppShellStore.getState().recordBreadcrumb('gst');
    useAppShellStore.getState().navigateBack();
    expect(useAppShellStore.getState().breadcrumb).toEqual(['ledger']);
    expect(nav).toHaveBeenCalledWith('ledger', { force: true });
  });

  it('navigateBack sets suppression token so the next recordBreadcrumb for prevTab is suppressed', () => {
    const nav = vi.fn();
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    useAppShellStore.getState().recordBreadcrumb('ledger');
    useAppShellStore.getState().recordBreadcrumb('gst');
    useAppShellStore.getState().navigateBack();
    useAppShellStore.getState().recordBreadcrumb('ledger');
    expect(useAppShellStore.getState().breadcrumb).toEqual(['ledger']);
  });

  it('navigateBack does not call navigate when navigate is null', () => {
    useAppShellStore.getState().recordBreadcrumb('ledger');
    useAppShellStore.getState().recordBreadcrumb('gst');
    expect(() => useAppShellStore.getState().navigateBack()).not.toThrow();
    expect(useAppShellStore.getState().breadcrumb).toEqual(['ledger']);
  });

  it('navigateBack dispatches an sb:toast event when breadcrumb < 2', () => {
    const toasts: Array<{ message: string; type?: string }> = [];
    const handler = (e: Event) => { toasts.push((e as CustomEvent).detail); };
    window.addEventListener('sb:toast', handler);
    try {
      useAppShellStore.getState().recordBreadcrumb('ledger');
      useAppShellStore.getState().navigateBack();
      expect(toasts).toEqual([{ message: 'Nothing to go back to.', type: 'info' }]);
    } finally {
      window.removeEventListener('sb:toast', handler);
    }
  });

  it('navigateBack survives when no sb:toast listener is attached', () => {
    useAppShellStore.getState().recordBreadcrumb('ledger');
    expect(() => useAppShellStore.getState().navigateBack()).not.toThrow();
  });

  it('navigateBack survives when the toast bridge dispatch throws', () => {
    // exception to its virtual console, which vitest counts as an
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent').mockImplementationOnce(() => {
      throw new Error('bridge error');
    });
    useAppShellStore.getState().recordBreadcrumb('ledger');
    expect(() => useAppShellStore.getState().navigateBack()).not.toThrow();
    expect(dispatchSpy).toHaveBeenCalled();
  });

  it('recordBreadcrumb clears stale suppression token when tab differs', () => {
    const nav = vi.fn();
    useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
    useAppShellStore.getState().recordBreadcrumb('a');
    useAppShellStore.getState().recordBreadcrumb('b');
    useAppShellStore.getState().navigateBack(); 
    useAppShellStore.getState().recordBreadcrumb('c');
    expect(useAppShellStore.getState().breadcrumb).toEqual(['a', 'c']);
  });
});

describe('useAppShellStore — undo stack', () => {
  it('defaults to empty', () => {
    expect(useAppShellStore.getState().undoStack).toEqual([]);
  });

  it('pushUndo adds an entry', () => {
    useAppShellStore.getState().pushUndo({ label: 'Delete invoice', undo: () => {} });
    expect(useAppShellStore.getState().undoStack).toHaveLength(1);
    expect(useAppShellStore.getState().undoStack[0].label).toBe('Delete invoice');
  });

  it('pushUndo stamps a unique id and timestamp', () => {
    useAppShellStore.getState().pushUndo({ label: 'x', undo: () => {} });
    const e = useAppShellStore.getState().undoStack[0];
    expect(typeof e.id).toBe('string');
    expect(e.id.startsWith('undo_')).toBe(true);
    expect(typeof e.timestamp).toBe('number');
  });

  it('performUndo invokes the undo callback', () => {
    const undo = vi.fn();
    useAppShellStore.getState().pushUndo({ label: 'x', undo });
    useAppShellStore.getState().performUndo();
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('performUndo pops the entry after invoking undo', () => {
    useAppShellStore.getState().pushUndo({ label: 'x', undo: () => {} });
    useAppShellStore.getState().performUndo();
    expect(useAppShellStore.getState().undoStack).toHaveLength(0);
  });

  it('performUndo on empty stack is a no-op', () => {
    expect(() => useAppShellStore.getState().performUndo()).not.toThrow();
    expect(useAppShellStore.getState().undoStack).toHaveLength(0);
  });

  it('pushUndo replaces consecutive duplicates (single label collapsed)', () => {
    useAppShellStore.getState().pushUndo({ label: 'dup', undo: () => {} });
    useAppShellStore.getState().pushUndo({ label: 'dup', undo: () => {} });
    expect(useAppShellStore.getState().undoStack).toHaveLength(1);
  });

  it('pushUndo replaces the undo callback when collapsing duplicates', () => {
    const undo1 = vi.fn();
    const undo2 = vi.fn();
    useAppShellStore.getState().pushUndo({ label: 'dup', undo: undo1 });
    useAppShellStore.getState().pushUndo({ label: 'dup', undo: undo2 });
    expect(useAppShellStore.getState().undoStack).toHaveLength(1);
    useAppShellStore.getState().performUndo();
    expect(undo1).not.toHaveBeenCalled();
    expect(undo2).toHaveBeenCalledTimes(1);
  });

  it('pushUndo does not collapse different labels', () => {
    useAppShellStore.getState().pushUndo({ label: 'a', undo: () => {} });
    useAppShellStore.getState().pushUndo({ label: 'b', undo: () => {} });
    expect(useAppShellStore.getState().undoStack).toHaveLength(2);
  });

  it('pushUndo caps the stack at 10 entries (FIFO eviction)', () => {
    for (let i = 0; i < 15; i++) {
      useAppShellStore.getState().pushUndo({ label: `label-${i}`, undo: () => {} });
    }
    expect(useAppShellStore.getState().undoStack).toHaveLength(10);
    expect(useAppShellStore.getState().undoStack[0].label).toBe('label-5');
    expect(useAppShellStore.getState().undoStack[9].label).toBe('label-14');
  });

  it('clearUndo empties the stack', () => {
    useAppShellStore.getState().pushUndo({ label: 'a', undo: () => {} });
    useAppShellStore.getState().clearUndo();
    expect(useAppShellStore.getState().undoStack).toHaveLength(0);
  });

  it('auto-evicts undo entries after 10 seconds', () => {
    vi.useFakeTimers();
    try {
      useAppShellStore.getState().pushUndo({ label: 'a', undo: () => {} });
      vi.advanceTimersByTime(10001);
      expect(useAppShellStore.getState().undoStack).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does NOT evict entries before 10 seconds', () => {
    vi.useFakeTimers();
    try {
      useAppShellStore.getState().pushUndo({ label: 'a', undo: () => {} });
      vi.advanceTimersByTime(9000);
      expect(useAppShellStore.getState().undoStack).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('auto-eviction only removes the targeted entry (other entries stay)', () => {
    vi.useFakeTimers();
    try {
      useAppShellStore.getState().pushUndo({ label: 'a', undo: () => {} });
      vi.advanceTimersByTime(5000);
      useAppShellStore.getState().pushUndo({ label: 'b', undo: () => {} });
      vi.advanceTimersByTime(5001); 
      expect(useAppShellStore.getState().undoStack).toHaveLength(1);
      expect(useAppShellStore.getState().undoStack[0].label).toBe('b');
    } finally {
      vi.useRealTimers();
    }
  });

  it('performUndo keeps the entry when undo throws (Error instance)', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    useAppShellStore.getState().pushUndo({ label: 'x', undo: () => { throw new Error('boom'); } });
    useAppShellStore.getState().performUndo();
    expect(useAppShellStore.getState().undoStack).toHaveLength(1); 
    expect(errSpy).toHaveBeenCalled();
  });

  it('performUndo surfaces an error toast via sb:toast when undo throws (Error instance)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const toasts: Array<{ message: string; type?: string }> = [];
    const handler = (e: Event) => { toasts.push((e as CustomEvent).detail); };
    window.addEventListener('sb:toast', handler);
    try {
      useAppShellStore.getState().pushUndo({ label: 'x', undo: () => { throw new Error('boom'); } });
      useAppShellStore.getState().performUndo();
      expect(toasts).toEqual([{ message: 'Undo failed: boom', type: 'error' }]);
    } finally {
      window.removeEventListener('sb:toast', handler);
    }
  });

  it('performUndo surfaces "unknown error" via sb:toast when undo throws non-Error', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const toasts: Array<{ message: string; type?: string }> = [];
    const handler = (e: Event) => { toasts.push((e as CustomEvent).detail); };
    window.addEventListener('sb:toast', handler);
    try {
      useAppShellStore.getState().pushUndo({ label: 'x', undo: () => { throw 'string error'; } });
      useAppShellStore.getState().performUndo();
      expect(toasts).toEqual([{ message: 'Undo failed: unknown error', type: 'error' }]);
    } finally {
      window.removeEventListener('sb:toast', handler);
    }
  });

  it('performUndo survives when the toast bridge dispatch throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // (which vitest counts as an unhandled error → false CI failure).
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent').mockImplementationOnce(() => {
      throw new Error('bridge error');
    });
    useAppShellStore.getState().pushUndo({ label: 'x', undo: () => { throw new Error('boom'); } });
    expect(() => useAppShellStore.getState().performUndo()).not.toThrow();
    expect(dispatchSpy).toHaveBeenCalled();
  });

  it('performUndo pops the entry when undo succeeds (no toast dispatched)', () => {
    const toasts: Array<{ message: string; type?: string }> = [];
    const handler = (e: Event) => { toasts.push((e as CustomEvent).detail); };
    window.addEventListener('sb:toast', handler);
    try {
      useAppShellStore.getState().pushUndo({ label: 'x', undo: () => {} });
      useAppShellStore.getState().performUndo();
      expect(toasts).toEqual([]);
    } finally {
      window.removeEventListener('sb:toast', handler);
    }
  });
});

describe('useAppShellStore — darkMode', () => {
  it('defaults to false', () => {
    expect(useAppShellStore.getState().darkMode).toBe(false);
  });

  it('registerDarkMode stores the setter + current value', () => {
    const setter = vi.fn();
    useAppShellStore.getState().registerDarkMode(setter, true);
    expect(useAppShellStore.getState().setDarkMode).toBe(setter);
    expect(useAppShellStore.getState().darkMode).toBe(true);
  });

  it('setDarkMode is null until registerDarkMode is called', () => {
    expect(useAppShellStore.getState().setDarkMode).toBeNull();
  });

  it('registerDarkMode updates darkMode when re-registered with a different value', () => {
    const setter1 = vi.fn();
    const setter2 = vi.fn();
    useAppShellStore.getState().registerDarkMode(setter1, true);
    useAppShellStore.getState().registerDarkMode(setter2, false);
    expect(useAppShellStore.getState().setDarkMode).toBe(setter2);
    expect(useAppShellStore.getState().darkMode).toBe(false);
  });
});

describe('useAppShellStore — tour', () => {
  it('defaults to tourOpen=false', () => {
    expect(useAppShellStore.getState().tourOpen).toBe(false);
  });

  it('setTourOpen flips tourOpen', () => {
    useAppShellStore.getState().setTourOpen(true);
    expect(useAppShellStore.getState().tourOpen).toBe(true);
  });

  it('setTourOpen(false) closes tour', () => {
    useAppShellStore.getState().setTourOpen(true);
    useAppShellStore.getState().setTourOpen(false);
    expect(useAppShellStore.getState().tourOpen).toBe(false);
  });

  it('startTour opens the tour', () => {
    useAppShellStore.getState().startTour();
    expect(useAppShellStore.getState().tourOpen).toBe(true);
  });
});

describe('useAppShellStore — opened stubs (persisted recent invoices)', () => {
  it('defaults to empty', () => {
    expect(useAppShellStore.getState().openedStubs).toEqual([]);
  });

  it('recordOpened adds a stub', () => {
    useAppShellStore.getState().recordOpened(makeStub());
    expect(useAppShellStore.getState().openedStubs).toHaveLength(1);
  });

  it('recordOpened increments openCount on re-open', () => {
    const baseStub = makeStub({ id: 'inv-1', openCount: 1 });
    useAppShellStore.getState().recordOpened(baseStub);
    useAppShellStore.getState().recordOpened(baseStub);
    expect(useAppShellStore.getState().openedStubs[0].openCount).toBe(2);
  });

  it('recordOpened sets openedAt to Date.now() on each call', () => {
    const before = Date.now();
    useAppShellStore.getState().recordOpened(makeStub());
    const after = Date.now();
    const openedAt = useAppShellStore.getState().openedStubs[0].openedAt;
    expect(openedAt).toBeGreaterThanOrEqual(before);
    expect(openedAt).toBeLessThanOrEqual(after);
  });

  it('recordOpened sorts by openCount DESC then openedAt DESC', () => {
    useAppShellStore.getState().recordOpened(makeStub({ id: 'a', openCount: 1 }));
    useAppShellStore.getState().recordOpened(makeStub({ id: 'b', openCount: 1 }));
    useAppShellStore.getState().recordOpened(makeStub({ id: 'b' })); 
    const list = useAppShellStore.getState().openedStubs;
    expect(list[0].id).toBe('b'); 
    expect(list[1].id).toBe('a');
  });

  it('recordOpened breaks openCount ties by openedAt DESC', () => {
    useAppShellStore.getState().recordOpened(makeStub({ id: 'a' }));
    useAppShellStore.getState().recordOpened(makeStub({ id: 'b' }));
    const list = useAppShellStore.getState().openedStubs;
    expect(list[0].id).toBe('b'); 
    expect(list[1].id).toBe('a');
  });

  it('recordOpened caps the list at RECENT_MAX (8)', () => {
    for (let i = 0; i < 12; i++) {
      useAppShellStore.getState().recordOpened(makeStub({ id: `inv-${i}` }));
    }
    expect(useAppShellStore.getState().openedStubs.length).toBeLessThanOrEqual(8);
  });

  it('recordOpened handles existing stub with undefined openCount', () => {
    useAppShellStore.setState({
      openedStubs: [{
        id: 'inv-1', invoiceNumber: 'I', buyerName: 'B', date: '2024-01-01',
        grandTotal: 100, status: 'Unpaid', openedAt: 1,
      } as unknown as ReturnType<typeof makeStub>],
    });
    useAppShellStore.getState().recordOpened(makeStub({ id: 'inv-1', openCount: 1 }));
    expect(useAppShellStore.getState().openedStubs[0].openCount).toBe(1);
  });

  it('clearOpened empties the list', () => {
    useAppShellStore.getState().recordOpened(makeStub());
    useAppShellStore.getState().clearOpened();
    expect(useAppShellStore.getState().openedStubs).toHaveLength(0);
  });

  it('persists openedStubs to localStorage', () => {
    useAppShellStore.getState().recordOpened(makeStub());
    const stored = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].id).toBe('inv-1');
  });

  it('clearOpened writes empty list to localStorage', () => {
    useAppShellStore.getState().recordOpened(makeStub());
    useAppShellStore.getState().clearOpened();
    const stored = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    expect(stored).toHaveLength(0);
  });

  it('recordOpened writes the sorted list to localStorage', () => {
    useAppShellStore.getState().recordOpened(makeStub({ id: 'a' }));
    useAppShellStore.getState().recordOpened(makeStub({ id: 'b' }));
    useAppShellStore.getState().recordOpened(makeStub({ id: 'b' }));
    const stored = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    expect(stored[0].id).toBe('b');
    expect(stored[1].id).toBe('a');
  });

  it('recordOpened caps the localStorage list at RECENT_MAX (8)', () => {
    for (let i = 0; i < 12; i++) {
      useAppShellStore.getState().recordOpened(makeStub({ id: `inv-${i}` }));
    }
    const stored = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    expect(stored.length).toBeLessThanOrEqual(8);
  });

  it('writeRecent swallows localStorage.setItem quota errors', () => {
    const original = localStorage.setItem.bind(localStorage);
    const err = new DOMException('quota exceeded', 'QuotaExceededError');
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw err; });
    expect(() => useAppShellStore.getState().recordOpened(makeStub())).not.toThrow();
    expect(useAppShellStore.getState().openedStubs).toHaveLength(1);
    localStorage.setItem = original;
  });
});

describe('useAppShellStore — KNOWN_TABS', () => {
  it('includes "dashboard"', () => {
    expect(KNOWN_TABS.has('dashboard')).toBe(true);
  });

  it('includes "ledger"', () => {
    expect(KNOWN_TABS.has('ledger')).toBe(true);
  });

  it('includes all primary navigation panels', () => {
    ['edit', 'scan', 'scanned_drafts', 'gst', 'pnl', 'purchases', 'parties', 'products',
     'companies', 'expenses', 'audit', 'settings', 'preview'].forEach((t) => {
      expect(KNOWN_TABS.has(t)).toBe(true);
    });
  });

  it('includes GST return panels', () => {
    ['gstr9', 'gstr9c', 'gstr3b', 'gstr2b-recon', 'itc_reversal', 'rcm', 'gst_payment'].forEach((t) => {
      expect(KNOWN_TABS.has(t)).toBe(true);
    });
    expect(KNOWN_TABS.has('itc-reversal')).toBe(false);
    expect(KNOWN_TABS.has('gst-payment')).toBe(false);
  });

  it('includes accounting panels', () => {
    ['vouchers', 'advance', 'accounting'].forEach((t) => {
      expect(KNOWN_TABS.has(t)).toBe(true);
    });
    expect(KNOWN_TABS.has('advance-receipt')).toBe(false);
    expect(KNOWN_TABS.has('modals')).toBe(false);
  });

  it('includes legacy / aliased tab ids used by the hash router', () => {
    ['itc_reversal', 'gst_payment', 'advance', 'ewaybill'].forEach((t) => {
      expect(KNOWN_TABS.has(t)).toBe(true);
    });
    expect(KNOWN_TABS.has('gstr2b_recon')).toBe(false);
    expect(KNOWN_TABS.has('e-waybill')).toBe(false);
    expect(KNOWN_TABS.has('rcm_panel')).toBe(false);
  });

  it('includes "financial_reports" + the Purchase Orders tab ids (primary + legacy alias)', () => {
    expect(KNOWN_TABS.has('financial_reports')).toBe(true);
    expect(KNOWN_TABS.has('purchase_orders')).toBe(true);
    expect(KNOWN_TABS.has('user_management')).toBe(true); 
  });

  it('excludes "branches" (module removed in Phase 4)', () => {
    expect(KNOWN_TABS.has('branches')).toBe(false);
  });

  it('excludes "import" (module removed in Phase 4)', () => {
    expect(KNOWN_TABS.has('import')).toBe(false);
  });

  it('excludes "stock_transfer" (module removed in Phase 4)', () => {
    expect(KNOWN_TABS.has('stock_transfer')).toBe(false);
  });

  it('excludes unknown tab ids', () => {
    expect(KNOWN_TABS.has('definitely-not-a-tab')).toBe(false);
  });
});

describe('useAppShellStore — initHistorySync', () => {
  it('is idempotent (safe to call multiple times)', () => {
    expect(() => initHistorySync()).not.toThrow();
    expect(() => initHistorySync()).not.toThrow();
  });

  it('does nothing when no navigator is registered (initial hash load)', () => {
    history.replaceState(null, '', '/#ledger');
    expect(() => initHistorySync()).not.toThrow();
  });

  it('navigates to the initial hash on load when a navigator is registered', () => {
    vi.useFakeTimers();
    try {
      const nav = vi.fn();
      useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
      history.replaceState(null, '', '/#gst');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      vi.runAllTimers();
      expect(nav).toHaveBeenCalledWith('gst');
    } finally {
      vi.useRealTimers();
    }
  });

  it('popstate handler ignores unknown tab hashes (e.g. #main-content)', () => {
    vi.useFakeTimers();
    try {
      const nav = vi.fn();
      useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
      history.replaceState(null, '', '/#main-content');
      window.dispatchEvent(new PopStateEvent('popstate'));
      vi.runAllTimers();
      expect(nav).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('popstate handler does NOT call nav when navigator is null', () => {
    vi.useFakeTimers();
    try {
      history.replaceState(null, '', '/#ledger');
      useAppShellStore.setState({ navigate: null });
      expect(() => window.dispatchEvent(new PopStateEvent('popstate'))).not.toThrow();
      vi.runAllTimers();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hashchange event triggers the same handler as popstate', () => {
    vi.useFakeTimers();
    try {
      const nav = vi.fn();
      useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
      history.replaceState(null, '', '/#ledger');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      vi.runAllTimers();
      expect(nav).toHaveBeenCalledWith('ledger');
    } finally {
      vi.useRealTimers();
    }
  });

  it('debounces rapid popstate + hashchange events (requestAnimationFrame)', () => {
    vi.useFakeTimers();
    try {
      const nav = vi.fn();
      useAppShellStore.getState().registerNavigator(nav, () => {}, () => {}, () => {});
      history.replaceState(null, '', '/#ledger');
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      vi.runAllTimers();
      expect(nav).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('useAppShellStore — NAV_COMMANDS', () => {
  it('is a non-empty array', () => {
    expect(Array.isArray(NAV_COMMANDS)).toBe(true);
    expect(NAV_COMMANDS.length).toBeGreaterThan(10);
  });

  it('every command has id/label/hint/icon/group/keywords', () => {
    NAV_COMMANDS.forEach((c) => {
      expect(typeof c.id).toBe('string');
      expect(typeof c.label).toBe('string');
      expect(typeof c.hint).toBe('string');
      expect(typeof c.icon).toBe('string');
      expect(typeof c.group).toBe('string');
      expect(Array.isArray(c.keywords)).toBe(true);
    });
  });

  it('includes a "dashboard" entry', () => {
    expect(NAV_COMMANDS.find((c) => c.id === 'dashboard')).toBeDefined();
  });

  it('includes an "edit" entry for New Invoice', () => {
    const edit = NAV_COMMANDS.find((c) => c.id === 'edit');
    expect(edit).toBeDefined();
    expect(edit!.group).toBe('Actions');
  });

  it('includes an "ewaybill" entry (aligned to KNOWN_TABS)', () => {
    const eway = NAV_COMMANDS.find((c) => c.id === 'ewaybill');
    expect(eway).toBeDefined();
    expect(eway!.label.toLowerCase()).toContain('way bill');
  });

  it('includes GST Returns group entries', () => {
    const gstGroup = NAV_COMMANDS.filter((c) => c.group === 'GST Returns');
    expect(gstGroup.length).toBeGreaterThanOrEqual(5);
  });

  it('includes Accounting group entries', () => {
    const acc = NAV_COMMANDS.filter((c) => c.group === 'Accounting');
    expect(acc.length).toBeGreaterThanOrEqual(3);
  });

  it('every command id is a known tab id', () => {
    NAV_COMMANDS.forEach((c) => {
      expect(KNOWN_TABS.has(c.id)).toBe(true);
    });
  });
});

describe('useAppShellStore — KEYBOARD_SHORTCUTS', () => {
  it('is a non-empty array', () => {
    expect(Array.isArray(KEYBOARD_SHORTCUTS)).toBe(true);
    expect(KEYBOARD_SHORTCUTS.length).toBeGreaterThan(2);
  });

  it('every group has a name + items array', () => {
    KEYBOARD_SHORTCUTS.forEach((g) => {
      expect(typeof g.group).toBe('string');
      expect(Array.isArray(g.items)).toBe(true);
      expect(g.items.length).toBeGreaterThan(0);
    });
  });

  it('every item has keys + label strings', () => {
    KEYBOARD_SHORTCUTS.forEach((g) => {
      g.items.forEach((i) => {
        expect(typeof i.keys).toBe('string');
        expect(typeof i.label).toBe('string');
      });
    });
  });

  it('includes a Global group', () => {
    expect(KEYBOARD_SHORTCUTS.find((g) => g.group === 'Global')).toBeDefined();
  });

  it('includes Ctrl K (command palette)', () => {
    const global = KEYBOARD_SHORTCUTS.find((g) => g.group === 'Global');
    expect(global!.items.some((i) => i.keys === 'Ctrl K' && i.label.toLowerCase().includes('palette'))).toBe(true);
  });

  it('includes Invoice Editor group with Ctrl S', () => {
    const editor = KEYBOARD_SHORTCUTS.find((g) => g.group === 'Invoice Editor');
    expect(editor).toBeDefined();
    expect(editor!.items.some((i) => i.keys === 'Ctrl S')).toBe(true);
  });

  it('includes Alt+letter panel navigation group', () => {
    const alt = KEYBOARD_SHORTCUTS.find((g) => g.group.includes('Alt+letter'));
    expect(alt).toBeDefined();
    expect(alt!.items.length).toBeGreaterThan(10);
  });

  it('the theme-cycle label is TRUTHFUL: it names every theme in EXPLICIT_THEME_CYCLE', () => {
    const global = KEYBOARD_SHORTCUTS.find((g) => g.group === 'Global');
    const item = global!.items.find((i) => i.keys === 'Ctrl Shift L');
    expect(item, 'Ctrl Shift L entry missing from the Global group').toBeDefined();
    for (const theme of EXPLICIT_THEME_CYCLE) {
      expect(
        item!.label.toLowerCase(),
        `theme-cycle label must mention "${theme}" (cycle order: ${EXPLICIT_THEME_CYCLE.join(' → ')})`,
      ).toContain(theme.toLowerCase());
    }
  });
});

describe('useAppShellStore — module-level client init', () => {
  it('loads openedStubs from localStorage on module load (already loaded)', () => {
    expect(useAppShellStore.getState().openedStubs).toEqual([]);
  });

  it('initHistorySync was auto-called on the client (idempotent)', () => {
    expect(() => initHistorySync()).not.toThrow();
  });
});

describe('useAppShellStore — emptySnapshot defaults', () => {
  it('defaults activeTab to "dashboard"', () => {
    expect(useAppShellStore.getState().activeTab).toBe('dashboard');
  });

  it('defaults companyName to "My Business"', () => {
    expect(useAppShellStore.getState().companyName).toBe('My Business');
  });

  it('defaults invoiceCount to 0', () => {
    expect(useAppShellStore.getState().invoiceCount).toBe(0);
  });

  it('defaults totalRevenue to 0', () => {
    expect(useAppShellStore.getState().totalRevenue).toBe(0);
  });

  it('defaults totalOutstanding to 0', () => {
    expect(useAppShellStore.getState().totalOutstanding).toBe(0);
  });

  it('defaults paidCount to 0', () => {
    expect(useAppShellStore.getState().paidCount).toBe(0);
  });

  it('defaults recentInvoices to []', () => {
    expect(useAppShellStore.getState().recentInvoices).toEqual([]);
  });

  it('defaults monthlyRevenue to []', () => {
    expect(useAppShellStore.getState().monthlyRevenue).toEqual([]);
  });

  it('defaults isDirty to false', () => {
    expect(useAppShellStore.getState().isDirty).toBe(false);
  });

  it('defaults lastSavedAt to null', () => {
    expect(useAppShellStore.getState().lastSavedAt).toBeNull();
  });

  it('defaults searchRecords to []', () => {
    expect(useAppShellStore.getState().searchRecords).toEqual([]);
  });
});

describe('useAppShellStore — recordOpened sort edge cases', () => {
  it('handles stubs with openCount=0 (falsy) in the sort comparator', () => {
    useAppShellStore.setState({
      openedStubs: [{
        id: 'a', invoiceNumber: 'I', buyerName: 'B', date: '2024-01-01',
        grandTotal: 100, status: 'Unpaid', openedAt: 100, openCount: 0,
      }],
    });
    useAppShellStore.getState().recordOpened(makeStub({ id: 'b', openCount: 1 }));
    const list = useAppShellStore.getState().openedStubs;
    expect(list).toHaveLength(2);
    expect(list[0].id).toBe('b');
  });

  it('handles stubs with openedAt=0 (falsy) in the sort comparator', () => {
    useAppShellStore.setState({
      openedStubs: [{
        id: 'a', invoiceNumber: 'I', buyerName: 'B', date: '2024-01-01',
        grandTotal: 100, status: 'Unpaid', openedAt: 0, openCount: 1,
      }],
    });
    useAppShellStore.getState().recordOpened(makeStub({ id: 'b', openCount: 1 }));
    const list = useAppShellStore.getState().openedStubs;
    expect(list[0].id).toBe('b');
  });

  it('handles stubs with undefined openCount AND undefined openedAt', () => {
    useAppShellStore.setState({
      openedStubs: [{
        id: 'a', invoiceNumber: 'I', buyerName: 'B', date: '2024-01-01',
        grandTotal: 100, status: 'Unpaid',
      } as unknown as ReturnType<typeof makeStub>],
    });
    useAppShellStore.getState().recordOpened(makeStub({ id: 'b', openCount: 1 }));
    const list = useAppShellStore.getState().openedStubs;
    expect(list[0].id).toBe('b');
    expect(list[1].id).toBe('a');
  });
});

describe('useAppShellStore — SSR guards', () => {
  it('initHistorySync is a no-op when window is undefined (SSR)', async () => {
    const origWindow = globalThis.window;
    try {
      vi.resetModules();
      // @ts-expect-error — intentionally removing window for SSR test.
      delete globalThis.window;
      const mod = await import('@/components/smartbill/useAppShellStore');
      expect(() => mod.initHistorySync()).not.toThrow();
    } finally {
      globalThis.window = origWindow;
    }
  });

  it('module-level client init block runs when window is defined', async () => {
    const origWindow = globalThis.window;
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify([makeStub({ id: 'ssr-test' })]));
      vi.resetModules();
      const mod = await import('@/components/smartbill/useAppShellStore');
      expect(mod.useAppShellStore.getState().openedStubs.some((s) => s.id === 'ssr-test')).toBe(true);
      localStorage.removeItem(RECENT_KEY);
    } finally {
      vi.resetModules();
      await import('@/components/smartbill/useAppShellStore');
      globalThis.window = origWindow;
    }
  });

  it('initHistorySync initial-load branch parses known-tab hash (isKnownTab=true, nav=null)', async () => {
    const origWindow = globalThis.window;
    try {
      history.replaceState(null, '', '/#ledger');
      vi.resetModules();
      const mod = await import('@/components/smartbill/useAppShellStore');
      expect(mod.useAppShellStore.getState().navigate).toBeNull();
    } finally {
      history.replaceState(null, '', '/');
      vi.resetModules();
      await import('@/components/smartbill/useAppShellStore');
      globalThis.window = origWindow;
    }
  });

  it('initHistorySync initial-load branch ignores unknown-tab hash', async () => {
    const origWindow = globalThis.window;
    try {
      history.replaceState(null, '', '/#main-content');
      vi.resetModules();
      const mod = await import('@/components/smartbill/useAppShellStore');
      expect(mod.useAppShellStore.getState().navigate).toBeNull();
    } finally {
      history.replaceState(null, '', '/');
      vi.resetModules();
      await import('@/components/smartbill/useAppShellStore');
      globalThis.window = origWindow;
    }
  });

  it('initHistorySync initial-load branch handles empty contextId after slash (hash ends with /)', async () => {
    const origWindow = globalThis.window;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      history.replaceState(null, '', '/#edit/');
      vi.resetModules();
      const mod = await import('@/components/smartbill/useAppShellStore');
      expect(mod.useAppShellStore.getState().navigate).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      history.replaceState(null, '', '/');
      vi.resetModules();
      await import('@/components/smartbill/useAppShellStore');
      globalThis.window = origWindow;
    }
  });

});

describe('useAppShellStore — recordOpened sort fallbacks', () => {
  it('covers openCount=0 fallback in sort comparator', () => {
    useAppShellStore.setState({
      openedStubs: [
        makeStub({ id: 'inv-A', openCount: 0, openedAt: 1 }),
      ],
    });
    useAppShellStore.getState().recordOpened(makeStub({ id: 'inv-B' }));
    const stubs = useAppShellStore.getState().openedStubs;
    expect(stubs).toHaveLength(2);
    expect(stubs[0].id).toBe('inv-B');
    expect(stubs[1].id).toBe('inv-A');
  });

  it('covers openedAt=0 fallback when openCounts are tied', () => {
    useAppShellStore.setState({
      openedStubs: [
        makeStub({ id: 'inv-A', openCount: 0, openedAt: 0 }),
        makeStub({ id: 'inv-B', openCount: 0, openedAt: 1 }),
      ],
    });
    useAppShellStore.getState().recordOpened(makeStub({ id: 'inv-C' }));
    const stubs = useAppShellStore.getState().openedStubs;
    expect(stubs).toHaveLength(3);
    expect(stubs[0].id).toBe('inv-C');
    expect(stubs[1].id).toBe('inv-B');
    expect(stubs[2].id).toBe('inv-A');
  });
});
