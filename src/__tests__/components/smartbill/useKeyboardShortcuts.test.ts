import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, render } from '@testing-library/react';
import React from 'react';
import { useKeyboardShortcuts, type AppStateRef, type KeyboardShortcutsContext } from '@/components/smartbill/useKeyboardShortcuts';
import { prefixForTxnType } from '@/components/smartbill/editorHandlers';
import { useAppShellStore } from '@/components/smartbill/useAppShellStore';
import * as uiUtils from '@/utils';
import * as themeModule from '@/utils/theme';
import ModalsPanel, { type ModalsPanelProps } from '@/components/smartbill/panels/ModalsPanel';
import type { Company, PaymentModalState } from '@/types';

function makeAppState(overrides: Partial<AppStateRef> = {}): AppStateRef {
  return {
    activeTab: 'edit',
    previewMode: 'single',
    saveToLedger: vi.fn(),
    activeCompany: null,
    confirmDialog: null,
    paymentModal: null,
    showPartyDropdown: null,
    showProductDropdown: null,
    setConfirmDialog: vi.fn(),
    setPaymentModal: vi.fn(),
    setShowPartyDropdown: vi.fn(),
    setShowProductDropdown: vi.fn(),
    setInvoice: vi.fn(),
    setPreviewMode: vi.fn(),
    setIsDirty: vi.fn(),
    navigateTo: vi.fn(),
    showToast: vi.fn(),
    isDirty: false,
    isSidebarPinned: false,
    ...overrides,
  };
}

function makeCtx(overrides: Partial<KeyboardShortcutsContext> = {}): KeyboardShortcutsContext {
  return {
    setIsSidebarPinned: vi.fn(),
    setIsSidebarHovered: vi.fn(),
    setDarkMode: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
  };
}

function fireKey(opts: { key: string; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; metaKey?: boolean; target?: EventTarget | null }) {
  const ev = new KeyboardEvent('keydown', {
    key: opts.key,
    ctrlKey: !!opts.ctrlKey,
    shiftKey: !!opts.shiftKey,
    altKey: !!opts.altKey,
    metaKey: !!opts.metaKey,
    bubbles: true,
    cancelable: true,
  });
  if (opts.target && opts.target instanceof HTMLElement) {
    opts.target.dispatchEvent(ev);
  } else {
    document.dispatchEvent(ev);
  }
  return ev;
}

beforeEach(() => {
  useAppShellStore.setState({ navigate: null, shortcutsOpen: false, setShortcutsOpen: undefined, navigateBack: undefined });
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('prefixForTxnType (helper used by keyboard shortcuts)', () => {
  it('returns INV/ for sale', () => {
    expect(prefixForTxnType('sale')).toBe('INV/');
  });
  it('returns CR/ for credit_note', () => {
    expect(prefixForTxnType('credit_note')).toBe('CR/');
  });
  it('returns PUR/ for purchase', () => {
    expect(prefixForTxnType('purchase')).toBe('PUR/');
  });
  it('returns DR/ for debit_note', () => {
    expect(prefixForTxnType('debit_note')).toBe('DR/');
  });
  it('returns QUO/ for quotation', () => {
    expect(prefixForTxnType('quotation')).toBe('QUO/');
  });
  it('returns DC/ for challan', () => {
    expect(prefixForTxnType('challan')).toBe('DC/');
  });
  it('defaults to INV/ for undefined', () => {
    expect(prefixForTxnType(undefined)).toBe('INV/');
  });
  it('defaults to INV/ for unknown type', () => {
    expect(prefixForTxnType('garbage')).toBe('INV/');
  });
});

describe('isTypingTarget (verified via keyboard shortcut behaviour)', () => {
  it('does not fire Ctrl+N when focus is in an INPUT', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'n', ctrlKey: true, target: input });
    expect(appState.setInvoice).not.toHaveBeenCalled();
    expect(appState.navigateTo).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it('does not fire Ctrl+N when focus is in a TEXTAREA', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    ta.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'n', ctrlKey: true, target: ta });
    expect(appState.setInvoice).not.toHaveBeenCalled();
    document.body.removeChild(ta);
  });

  it('does not fire Ctrl+N when focus is in a SELECT', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    const sel = document.createElement('select');
    document.body.appendChild(sel);
    sel.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'n', ctrlKey: true, target: sel });
    expect(appState.setInvoice).not.toHaveBeenCalled();
    document.body.removeChild(sel);
  });

  it('does not fire Ctrl+N when focus is in a contentEditable element', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    const div = document.createElement('div');
    Object.defineProperty(div, 'isContentEditable', { get: () => true });
    document.body.appendChild(div);
    div.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'n', ctrlKey: true, target: div });
    expect(appState.setInvoice).not.toHaveBeenCalled();
    document.body.removeChild(div);
  });

  it('fires Ctrl+N when focus is NOT in a typing target', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'n', ctrlKey: true, target: document.body });
    expect(appState.setInvoice).toHaveBeenCalled();
    expect(appState.navigateTo).toHaveBeenCalledWith('edit');
  });

  it('Ctrl+S always fires (even when typing in an input)', () => {
    const appState = makeAppState({ activeTab: 'edit' });
    const ctx = makeCtx();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 's', ctrlKey: true, target: input });
    expect(appState.saveToLedger).toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it('Ctrl+S does not fire when activeTab is not edit/preview', () => {
    const appState = makeAppState({ activeTab: 'dashboard' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 's', ctrlKey: true, target: document.body });
    expect(appState.saveToLedger).not.toHaveBeenCalled();
  });

  it('Escape does NOT close confirmDialog from this hook (ModalsPanel coordinator owns it)', () => {
    const setConfirm = vi.fn();
    const appState = makeAppState({ confirmDialog: { message: 'sure?', onConfirm: () => {} } });
    appState.setConfirmDialog = setConfirm;
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'Escape', target: document.body });
    expect(setConfirm).not.toHaveBeenCalled();
  });

  it('Escape does NOT close paymentModal from this hook (ModalsPanel coordinator owns it)', () => {
    const setPay = vi.fn();
    const appState = makeAppState({ paymentModal: { invoice: {} as never, amount: 100, mode: 'cash' } as never });
    appState.setPaymentModal = setPay;
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'Escape', target: document.body });
    expect(setPay).not.toHaveBeenCalled();
  });

  it('Ctrl+B toggles sidebar pin', () => {
    const appState = makeAppState({ isSidebarPinned: false });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'b', ctrlKey: true, target: document.body });
    expect(ctx.setIsSidebarPinned).toHaveBeenCalledWith(true);
  });

  it('Ctrl+B un-pins when already pinned and clears sidebar-hovered', () => {
    const appState = makeAppState({ isSidebarPinned: true });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'b', ctrlKey: true, target: document.body });
    expect(ctx.setIsSidebarPinned).toHaveBeenCalledWith(false);
    expect(ctx.setIsSidebarHovered).toHaveBeenCalledWith(false);
  });

  it('? does NOT open the shortcuts overlay from this hook (WindowChrome owns the toggle)', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    useAppShellStore.setState({ setShortcutsOpen: vi.fn() });
    fireKey({ key: '?', target: document.body });
    expect(useAppShellStore.getState().setShortcutsOpen).not.toHaveBeenCalled();
  });
});

