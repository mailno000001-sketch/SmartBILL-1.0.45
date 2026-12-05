'use client';

import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  createContext,
  useContext,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppShellStore } from './useAppShellStore';
import { useNotificationStore, type AppNotification } from './useNotificationStore';
import WelcomeTour from './WelcomeTour';
import Clock from './Clock';
import CommandPalette from './CommandPalette';
import ShortcutsHelp from './ShortcutsHelp';
import { applyTheme, syncAccentToTheme } from '@/utils/theme';
import { LOCAL_STORAGE_KEYS } from '@/constants';
import { useFocusTrap } from '@/hooks';

type WindowChromeProps = {
  children: React.ReactNode;
};

const TitleBarContext = createContext<React.ReactNode>(null);

export function useTitleBar(): React.ReactNode {
  return useContext(TitleBarContext);
}

const TAB_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  edit: 'New Invoice',
  scan: 'AI Scanner',
  scanned_drafts: 'Review Drafts',
  ledger: 'Sales Register',
  purchases: 'Purchase Register',
  stock_transfer: 'Stock Transfer', 
  purchase_orders: 'Purchase Orders',
  user_management: 'Purchase Orders', 
  import: 'Import BoE', 
  einvoice: 'E-Invoice',
  ewaybill: 'E-Way Bill',
  pnl: 'P&L Statement',
  financial_reports: 'Financial Reports',
  accounting: 'Accounting',
  gst: 'GST Reports',
  itc_reversal: 'ITC Reversal',
  rcm: 'RCM Liability',
  gst_payment: 'GST Payments',
  gstr3b: 'GSTR-3B Monthly',
  'gstr2b-recon': 'GSTR-2B Reconciliation',
  gstr9: 'GSTR-9 Annual',
  gstr9c: 'GSTR-9C Reconciliation',
  parties: 'Saved Parties',
  products: 'Products Registry',
  vouchers: 'Vouchers',
  advance: 'Advance Receipts',
  advance_receipt: 'Advance Receipts', 
  template: 'Invoice Templates',
  templates: 'Invoice Templates',
  companies: 'Manage Companies',
  branches: 'Branches', 
  expenses: 'Expenses',
  audit: 'Audit Log',
  settings: 'Settings & APIs',
  diagnostics: 'Diagnostics & Repair',
  modals: 'Modals',
  preview: 'Print Preview',
};

const EDITOR_DOC_LABELS: Record<string, string> = {
  sale: 'New Invoice',
  purchase: 'New Purchase Bill',
  credit_note: 'New Credit Note',
  debit_note: 'New Debit Note',
  purchase_debit_note: 'New Purchase Debit Note',
  quotation: 'New Quotation',
  challan: 'New Delivery Challan',
  bill_of_supply: 'New Bill of Supply',
};

const NOTIFICATION_META: Record<AppNotification['kind'], { icon: string; cls: string }> = {
  error: { icon: 'fa-solid fa-circle-exclamation', cls: 'text-[var(--sb-danger-ink)]' },
  warning: { icon: 'fa-solid fa-triangle-exclamation', cls: 'text-[var(--sb-warning-ink)]' },
  info: { icon: 'fa-solid fa-circle-info', cls: 'text-primary' },
  success: { icon: 'fa-solid fa-circle-check', cls: 'text-primary' },
};

const notifTimeFmt = typeof Intl !== 'undefined'
  ? new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
  : null;

