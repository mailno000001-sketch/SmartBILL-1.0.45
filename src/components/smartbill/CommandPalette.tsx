'use client';

import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppShellStore, NAV_COMMANDS } from './useAppShellStore';
import type { OpenedStub } from './useAppShellStore';
import type { Invoice, Party } from '@/types';
import { LOCAL_STORAGE_KEYS } from '@/constants';
import { applyTheme, syncAccentToTheme } from '@/utils/theme';
import { useFocusTrap } from '@/hooks';
import { formatDate } from '@/utils';

type PaletteItem = {
  key: string;
  group: string;
  icon: string;
  iconTint: string;
  label: string;
  hint: string;
  keywords?: string[];
  preview?: {
    invoiceNumber: string;
    buyerName: string;
    date: string;
    grandTotal: number;
    status: string;
    itemCount: number;
    firstItem: string;
  };
  run: () => void;
};

const RECORD_ICON: Record<string, { icon: string; tint: string; group: string; label: string }> = {
  invoice: { icon: 'file-invoice', tint: 'bg-primary/10 text-primary', group: 'Invoices', label: 'Invoice' },
  party: { icon: 'users', tint: 'bg-[var(--sb-info-soft)] text-[var(--sb-info-ink)]', group: 'Parties', label: 'Party' },
  product: { icon: 'tag', tint: 'bg-destructive/10 text-destructive', group: 'Products', label: 'Product' },
};

const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