describe('Escape — dropdown closing', () => {
  it('closes showPartyDropdown when open', () => {
    const setShow = vi.fn();
    const appState = makeAppState({ showPartyDropdown: 'party-1' });
    appState.setShowPartyDropdown = setShow;
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'Escape', target: document.body });
    expect(setShow).toHaveBeenCalledWith(null);
  });

  it('closes showProductDropdown when open', () => {
    const setShow = vi.fn();
    const appState = makeAppState({ showProductDropdown: { index: 0, query: 'w' } });
    appState.setShowProductDropdown = setShow;
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'Escape', target: document.body });
    expect(setShow).toHaveBeenCalledWith(null);
  });

  it('Escape falls through without preventDefault when nothing is open', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'Escape', target: document.body });
    expect(ev.defaultPrevented).toBe(false);
    expect(appState.setConfirmDialog).not.toHaveBeenCalled();
    expect(appState.setPaymentModal).not.toHaveBeenCalled();
    expect(appState.setShowPartyDropdown).not.toHaveBeenCalled();
    expect(appState.setShowProductDropdown).not.toHaveBeenCalled();
  });

  it('Escape priority: hook touches NEITHER confirmDialog NOR paymentModal (coordinator owns both)', () => {
    const setConfirm = vi.fn();
    const setPay = vi.fn();
    const appState = makeAppState({
      confirmDialog: { message: 'a', onConfirm: () => {} },
      paymentModal: { invoice: {} as never, amount: 1, mode: 'cash' } as never,
    });
    appState.setConfirmDialog = setConfirm;
    appState.setPaymentModal = setPay;
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'Escape', target: document.body });
    expect(setConfirm).not.toHaveBeenCalled();
    expect(setPay).not.toHaveBeenCalled();
  });

  it('Escape still closes the party dropdown while a payment modal is open (dropdowns stay in this hook)', () => {
    const setPay = vi.fn();
    const setShowParty = vi.fn();
    const appState = makeAppState({
      paymentModal: { invoice: {} as never, amount: 1, mode: 'cash' } as never,
      showPartyDropdown: 'party-1',
    });
    appState.setPaymentModal = setPay;
    appState.setShowPartyDropdown = setShowParty;
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'Escape', target: document.body });
    expect(setShowParty).toHaveBeenCalledWith(null);
    expect(setPay).not.toHaveBeenCalled();
  });
});

