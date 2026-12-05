'use client';

import { create } from 'zustand';
import type { Invoice } from '@/types';
import { emitSmartBillToast } from './toastBridge';

export type RecentInvoice = {
  id: string;
  invoiceNumber: string;
  buyerName: string;
  date: string;
  grandTotal: number;
  status: string;
  raw?: Invoice;
};

export type MonthlyRevenue = { month: string; total: number };

export type SearchRecord = {
  id: string;
  kind: 'invoice' | 'party' | 'product';
  title: string;
  subtitle: string;
  meta: string;
  raw: unknown; 
};

export type OpenedStub = {
  id: string;
  invoiceNumber: string;
  buyerName: string;
  date: string;
  grandTotal: number;
  status: string;
  openedAt: number;
  openCount: number;
};

export type RuntimeSnapshot = {
  activeTab: string;
  companyName: string;
  invoiceCount: number;
  totalRevenue: number;
  totalOutstanding: number;
  paidCount: number;
  recentInvoices: RecentInvoice[];
  monthlyRevenue: MonthlyRevenue[];
  isDirty: boolean;
  lastSavedAt: number | null;
  searchRecords: SearchRecord[];
  syncEnabled: boolean;
  syncStatus: 'disabled' | 'idle' | 'syncing' | 'offline' | 'error';
  lastSyncAt: number | null;
  editorDocType?: 'sale' | 'purchase' | 'credit_note' | 'debit_note' | 'purchase_debit_note' | 'quotation' | 'challan' | 'bill_of_supply';
};

type AppShellStore = RuntimeSnapshot & {
  setRuntime: (_snap: Partial<RuntimeSnapshot>) => void;
  navigate: ((_tab: string, _opts?: { force?: boolean }) => void) | null;
  createNewInvoice: (() => void) | null;
  openInvoice: ((_invoice: Invoice) => void) | null;
  goToParty: ((_partyName: string) => void) | null;
  registerNavigator: (
    _navigate: (_tab: string, _opts?: { force?: boolean }) => void,
    _createNewInvoice: () => void,
    _openInvoice: (_invoice: Invoice) => void,
    _goToParty: (_partyName: string) => void,
  ) => void;
  saveAndNewInvoice: (() => void) | null;
  registerSaveAndNew: (_fn: () => void) => void;
  paletteOpen: boolean;
  setPaletteOpen: (_open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (_open: boolean) => void;
  ledgerFilterStatusSetter: ((_status: string) => void) | null;
  registerLedgerFilterStatus: (_setter: ((_status: string) => void) | null) => void;
  applyLedgerFilterStatus: (_status: string) => void;
  openedStubs: OpenedStub[];
  recordOpened: (_stub: OpenedStub) => void;
  clearOpened: () => void;
  darkMode: boolean;
  setDarkMode: ((_v: boolean) => void) | null;
  registerDarkMode: (_setter: (_v: boolean) => void, _current: boolean) => void;
  tourOpen: boolean;
  setTourOpen: (_open: boolean) => void;
  startTour: () => void;
  breadcrumb: string[];
  recordBreadcrumb: (_tab: string) => void;
  navigateBack: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (_v: boolean) => void;
  revealSidebar: (() => void) | null;
  registerRevealSidebar: (_fn: () => void) => void;
  undoStack: Array<{ id: string; label: string; undo: () => void; timestamp: number }>;
  pushUndo: (_entry: { label: string; undo: () => void }) => void;
  performUndo: () => void;
  clearUndo: () => void;
};

const emptySnapshot: RuntimeSnapshot = {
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
  syncEnabled: false,
  syncStatus: 'disabled',
  lastSyncAt: null,
  editorDocType: undefined,
};

const RECENT_KEY = 'smartbill_recent_opened';
const RECENT_MAX = 8;
let _suppressBreadcrumbToken: number | null = null;
let _suppressBreadcrumbTab: string | null = null;
const readRecent = (): OpenedStub[] => {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
};
const writeRecent = (list: OpenedStub[]) => {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
  } catch {
  }
};
export const KNOWN_TABS = new Set<string>([
  'dashboard', 'edit', 'scan', 'scanned_drafts', 'ledger', 'gst', 'pnl',
  'purchases', 'parties', 'products', 'template', 'companies',
  'expenses', 'audit', 'settings', 'preview', 'einvoice', 'gstr9',
  'gstr9c', 'gstr3b', 'gstr2b-recon', 'rcm', 'itc_reversal',
  'gst_payment',
  'vouchers', 'advance', 'accounting',
  'ewaybill',
  'financial_reports', 'purchase_orders', 'user_management',
  'diagnostics',
]);

