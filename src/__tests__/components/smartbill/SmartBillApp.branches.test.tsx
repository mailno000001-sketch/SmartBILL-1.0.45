import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, cleanup } from '@testing-library/react';
import React from 'react';
import ErrorBoundary from '@/components/smartbill/ErrorBoundary';
import { useAppShellStore } from '@/components/smartbill/useAppShellStore';
import { __resetIdbForTests } from '@/services/idb';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';

describe('SmartBillApp — branch coverage (TEST-A)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});

    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.clear();
    }
    if (typeof indexedDB !== 'undefined' && indexedDB.deleteDatabase) {
      __resetIdbForTests();
      try {
        indexedDB.deleteDatabase('SmartBillDB');
        indexedDB.deleteDatabase('smartbill-db');
      } catch {  }
    }
    useAppShellStore.setState({
      activeTab: 'dashboard',
      paletteOpen: false,
      shortcutsOpen: false,
      tourOpen: false,
      breadcrumb: [],
      undoStack: [],
      recentInvoices: [],
      searchRecords: [],
      openedStubs: [],
      navigate: null,
      openInvoice: null,
      createNewInvoice: null,
      goToParty: null,
      setDarkMode: null,
      darkMode: false,
      isDirty: false,
      invoiceCount: 0,
      totalOutstanding: 0,
      companyName: 'My Business',
      sidebarCollapsed: false,
    });

    document.documentElement.classList.remove(
      'dark',
      'grayscale',
      'theme-colorful',
      'no-animations',
    );
    try { delete (window as unknown as { __SMARTBILL_ACTIVE_TAB?: unknown }).__SMARTBILL_ACTIVE_TAB; } catch {  }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
    document.body.innerHTML = '';
  });

  async function renderAppAndWait() {
    const SmartBillApp = (await import('@/components/smartbill/SmartBillApp')).default;
    const WindowChrome = (await import('@/components/smartbill/WindowChrome')).default;
    const result = render(
      <ErrorBoundary>
        <WindowChrome>
          <SmartBillApp />
        </WindowChrome>
      </ErrorBoundary>,
    );
    await waitFor(() => {
      expect(screen.getByRole('navigation', { name: /Main navigation/i })).toBeInTheDocument();
    }, { timeout: 10000 });
    await waitFor(() => {
      const dashBtn = screen.getAllByRole('button', { name: 'Dashboard' })[0];
      fireEvent.click(dashBtn);
    }, { timeout: 5000 });
    await waitFor(() => {
      const banner = screen.getByRole('banner');
      expect(banner.querySelector('span[title]')?.textContent).toBe('Dashboard');
    }, { timeout: 5000 });
    return result;
  }

  async function navigateToTab(label: RegExp | string) {
    const btns = await screen.findAllByRole('button', { name: label });
    fireEvent.click(btns[0]);
    await waitFor(() => {
      expect(document.querySelector('#app-content')).toBeInTheDocument();
    }, { timeout: 5000 });
  }

  it('Escape closes the export modal when open (ModalsPanel coordinator)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Settings & APIs/i);
    const dataTab = await screen.findByRole('tab', { name: /Data Management/i }, { timeout: 5000 });
    fireEvent.click(dataTab);
    const exportBtn = await screen.findByRole('button', { name: /Export Entire Database/i }, { timeout: 5000 });
    fireEvent.click(exportBtn);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Export Database/i })).toBeInTheDocument();
    }, { timeout: 5000 });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Export Database/i })).toBeNull();
    }, { timeout: 5000 });
  }, 25000);

  it('Escape closes the backup-prompt modal when open (ModalsPanel coordinator)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Settings & APIs/i);
    const dataTab = await screen.findByRole('tab', { name: /Data Management/i }, { timeout: 5000 });
    fireEvent.click(dataTab);
    const customResetBtn = await screen.findByRole('button', { name: /Custom Date Reset/i }, { timeout: 5000 });
    fireEvent.click(customResetBtn);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Backup Recommended/i })).toBeInTheDocument();
    }, { timeout: 5000 });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Backup Recommended/i })).toBeNull();
    }, { timeout: 5000 });
  }, 25000);

  it('Escape closes the custom-reset modal after the backup prompt is dismissed with "Proceed Without Backup" (ModalsPanel coordinator)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Settings & APIs/i);
    const dataTab = await screen.findByRole('tab', { name: /Data Management/i }, { timeout: 5000 });
    fireEvent.click(dataTab);
    const customResetBtn = await screen.findByRole('button', { name: /Custom Date Reset/i }, { timeout: 5000 });
    fireEvent.click(customResetBtn);
    const proceedBtn = await screen.findByRole('button', { name: /Proceed Without Backup/i }, { timeout: 5000 });
    fireEvent.click(proceedBtn);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Custom Date Reset/i })).toBeInTheDocument();
    }, { timeout: 5000 });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /Custom Date Reset/i })).toBeNull();
    }, { timeout: 5000 });
  }, 25000);

  it('Escape closes the confirm dialog (ModalsPanel coordinator — document capture)', async () => {
    await renderAppAndWait();
    await navigateToTab(/^Expenses$/i);
    const addBtn = await screen.findByRole('button', { name: /Add Expense/i }, { timeout: 5000 });
    fireEvent.click(addBtn);
    const amountInput = await screen.findByLabelText(/Amount/i);
    fireEvent.change(amountInput, { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Expense/i }));
    await waitFor(() => {
      expect(screen.queryAllByRole('heading', { name: /^Add Expense$/i }).length).toBe(0);
    }, { timeout: 5000 });
    const deleteBtn = await screen.findByRole('button', { name: /^Delete$/i }, { timeout: 5000 });
    fireEvent.click(deleteBtn);
    await waitFor(() => {
      expect(screen.getByText(/Delete expense/i)).toBeInTheDocument();
    }, { timeout: 5000 });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByText(/Delete expense/i)).toBeNull();
    }, { timeout: 5000 });
  }, 25000);

  it('handleSaveExpense shows "Please select an expense date." when date is empty (line 515)', async () => {
    await renderAppAndWait();
    await navigateToTab(/^Expenses$/i);
    const addBtn = await screen.findByRole('button', { name: /Add Expense/i }, { timeout: 5000 });
    fireEvent.click(addBtn);
    const dateInput = await screen.findByLabelText(/Date/i);
    fireEvent.change(dateInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Expense/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/Please select an expense date/i).length).toBeGreaterThan(0);
    }, { timeout: 5000 });
    expect(screen.queryAllByRole('heading', { name: /^Add Expense$/i }).length).toBeGreaterThan(0);
  }, 25000);

  it('handleSaveExpense shows "Amount must be greater than zero." when amount <= 0 (line 517)', async () => {
    await renderAppAndWait();
    await navigateToTab(/^Expenses$/i);
    const addBtn = await screen.findByRole('button', { name: /Add Expense/i }, { timeout: 5000 });
    fireEvent.click(addBtn);
    fireEvent.click(screen.getByRole('button', { name: /Save Expense/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/Amount must be greater than zero/i).length).toBeGreaterThan(0);
    }, { timeout: 5000 });
  }, 25000);

  it('handleSaveCompanyEdit rejects empty name (line 465)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Manage Companies/i);
    const editBtn = await screen.findByRole('button', { name: /Edit Details/i }, { timeout: 5000 });
    fireEvent.click(editBtn);
    const nameInput = await screen.findByLabelText(/^Company Name$/i, undefined, { timeout: 5000 });
    fireEvent.change(nameInput, { target: { value: '' } });
    const saveBtn = screen.getByRole('button', { name: /Save Changes/i });
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(screen.getAllByText(/Company name is required/i).length).toBeGreaterThan(0);
    }, { timeout: 5000 });
  }, 25000);

  it('handleSaveCompanyEdit rejects invalid GSTIN format (line 467-474)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Manage Companies/i);
    const editBtn = await screen.findByRole('button', { name: /Edit Details/i }, { timeout: 5000 });
    fireEvent.click(editBtn);
    const gstInput = await screen.findByLabelText(/GSTIN/i, undefined, { timeout: 5000 });
    fireEvent.change(gstInput, { target: { value: 'INVALID' } });
    const saveBtn = screen.getByRole('button', { name: /Save Changes/i });
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(screen.getAllByText(/Company GSTIN format is invalid/i).length).toBeGreaterThan(0);
    }, { timeout: 5000 });
  }, 25000);

  it('handleSaveCompanyEdit rejects invalid PAN format (line 476-478)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Manage Companies/i);
    const editBtn = await screen.findByRole('button', { name: /Edit Details/i }, { timeout: 5000 });
    fireEvent.click(editBtn);
    const panInput = await screen.findByLabelText(/PAN No/i, undefined, { timeout: 5000 });
    fireEvent.change(panInput, { target: { value: 'INVALID' } });
    const saveBtn = screen.getByRole('button', { name: /Save Changes/i });
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(screen.getAllByText(/Company PAN format is invalid/i).length).toBeGreaterThan(0);
    }, { timeout: 5000 });
  }, 25000);

  it('dispatching the "online" window event shows the "Back online!" toast (line 218)', async () => {
    await renderAppAndWait();
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => {
      expect(screen.getByText(/Back online!/i)).toBeInTheDocument();
    }, { timeout: 5000 });
  }, 25000);

  it('dispatching the "offline" window event shows the offline info toast (line 219)', async () => {
    await renderAppAndWait();
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    await waitFor(() => {
      expect(screen.getByText(/You are offline/i)).toBeInTheDocument();
    }, { timeout: 5000 });
  }, 25000);

  it('dispatching the "smartbill-idb-write-failed" event shows a persistent error toast (line 225-228)', async () => {
    await renderAppAndWait();
    act(() => {
      window.dispatchEvent(new CustomEvent('smartbill-idb-write-failed', { detail: { error: 'QuotaExceededError' } }));
    });
    await waitFor(() => {
      expect(screen.getAllByText(/Save failed — QuotaExceededError/i).length).toBeGreaterThan(0);
    }, { timeout: 5000 });
  }, 25000);

  it('window.__SMARTBILL_ACTIVE_TAB mirrors the active tab after navigation (SmartBillApp.tsx:675-679)', async () => {
    await renderAppAndWait();
    await waitFor(() => {
      expect((window as unknown as { __SMARTBILL_ACTIVE_TAB?: string }).__SMARTBILL_ACTIVE_TAB).toBe('dashboard');
    }, { timeout: 5000 });
    const salesBtns = await screen.findAllByRole('button', { name: /Sales Register/i });
    fireEvent.click(salesBtns[0]);
    await waitFor(() => {
      expect((window as unknown as { __SMARTBILL_ACTIVE_TAB?: string }).__SMARTBILL_ACTIVE_TAB).toBe('ledger');
    }, { timeout: 5000 });
  }, 25000);

  it('dispatching an sb:toast CustomEvent enqueues a real toast (REMEDIATION P3.3 bridge)', async () => {
    await renderAppAndWait();
    act(() => {
      window.dispatchEvent(new CustomEvent('sb:toast', { detail: { message: 'branch-test-toast', type: 'info' } }));
    });
    await waitFor(() => {
      expect(screen.getByText('branch-test-toast')).toBeInTheDocument();
    }, { timeout: 5000 });
    expect((window as unknown as { __smartbill_show_toast?: unknown }).__smartbill_show_toast).toBeUndefined();
  }, 25000);

  it('sb:toast bridge ignores malformed payloads (data-only validation)', async () => {
    await renderAppAndWait();
    act(() => {
      window.dispatchEvent(new CustomEvent('sb:toast', { detail: undefined }));
      window.dispatchEvent(new CustomEvent('sb:toast', { detail: { message: '' } }));
      window.dispatchEvent(new CustomEvent('sb:toast', { detail: { message: 42 } }));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(document.querySelector('[role="status"], [role="alert"]')?.textContent ?? '').not.toContain('undefined');
  }, 25000);

  it('prefers-reduced-motion: reduce disables animations on initial load (SmartBillApp.tsx:708-717)', async () => {
    const original = window.matchMedia;
    const matchesMap: Record<string, boolean> = { '(prefers-reduced-motion: reduce)': true };
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: !!matchesMap[query],
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
    try {
      await renderAppAndWait();
      await waitFor(() => {
        const root = document.querySelector('.no-animations');
        expect(root).not.toBeNull();
      }, { timeout: 5000 });
    } finally {
      window.matchMedia = original;
    }
  }, 25000);

  it('structuredClone fallback is used when structuredClone throws (SmartBillApp.tsx:724-727)', async () => {
    const original = (globalThis as { structuredClone?: <T>(_value: T) => T }).structuredClone;
    (globalThis as { structuredClone?: unknown }).structuredClone = undefined;
    try {
      await renderAppAndWait();
      expect(screen.getByRole('navigation', { name: /Main navigation/i })).toBeInTheDocument();
    } finally {
      (globalThis as { structuredClone?: unknown }).structuredClone = original;
    }
  }, 25000);

  it('welcome tour auto-starts when not dismissed (SmartBillApp.tsx:730)', async () => {
    await renderAppAndWait();
    await waitFor(() => {
      expect(useAppShellStore.getState().tourOpen).toBe(true);
    }, { timeout: 5000 });
  }, 25000);

  it('welcome tour does NOT auto-start when previously dismissed (localStorage="1") (SmartBillApp.tsx:730)', async () => {
    window.localStorage.setItem('smartbill_tour_dismissed', '1');
    await renderAppAndWait();
    await new Promise(resolve => setTimeout(resolve, 1500));
    expect(useAppShellStore.getState().tourOpen).toBe(false);
  }, 25000);

  it('Back button is hidden on the dashboard until the breadcrumb trail has > 1 entry (WindowChrome title bar)', async () => {
    await renderAppAndWait();
    expect(screen.queryByRole('button', { name: /Back to previous panel/i })).not.toBeInTheDocument();
    act(() => {
      useAppShellStore.setState({ breadcrumb: ['dashboard', 'ledger'] });
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Back to previous panel/i })).toBeEnabled();
    }, { timeout: 5000 });
  }, 25000);

  it('saveAndNewInvoice shows an error toast when save fails (SmartBillApp.tsx:848-852)', async () => {
    await renderAppAndWait();
    await waitFor(() => {
      expect(typeof useAppShellStore.getState().saveAndNewInvoice).toBe('function');
    }, { timeout: 5000 });
    await act(async () => {
      try {
        await useAppShellStore.getState().saveAndNewInvoice?.();
      } catch {  }
    });
    await waitFor(() => {
      expect(screen.getAllByText(/Save failed — your edits are preserved/i).length).toBeGreaterThan(0);
    }, { timeout: 5000 });
  }, 25000);

  it('handleCompanySwitch with isDirty shows a confirm dialog (companyHandlers.ts:449 + Sidebar wrapper)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Manage Companies/i);
    const newCompanyInput = await screen.findByLabelText(/New company name/i, undefined, { timeout: 5000 });
    fireEvent.change(newCompanyInput, { target: { value: 'Second Co' } });
    fireEvent.click(screen.getByRole('button', { name: /Add Company/i }));
    let secondCoId = '';
    await waitFor(() => {
      const select = getSelect('Active Profile');
      const opt = getSelectOptions(select).find(o => o.label === 'Second Co');
      expect(opt).toBeDefined();
      secondCoId = opt!.value;
    }, { timeout: 5000 });
    const newInvoiceBtns = await screen.findAllByRole('button', { name: /^New Invoice$/i });
    fireEvent.click(newInvoiceBtns[0]);
    const invNumInput = await screen.findByLabelText(/Invoice Number/i, undefined, { timeout: 5000 });
    fireEvent.change(invNumInput, { target: { value: 'TEST-001' } });
    await waitFor(() => {
      expect(screen.getByTitle('Unsaved changes')).toBeInTheDocument();
    }, { timeout: 5000 });
    const companySelect = getSelect('Active Profile');
    selectOptionByValue(companySelect, secondCoId);
    await waitFor(() => {
      expect(screen.getByText(/Switch company\?/i)).toBeInTheDocument();
    }, { timeout: 5000 });
  }, 30000);

  it('handleAddCompany with duplicate name shows an error toast (companyHandlers.ts:457-458)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Manage Companies/i);
    const newCompanyInput = await screen.findByLabelText(/New company name/i, undefined, { timeout: 5000 });
    fireEvent.change(newCompanyInput, { target: { value: 'My Business' } });
    fireEvent.click(screen.getByRole('button', { name: /Add Company/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/A company with this name already exists/i).length).toBeGreaterThan(0);
    }, { timeout: 5000 });
  }, 25000);

  it('handleAddCompany with name > 100 chars shows an error toast (companyHandlers.ts:456)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Manage Companies/i);
    const newCompanyInput = await screen.findByLabelText(/New company name/i, undefined, { timeout: 5000 });
    const longName = 'A'.repeat(101);
    fireEvent.change(newCompanyInput, { target: { value: longName } });
    fireEvent.click(screen.getByRole('button', { name: /Add Company/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/Company name too long \(max 100 chars\)/i).length).toBeGreaterThan(0);
    }, { timeout: 5000 });
  }, 25000);

  it('handleAddCompany with empty name is a silent no-op (no toast, no new company) (companyHandlers.ts:453)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Manage Companies/i);
    const newCompanyInput = await screen.findByLabelText(/New company name/i, undefined, { timeout: 5000 });
    fireEvent.change(newCompanyInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Add Company/i }));
    await new Promise(resolve => setTimeout(resolve, 500));
    const companyCards = screen.getAllByText(/My Business/i);
    expect(companyCards.length).toBeGreaterThan(0);
    expect(screen.queryByText(/New company created successfully/i)).toBeNull();
  }, 25000);

  it('hamburger "Show sidebar (pin open)" button appears after Ctrl+B and re-pins the sidebar (SmartBillApp.tsx:1080-1093)', async () => {
    await renderAppAndWait();
    expect(screen.queryByRole('button', { name: /Show sidebar/i })).toBeNull();
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    const hamburger = await screen.findByRole('button', { name: /Show sidebar/i });
    expect(hamburger.getAttribute('aria-label')).toMatch(/Show sidebar \(pin open\)/i);
    fireEvent.click(hamburger);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Show sidebar/i })).toBeNull();
    }, { timeout: 5000 });
  }, 25000);

  it('handleSidebarItemClick "edit" creates a fresh invoice (resets invoice state) (SmartBillApp.tsx:994-998)', async () => {
    await renderAppAndWait();
    const newInvoiceBtns = await screen.findAllByRole('button', { name: /^New Invoice$/i });
    fireEvent.click(newInvoiceBtns[0]);
    const invNumInput = await screen.findByLabelText(/Invoice Number/i, undefined, { timeout: 5000 });
    fireEvent.change(invNumInput, { target: { value: 'STALE-001' } });
    await waitFor(() => {
      expect((invNumInput as HTMLInputElement).value).toBe('STALE-001');
    }, { timeout: 5000 });
    const dashBtn = screen.getAllByRole('button', { name: 'Dashboard' })[0];
    fireEvent.click(dashBtn);
    const confirmBtn = await screen.findByRole('button', { name: /^Confirm Action$/i }, { timeout: 5000 });
    fireEvent.click(confirmBtn);
    await waitFor(() => {
      const banner = screen.getByRole('banner');
      expect(banner.querySelector('span[title]')?.textContent).toBe('Dashboard');
    }, { timeout: 5000 });
    const newInvoiceBtns2 = await screen.findAllByRole('button', { name: /^New Invoice$/i });
    fireEvent.click(newInvoiceBtns2[0]);
    const invNumInput2 = await screen.findByLabelText(/Invoice Number/i, undefined, { timeout: 5000 });
    expect((invNumInput2 as HTMLInputElement).value).not.toBe('STALE-001');
    expect(screen.queryByTitle('Unsaved changes')).toBeNull();
  }, 30000);

  it('handleFactoryReset is wired to the Factory Reset button (opens confirm dialog requiring RESET text) (SmartBillApp.tsx:641-643)', async () => {
    const servicesMod = await import('@/services');
    const factoryResetSpy = vi.spyOn(servicesMod, 'factoryReset').mockResolvedValue(undefined);
    try {
      await renderAppAndWait();
      await navigateToTab(/Settings & APIs/i);
      const dataTab = await screen.findByRole('tab', { name: /Data Management/i }, { timeout: 5000 });
      fireEvent.click(dataTab);
      const factoryResetBtn = await screen.findByRole('button', { name: /Factory Reset/i }, { timeout: 5000 });
      fireEvent.click(factoryResetBtn);
      const proceedBtn = await screen.findByRole('button', { name: /Proceed Without Backup/i }, { timeout: 5000 });
      fireEvent.click(proceedBtn);
      const resetInput = await screen.findByLabelText(/Type RESET to confirm/i, undefined, { timeout: 5000 });
      fireEvent.change(resetInput, { target: { value: 'RESET' } });
      const confirmBtn = screen.getByRole('button', { name: /^Confirm Action$/i });
      fireEvent.click(confirmBtn);
      await waitFor(() => {
        expect(factoryResetSpy).toHaveBeenCalled();
      }, { timeout: 5000 });
    } finally {
      factoryResetSpy.mockRestore();
    }
  }, 30000);

  it('Export Database modal opens with the correct heading when "Export Entire Database" is clicked (covers exportModalState.open=true branch)', async () => {
    await renderAppAndWait();
    await navigateToTab(/Settings & APIs/i);
    const dataTab = await screen.findByRole('tab', { name: /Data Management/i }, { timeout: 5000 });
    fireEvent.click(dataTab);
    const exportBtn = await screen.findByRole('button', { name: /Export Entire Database/i }, { timeout: 5000 });
    fireEvent.click(exportBtn);
    await waitFor(() => {
      const headings = screen.getAllByRole('heading', { name: /Export Database/i });
      expect(headings.length).toBeGreaterThan(0);
    }, { timeout: 5000 });
    expect(screen.getByRole('button', { name: /Export Now/i })).toBeInTheDocument();
  }, 25000);

  it('the "no-animations" class is absent by default (animationsEnabled=true) (SmartBillApp.tsx:1018)', async () => {
    await renderAppAndWait();
    const root = document.querySelector('.h-full.flex.flex-row');
    expect(root).not.toBeNull();
    expect(root?.classList.contains('no-animations')).toBe(false);
  }, 25000);

  it('the OfflineBanner renders when navigator.onLine is false (SmartBillApp.tsx:1021) — expanded assertion', async () => {
    const originalOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    try {
      await renderAppAndWait();
      await waitFor(() => {
        const banner = screen.getByText(/You're offline. Changes will save locally/i);
        expect(banner.closest('[role="alert"]')).not.toBeNull();
      }, { timeout: 8000 });
    } finally {
      if (originalOnLine) {
        Object.defineProperty(navigator, 'onLine', originalOnLine);
      } else {
        Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
      }
    }
  }, 25000);

  it('the BackupPermissionBanner is NOT rendered by default (needsBackupPermission=false branch) (SmartBillApp.tsx:1469)', async () => {
    await renderAppAndWait();
    expect(screen.queryByText(/Auto-backup folder needs re-authorization/i)).toBeNull();
  }, 25000);

  it('the hidden hover strip renders when the sidebar is un-pinned (SmartBillApp.tsx:1028-1048)', async () => {
    await renderAppAndWait();
    expect(screen.queryByTitle('Click or hover to expand sidebar')).toBeNull();
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    await waitFor(() => {
      const strip = screen.getByTitle('Click or hover to expand sidebar');
      expect(strip).toBeInTheDocument();
    }, { timeout: 5000 });
  }, 25000);
});