describe('Escape closes modals — ModalsPanel coordinator (owner since AUDIT FIX 1.0.14)', () => {
  function makeModalsPanelProps(overrides: Partial<ModalsPanelProps> = {}): ModalsPanelProps {
    const noop = vi.fn();
    return {
      confirmDialog: null,
      setConfirmDialog: noop,
      paymentModal: null,
      setPaymentModal: noop,
      reminderModal: null,
      setReminderModal: noop,
      exportModalState: { open: false, ledger: false, parties: false, products: false, companySettings: false },
      setExportModalState: noop,
      customResetState: { open: false, type: 'range', year: '', month: '', startDate: '', endDate: '' },
      setCustomResetState: noop,
      fyViewArchive: null,
      setFyViewArchive: noop,
      csvImportState: { open: false, kind: 'parties', preview: null, error: null },
      setCsvImportState: noop,
      recurringModal: { open: false, invoice: null, frequency: 'monthly', count: 6, startDate: '' },
      setRecurringModal: noop,
      backupPromptState: { open: false, onConfirm: null },
      setBackupPromptState: noop,
      showToast: noop,
      confirmAction: noop,
      handleExportDatabase: noop,
      handleRestoreFyArchive: noop,
      handleSendReminder: noop,
      executeCustomReset: noop,
      logAction: noop,
      updateActiveCompanyFn: noop,
      activeCompany: { id: 'c1', name: 'Acme', ledger: [], parties: [], products: [] } as unknown as Company,
      ...overrides,
    };
  }

  function makePaymentModal(): PaymentModalState {
    return {
      id: 'inv-1', invoiceNumber: 'INV-001', transactionType: 'sale',
      date: '2025-04-15', amountPaid: 0, prevAmountPaid: 0, items: [],
    } as unknown as PaymentModalState;
  }

  it('Escape closes the confirm dialog when open (no requireText)', () => {
    const setConfirmDialog = vi.fn();
    render(React.createElement(ModalsPanel, makeModalsPanelProps({
      confirmDialog: { message: 'Delete this expense?', onConfirm: () => {} },
      setConfirmDialog,
    })));
    fireKey({ key: 'Escape' });
    expect(setConfirmDialog).toHaveBeenCalledWith(null);
  });

  it('Escape does NOT close a requireText confirm (the user must type the text or click Cancel)', () => {
    const setConfirmDialog = vi.fn();
    render(React.createElement(ModalsPanel, makeModalsPanelProps({
      confirmDialog: { message: 'Type DELETE to confirm.', onConfirm: () => {}, requireText: 'DELETE' },
      setConfirmDialog,
    })));
    fireKey({ key: 'Escape' });
    expect(setConfirmDialog).not.toHaveBeenCalled();
  });

  it('Escape closes the payment modal when open', () => {
    const setPaymentModal = vi.fn();
    render(React.createElement(ModalsPanel, makeModalsPanelProps({
      paymentModal: makePaymentModal(),
      setPaymentModal,
    })));
    fireKey({ key: 'Escape' });
    expect(setPaymentModal).toHaveBeenCalledWith(null);
  });

  it('Escape priority: confirmDialog wins over paymentModal (one press, ONE modal)', () => {
    const setConfirmDialog = vi.fn();
    const setPaymentModal = vi.fn();
    render(React.createElement(ModalsPanel, makeModalsPanelProps({
      confirmDialog: { message: 'a', onConfirm: () => {} },
      paymentModal: makePaymentModal(),
      setConfirmDialog,
      setPaymentModal,
    })));
    fireKey({ key: 'Escape' });
    expect(setConfirmDialog).toHaveBeenCalledWith(null);
    expect(setPaymentModal).not.toHaveBeenCalled();
  });
});

describe('Ctrl+S save shortcuts', () => {
  it('Ctrl+S calls saveToLedger on edit tab + preventDefault', () => {
    const appState = makeAppState({ activeTab: 'edit' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 's', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(appState.saveToLedger).toHaveBeenCalledWith();
  });

  it('Ctrl+S calls saveToLedger on preview tab', () => {
    const appState = makeAppState({ activeTab: 'preview' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 's', ctrlKey: true, target: document.body });
    expect(appState.saveToLedger).toHaveBeenCalledWith();
  });

  it('Ctrl+S preventDefault fires even when activeTab is not edit/preview', () => {
    const appState = makeAppState({ activeTab: 'dashboard' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 's', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(appState.saveToLedger).not.toHaveBeenCalled();
  });

  it('Ctrl+Shift+S calls saveToLedger(true) on edit tab', () => {
    const appState = makeAppState({ activeTab: 'edit' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'S', ctrlKey: true, shiftKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(appState.saveToLedger).toHaveBeenCalledWith(true);
  });

  it('Ctrl+Shift+S does not call saveToLedger on dashboard', () => {
    const appState = makeAppState({ activeTab: 'dashboard' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'S', ctrlKey: true, shiftKey: true, target: document.body });
    expect(appState.saveToLedger).not.toHaveBeenCalled();
  });

  it('plain "s" without Ctrl does not fire saveToLedger', () => {
    const appState = makeAppState({ activeTab: 'edit' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 's', target: document.body });
    expect(appState.saveToLedger).not.toHaveBeenCalled();
  });

  it('Cmd+S (Mac metaKey) calls saveToLedger on edit tab', () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      userAgentData: { value: { platform: 'MacIntel' }, configurable: true },
      platform: { value: 'MacIntel', configurable: true },
      userAgent: { value: 'Mozilla/5.0 (Macintosh)', configurable: true },
    }));
    const appState = makeAppState({ activeTab: 'edit' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 's', metaKey: true, target: document.body });
    expect(appState.saveToLedger).toHaveBeenCalled();
  });
});

describe('Ctrl+Shift+P print shortcut', () => {
  it('calls handlePrint on edit tab', () => {
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'P', ctrlKey: true, shiftKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(handlePrint).toHaveBeenCalled();
  });

  it('calls handlePrint on preview tab', () => {
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'preview', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'P', ctrlKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).toHaveBeenCalled();
  });

  it('shows actionable toast when not on edit/preview tab', () => {
    const showToast = vi.fn();
    const appState = makeAppState({ activeTab: 'dashboard' });
    appState.showToast = showToast;
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'P', ctrlKey: true, shiftKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(false);
    expect(showToast).toHaveBeenCalledWith('Open an invoice first to print.', 'info');
  });

  it('does not crash when handlePrint is undefined on edit tab (optional chaining)', () => {
    const appState = makeAppState({ activeTab: 'edit', handlePrint: undefined });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    expect(() => fireKey({ key: 'P', ctrlKey: true, shiftKey: true, target: document.body })).not.toThrow();
  });

  it('plain Ctrl+P (no shift) does NOT trigger handlePrint', () => {
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'p', ctrlKey: true, target: document.body });
    expect(handlePrint).not.toHaveBeenCalled();
  });
});