let _isHandlingPopstate = false;
let _historySyncInitialized = false;

const isKnownTab = (tab: string | undefined | null): tab is string =>
  !!tab && KNOWN_TABS.has(tab);

const wrapNavigatorWithHistory = (
  navigate: (_tab: string, _opts?: { force?: boolean }) => void,
): ((_tab: string, _opts?: { force?: boolean }) => void) => (tab: string, opts?: { force?: boolean }) => {
  const safeTab = isKnownTab(tab) ? tab : 'dashboard';
  if (typeof window !== 'undefined' && !_isHandlingPopstate) {
    const currentHash = window.location.hash.slice(1);
    if (safeTab !== currentHash) {
      try {
        if (safeTab && safeTab !== 'dashboard') {
          window.history.pushState(null, '', `#${safeTab}`);
        } else if (currentHash) {
          window.history.pushState(
            null,
            '',
            window.location.pathname + window.location.search,
          );
        }
      } catch {
      }
    }
  }
  if (opts === undefined) navigate(safeTab);
  else navigate(safeTab, opts);
};

export const initHistorySync = (): void => {
  if (typeof window === 'undefined') return;
  if (_historySyncInitialized) return;
  _historySyncInitialized = true;

  const onPopState = () => {
    const raw = window.location.hash.slice(1);
    const tab: string | undefined = raw.indexOf('/') < 0 ? raw : raw.slice(0, raw.indexOf('/'));
    if (!isKnownTab(tab)) return;
    const nav = useAppShellStore.getState().navigate;
    if (!nav) return;
    _isHandlingPopstate = true;
    try {
      nav(tab);
    } finally {
      _isHandlingPopstate = false;
    }
  };

  let pendingPopstate = false;
  const debouncedPopState = () => {
    if (pendingPopstate) return;
    pendingPopstate = true;
    requestAnimationFrame(() => { pendingPopstate = false; onPopState(); });
  };
  window.addEventListener('popstate', debouncedPopState);
  window.addEventListener('hashchange', debouncedPopState);
  const initialHash = window.location.hash.slice(1);
  const initialTab: string | undefined = initialHash.indexOf('/') < 0
    ? initialHash
    : initialHash.slice(0, initialHash.indexOf('/'));
  if (isKnownTab(initialTab)) {
    const nav = useAppShellStore.getState().navigate;
    if (nav) {
      _isHandlingPopstate = true;
      try { nav(initialTab); } finally { _isHandlingPopstate = false; }
    }
  }
};

