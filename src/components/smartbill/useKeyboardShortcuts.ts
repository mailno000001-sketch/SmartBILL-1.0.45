'use client';

import { useEffect } from 'react';
import { getNewInvoice, increaseFontSize, decreaseFontSize, resetFontSize, toggleHighContrast } from '@/utils';
import { LOCAL_STORAGE_KEYS } from '@/constants';
import { applyTheme, syncAccentToTheme, EXPLICIT_THEME_CYCLE, type ThemePref } from '@/utils/theme';
import { useAppShellStore } from './useAppShellStore';
import type { Company, ConfirmDialogState, Invoice, PaymentModalState } from '@/types';

export interface AppStateRef {
  activeTab: string;
  previewMode: string;
  saveToLedger: (_saveAsNew?: boolean) => void;
  activeCompany: Company | null | undefined;
  confirmDialog: ConfirmDialogState | null;
  paymentModal: PaymentModalState | null;
  showPartyDropdown: string | null;
  showProductDropdown: { index: number; query: string } | null;
  setConfirmDialog: React.Dispatch<React.SetStateAction<ConfirmDialogState | null>>;
  setPaymentModal: React.Dispatch<React.SetStateAction<PaymentModalState | null>>;
  setShowPartyDropdown: React.Dispatch<React.SetStateAction<string | null>>;
  setShowProductDropdown: React.Dispatch<React.SetStateAction<{ index: number; query: string } | null>>;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
  setIsDirty: React.Dispatch<React.SetStateAction<boolean>>;
  navigateTo: (_tab: string, _opts?: { settingsTab?: string; force?: boolean }) => void;
  showToast: (_msg: string, _type?: string) => void;
  isDirty: boolean;
  isSidebarPinned: boolean;
  handlePrint?: () => void;
  setShortcutsOpen?: (_v: boolean) => void;
  addItem?: () => void;
}

export interface KeyboardShortcutsContext {
  setIsSidebarPinned: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSidebarHovered: React.Dispatch<React.SetStateAction<boolean>>;
  setDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: (_message: string, _type?: string) => void;
}