describe('Ctrl+Enter save alternate', () => {
  it('calls saveToLedger when not typing on edit tab', () => {
    const appState = makeAppState({ activeTab: 'edit' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'Enter', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(appState.saveToLedger).toHaveBeenCalled();
  });

  it('does not fire when typing (textarea)', () => {
    const appState = makeAppState({ activeTab: 'edit' });
    const ctx = makeCtx();
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    ta.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'Enter', ctrlKey: true, target: ta });
    expect(ev.defaultPrevented).toBe(false);
    expect(appState.saveToLedger).not.toHaveBeenCalled();
    document.body.removeChild(ta);
  });

  it('does not fire on non-edit/preview tab', () => {
    const appState = makeAppState({ activeTab: 'dashboard' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'Enter', ctrlKey: true, target: document.body });
    expect(appState.saveToLedger).not.toHaveBeenCalled();
  });

  it('plain Enter (no ctrl) does not fire save', () => {
    const appState = makeAppState({ activeTab: 'edit' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'Enter', target: document.body });
    expect(appState.saveToLedger).not.toHaveBeenCalled();
  });
});

describe('Ctrl+N new invoice shortcut', () => {
  it('creates a new invoice when isDirty is false', () => {
    const appState = makeAppState({ isDirty: false });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'n', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(appState.setInvoice).toHaveBeenCalled();
    expect(appState.setPreviewMode).toHaveBeenCalledWith('single');
    expect(appState.navigateTo).toHaveBeenCalledWith('edit');
    expect(appState.showToast).toHaveBeenCalledWith('New invoice started via shortcut.');
  });

  it('opens confirmDialog when isDirty is true', () => {
    const setConfirm = vi.fn();
    const appState = makeAppState({ isDirty: true });
    appState.setConfirmDialog = setConfirm;
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'n', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(setConfirm).toHaveBeenCalled();
    expect(appState.setInvoice).not.toHaveBeenCalled();
  });

  it('confirmDialog onConfirm creates the new invoice', () => {
    const setConfirm = vi.fn();
    const appState = makeAppState({ isDirty: true });
    appState.setConfirmDialog = setConfirm;
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'n', ctrlKey: true, target: document.body });
    const call = setConfirm.mock.calls[0][0];
    expect(call.message).toContain('Unsaved changes');
    expect(typeof call.onConfirm).toBe('function');
    call.onConfirm();
    expect(appState.setIsDirty).toHaveBeenCalledWith(false);
    expect(appState.setInvoice).toHaveBeenCalled();
    expect(appState.setPreviewMode).toHaveBeenCalledWith('single');
    expect(appState.navigateTo).toHaveBeenCalledWith('edit', { force: true });
    expect(appState.showToast).toHaveBeenCalledWith('New invoice started via shortcut.');
  });

  it('preventDefault does NOT fire when typing (Ctrl+N in input)', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'n', ctrlKey: true, target: input });
    expect(ev.defaultPrevented).toBe(false);
    document.body.removeChild(input);
  });
});

describe('Ctrl+B sidebar toggle', () => {
  it('preventDefault fires', () => {
    const appState = makeAppState({ isSidebarPinned: false });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'b', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
  });

  it('when pinning (was false), does NOT clear sidebar-hovered', () => {
    const appState = makeAppState({ isSidebarPinned: false });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'b', ctrlKey: true, target: document.body });
    expect(ctx.setIsSidebarPinned).toHaveBeenCalledWith(true);
    expect(ctx.setIsSidebarHovered).not.toHaveBeenCalled();
  });

  it('fires even when typing in an input (global shortcut)', () => {
    const appState = makeAppState({ isSidebarPinned: false });
    const ctx = makeCtx();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'b', ctrlKey: true, target: input });
    expect(ctx.setIsSidebarPinned).toHaveBeenCalledWith(true);
    document.body.removeChild(input);
  });
});