export const useAppShellStore = create<AppShellStore>((set, get) => ({
  ...emptySnapshot,
  setRuntime: (snap) => {
    if (snap.activeTab !== undefined && !KNOWN_TABS.has(snap.activeTab)) {
      set({ ...snap, activeTab: 'dashboard' });
    } else {
      set(snap);
    }
  },
  navigate: null,
  createNewInvoice: null,
  openInvoice: null,
  goToParty: null,
  registerNavigator: (navigate, createNewInvoice, openInvoice, goToParty) =>
    set({
      navigate: navigate ? wrapNavigatorWithHistory(navigate) : null,
      createNewInvoice,
      openInvoice,
      goToParty,
    }),
  saveAndNewInvoice: null,
  registerSaveAndNew: (fn) => set({ saveAndNewInvoice: fn }),
  paletteOpen: false,
  setPaletteOpen: (open) => set({ paletteOpen: open }),
  ledgerFilterStatusSetter: null,
  registerLedgerFilterStatus: (setter) => set({ ledgerFilterStatusSetter: setter }),
  applyLedgerFilterStatus: (status) => {
    const s = get().ledgerFilterStatusSetter;
    if (s) s(status);
  },
  shortcutsOpen: false,
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  sidebarCollapsed: false,
  setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),
  revealSidebar: null,
  registerRevealSidebar: (fn) => set({ revealSidebar: fn }),
  openedStubs: [],
  recordOpened: (stub) => {
    set((s) => {
      const existing = s.openedStubs.find((x) => x.id === stub.id);
      const openCount = (existing?.openCount || 0) + 1;
      const merged: OpenedStub = { ...stub, openCount, openedAt: Date.now() };
      const next = [merged, ...s.openedStubs.filter((x) => x.id !== stub.id)]
        .sort((a, b) => (b.openCount || 0) - (a.openCount || 0) || (b.openedAt || 0) - (a.openedAt || 0))
        .slice(0, RECENT_MAX);
      writeRecent(next);
      return { openedStubs: next };
    });
  },
  clearOpened: () => {
    writeRecent([]);
    set({ openedStubs: [] });
  },
  darkMode: false,
  setDarkMode: null,
  registerDarkMode: (setter, current) => set({ setDarkMode: setter, darkMode: current }),
  tourOpen: false,
  setTourOpen: (open) => set({ tourOpen: open }),
  startTour: () => set({ tourOpen: true }),
  breadcrumb: [],
  recordBreadcrumb: (tab: string) => set((s) => {
    if (_suppressBreadcrumbToken !== null && _suppressBreadcrumbTab === tab) {
      _suppressBreadcrumbToken = null;
      _suppressBreadcrumbTab = null;
      return s;
    }
    _suppressBreadcrumbToken = null;
    _suppressBreadcrumbTab = null;
    if (s.breadcrumb.length > 0 && s.breadcrumb[s.breadcrumb.length - 1] === tab) return s;
    return { breadcrumb: [...s.breadcrumb, tab] };
  }),
  navigateBack: () => {
    const s = get();
    if (s.breadcrumb.length < 2) {
      try {
        emitSmartBillToast('Nothing to go back to.', 'info');
      } catch {  }
      return;
    }
    const prevTab = s.breadcrumb[s.breadcrumb.length - 2];
    set({ breadcrumb: s.breadcrumb.slice(0, -1) });
    _suppressBreadcrumbToken = Date.now();
    _suppressBreadcrumbTab = prevTab;
    if (s.navigate) s.navigate(prevTab, { force: true });
  },
  undoStack: [],
  pushUndo: (entry) => {
    const id = `undo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    set((s) => {
      if (s.undoStack.length > 0 && s.undoStack[s.undoStack.length - 1].label === entry.label) {
        const next = [...s.undoStack];
        next[next.length - 1] = { id, label: entry.label, undo: entry.undo, timestamp: Date.now() };
        return { undoStack: next };
      }
      const next = [...s.undoStack, { id, label: entry.label, undo: entry.undo, timestamp: Date.now() }];
      while (next.length > 10) next.shift();
      return { undoStack: next };
    });
    setTimeout(() => {
      set((s) => ({ undoStack: s.undoStack.filter(e => e.id !== id) }));
    }, 10000);
  },
  performUndo: () => set((s) => {
    if (s.undoStack.length === 0) return s;
    const entry = s.undoStack[s.undoStack.length - 1];
    try { entry.undo(); }
    catch (e) {
      console.error('[undo] failed:', e);
      try {
        emitSmartBillToast('Undo failed: ' + (e instanceof Error ? e.message : 'unknown error'), 'error');
      } catch {  }
      return s; 
    }
    return { undoStack: s.undoStack.slice(0, -1) };
  }),
  clearUndo: () => set({ undoStack: [] }),
}));

if (typeof window !== 'undefined') {
  try {
    useAppShellStore.setState({ openedStubs: readRecent() });
  } catch {
  }
  initHistorySync();
}

export const NAV_COMMANDS: {
  id: string;
  label: string;
  hint: string;
  icon: string;
  group: string;
  keywords: string[];
}[] = [
  { id: 'dashboard', label: 'Dashboard', hint: 'Overview & stats', icon: 'table-columns', group: 'Navigate', keywords: ['home', 'overview', 'stats'] },
  { id: 'edit', label: 'New Invoice', hint: 'Create a fresh invoice', icon: 'plus', group: 'Actions', keywords: ['create', 'add', 'invoice', 'new'] },
  { id: 'scan', label: 'AI Smart Scanner', hint: 'Scan invoices with AI', icon: 'wand-magic-sparkles', group: 'Actions', keywords: ['ocr', 'upload', 'gemini', 'mistral', 'scan'] },
  { id: 'scanned_drafts', label: 'Review Drafts', hint: 'Review scanned drafts', icon: 'list-check', group: 'Navigate', keywords: ['drafts', 'review', 'scanned'] },
  { id: 'ledger', label: 'Ledger History', hint: 'All saved invoices', icon: 'book-open', group: 'Navigate', keywords: ['history', 'invoices', 'records'] },
  { id: 'gst', label: 'GST Reports', hint: 'CGST/SGST/IGST compliance', icon: 'shield-halved', group: 'Navigate', keywords: ['gst', 'tax', 'cgst', 'sgst', 'igst', 'compliance', 'filing'] },
  { id: 'pnl', label: 'P&L Statement', hint: 'Profit & Loss statement', icon: 'money-bill-wave', group: 'Navigate', keywords: ['pnl', 'profit', 'loss', 'statement', 'income', 'revenue', 'expenses', 'financial'] },
  { id: 'purchases', label: 'Purchase Register', hint: 'Vendor bills + debit notes', icon: 'receipt', group: 'Navigate', keywords: ['purchase', 'vendor', 'input', 'itc', 'debit', 'inward'] },
  { id: 'parties', label: 'Saved Parties', hint: 'Clients & vendors', icon: 'users', group: 'Navigate', keywords: ['clients', 'customers', 'vendors', 'buyers'] },
  { id: 'products', label: 'Products Registry', hint: 'Inventory items', icon: 'tag', group: 'Navigate', keywords: ['inventory', 'items', 'hsn'] },
  { id: 'template', label: 'Invoice Templates', hint: 'Manage templates', icon: 'file-code', group: 'System', keywords: ['templates', 'defaults'] },
  { id: 'companies', label: 'Manage Companies', hint: 'Company profiles', icon: 'building', group: 'System', keywords: ['profiles', 'business', 'switch'] },
  { id: 'expenses', label: 'Expenses', hint: 'Operating expense tracker', icon: 'money-bill-wave', group: 'System', keywords: ['expenses', 'costs', 'rent', 'electricity', 'salaries', 'operating'] },
  { id: 'audit', label: 'Audit Log', hint: 'Auto-recorded key actions trail', icon: 'list-check', group: 'System', keywords: ['audit', 'log', 'history', 'actions', 'trail', 'accountability'] },
  { id: 'diagnostics', label: 'Diagnostics & Repair', hint: 'Self-healing health scan + repair', icon: 'heart-pulse', group: 'System', keywords: ['diagnostics', 'health', 'repair', 'fix', 'crash', 'error', 'bug', 'self', 'heal', 'scan', 'log'] },
  { id: 'settings', label: 'Settings & APIs', hint: 'API keys & preferences', icon: 'gear', group: 'System', keywords: ['api', 'keys', 'gemini', 'mistral', 'preferences'] },
  { id: 'preview', label: 'Print Preview', hint: 'Preview invoice print', icon: 'eye', group: 'Navigate', keywords: ['preview', 'print', 'view'] },
  { id: 'gstr9', label: 'GSTR-9 Annual Return', hint: 'Annual return builder', icon: 'calendar-days', group: 'GST Returns', keywords: ['gstr9', 'annual', 'return', 'filing'] },
  { id: 'gstr9c', label: 'GSTR-9C Reconciliation', hint: 'Reconciliation statement', icon: 'scale-balanced', group: 'GST Returns', keywords: ['gstr9c', 'reconciliation', 'audit'] },
  { id: 'gstr3b', label: 'GSTR-3B Monthly', hint: 'Monthly summary return', icon: 'calendar', group: 'GST Returns', keywords: ['gstr3b', 'monthly', 'return'] },
  { id: 'gstr2b-recon', label: 'GSTR-2B Reconciliation', hint: 'Auto-drafted ITC recon', icon: 'arrows-rotate', group: 'GST Returns', keywords: ['gstr2b', 'recon', 'itc', 'auto'] },
  { id: 'itc_reversal', label: 'ITC Reversal', hint: 'Rule 37/42/43 reversals', icon: 'rotate-left', group: 'GST Returns', keywords: ['itc', 'reversal', 'rule 37', 'rule 42', 'rule 43'] },
  { id: 'rcm', label: 'Reverse Charge (RCM)', hint: 'RCM liability register', icon: 'arrow-rotate-right', group: 'GST Returns', keywords: ['rcm', 'reverse', 'charge', 'self-invoice'] },
  { id: 'gst_payment', label: 'GST Payment', hint: 'Challan + cash ledger', icon: 'indian-rupee-sign', group: 'GST Returns', keywords: ['payment', 'challan', 'cash', 'ledger'] },
  { id: 'vouchers', label: 'Vouchers', hint: 'Payment/receipt/contra vouchers', icon: 'receipt', group: 'Accounting', keywords: ['voucher', 'payment', 'receipt', 'contra', 'journal'] },
  { id: 'advance', label: 'Advance Receipts', hint: 'Customer advances + adjustment', icon: 'hand-holding-dollar', group: 'Accounting', keywords: ['advance', 'receipt', 'customer'] },
  { id: 'accounting', label: 'Accounting', hint: 'Double-entry books + trial balance', icon: 'calculator', group: 'Accounting', keywords: ['accounting', 'journal', 'ledger', 'trial', 'balance'] },
  { id: 'einvoice', label: 'e-Invoice (IRN)', hint: 'NIC e-Invoice management', icon: 'file-invoice', group: 'e-Docs', keywords: ['einvoice', 'irn', 'nic', 'invoice'] },
  { id: 'ewaybill', label: 'e-Way Bill', hint: 'NIC e-Way Bill management', icon: 'truck', group: 'e-Docs', keywords: ['eway', 'ewaybill', 'transport', 'nic'] },
];

export const KEYBOARD_SHORTCUTS: {
  group: string;
  items: { keys: string; label: string }[];
}[] = [
  {
    group: 'Global',
    items: [
      { keys: 'Ctrl K', label: 'Open command palette / quick jump' },
      { keys: 'Ctrl 1', label: 'Dashboard' },
      { keys: 'Ctrl 2', label: 'New Invoice' },
      { keys: 'Ctrl 3', label: 'AI Smart Scanner' },
      { keys: 'Ctrl 4', label: 'Sales Register' },
      { keys: 'Ctrl 5', label: 'GST Reports' },
      { keys: 'Ctrl 6', label: 'Purchase Register' },
      { keys: 'Ctrl 7', label: 'Saved Parties' },
      { keys: 'Ctrl 8', label: 'Products Registry' },
      { keys: 'Ctrl 9', label: 'Settings & APIs' },
      { keys: '?', label: 'Show this keyboard shortcuts help' },
      { keys: 'Ctrl B', label: 'Toggle sidebar (auto-hide / pin)' },
      { keys: 'Alt ←', label: 'Back to previous panel' },
      { keys: 'Ctrl Shift L', label: 'Cycle theme (light / dark / grayscale / Win98 / WinXP)' },
      { keys: 'Ctrl Shift D', label: 'Toggle high-contrast mode' },
      { keys: 'Ctrl + / =', label: 'Increase font size' },
      { keys: 'Ctrl -', label: 'Decrease font size' },
      { keys: 'Ctrl 0', label: 'Reset font size' },
      { keys: 'Browser Back', label: 'Previous panel (uses history)' },
    ],
  },
  {
    group: 'Quick Panel Navigation (Ctrl+Alt+letter)',
    items: [
      { keys: 'Ctrl Alt D', label: 'Dashboard' },
      { keys: 'Ctrl Alt I / Ctrl Alt N', label: 'New Invoice' },
      { keys: 'Ctrl Alt S', label: 'AI Smart Scanner' },
      { keys: 'Ctrl Alt F', label: 'Review Drafts (Scanner)' },
      { keys: 'Ctrl Alt L', label: 'Sales Register (Ledger)' },
      { keys: 'Ctrl Alt P', label: 'Purchase Register' },
      { keys: 'Ctrl Alt G', label: 'GST Reports' },
      { keys: 'Ctrl Alt A', label: 'Accounting' },
      { keys: 'Ctrl Alt R', label: 'P&L Statement (Reports)' },
      { keys: 'Ctrl Alt V', label: 'Vouchers' },
      { keys: 'Ctrl Alt T', label: 'Invoice Templates' },
      { keys: 'Ctrl Alt C', label: 'Manage Companies' },
      { keys: 'Ctrl Alt E', label: 'Expenses' },
      { keys: 'Ctrl Alt U', label: 'Audit Log' },
      { keys: 'Ctrl Alt X', label: 'Settings & APIs' },
      { keys: 'Ctrl Alt M', label: 'Print Preview' },
      { keys: 'Ctrl Alt 1', label: 'E-Invoice' },
      { keys: 'Ctrl Alt 2', label: 'E-Way Bill' },
      { keys: 'Ctrl Alt 3', label: 'ITC Reversal' },
      { keys: 'Ctrl Alt 4', label: 'RCM Liability' },
      { keys: 'Ctrl Alt 5', label: 'GST Payment' },
      { keys: 'Ctrl Alt 6', label: 'GSTR-2B Reconciliation' },
    ],
  },
  {
    group: 'Invoice Editor',
    items: [
      { keys: 'Ctrl N', label: 'New invoice' },
      { keys: 'Ctrl S', label: 'Save invoice to ledger' },
      { keys: 'Ctrl Shift S', label: 'Save as new copy' },
      { keys: 'Ctrl Shift P', label: 'Print current invoice (edit/preview tabs)' },
      { keys: 'Ctrl Enter', label: 'Save (alternate)' },
    ],
  },
  {
    group: 'Window',
    items: [
      { keys: 'Double-click title bar', label: 'Maximize / restore window' },
      { keys: 'Esc', label: 'Close dialog / overlay' },
    ],
  },
];