export function useKeyboardShortcuts(
  appStateRef: React.MutableRefObject<AppStateRef>,
  ctx: KeyboardShortcutsContext,
) {
  const { setIsSidebarPinned, setIsSidebarHovered, setDarkMode, showToast } = ctx;
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!target || !(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      const state = appStateRef.current;
      const isMac = (() => {
        try {
          const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
          if (uaData?.platform?.toUpperCase().includes('MAC')) return true;
        } catch {  }
        try {
          if (((navigator.platform?.toUpperCase().indexOf('MAC') ?? -1) >= 0)) return true;
        } catch {  }
        return /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
      })();
      const cmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;
      const typing = isTypingTarget(e.target);

      if (e.key === 'Escape') {
        if (state.showPartyDropdown) { state.setShowPartyDropdown(null); e.preventDefault(); return; }
        if (state.showProductDropdown) { state.setShowProductDropdown(null); e.preventDefault(); return; }
      }
      if (cmdOrCtrl && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (['edit', 'preview'].includes(state.activeTab)) state.saveToLedger();
      }
      else if (cmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (['edit', 'preview'].includes(state.activeTab)) state.saveToLedger(true);
      }
      else if (cmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'p') {
        if (['edit', 'preview'].includes(state.activeTab)) {
          e.preventDefault();
          state.handlePrint?.();
        } else {
          state.showToast('Open an invoice first to print.', 'info');
        }
      }
      else if (cmdOrCtrl && e.key === 'Enter') {
        if (!typing) {
          e.preventDefault();
          if (['edit', 'preview'].includes(state.activeTab)) state.saveToLedger();
        }
      }
      else if (cmdOrCtrl && e.key.toLowerCase() === 'n') {
        if (!typing) {
          e.preventDefault();
          if (state.isDirty) {
            state.setConfirmDialog({ message: "Start a new invoice? Unsaved changes will be lost.", onConfirm: () => { state.setIsDirty(false); state.setInvoice(getNewInvoice(state.activeCompany)); state.setPreviewMode('single'); state.navigateTo('edit', { force: true }); state.showToast("New invoice started via shortcut."); } });
          } else {
            state.setInvoice(getNewInvoice(state.activeCompany));
            state.setPreviewMode('single');
            state.navigateTo('edit');
            state.showToast("New invoice started via shortcut.");
          }
        }
      }
      else if (cmdOrCtrl && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        const willPin = !state.isSidebarPinned;
        setIsSidebarPinned(willPin);
        if (!willPin) setIsSidebarHovered(false);
      }
      else if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key === 'ArrowLeft') {
        if (typing) return;
        e.preventDefault();
        const { navigateBack } = useAppShellStore.getState();
        if (navigateBack) navigateBack();
      }
      else if (cmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        let pref: string | null = null;
        try { pref = localStorage.getItem(LOCAL_STORAGE_KEYS.THEME_PREF); } catch {  }
        const cycle = EXPLICIT_THEME_CYCLE;
        const known = cycle.includes(pref as ThemePref);
        const current: ThemePref = known ? (pref as ThemePref) : 'light';
        const next = cycle[(cycle.indexOf(current) + 1) % cycle.length];
        try { localStorage.setItem(LOCAL_STORAGE_KEYS.THEME_PREF, next); } catch {  }
        const html = document.documentElement;
        html.classList.add('theme-transitioning');
        window.setTimeout(() => html.classList.remove('theme-transitioning'), 500);
        applyTheme(next);
        syncAccentToTheme();
        setDarkMode(next === 'dark');
        const labels: Record<ThemePref, string> = {
          light: 'Light', dark: 'Dark', grayscale: 'Grayscale (B&W)',
          system: 'System',
          win98: 'Windows 98 (Classic)',
          winxp: 'Windows XP (Luna)',
        };
        showToast(`Theme: ${labels[next]}`);
      }
      else if (e.altKey && e.ctrlKey && !e.metaKey && !e.shiftKey && !typing) {
        const ALT_TAB_MAP: Record<string, string> = {
          d: 'dashboard',          
          i: 'edit',               
          n: 'edit',               
          s: 'scan',               
          l: 'ledger',             
          p: 'purchases',          
          g: 'gst',                
          a: 'accounting',         
          r: 'pnl',                
          t: 'template',           
          c: 'companies',          
          e: 'expenses',           
          u: 'audit',              
          x: 'settings',           
          v: 'vouchers',           
          m: 'preview',            
          f: 'scanned_drafts',     
        };
        const k = e.key.toLowerCase();
        const DIGIT_TAB_MAP: Record<string, string> = {
          '1': 'einvoice',         
          '2': 'ewaybill',         
          '3': 'itc_reversal',     
          '4': 'rcm',              
          '5': 'gst_payment',      
          '6': 'gstr2b-recon',     
        };
        const target = ALT_TAB_MAP[k] || DIGIT_TAB_MAP[k];
        if (target) {
          e.preventDefault();
          const nav = useAppShellStore.getState().navigate;
          if (nav) nav(target);
        }
      }
      else if (cmdOrCtrl && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const enabled = toggleHighContrast();
        showToast(`High-contrast mode ${enabled ? 'enabled' : 'disabled'}.`);
      }
      else if (cmdOrCtrl && (e.key === '+' || e.key === '=')) { e.preventDefault(); increaseFontSize(); }
      else if (cmdOrCtrl && e.key === '-') { e.preventDefault(); decreaseFontSize(); }
      else if (cmdOrCtrl && e.key === '0') {
        resetFontSize(); showToast('Font size reset.');
      }
      else if (cmdOrCtrl && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key) && !typing) {
        e.preventDefault();
        const nav = useAppShellStore.getState().navigate;
        if (nav) {
          const TABS = ['dashboard', 'edit', 'scan', 'ledger', 'gst', 'purchases', 'parties', 'products', 'settings'];
          const idx = parseInt(e.key, 10) - 1;
          if (idx >= 0 && idx < TABS.length) nav(TABS[idx]);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
     
  }, [appStateRef, setDarkMode, setIsSidebarHovered, setIsSidebarPinned, showToast]);
}