describe('Alt+ArrowLeft back navigation', () => {
  it('calls navigateBack from useAppShellStore', () => {
    const navigateBack = vi.fn();
    useAppShellStore.setState({ navigateBack });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'ArrowLeft', altKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(navigateBack).toHaveBeenCalled();
  });

  it('does not fire when Ctrl is also held', () => {
    const navigateBack = vi.fn();
    useAppShellStore.setState({ navigateBack });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'ArrowLeft', altKey: true, ctrlKey: true, target: document.body });
    expect(navigateBack).not.toHaveBeenCalled();
  });

  it('does not fire when Shift is also held', () => {
    const navigateBack = vi.fn();
    useAppShellStore.setState({ navigateBack });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'ArrowLeft', altKey: true, shiftKey: true, target: document.body });
    expect(navigateBack).not.toHaveBeenCalled();
  });

  it('does not fire when Meta is also held', () => {
    const navigateBack = vi.fn();
    useAppShellStore.setState({ navigateBack });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'ArrowLeft', altKey: true, metaKey: true, target: document.body });
    expect(navigateBack).not.toHaveBeenCalled();
  });

  it('does NOT fire while typing in an input (QA-FIX D5 — macOS Option+← is the caret-per-word jump; the shortcut previously hijacked it) and fires when not typing', () => {
    const navigateBack = vi.fn();
    useAppShellStore.setState({ navigateBack });
    const appState = makeAppState();
    const ctx = makeCtx();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'ArrowLeft', altKey: true, target: input });
    expect(navigateBack).not.toHaveBeenCalled();
    fireKey({ key: 'ArrowLeft', altKey: true, target: document.body });
    expect(navigateBack).toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it('does not crash when navigateBack is undefined', () => {
    useAppShellStore.setState({ navigateBack: undefined });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    expect(() => fireKey({ key: 'ArrowLeft', altKey: true, target: document.body })).not.toThrow();
  });
});

describe('Ctrl+Shift+L theme cycle', () => {
  it('cycles light → dark on first press (no stored pref)', () => {
    const showToast = vi.fn();
    const appState = makeAppState();
    const ctx = makeCtx({ showToast });
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('dark');
    expect(ctx.setDarkMode).toHaveBeenCalledWith(true);
    expect(showToast).toHaveBeenCalledWith('Theme: Dark');
  });

  it('cycles dark → grayscale', () => {
    localStorage.setItem('smartbill_theme_pref', 'dark');
    const showToast = vi.fn();
    const appState = makeAppState();
    const ctx = makeCtx({ showToast });
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body });
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('grayscale');
    expect(ctx.setDarkMode).toHaveBeenCalledWith(false);
    expect(showToast).toHaveBeenCalledWith('Theme: Grayscale (B&W)');
  });

  it('cycles grayscale → win98 (retro skins join the cycle)', () => {
    localStorage.setItem('smartbill_theme_pref', 'grayscale');
    const showToast = vi.fn();
    const appState = makeAppState();
    const ctx = makeCtx({ showToast });
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body });
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('win98');
    expect(ctx.setDarkMode).toHaveBeenCalledWith(false);
    expect(showToast).toHaveBeenCalledWith('Theme: Windows 98 (Classic)');
  });

  it('cycles win98 → winxp', () => {
    localStorage.setItem('smartbill_theme_pref', 'win98');
    const showToast = vi.fn();
    const appState = makeAppState();
    const ctx = makeCtx({ showToast });
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body });
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('winxp');
    expect(ctx.setDarkMode).toHaveBeenCalledWith(false);
    expect(showToast).toHaveBeenCalledWith('Theme: Windows XP (Luna)');
  });

  it('cycles winxp → light (full cycle wraps)', () => {
    localStorage.setItem('smartbill_theme_pref', 'winxp');
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body });
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('light');
    expect(ctx.showToast).toHaveBeenCalledWith('Theme: Light');
  });

  it('cycles light → dark again after a full cycle (order: light → dark → grayscale → win98 → winxp)', () => {
    localStorage.setItem('smartbill_theme_pref', 'light');
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body });
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('dark');
    expect(ctx.showToast).toHaveBeenCalledWith('Theme: Dark');
  });

  it('treats unknown stored pref as light (starts cycle from light)', () => {
    localStorage.setItem('smartbill_theme_pref', 'unknown-theme');
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body });
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('dark');
  });

  it('adds theme-transitioning class then removes it after 500ms', () => {
    vi.useFakeTimers();
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body });
    expect(document.documentElement.classList.contains('theme-transitioning')).toBe(true);
    vi.advanceTimersByTime(500);
    expect(document.documentElement.classList.contains('theme-transitioning')).toBe(false);
    vi.useRealTimers();
  });

  it('applies theme via applyTheme()', () => {
    const applySpy = vi.spyOn(themeModule, 'applyTheme');
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body });
    expect(applySpy).toHaveBeenCalledWith('dark');
  });

  it('handles localStorage.getItem throwing (private mode)', () => {
    const origGetItem = localStorage.getItem.bind(localStorage);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    expect(() => fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body })).not.toThrow();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(origGetItem);
  });

  it('handles localStorage.setItem throwing (private mode)', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    expect(() => fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: document.body })).not.toThrow();
    expect(ctx.setDarkMode).toHaveBeenCalledWith(true);
  });

  it('fires even when typing (global shortcut)', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'L', ctrlKey: true, shiftKey: true, target: input });
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('dark');
    document.body.removeChild(input);
  });
});