export default function WindowChrome({ children }: WindowChromeProps) {
  const {
    notifications: notifHistory,
    panelOpen: notifOpen,
    clearNotification,
    clearAllNotifications,
    setNotifOpen,
  } = useAppShellStoreNotif();

  const {
    activeTab,
    editorDocType,
    isDirty,
    paletteOpen,
    setPaletteOpen,
    shortcutsOpen,
    setShortcutsOpen,
    tourOpen,
    breadcrumb,
    recordBreadcrumb,
    navigateBack,
    undoStack,
    performUndo,
    sidebarCollapsed,
    revealSidebar,
  } = useAppShellStore(
    useShallow((s) => ({
      activeTab: s.activeTab,
      editorDocType: s.editorDocType,
      isDirty: s.isDirty,
      paletteOpen: s.paletteOpen,
      setPaletteOpen: s.setPaletteOpen,
      shortcutsOpen: s.shortcutsOpen,
      setShortcutsOpen: s.setShortcutsOpen,
      tourOpen: s.tourOpen,
      breadcrumb: s.breadcrumb,
      recordBreadcrumb: s.recordBreadcrumb,
      navigateBack: s.navigateBack,
      undoStack: s.undoStack,
      performUndo: s.performUndo,
      sidebarCollapsed: s.sidebarCollapsed,
      revealSidebar: s.revealSidebar,
    })),
  );

  useEffect(() => {
    if (activeTab) recordBreadcrumb(activeTab);
  }, [activeTab, recordBreadcrumb]);

  const panelTitle = useMemo(() => {
    if (activeTab === 'edit') {
      return (editorDocType && EDITOR_DOC_LABELS[editorDocType]) || 'New Invoice';
    }
    return TAB_LABELS[activeTab] || activeTab;
  }, [activeTab, editorDocType]);

  const [undoToast, setUndoToast] = useState<{ id: string; label: string } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastUndoIdRef = useRef<string | null>(null);
  const toastedUndoIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (undoStack.length === 0) return;
    const latest = undoStack[undoStack.length - 1];
    if (latest.id === lastUndoIdRef.current) return;
    lastUndoIdRef.current = latest.id;
    if (toastedUndoIdsRef.current.has(latest.id)) return;
    toastedUndoIdsRef.current.add(latest.id);
    if (toastedUndoIdsRef.current.size > 100) toastedUndoIdsRef.current.clear();
    const raf = requestAnimationFrame(() => {
      setUndoToast({ id: latest.id, label: latest.label });
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      undoTimerRef.current = setTimeout(() => setUndoToast(null), 10_000);
    });
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [undoStack]);

  useEffect(() => () => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
  }, []);

  const tourDialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(tourDialogRef, tourOpen);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(!useAppShellStore.getState().paletteOpen);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setPaletteOpen]);

  useEffect(() => {
    if (!notifOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notifOpen, setNotifOpen]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== '?') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      setShortcutsOpen(!useAppShellStore.getState().shortcutsOpen);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setShortcutsOpen]);

  const shellBase =
    'win-shell flex flex-col overflow-hidden bg-card relative';
  const shellSizing = 'h-full w-full rounded-none';

  const notifNewestFirst = useMemo(() => [...notifHistory].reverse(), [notifHistory]);
  const latestNotif = notifHistory.length > 0 ? notifHistory[notifHistory.length - 1] : null;

  const titleBar = (
    <>

      <header role="banner" className="relative z-[var(--z-chrome)] shrink-0">
        <div
          className="win-titlebar h-12 shrink-0 flex items-center justify-between select-none px-3"
          role="application"
        >

          <div className="flex items-center gap-2 min-w-0">

            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => revealSidebar?.()}
                className="inline-flex items-center justify-center h-10 w-10 text-xs text-sidebar-foreground/60 hover:text-sidebar-foreground bg-sidebar-foreground/5 hover:bg-sidebar-foreground/10 border border-sidebar-border rounded-md transition-colors"
                title="Show sidebar (Ctrl+B to toggle)"
                aria-label="Show sidebar (pin open)"
              >
                <i className="fa-solid fa-bars" aria-hidden="true" />
              </button>
            )}

            {breadcrumb.length >= 2 && (
              <button
                type="button"
                onClick={() => navigateBack()}
                className="back-btn-3d inline-flex items-center justify-center gap-1.5 h-10 px-3 text-xs font-bold rounded-md transition-all duration-150"
                title="Back to previous panel (Alt+←)"
                aria-label="Back to previous panel"
              >
                <i className="fa-solid fa-arrow-left text-xs" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}
          </div>

          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex items-center min-w-0 max-w-[42%]"
            aria-live="polite"
            aria-atomic="true"
          >
            <span
              className="text-sm font-bold tracking-tight text-foreground truncate text-center"
              title={panelTitle}
            >
              {panelTitle}
            </span>

            {isDirty && (
              <span
                className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-[var(--sb-warning)] shrink-0"
                title="Unsaved changes"
                aria-label="Unsaved changes"
              />
            )}
          </div>

          <div className="flex items-center gap-2 min-w-0">

            <button
              type="button"
              onClick={() => { const { darkMode: dm, setDarkMode: sdm } = useAppShellStore.getState(); if (sdm) { const next = !dm; try { localStorage.setItem(LOCAL_STORAGE_KEYS.THEME_PREF, next ? 'dark' : 'light'); } catch {  } applyTheme(next ? 'dark' : 'light');  syncAccentToTheme(); sdm(next); } }}
              className="inline-flex items-center justify-center w-10 h-10 text-xs text-sidebar-foreground/60 hover:text-sidebar-foreground bg-sidebar-foreground/5 hover:bg-sidebar-foreground/10 border border-sidebar-border rounded-md transition-colors"
              title="Toggle light/dark theme (Ctrl+Shift+L for all themes)"
              aria-label="Toggle light or dark theme"
            >
              <i className="fa-solid fa-circle-half-stroke" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="inline-flex items-center justify-center h-10 w-10 text-xs text-sidebar-foreground/60 hover:text-sidebar-foreground bg-sidebar-foreground/5 hover:bg-sidebar-foreground/10 border border-sidebar-border rounded-md transition-colors"
              title="Keyboard shortcuts (?)"
              aria-label="Show keyboard shortcuts"
            >
              <i className="fa-regular fa-circle-question" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {undoToast && (
        <div className="undo-pill absolute top-14 right-3 z-[var(--z-toast)] flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-lg bg-card border border-border shadow-lg animate-fade-in" role="status" aria-live="polite">
          <span className="text-xs text-muted-foreground truncate max-w-[260px]" title={undoToast.label}>{undoToast.label}</span>
          <button
            type="button"
            onClick={() => { performUndo(); setUndoToast(null); }}
            className="px-2 py-1 rounded bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-[var(--win-accent-strong)] transition-colors"
            title="Undo this action"
          >
            Undo
          </button>
        </div>
      )}
    </>
  );

  return (
    <TitleBarContext.Provider value={titleBar}>
    <div className="win-desktop h-screen w-screen overflow-hidden flex items-center justify-center">
      <div
        className={`${shellBase} ${shellSizing}`}
        aria-label="SmartBILL desktop application window"
      >

        <div className="flex-1 min-h-0 flex flex-row overflow-hidden bg-muted dark:bg-background relative z-[var(--z-sticky)]">
          {children}
        </div>

        <footer role="contentinfo">
        <div className="shrink-0 bg-secondary text-foreground/80 flex flex-col select-none border-t border-border">

          {notifOpen && (
            <div
              className="border-b border-border bg-card"
              data-notification-panel
              aria-label="Notification panel"
            >
              <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Notifications</span>
                <div className="flex items-center gap-2">
                  {notifHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={() => clearAllNotifications()}
                      className="text-xs font-semibold text-muted-foreground hover:text-foreground px-2 py-1 rounded hover:bg-muted transition-colors min-h-[32px]"
                      aria-label="Clear all notifications"
                    >
                      Clear all
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="inline-flex items-center justify-center w-8 h-8 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    aria-label="Close notification panel"
                  >
                    <i className="fa-solid fa-chevron-down text-xs" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="max-h-56 overflow-y-auto scroll-area" role="list" aria-label="Notification history">
                {notifNewestFirst.length === 0 ? (
                  <div className="px-3 py-8 text-center text-xs text-muted-foreground font-medium">No notifications.</div>
                ) : (
                  notifNewestFirst.map((n) => {
                    const meta = NOTIFICATION_META[n.kind] ?? NOTIFICATION_META.info;
                    return (
                      <div
                        key={n.id}
                        className="flex items-start gap-2.5 px-3 py-2 border-b border-border/60 last:border-b-0 hover:bg-muted/60 transition-colors"
                        role="listitem"
                      >
                        <i className={`${meta.icon} ${meta.cls} text-xs mt-0.5 shrink-0`} aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-foreground leading-5 break-words">{n.message}</p>
                          <p className="text-xs leading-4 text-muted-foreground mt-0.5 tabular-nums">
                            {notifTimeFmt ? notifTimeFmt.format(new Date(n.ts)) : new Date(n.ts).toLocaleTimeString()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => clearNotification(n.id)}
                          className="inline-flex items-center justify-center w-8 h-8 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
                          aria-label="Clear this notification"
                          title="Clear"
                        >
                          <i className="fa-solid fa-xmark text-xs" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="min-h-[40px] flex items-center justify-between gap-3 px-3 text-xs font-medium relative">

            <OnlineStatus />

            <div className="absolute left-1/2 -translate-x-1/2 flex justify-center min-w-0 max-w-[46%]">
              <button
                type="button"
                data-notification-toggle
                onClick={() => setNotifOpen(!notifOpen)}
                aria-expanded={notifOpen}
                aria-label={latestNotif ? `Notifications — latest: ${latestNotif.message}. Open notification panel.` : 'Open notification panel'}
                className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded hover:bg-foreground/5 transition-colors min-w-0"
                title={notifOpen ? 'Close notification panel' : 'Show notifications'}
              >
                <i className={`fa-regular fa-bell text-xs shrink-0 ${latestNotif ? (NOTIFICATION_META[latestNotif.kind] ?? NOTIFICATION_META.info).cls : 'text-muted-foreground'}`} aria-hidden="true" />
                <span className="sr-only">Notifications: </span>
                <span className="truncate text-xs">
                  {latestNotif ? latestNotif.message : 'No notifications'}
                </span>
                {notifHistory.length > 1 && (
                  <span className="shrink-0 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-xs font-bold tabular-nums" aria-hidden="true">
                    {notifHistory.length}
                  </span>
                )}
                <i className={`fa-solid fa-chevron-${notifOpen ? 'down' : 'up'} text-xs opacity-60 shrink-0`} aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Clock />
            </div>
          </div>
        </div>
        </footer>

        {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
        {shortcutsOpen && <ShortcutsHelp onClose={() => setShortcutsOpen(false)} />}

        {tourOpen && (
          <div ref={tourDialogRef}>
            <WelcomeTour />
          </div>
        )}
      </div>
    </div>
    </TitleBarContext.Provider>
  );
}

function OnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return (
    <span
      className={`inline-flex items-center gap-1.5 shrink-0 ${isOnline ? 'text-primary' : 'text-[var(--sb-warning-ink)]'}`}
      title={isOnline ? 'Online — changes sync automatically' : 'Offline — changes save locally'}
      aria-live="polite"
    >
      <span className={`inline-block w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-primary' : 'bg-[var(--sb-warning)] animate-pulse'}`} />
      {isOnline ? 'Online' : 'Offline'}
    </span>
  );
}

function useAppShellStoreNotif() {
  const notifications = useNotificationStore((s) => s.notifications);
  const panelOpen = useNotificationStore((s) => s.panelOpen);
  const clearNotification = useNotificationStore((s) => s.clear);
  const clearAllNotifications = useNotificationStore((s) => s.clearAll);
  const setNotifOpen = useNotificationStore((s) => s.setPanelOpen);
  return { notifications, panelOpen, clearNotification, clearAllNotifications, setNotifOpen };
}