export default function CommandPalette({ onClose }: { onClose: () => void }) {
  const { navigate, createNewInvoice, openInvoice, goToParty, searchRecords, openedStubs, clearOpened } = useAppShellStore(
    useShallow((s) => ({
      navigate: s.navigate,
      createNewInvoice: s.createNewInvoice,
      openInvoice: s.openInvoice,
      goToParty: s.goToParty,
      searchRecords: s.searchRecords,
      openedStubs: s.openedStubs,
      clearOpened: s.clearOpened,
    }))
  );
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [undoSnapshot, setUndoSnapshot] = useState<OpenedStub[] | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useFocusTrap(contentRef, true);

  const handleClearRecent = () => {
    if (openedStubs.length === 0) return;
    const snap = [...openedStubs];
    setUndoSnapshot(snap);
    clearOpened();
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => setUndoSnapshot(null), 5000);
  };
  const handleUndoClear = () => {
    if (!undoSnapshot) return;
    const restored = [...undoSnapshot]
      .sort((a, b) => (b.openCount || 0) - (a.openCount || 0) || (b.openedAt || 0) - (a.openedAt || 0));
    useAppShellStore.setState({ openedStubs: restored });
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEYS.RECENT_OPENED, JSON.stringify(restored));
    } catch {
    }
    setUndoSnapshot(null);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
  };
  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const navItems: PaletteItem[] = NAV_COMMANDS.map((c) => ({
      key: 'nav:' + c.id,
      group: c.group,
      icon: c.icon,
      iconTint: '',
      label: c.label,
      hint: c.hint,
      keywords: c.keywords,
      run: () => {
        if (c.id === 'edit' && createNewInvoice) {
          createNewInvoice();
        } else if (navigate) {
          navigate(c.id);
        }
        onClose();
      },
    }));

    const actionItems: PaletteItem[] = [
      { key: 'act:new-invoice', group: 'Actions', icon: 'file-circle-plus', iconTint: 'text-primary', label: 'Create Invoice', hint: 'Start a new sales invoice', keywords: ['new', 'invoice', 'create', 'add'], run: () => { if (createNewInvoice) createNewInvoice(); else navigate?.('edit'); onClose(); } },
      { key: 'act:new-purchase', group: 'Actions', icon: 'cart-plus', iconTint: 'text-primary', label: 'Create Purchase', hint: 'Record a new purchase bill', keywords: ['purchase', 'bill', 'vendor', 'inward'], run: () => { navigate?.('purchases'); onClose(); } },
      { key: 'act:new-credit-note', group: 'Actions', icon: 'rotate-left', iconTint: 'text-destructive', label: 'Create Credit Note', hint: 'Issue a credit note', keywords: ['credit', 'note', 'return', 'refund'], run: () => { navigate?.('ledger'); onClose(); } },
      { key: 'act:export-ledger', group: 'Actions', icon: 'file-export', iconTint: 'text-[var(--sb-warning-ink)]', label: 'Export Ledger', hint: 'Download sales ledger as CSV', keywords: ['export', 'download', 'csv', 'ledger'], run: () => { navigate?.('ledger'); onClose(); } },
      { key: 'act:export-gstr1', group: 'Actions', icon: 'file-code', iconTint: 'text-primary', label: 'Export GSTR-1 JSON', hint: 'Download NIC-format GSTR-1', keywords: ['gstr1', 'export', 'json', 'nic', 'filing'], run: () => { navigate?.('gst'); onClose(); } },
      { key: 'act:toggle-theme', group: 'Actions', icon: 'circle-half-stroke', iconTint: 'text-muted-foreground', label: 'Toggle Theme', hint: 'Switch between light and dark', keywords: ['theme', 'dark', 'light', 'appearance'], run: () => { const { darkMode: dm, setDarkMode: sdm } = useAppShellStore.getState(); if (sdm) { const next = !dm; try { localStorage.setItem(LOCAL_STORAGE_KEYS.THEME_PREF, next ? 'dark' : 'light'); } catch {  } applyTheme(next ? 'dark' : 'light');  syncAccentToTheme(); sdm(next); } onClose(); } },
      { key: 'act:scan', group: 'Actions', icon: 'wand-magic-sparkles', iconTint: 'text-[var(--sb-info-ink)]', label: 'AI Scan Invoice', hint: 'Scan a bill with AI OCR', keywords: ['scan', 'ocr', 'ai', 'upload'], run: () => { navigate?.('scan'); onClose(); } },
    ];

    const recentItems: PaletteItem[] = [];
    if (!q && openedStubs.length > 0) {
      openedStubs.slice(0, 5).forEach((stub) => {
        const rec = searchRecords.find((r) => r.id === 'inv:' + stub.id);
        if (!rec) return;
        recentItems.push({
          key: 'recent:' + stub.id,
          group: 'Recently Opened',
          icon: 'clock-rotate-left',
          iconTint: 'bg-secondary text-muted-foreground',
          label: stub.invoiceNumber || 'Draft',
          hint: (stub.buyerName || '—') + ' · ' + (formatDate(stub.date) || 'no date'),
          preview: {
            invoiceNumber: stub.invoiceNumber,
            buyerName: stub.buyerName,
            date: stub.date,
            grandTotal: stub.grandTotal,
            status: stub.status,
            itemCount: (rec.raw as Invoice)?.items?.length || 0,
            firstItem: (rec.raw as Invoice)?.items?.[0]?.description || '',
          },
          run: () => {
            if (openInvoice) openInvoice(rec.raw as Invoice);
            onClose();
          },
        });
      });
    }

    const fuzzyMatch = (text: string, query: string): boolean => {
      if (text.includes(query)) return true;
      let qi = 0;
      for (let ti = 0; ti < text.length && qi < query.length; ti++) {
        if (text[ti] === query[qi]) qi++;
      }
      return qi === query.length;
    };

    const allNavItems = [...actionItems, ...navItems];

    const filteredNav = q
      ? allNavItems.filter(
          (c) => {
            const label = c.label.toLowerCase();
            const hint = c.hint.toLowerCase();
            const group = c.group.toLowerCase();
            const keywords = (c.keywords || []).join(' ').toLowerCase();
            return fuzzyMatch(label, q) || fuzzyMatch(hint, q) || fuzzyMatch(group, q) || fuzzyMatch(keywords, q);
          },
        )
      : allNavItems;

    if (!q) return [...recentItems, ...filteredNav];

    const nlItems: PaletteItem[] = [];
    const looksLikeNL = /\b(overdue|unpaid|paid|partial|pending|all)\b/i.test(query) || /[><=]\s*\d/i.test(query) || /\b(last|this)\s+(month|week|year|quarter)\b/i.test(query);
    if (looksLikeNL && searchRecords.length > 0) {
      let statusFilter = '';
      if (/\boverdue\b/i.test(query)) statusFilter = 'overdue';
      else if (/\bunpaid\b/i.test(query)) statusFilter = 'Unpaid';
      else if (/\bpaid\b/i.test(query)) statusFilter = 'Paid';
      nlItems.push({
        key: 'nl:smart-search',
        group: 'AI Search',
        icon: 'wand-magic-sparkles',
        iconTint: 'text-[var(--sb-info-ink)]',
        label: `AI: "${query}"`,
        hint: statusFilter ? `Show ${statusFilter} invoices` : 'Open the ledger',
        run: () => {
          const st = useAppShellStore.getState();
          if (statusFilter && st.applyLedgerFilterStatus) st.applyLedgerFilterStatus(statusFilter);
          if (st.navigate) st.navigate('ledger');
          onClose();
        },
      });
    }

    const recItems: PaletteItem[] = searchRecords
      .filter((r) => {
        const hay = (r.title + ' ' + r.subtitle + ' ' + r.meta + ' ' + r.kind).toLowerCase();
        return fuzzyMatch(hay, q);
      })
      .slice(0, 8)
      .map((r) => {
        const cfg = RECORD_ICON[r.kind] ?? { icon: 'magnifying-glass', tint: 'bg-accent text-accent-foreground', group: 'Records', label: 'Record' };
        const inv = r.kind === 'invoice' ? (r.raw as Invoice) : null;
        const totals = inv ? (inv._totals || null) : null;
        return {
          key: r.id,
          group: cfg.group,
          icon: cfg.icon,
          iconTint: cfg.tint,
          label: r.title,
          hint: r.subtitle ? r.subtitle + ' · ' + r.meta : r.meta,
          preview: inv && totals
            ? {
                invoiceNumber: inv.invoiceNumber || 'Draft',
                buyerName: inv.buyerName || '—',
                date: inv.date || '',
                grandTotal: totals.grandTotal,
                status: totals.status,
                itemCount: (inv.items || []).length,
                firstItem: (inv.items || [])[0]?.description || '',
              }
            : undefined,
          run: () => {
            if (r.kind === 'invoice' && openInvoice) {
              openInvoice(r.raw as Invoice);
            } else if (r.kind === 'party' && goToParty) {
              goToParty((r.raw as Party).name);
            } else if (r.kind === 'product' && navigate) {
              navigate('products');
            }
            onClose();
          },
        };
      });

    return [...nlItems, ...filteredNav, ...recItems];
  }, [query, navigate, createNewInvoice, openInvoice, goToParty, searchRecords, openedStubs, onClose]);

  const [prevQuery, setPrevQuery] = useState(query);
  if (query !== prevQuery) {
    setPrevQuery(query);
    setActiveIdx(0);
  }
  const safeActiveIdx = items.length === 0 ? 0 : Math.min(activeIdx, items.length - 1);
  const activeId = items.length > 0 ? `palette-option-${safeActiveIdx}` : undefined;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      items[safeActiveIdx]?.run();
    }
  };

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-idx="${safeActiveIdx}"]`,
    );
    el?.scrollIntoView({ block: 'nearest' });
  }, [safeActiveIdx]);

  const groups = useMemo(() => {
    const m = new Map<string, PaletteItem[]>();
    items.forEach((it) => {
      if (!m.has(it.group)) m.set(it.group, []);
      m.get(it.group)!.push(it);
    });
    return Array.from(m.entries());
  }, [items]);

  let runningIdx = -1;
  const hasQuery = query.trim().length > 0;
  const recordGroups = new Set(['Invoices', 'Parties', 'Products']);
  const recordCount = items.filter((i) => recordGroups.has(i.group)).length;
  const activeItem = items[safeActiveIdx];
  const activePreview = activeItem?.preview;
  const hasRecent = openedStubs.length > 0;

  return (
    <div
      className="absolute inset-0 z-[var(--z-overlay)] flex items-start justify-center pt-[10vh] px-4 bg-black/60 backdrop-blur-sm animate-fade-in modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="palette-title"
      onClick={onClose}
    >
      <span id="palette-title" className="sr-only">Command palette</span>
      <div
        ref={contentRef}
        className="bg-card rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-border"
        onClick={(e) => e.stopPropagation()}
      >

        <search role="search">
        <div className="flex items-center gap-3 px-4 border-b border-border focus-within:border-primary transition-colors">
          <i className="fa-solid fa-magnifying-glass text-muted-foreground text-sm" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search pages, invoices, parties, products…"
            aria-label="Search pages, invoices, parties, products"
            role="combobox"
            aria-controls="command-palette-results"
            aria-expanded={true}
            aria-haspopup="listbox"
            aria-activedescendant={activeId}
            className="flex-1 py-4 text-sm font-medium text-foreground placeholder:text-muted-foreground outline-none bg-transparent"
          />
          <kbd className="text-xs text-muted-foreground">Esc</kbd>
        </div>
        </search>

        <div ref={listRef} id="command-palette-results" role="listbox" aria-label="Command palette results" className="max-h-[52vh] overflow-y-auto py-2">
          {items.length === 0 ? (
            <div className="px-4 py-12 text-center flex flex-col items-center">
              <div className="w-12 h-12 rounded-xl bg-secondary flex items-center justify-center mb-3"><i className="fa-solid fa-magnifying-glass-minus text-xl text-muted-foreground" aria-hidden="true"></i></div>
              <p className="text-sm font-semibold text-muted-foreground mb-0.5">No results for “{query}”</p>
              <p className="text-xs text-muted-foreground">Try a different keyword, or press <kbd className="px-1.5 py-0.5 bg-secondary rounded text-xs font-mono">Esc</kbd> to close.</p>
            </div>
          ) : (
            groups.map(([group, gItems]) => (
              <div key={group} role="group" aria-label={group} className="px-2 mb-1">
                <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-muted-foreground flex items-center justify-between">
                  <span>{group}</span>
                  {group === 'Recently Opened' && hasRecent && !hasQuery && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleClearRecent(); }}
                      className="text-destructive hover:text-destructive/80 font-semibold normal-case tracking-normal flex items-center gap-1 transition-colors"
                      title="Clear recently opened history"
                    >
                      <i className="fa-solid fa-trash-can text-xs" aria-hidden="true" /> Clear
                    </button>
                  )}
                  {hasQuery && recordGroups.has(group) && (
                    <span className="text-muted-foreground normal-case tracking-normal tabular-nums">{gItems.length} found</span>
                  )}
                </div>
                {gItems.map((it) => {
                  runningIdx += 1;
                  const idx = runningIdx;
                  const isActive = idx === safeActiveIdx;
                  const isRecord = it.iconTint !== '' && group !== 'Recently Opened';
                  return (
                    <button
                      key={it.key}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      data-idx={idx}
                      id={`palette-option-${idx}`}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={it.run}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all duration-[var(--transition-press)] ${
                        isActive
                          ? 'badge-success-strong ring-1 ring-primary/30'
                          : 'text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      <span
                        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg shrink-0 transition-colors ${
                          isActive
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : isRecord
                              ? it.iconTint
                              : 'bg-secondary text-muted-foreground'
                        }`}
                      >
                        <i className={`fa-solid fa-${it.icon} text-xs`} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold truncate">
                          {it.label}
                        </span>
                        <span className="block text-xs text-muted-foreground truncate">
                          {it.hint}
                        </span>
                      </span>
                      {isActive && (
                        <kbd className="text-xs text-primary">↵</kbd>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {undoSnapshot && (
          <div className="border-t border-border bg-[var(--sb-warning-soft)] px-4 py-2.5 flex items-center justify-between gap-3 animate-fade-in">
            <div className="flex items-center gap-2 min-w-0">
              <i className="fa-solid fa-trash-can text-[var(--sb-warning-ink)] text-xs" aria-hidden="true" />
              <span className="text-xs font-semibold text-[var(--sb-warning-ink)] truncate">
                Cleared {undoSnapshot.length} recent {undoSnapshot.length === 1 ? 'invoice' : 'invoices'}.
              </span>
            </div>
            <button
              type="button"
              onClick={handleUndoClear}
              className="text-xs font-bold text-[var(--sb-warning-ink)] hover:text-[var(--sb-warning-ink)] bg-[var(--sb-warning-soft)] hover:bg-[color-mix(in_oklch,var(--sb-warning-soft)_80%,transparent)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-md px-2.5 py-1 transition-colors shrink-0 flex items-center gap-1"
            >
              <i className="fa-solid fa-rotate-left text-xs" aria-hidden="true" /> Undo
            </button>
          </div>
        )}

        {activePreview && (
          <div className="border-t border-border bg-card px-4 py-3 animate-fade-in">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-0.5">
                  <i className="fa-solid fa-file-invoice text-primary text-xs" aria-hidden="true" />
                  <span className="font-mono text-xs font-bold text-foreground truncate">{activePreview.invoiceNumber}</span>
                  <span className={`px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider border ${
                    activePreview.status === 'Paid' ? 'badge-success-strong border-transparent'
                    : activePreview.status === 'Partial' ? 'badge-warning-strong border-transparent'
                    : 'badge-danger-strong'
                  }`}>{activePreview.status}</span>
                </div>
                <p className="text-xs text-muted-foreground font-medium truncate">
                  {activePreview.buyerName}{activePreview.date ? ' · ' + formatDate(activePreview.date) : ''}
                </p>
                {activePreview.itemCount > 0 && (
                  <p className="text-xs text-muted-foreground font-medium truncate mt-1 flex items-center gap-1.5">
                    <i className="fa-solid fa-list-ul text-muted-foreground text-xs" aria-hidden="true" />
                    <span className="font-semibold text-muted-foreground tabular-nums">{activePreview.itemCount}</span> item{activePreview.itemCount === 1 ? '' : 's'}
                    {activePreview.firstItem && <span className="text-muted-foreground">·</span>}
                    {activePreview.firstItem && <span className="truncate italic">“{activePreview.firstItem}”</span>}
                  </p>
                )}
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Grand Total</p>
                <p className="text-base font-extrabold text-foreground leading-tight tabular-nums">{inrFmt.format(activePreview.grandTotal)}</p>
              </div>
            </div>
          </div>
        )}

        <div className="px-4 py-2 border-t border-border bg-muted/70 flex items-center justify-between text-xs text-muted-foreground font-medium">
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd>↑↓</kbd>
              navigate
            </span>
            <span className="flex items-center gap-1">
              <kbd>↵</kbd>
              open
            </span>
            <span className="flex items-center gap-1">
              <kbd>?</kbd>
              shortcuts
            </span>
          </span>
          <span className="flex items-center gap-1 text-muted-foreground">
            <i className="fa-solid fa-bolt text-primary" aria-hidden="true" />
            {hasQuery && recordCount > 0 ? `${recordCount} record${recordCount === 1 ? '' : 's'}` : 'SmartBILL Quick Jump'}
          </span>
        </div>
      </div>
    </div>
  );
}