describe('Ctrl+Alt+letter panel switch', () => {
  const cases: Array<[string, string]> = [
    ['d', 'dashboard'],
    ['i', 'edit'],
    ['l', 'ledger'],
    ['p', 'purchases'],
    ['g', 'gst'],
    ['a', 'accounting'],
    ['r', 'pnl'],
    ['t', 'template'],
    ['c', 'companies'],
    ['e', 'expenses'],
    ['u', 'audit'],
    ['x', 'settings'],
    ['v', 'vouchers'],
    ['m', 'preview'],
    ['f', 'scanned_drafts'],
  ];
  for (const [key, expectedTab] of cases) {
    it(`Ctrl+Alt+${key} navigates to ${expectedTab}`, () => {
      const navigate = vi.fn();
      useAppShellStore.setState({ navigate });
      const appState = makeAppState();
      const ctx = makeCtx();
      renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
      const ev = fireKey({ key, ctrlKey: true, altKey: true, target: document.body });
      expect(ev.defaultPrevented).toBe(true);
      expect(navigate).toHaveBeenCalledWith(expectedTab);
    });
  }

  it('Ctrl+Alt+1..6 navigates to GST sub-panels', () => {
    const expectedMap: Record<string, string> = {
      '1': 'einvoice', '2': 'ewaybill', '3': 'itc_reversal',
      '4': 'rcm', '5': 'gst_payment', '6': 'gstr2b-recon',
    };
    for (const [digit, tab] of Object.entries(expectedMap)) {
      const navigate = vi.fn();
      useAppShellStore.setState({ navigate });
      const appState = makeAppState();
      const ctx = makeCtx();
      renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
      const ev = fireKey({ key: digit, ctrlKey: true, altKey: true, target: document.body });
      expect(ev.defaultPrevented).toBe(true);
      expect(navigate).toHaveBeenCalledWith(tab);
    }
  });

  it('Ctrl+Alt+unknown letter does not navigate', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'z', ctrlKey: true, altKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('Ctrl+Alt+0 does not match (no entry in DIGIT_TAB_MAP)', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: '0', ctrlKey: true, altKey: true, target: document.body });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('Ctrl+Alt+letter does not fire when typing', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'd', ctrlKey: true, altKey: true, target: input });
    expect(navigate).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it('Ctrl+Alt+letter does not fire when Shift is also held', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'd', ctrlKey: true, altKey: true, shiftKey: true, target: document.body });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('Ctrl+Alt+letter does not fire when Meta is also held', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'd', ctrlKey: true, altKey: true, metaKey: true, target: document.body });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('Ctrl+Alt+n falls through to Ctrl+N new-invoice branch (source-code precedence)', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'n', ctrlKey: true, altKey: true, target: document.body });
    expect(navigate).not.toHaveBeenCalled();
    expect(appState.setInvoice).toHaveBeenCalled();
  });

  it('Ctrl+Alt+s falls through to Ctrl+S save branch (source-code precedence)', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState({ activeTab: 'edit' });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 's', ctrlKey: true, altKey: true, target: document.body });
    expect(navigate).not.toHaveBeenCalled();
    expect(appState.saveToLedger).toHaveBeenCalled();
  });

  it('does not crash when navigate is undefined', () => {
    useAppShellStore.setState({ navigate: undefined });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    expect(() => fireKey({ key: 'd', ctrlKey: true, altKey: true, target: document.body })).not.toThrow();
  });

  it('letter is lowercased before lookup (Ctrl+Alt+Shift+D fails because shift is held)', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'D', ctrlKey: true, altKey: true, shiftKey: true, target: document.body });
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('? shortcuts overlay — single-owner rule (WindowChrome owns `?`)', () => {
  it('hook does NOT open the overlay even when setShortcutsOpen is registered on the store', () => {
    const setShortcutsOpen = vi.fn();
    useAppShellStore.setState({ setShortcutsOpen });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: '?', target: document.body });
    expect(setShortcutsOpen).not.toHaveBeenCalled();
    expect(ev.defaultPrevented).toBe(false);
  });

  it('does not fire when typing in input', () => {
    const setShortcutsOpen = vi.fn();
    useAppShellStore.setState({ setShortcutsOpen });
    const appState = makeAppState();
    const ctx = makeCtx();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: '?', target: input });
    expect(setShortcutsOpen).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it('does not fire when Ctrl is held', () => {
    const setShortcutsOpen = vi.fn();
    useAppShellStore.setState({ setShortcutsOpen });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: '?', ctrlKey: true, target: document.body });
    expect(setShortcutsOpen).not.toHaveBeenCalled();
  });

  it('does not fire when Alt is held', () => {
    const setShortcutsOpen = vi.fn();
    useAppShellStore.setState({ setShortcutsOpen });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: '?', altKey: true, target: document.body });
    expect(setShortcutsOpen).not.toHaveBeenCalled();
  });

  it('does not crash when setShortcutsOpen is undefined on store', () => {
    useAppShellStore.setState({ setShortcutsOpen: undefined });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    expect(() => fireKey({ key: '?', target: document.body })).not.toThrow();
  });
});

describe('Ctrl+Shift+D high contrast', () => {
  it('toggles high contrast and shows toast with current state', () => {
    const toggleSpy = vi.spyOn(uiUtils, 'toggleHighContrast').mockReturnValue(true);
    const showToast = vi.fn();
    const appState = makeAppState();
    const ctx = makeCtx({ showToast });
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'D', ctrlKey: true, shiftKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(toggleSpy).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('High-contrast mode enabled.');
  });

  it('shows "disabled" toast when toggle returns false', () => {
    vi.spyOn(uiUtils, 'toggleHighContrast').mockReturnValue(false);
    const showToast = vi.fn();
    const appState = makeAppState();
    const ctx = makeCtx({ showToast });
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'D', ctrlKey: true, shiftKey: true, target: document.body });
    expect(showToast).toHaveBeenCalledWith('High-contrast mode disabled.');
  });
});

describe('Font size controls', () => {
  it('Ctrl++ increases font size', () => {
    const incSpy = vi.spyOn(uiUtils, 'increaseFontSize').mockImplementation(() => {});
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: '+', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(incSpy).toHaveBeenCalled();
  });

  it('Ctrl+= increases font size (same key as + without shift)', () => {
    const incSpy = vi.spyOn(uiUtils, 'increaseFontSize').mockImplementation(() => {});
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: '=', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(incSpy).toHaveBeenCalled();
  });

  it('Ctrl+- decreases font size', () => {
    const decSpy = vi.spyOn(uiUtils, 'decreaseFontSize').mockImplementation(() => {});
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: '-', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(true);
    expect(decSpy).toHaveBeenCalled();
  });

  it('Ctrl+0 resets font size + shows toast (does NOT preventDefault)', () => {
    const resetSpy = vi.spyOn(uiUtils, 'resetFontSize').mockImplementation(() => {});
    const showToast = vi.fn();
    const appState = makeAppState();
    const ctx = makeCtx({ showToast });
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: '0', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(false);
    expect(resetSpy).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('Font size reset.');
  });

  it('Ctrl++ fires even when typing', () => {
    const incSpy = vi.spyOn(uiUtils, 'increaseFontSize').mockImplementation(() => {});
    const appState = makeAppState();
    const ctx = makeCtx();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: '+', ctrlKey: true, target: input });
    expect(incSpy).toHaveBeenCalled();
    document.body.removeChild(input);
  });
});

describe('Ctrl+1..9 quick tab switch', () => {
  const TABS = ['dashboard', 'edit', 'scan', 'ledger', 'gst', 'purchases', 'parties', 'products', 'settings'];
  for (let i = 0; i < TABS.length; i++) {
    it(`Ctrl+${i + 1} navigates to ${TABS[i]}`, () => {
      const navigate = vi.fn();
      useAppShellStore.setState({ navigate });
      const appState = makeAppState();
      const ctx = makeCtx();
      renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
      const ev = fireKey({ key: String(i + 1), ctrlKey: true, target: document.body });
      expect(ev.defaultPrevented).toBe(true);
      expect(navigate).toHaveBeenCalledWith(TABS[i]);
    });
  }

  it('does not fire when Shift is held', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: '1', ctrlKey: true, shiftKey: true, target: document.body });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('Ctrl+1 with Alt held fires the DIGIT_TAB_MAP panel switch instead', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: '1', ctrlKey: true, altKey: true, target: document.body });
    expect(navigate).toHaveBeenCalledWith('einvoice');
  });

  it('does not fire when typing', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: '1', ctrlKey: true, target: input });
    expect(navigate).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it('does not crash when navigate is undefined', () => {
    useAppShellStore.setState({ navigate: undefined });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    expect(() => fireKey({ key: '1', ctrlKey: true, target: document.body })).not.toThrow();
  });

  it('Ctrl+0 (number 0) is handled by font-reset branch, NOT Ctrl+digit branch', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({ navigate });
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: '0', ctrlKey: true, target: document.body });
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('isMac detection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses navigator.userAgentData.platform when present (Mac)', () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      userAgentData: { value: { platform: 'macOS' }, configurable: true },
      platform: { value: 'Linux', configurable: true },
      userAgent: { value: 'Mozilla/5.0 (X11; Linux)', configurable: true },
    }));
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'P', metaKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).toHaveBeenCalled();
  });

  it('uses navigator.userAgentData.platform when present (non-Mac, falls back to platform)', () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      userAgentData: { value: { platform: 'Windows' }, configurable: true },
      platform: { value: 'Win32', configurable: true },
      userAgent: { value: 'Mozilla/5.0 (Windows)', configurable: true },
    }));
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'P', metaKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).not.toHaveBeenCalled();
    fireKey({ key: 'P', ctrlKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).toHaveBeenCalled();
  });

  it('falls back to navigator.platform when userAgentData is undefined (Mac)', () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      userAgentData: { value: undefined, configurable: true },
      platform: { value: 'MacIntel', configurable: true },
      userAgent: { value: 'Mozilla/5.0', configurable: true },
    }));
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'P', metaKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).toHaveBeenCalled();
  });

  it('falls back to navigator.userAgent regex when platform is non-Mac', () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      userAgentData: { value: undefined, configurable: true },
      platform: { value: 'Linux', configurable: true },
      userAgent: { value: 'Mozilla/5.0 (iPad)', configurable: true },
    }));
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'P', metaKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).toHaveBeenCalled();
  });

  it('userAgent regex matches iPhone', () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      userAgentData: { value: undefined, configurable: true },
      platform: { value: 'Linux', configurable: true },
      userAgent: { value: 'Mozilla/5.0 (iPhone)', configurable: true },
    }));
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'P', metaKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).toHaveBeenCalled();
  });

  it('userAgent regex matches iPod', () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      userAgentData: { value: undefined, configurable: true },
      platform: { value: 'Linux', configurable: true },
      userAgent: { value: 'Mozilla/5.0 (iPod)', configurable: true },
    }));
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'P', metaKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).toHaveBeenCalled();
  });

  it('detects Windows (none of the Mac paths match)', () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      userAgentData: { value: undefined, configurable: true },
      platform: { value: 'Win32', configurable: true },
      userAgent: { value: 'Mozilla/5.0 (Windows NT 10.0)', configurable: true },
    }));
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'P', metaKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).not.toHaveBeenCalled();
  });
});

describe('listener teardown', () => {
  it('removes the keydown listener on unmount', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const appState = makeAppState();
    const ctx = makeCtx();
    const { unmount } = renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const keydownAdd = addSpy.mock.calls.find(c => (c[0] as string) === 'keydown');
    expect(keydownAdd).toBeDefined();
    const registered = keydownAdd![1];
    unmount();
    const keydownRemove = removeSpy.mock.calls.find(c => (c[0] as string) === 'keydown' && c[1] === registered);
    expect(keydownRemove).toBeDefined();
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it('after unmount, keydown events do not invoke appState callbacks', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    const { unmount } = renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    unmount();
    fireKey({ key: 's', ctrlKey: true, target: document.body });
    expect(appState.saveToLedger).not.toHaveBeenCalled();
  });
});

describe('unknown keystrokes', () => {
  it('Ctrl+Z (unknown) does not preventDefault or invoke handlers', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'z', ctrlKey: true, target: document.body });
    expect(ev.defaultPrevented).toBe(false);
    expect(appState.saveToLedger).not.toHaveBeenCalled();
    expect(ctx.setIsSidebarPinned).not.toHaveBeenCalled();
  });

  it('plain letter with no modifier does not match any shortcut', () => {
    const appState = makeAppState();
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = fireKey({ key: 'x', target: document.body });
    expect(ev.defaultPrevented).toBe(false);
    expect(appState.setInvoice).not.toHaveBeenCalled();
  });
});

describe('useKeyboardShortcuts — isTypingTarget non-HTMLElement target (L82)', () => {
  it('isTypingTarget returns false when target is document (not an HTMLElement)', () => {
    const saveToLedger = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', saveToLedger });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    const ev = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(ev);
    expect(saveToLedger).toHaveBeenCalled();
  });
});

describe('useKeyboardShortcuts — navigator.platform undefined fallback (L102)', () => {
  it('uses -1 fallback when navigator.platform is undefined (L102 ?? -1 branch)', () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      userAgentData: { value: undefined, configurable: true },
      platform: { value: undefined, configurable: true },
      userAgent: { value: 'Mozilla/5.0 (X11; Linux x86_64)', configurable: true },
    }));
    const handlePrint = vi.fn();
    const appState = makeAppState({ activeTab: 'edit', handlePrint });
    const ctx = makeCtx();
    renderHook(() => useKeyboardShortcuts({ current: appState }, ctx));
    fireKey({ key: 'P', metaKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).not.toHaveBeenCalled();
    fireKey({ key: 'P', ctrlKey: true, shiftKey: true, target: document.body });
    expect(handlePrint).toHaveBeenCalled();
  });
});
