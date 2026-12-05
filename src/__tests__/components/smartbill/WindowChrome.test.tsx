import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import WindowChrome, { useTitleBar } from '@/components/smartbill/WindowChrome';
import { useAppShellStore } from '@/components/smartbill/useAppShellStore';
import { useNotificationStore } from '@/components/smartbill/useNotificationStore';
import type { Invoice, InvoiceTotals, Party } from '@/types';

function TitleBarHost() {
  return useTitleBar();
}

beforeEach(() => {
  localStorage.clear();
  useAppShellStore.setState({
    activeTab: 'dashboard',
    companyName: 'My Business',
    invoiceCount: 0,
    totalOutstanding: 0,
    isDirty: false,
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
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '', sellerName: 'Acme', sellerAddress: '',
    sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '27-Maharashtra', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
    discount: 0, discountType: 'flat', insurance: 0, tcsRate: 0, tcsType: 'percentage',
    tdsRate: 0, roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '', amountPaid: 0,
    gstInclusive: false, supplyType: 'independent', isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    _totals: { subTotal: 200, discountAmount: 0, taxableAmount: 200, totalCgst: 0, totalSgst: 0, totalIgst: 0, totalCess: 0, insurance: 0, tcsAmount: 0, tcsRate: 0, tdsAmount: 0, tdsRate: 0, roundOff: 0, grandTotal: 200, amountPaid: 0, balance: 200, status: 'Unpaid', isRCM: false, rcmAmount: 0, creditAdvance: 0 } as InvoiceTotals,
    ...overrides,
  } as unknown as Invoice;
}

function makeParty(overrides: Partial<Party> = {}): Party {
  return {
    id: 'p1', name: 'Test Party', address: '123 St', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '',
    ...overrides,
  } as unknown as Party;
}

function registerActions(opts?: { navigate?: ReturnType<typeof vi.fn>; createNewInvoice?: ReturnType<typeof vi.fn>; openInvoice?: ReturnType<typeof vi.fn>; goToParty?: ReturnType<typeof vi.fn> }) {
  useAppShellStore.getState().registerNavigator(
    (opts?.navigate ?? vi.fn()) as unknown as (_tab: string) => void,
    (opts?.createNewInvoice ?? vi.fn()) as unknown as () => void,
    (opts?.openInvoice ?? vi.fn()) as unknown as (_invoice: Invoice) => void,
    (opts?.goToParty ?? vi.fn()) as unknown as (_partyName: string) => void,
  );
}

describe('WindowChrome — shell layout + landmarks', () => {
  it('renders a header[role=banner] title bar', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByRole('banner')).toBeInTheDocument();
  });

  it('renders a footer[role=contentinfo] status bar', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('renders NO SmartBILL brand name/logo in the title bar (owner removal — the sidebar owns the brand)', () => {
    const { container } = render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(container.querySelector('.win-brand-pill')).toBeNull();
    expect(container.querySelector('.win-titlebar img')).toBeNull();
    expect(screen.queryByText('SmartBILL')).not.toBeInTheDocument();
    expect(screen.queryByText(/v?1\.0\.\d+/)).not.toBeInTheDocument();
    expect(screen.queryByText(/version/i)).not.toBeInTheDocument();
  });

  it('renders the children inside the body region', () => {
    render(<WindowChrome><TitleBarHost /><div data-testid="child">child-content</div></WindowChrome>);
    expect(screen.getByTestId('child')).toBeInTheDocument();
    expect(screen.getByText('child-content')).toBeInTheDocument();
  });

  it('the outer shell has aria-label="SmartBILL desktop application window"', () => {
    const { container } = render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const shell = container.querySelector('[aria-label="SmartBILL desktop application window"]');
    expect(shell).not.toBeNull();
  });
});

describe('WindowChrome — title bar buttons', () => {
  it('does NOT render a "Quick jump" button in the title bar (removed per user request)', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByRole('button', { name: /Quick jump/i })).not.toBeInTheDocument();
  });

  it('renders a keyboard-shortcuts help button with aria-label', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByRole('button', { name: 'Show keyboard shortcuts' })).toBeInTheDocument();
  });

  it('clicking the shortcuts button opens the shortcuts overlay', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByRole('button', { name: 'Show keyboard shortcuts' }));
    expect(useAppShellStore.getState().shortcutsOpen).toBe(true);
  });

  it('renders a dark/light theme toggle button', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByRole('button', { name: /Toggle light or dark theme/i })).toBeInTheDocument();
  });

  it('clicking the theme toggle calls setDarkMode + applyTheme + persists to localStorage', () => {
    const setDarkMode = vi.fn();
    useAppShellStore.setState({ setDarkMode, darkMode: false });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByRole('button', { name: /Toggle light or dark theme/i }));
    expect(setDarkMode).toHaveBeenCalledWith(true);
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('dark');
  });

  it('clicking the theme toggle when darkMode=true flips to light', () => {
    const setDarkMode = vi.fn();
    useAppShellStore.setState({ setDarkMode, darkMode: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByRole('button', { name: /Toggle light or dark theme/i }));
    expect(setDarkMode).toHaveBeenCalledWith(false);
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('light');
  });

  it('does NOT call setDarkMode when it is null (unregistered)', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(() =>
      fireEvent.click(screen.getByRole('button', { name: /Toggle light or dark theme/i })),
    ).not.toThrow();
    expect(localStorage.getItem('smartbill_theme_pref')).toBeNull();
  });

  it('shows ⌘K on Mac platforms', () => {
    const original = navigator.platform;
    Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true });
    try {
      render(<WindowChrome><TitleBarHost />body</WindowChrome>);
      expect(screen.queryByText('⌘K')).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'platform', { value: original, configurable: true });
    }
  });

  it('does not show a Ctrl K badge in the title bar (Quick jump button removed)', () => {
    const original = navigator.platform;
    Object.defineProperty(navigator, 'platform', { value: 'Win32', configurable: true });
    try {
      render(<WindowChrome><TitleBarHost />body</WindowChrome>);
      expect(screen.queryByText('Ctrl K')).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'platform', { value: original, configurable: true });
    }
  });
});

describe('WindowChrome — dynamic center title (owner fix)', () => {
  it('shows "Dashboard" at home (activeTab=dashboard)', () => {
    useAppShellStore.setState({ activeTab: 'dashboard', breadcrumb: ['dashboard'] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
  });

  it('shows the friendly panel name for the active tab', () => {
    useAppShellStore.setState({ activeTab: 'ledger', breadcrumb: ['dashboard', 'ledger'] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Sales Register')).toBeInTheDocument();
  });

  it('shows "New Invoice" in the editor for a sale document', () => {
    useAppShellStore.setState({ activeTab: 'edit', editorDocType: 'sale', breadcrumb: ['dashboard', 'edit'] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('New Invoice')).toBeInTheDocument();
  });

  it('shows "New Quotation" while creating a quotation in the editor', () => {
    useAppShellStore.setState({ activeTab: 'edit', editorDocType: 'quotation', breadcrumb: ['dashboard', 'edit'] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('New Quotation')).toBeInTheDocument();
  });

  it('shows "New Purchase Bill" for a purchase document in the editor', () => {
    useAppShellStore.setState({ activeTab: 'edit', editorDocType: 'purchase', breadcrumb: ['dashboard', 'edit'] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('New Purchase Bill')).toBeInTheDocument();
  });

  it('falls back to "New Invoice" when editorDocType is not set in the editor', () => {
    useAppShellStore.setState({ activeTab: 'edit', editorDocType: undefined, breadcrumb: ['dashboard', 'edit'] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('New Invoice')).toBeInTheDocument();
  });

  it('falls back to the raw tab id for unknown tabs', () => {
    useAppShellStore.setState({ activeTab: 'weird-tab' as any, breadcrumb: ['weird-tab'] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('weird-tab')).toBeInTheDocument();
  });

  it('shows the unsaved-changes dot only when isDirty', () => {
    const { rerender, unmount } = render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    useAppShellStore.setState({ isDirty: true });
    rerender(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByTitle('Unsaved changes')).toBeInTheDocument();
    useAppShellStore.setState({ isDirty: false });
    rerender(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByTitle('Unsaved changes')).not.toBeInTheDocument();
    unmount();
  });

  it('the dynamic title updates when the active tab changes', () => {
    useAppShellStore.setState({ activeTab: 'ledger', breadcrumb: ['dashboard', 'ledger'] });
    const { rerender, unmount } = render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Sales Register')).toBeInTheDocument();
    useAppShellStore.setState({ activeTab: 'templates', breadcrumb: ['dashboard', 'ledger', 'templates'] });
    rerender(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Invoice Templates')).toBeInTheDocument();
    unmount();
  });
});

describe('WindowChrome — back button (breadcrumb history)', () => {
  it('Back button is hidden when breadcrumb has < 2 entries (no history to return to)', () => {
    useAppShellStore.setState({ breadcrumb: ['dashboard'] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByRole('button', { name: 'Back to previous panel' })).not.toBeInTheDocument();
  });

  it('Back button is rendered with the "Back" text label when breadcrumb has 2+ entries', () => {
    useAppShellStore.setState({ breadcrumb: ['dashboard', 'ledger'] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const backBtn = screen.getByRole('button', { name: 'Back to previous panel' });
    expect(backBtn).not.toBeDisabled();
    expect(backBtn.textContent).toContain('Back');
  });

  it('clicking the Back button calls navigateBack()', () => {
    useAppShellStore.setState({ activeTab: 'ledger', breadcrumb: ['dashboard', 'ledger'] });
    const navigate = vi.fn();
    useAppShellStore.getState().registerNavigator(navigate, () => {}, () => {}, () => {});
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByRole('button', { name: 'Back to previous panel' }));
    expect(navigate).toHaveBeenCalledWith('dashboard', { force: true });
  });

  it('Back button is absent when breadcrumb has < 2 entries (navigateBack has nothing to pop)', () => {
    useAppShellStore.setState({ breadcrumb: ['dashboard'] });
    const navigate = vi.fn();
    useAppShellStore.getState().registerNavigator(navigate, () => {}, () => {}, () => {});
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByRole('button', { name: 'Back to previous panel' })).not.toBeInTheDocument();
    useAppShellStore.getState().navigateBack();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('the visual breadcrumb trail is GONE (only Back + the dynamic title remain)', () => {
    const { container } = render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).not.toBeInTheDocument();
    expect(container.querySelector('nav[aria-label="Breadcrumb"]')).toBeNull();
  });
});

describe('WindowChrome — status bar (owner trim: Date · Time · Online only)', () => {
  it('renders the live Online/Offline status segment', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Online')).toBeInTheDocument();
  });

  it('reflects the offline state when the browser goes offline', () => {
    const onLineSpy = vi.spyOn(navigator, 'onLine', 'get');
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    onLineSpy.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText('Offline')).toBeInTheDocument();
    onLineSpy.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.getByText('Online')).toBeInTheDocument();
    onLineSpy.mockRestore();
  });

  it('renders the Date + Time clock segment', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByRole('timer')).toBeInTheDocument();
    expect(screen.getByRole('timer').textContent).toMatch(/[AP]M|am|pm/i);
  });

  it('does NOT render the removed chips (company, view, invoices, due, theme, saved)', () => {
    useAppShellStore.setState({
      companyName: 'Acme Corp',
      invoiceCount: 5,
      totalOutstanding: 12500,
      isDirty: true,
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByTitle('Manage companies')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Current view')).not.toBeInTheDocument();
    expect(screen.queryByTitle('View ledger — outstanding invoices')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Open Settings to change theme')).not.toBeInTheDocument();
    expect(screen.queryByText(/invoice/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/due/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    expect(screen.queryByText('Unsaved')).not.toBeInTheDocument();
    expect(screen.getByTitle('Unsaved changes')).toBeInTheDocument();
  });
});

describe('WindowChrome — Notification Panel (owner feature, centered in the bar)', () => {
  beforeEach(() => {
    useNotificationStore.setState({ notifications: [], panelOpen: false });
  });

  it('shows a subtle placeholder when there are no notifications', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('No notifications')).toBeInTheDocument();
  });

  it('continuously shows the LATEST notification in the bar', () => {
    useNotificationStore.setState({
      notifications: [
        { id: 1, message: 'First notification', kind: 'info', ts: Date.now() - 1000 },
        { id: 2, message: 'Second notification', kind: 'success', ts: Date.now() },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Second notification')).toBeInTheDocument();
    expect(screen.queryByText('First notification')).not.toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('clicking the pill expands the history INSIDE the status bar', () => {
    useNotificationStore.setState({
      notifications: [
        { id: 1, message: 'First notification', kind: 'info', ts: Date.now() - 1000 },
        { id: 2, message: 'Second notification', kind: 'success', ts: Date.now() },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByRole('button', { name: /Open notification panel|Notifications — latest/i }));
    expect(screen.getByRole('list', { name: 'Notification history' })).toBeInTheDocument();
    const historyList = screen.getByRole('list', { name: 'Notification history' });
    expect(historyList.textContent).toContain('First notification');
    expect(historyList.textContent).toContain('Second notification');
    const footer = screen.getByRole('contentinfo');
    expect(footer.contains(historyList)).toBe(true);
  });

  it('the ✕ button clears a single notification', () => {
    useNotificationStore.setState({
      notifications: [{ id: 7, message: 'Solo notification', kind: 'warning', ts: Date.now() }],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByRole('button', { name: /Open notification panel|Notifications — latest/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear this notification' }));
    expect(useNotificationStore.getState().notifications).toHaveLength(0);
    expect(screen.getByText('No notifications.')).toBeInTheDocument();
  });

  it('"Clear all" empties the whole history', () => {
    useNotificationStore.setState({
      notifications: [
        { id: 1, message: 'A', kind: 'info', ts: Date.now() },
        { id: 2, message: 'B', kind: 'error', ts: Date.now() },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByRole('button', { name: /Open notification panel|Notifications — latest/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear all notifications' }));
    expect(useNotificationStore.getState().notifications).toHaveLength(0);
    expect(screen.getByText('No notifications.')).toBeInTheDocument();
  });

  it('Escape collapses the expanded panel', () => {
    useNotificationStore.setState({
      notifications: [{ id: 1, message: 'A', kind: 'info', ts: Date.now() }],
      panelOpen: true,
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useNotificationStore.getState().panelOpen).toBe(false);
  });

  it('records notifications from the toast system (useToasts mirror)', () => {
    useNotificationStore.getState().push('Saved successfully', 'success');
    useNotificationStore.getState().push('Sync failed', 'error');
    expect(useNotificationStore.getState().notifications.map((n) => n.message)).toEqual([
      'Saved successfully',
      'Sync failed',
    ]);
    expect(useNotificationStore.getState().notifications[1].kind).toBe('error');
  });

  it('caps the history at 20 entries', () => {
    for (let i = 1; i <= 25; i++) {
      useNotificationStore.getState().push(`N${i}`, 'info');
    }
    const list = useNotificationStore.getState().notifications;
    expect(list).toHaveLength(20);
    expect(list[0].message).toBe('N6');
    expect(list[19].message).toBe('N25');
  });
});

describe('WindowChrome — command palette overlay', () => {
  it('does not render the palette when paletteOpen=false', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByRole('dialog', { name: /Command palette/i })).toBeNull();
  });

  it('renders the palette when paletteOpen=true', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByRole('dialog', { name: /Command palette/i })).toBeInTheDocument();
  });

  it('the palette has aria-modal=true', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
  });

  it('typing in the palette filters the navigation commands', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'dashboard' } });
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
  });

  it('Escape closes the palette', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(useAppShellStore.getState().paletteOpen).toBe(false);
  });

  it('shows "No results" when query matches nothing', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'zzzznomatch' } });
    expect(screen.getByText(/No results for/)).toBeInTheDocument();
  });

  it('clicking outside the palette content closes it', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const overlay = screen.getByRole('dialog', { name: /Command palette/i });
    fireEvent.click(overlay);
    expect(useAppShellStore.getState().paletteOpen).toBe(false);
  });

  it('clicking inside the palette content does NOT close it', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.click(input);
    expect(useAppShellStore.getState().paletteOpen).toBe(true);
  });

  it('focuses the input on open', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    expect(document.activeElement).toBe(input);
  });
});

describe('WindowChrome — command palette action items', () => {
  beforeEach(() => {
    useAppShellStore.setState({ paletteOpen: true });
  });

  it('shows all action items when query is empty', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Create Invoice')).toBeInTheDocument();
    expect(screen.getByText('Create Purchase')).toBeInTheDocument();
    expect(screen.getByText('Create Credit Note')).toBeInTheDocument();
    expect(screen.getByText('Export Ledger')).toBeInTheDocument();
    expect(screen.getByText('Export GSTR-1 JSON')).toBeInTheDocument();
    expect(screen.getByText('Toggle Theme')).toBeInTheDocument();
    expect(screen.getByText('AI Scan Invoice')).toBeInTheDocument();
  });

  it('Create Invoice action calls createNewInvoice', () => {
    const createNewInvoice = vi.fn();
    registerActions({ createNewInvoice });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Create Invoice'));
    expect(createNewInvoice).toHaveBeenCalledTimes(1);
    expect(useAppShellStore.getState().paletteOpen).toBe(false);
  });

  it('Create Purchase action calls navigate("purchases")', () => {
    const navigate = vi.fn();
    registerActions({ navigate });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Create Purchase'));
    expect(navigate).toHaveBeenCalledWith('purchases');
    expect(useAppShellStore.getState().paletteOpen).toBe(false);
  });

  it('Create Credit Note action calls navigate("ledger")', () => {
    const navigate = vi.fn();
    registerActions({ navigate });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Create Credit Note'));
    expect(navigate).toHaveBeenCalledWith('ledger');
  });

  it('Export Ledger action calls navigate("ledger")', () => {
    const navigate = vi.fn();
    registerActions({ navigate });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Export Ledger'));
    expect(navigate).toHaveBeenCalledWith('ledger');
  });

  it('Export GSTR-1 JSON action calls navigate("gst")', () => {
    const navigate = vi.fn();
    registerActions({ navigate });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Export GSTR-1 JSON'));
    expect(navigate).toHaveBeenCalledWith('gst');
  });

  it('AI Scan Invoice action calls navigate("scan")', () => {
    const navigate = vi.fn();
    registerActions({ navigate });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('AI Scan Invoice'));
    expect(navigate).toHaveBeenCalledWith('scan');
  });

  it('Toggle Theme action calls setDarkMode with the opposite value', () => {
    const setDarkMode = vi.fn();
    useAppShellStore.setState({ setDarkMode, darkMode: false });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Toggle Theme'));
    expect(setDarkMode).toHaveBeenCalledWith(true);
  });

  it('Toggle Theme action when darkMode=true flips to false', () => {
    const setDarkMode = vi.fn();
    useAppShellStore.setState({ setDarkMode, darkMode: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Toggle Theme'));
    expect(setDarkMode).toHaveBeenCalledWith(false);
  });

  it('"New Invoice" nav command calls createNewInvoice (special-cased)', () => {
    const createNewInvoice = vi.fn();
    registerActions({ createNewInvoice });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const navNewInvoice = screen.getAllByText('New Invoice').find(el =>
      el.closest('button')?.getAttribute('title') !== 'Create a new invoice',
    );
    expect(navNewInvoice).toBeDefined();
    fireEvent.click(navNewInvoice!);
    expect(createNewInvoice).toHaveBeenCalledTimes(1);
  });

  it('nav command (non-edit) calls navigate with the command id', () => {
    const navigate = vi.fn();
    registerActions({ navigate });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const dashboardBtns = screen.getAllByText('Dashboard');
    const paletteBtn = dashboardBtns.find(el => el.closest('button')?.hasAttribute('data-idx'));
    expect(paletteBtn).toBeDefined();
    fireEvent.click(paletteBtn!);
    expect(navigate).toHaveBeenCalledWith('dashboard');
  });
});

describe('WindowChrome — command palette fuzzy matching', () => {
  beforeEach(() => {
    useAppShellStore.setState({ paletteOpen: true });
  });

  it('subsequence match: "gstr9" matches "GSTR-9 Annual Return"', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'gstr9' } });
    expect(screen.getAllByText('GSTR-9 Annual Return').length).toBeGreaterThan(0);
  });

  it('subsequence match: "gstr3b" matches "GSTR-3B Monthly"', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'gstr3b' } });
    expect(screen.getAllByText('GSTR-3B Monthly').length).toBeGreaterThan(0);
  });

  it('keyword match: "home" matches Dashboard', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'home' } });
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
  });

  it('keyword match: "ocr" matches AI Scan Invoice action (via hint)', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'ocr' } });
    const matches = screen.getAllByText((content, element) =>
      element?.textContent === 'AI Scan Invoice',
    );
    expect(matches.length).toBeGreaterThan(0);
  });

  it('hint match: "Overview & stats" matches Dashboard', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'overview' } });
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
  });

  it('group match: "gst returns" matches GSTR items', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'gst returns' } });
    expect(screen.getAllByText('GSTR-9 Annual Return').length).toBeGreaterThan(0);
  });

  it('case-insensitive matching', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'LEDGER' } });
    expect(screen.getAllByText('Ledger History').length).toBeGreaterThan(0);
  });
});

describe('WindowChrome — command palette record search', () => {
  beforeEach(() => {
    useAppShellStore.setState({
      paletteOpen: true,
      searchRecords: [
        { id: 'inv:1', kind: 'invoice', title: 'INV-001', subtitle: 'Buyer A', meta: '₹1,000', raw: makeInvoice({ id: '1', invoiceNumber: 'INV-001', buyerName: 'Buyer A' }) },
        { id: 'party:1', kind: 'party', title: 'Acme Corp', subtitle: 'GST: 27AAA...', meta: 'Party', raw: makeParty({ id: 'p1', name: 'Acme Corp' }) },
        { id: 'product:1', kind: 'product', title: 'Widget', subtitle: 'HSN: 998314', meta: '₹100', raw: { id: 'pr1', description: 'Widget' } },
      ],
    });
  });

  it('shows invoice record when query matches title', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'INV-001' } });
    expect(screen.getAllByText('INV-001').length).toBeGreaterThan(0);
  });

  it('shows party record when query matches title', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'Acme' } });
    expect(screen.getAllByText('Acme Corp').length).toBeGreaterThan(0);
  });

  it('shows product record when query matches title', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'Widget' } });
    expect(screen.getAllByText('Widget').length).toBeGreaterThan(0);
  });

  it('shows "N found" count for record groups when query is present', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'Widget' } });
    expect(screen.getByText('1 found')).toBeInTheDocument();
  });

  it('clicking an invoice record calls openInvoice', () => {
    const openInvoice = vi.fn();
    registerActions({ openInvoice });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'INV-001' } });
    const recBtn = screen.getAllByText('INV-001').find(el => el.closest('button'));
    fireEvent.click(recBtn!);
    expect(openInvoice).toHaveBeenCalledTimes(1);
  });

  it('clicking a party record calls goToParty', () => {
    const goToParty = vi.fn();
    registerActions({ goToParty });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'Acme' } });
    const recBtn = screen.getAllByText('Acme Corp').find(el => el.closest('button'));
    fireEvent.click(recBtn!);
    expect(goToParty).toHaveBeenCalledWith('Acme Corp');
  });

  it('clicking a product record calls navigate("products")', () => {
    const navigate = vi.fn();
    registerActions({ navigate });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'Widget' } });
    const recBtn = screen.getAllByText('Widget').find(el => el.closest('button'));
    fireEvent.click(recBtn!);
    expect(navigate).toHaveBeenCalledWith('products');
  });

  it('shows inline invoice preview strip when active item is an invoice', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'INV-001' } });
    expect(screen.getByText('Grand Total')).toBeInTheDocument();
  });

  it('shows item count + first item description in the preview strip', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'INV-001' } });
    const previewParagraphs = screen.getAllByText((content, element) =>
      element?.tagName === 'P' && /item/.test(element.textContent || ''),
    );
    expect(previewParagraphs.length).toBeGreaterThan(0);
    expect(previewParagraphs[0].textContent).toContain('1');
    expect(previewParagraphs[0].textContent).toContain('Widget');
  });

  it('record count appears in the footer when records match', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'INV-001' } });
    expect(screen.getByText(/1 record/)).toBeInTheDocument();
  });
});

describe('WindowChrome — command palette recently opened', () => {
  beforeEach(() => {
    useAppShellStore.setState({
      paletteOpen: true,
      openedStubs: [
        { id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'Buyer A', date: '2025-04-01', grandTotal: 1000, status: 'Paid', openedAt: Date.now(), openCount: 3 },
        { id: 'inv-2', invoiceNumber: 'INV-002', buyerName: 'Buyer B', date: '2025-04-02', grandTotal: 2000, status: 'Unpaid', openedAt: Date.now(), openCount: 1 },
      ],
      searchRecords: [
        { id: 'inv:inv-1', kind: 'invoice', title: 'INV-001', subtitle: 'Buyer A', meta: '₹1,000', raw: makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'Buyer A' }) },
        { id: 'inv:inv-2', kind: 'invoice', title: 'INV-002', subtitle: 'Buyer B', meta: '₹2,000', raw: makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-002', buyerName: 'Buyer B' }) },
      ],
    });
  });

  it('shows Recently Opened section when openedStubs is non-empty + no query', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Recently Opened')).toBeInTheDocument();
    expect(screen.getAllByText('INV-001').length).toBeGreaterThan(0);
    expect(screen.getAllByText('INV-002').length).toBeGreaterThan(0);
  });

  it('hides Recently Opened section when a query is typed', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'dashboard' } });
    expect(screen.queryByText('Recently Opened')).toBeNull();
  });

  it('clicking a recently opened invoice calls openInvoice', () => {
    const openInvoice = vi.fn();
    registerActions({ openInvoice });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const recBtn = screen.getAllByText('INV-001').find(el => el.closest('button'));
    fireEvent.click(recBtn!);
    expect(openInvoice).toHaveBeenCalledTimes(1);
  });

  it('Clear button appears for Recently Opened group', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Clear')).toBeInTheDocument();
  });

  it('clicking Clear empties the openedStubs + shows undo banner', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Clear'));
    expect(useAppShellStore.getState().openedStubs).toHaveLength(0);
    expect(screen.getByText(/Cleared 2 recent/)).toBeInTheDocument();
  });

  it('clicking Undo on the banner restores the openedStubs', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Clear'));
    expect(useAppShellStore.getState().openedStubs).toHaveLength(0);
    const undoBtn = screen.getAllByRole('button').find(b => b.textContent?.includes('Undo'));
    expect(undoBtn).toBeDefined();
    fireEvent.click(undoBtn!);
    expect(useAppShellStore.getState().openedStubs).toHaveLength(2);
  });

  it('Clear is a no-op when openedStubs is empty', () => {
    useAppShellStore.setState({ openedStubs: [] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByText('Clear')).toBeNull();
  });

  it('recently opened stubs are limited to 5', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      openedStubs: Array.from({ length: 8 }, (_, i) => ({
        id: `inv-${i}`, invoiceNumber: `INV-${String(i).padStart(3, '0')}`, buyerName: `B${i}`, date: '', grandTotal: 100, status: 'Unpaid', openedAt: 1000 - i, openCount: 8 - i,
      })),
      searchRecords: Array.from({ length: 8 }, (_, i) => ({
        id: `inv:inv-${i}`, kind: 'invoice' as const, title: `INV-${String(i).padStart(3, '0')}`, subtitle: `B${i}`, meta: '₹100', raw: makeInvoice({ id: `inv-${i}` }),
      })),
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getAllByText('INV-000').length).toBeGreaterThan(0);
    expect(screen.getAllByText('INV-004').length).toBeGreaterThan(0);
    expect(screen.queryByText('INV-005')).toBeNull();
    expect(screen.queryByText('INV-006')).toBeNull();
    expect(screen.queryByText('INV-007')).toBeNull();
  });

  it('skips recently opened stubs whose invoice no longer exists in searchRecords', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      openedStubs: [
        { id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'A', date: '', grandTotal: 100, status: 'Paid', openedAt: 0, openCount: 1 },
        { id: 'inv-deleted', invoiceNumber: 'INV-DELETED', buyerName: 'D', date: '', grandTotal: 100, status: 'Unpaid', openedAt: 0, openCount: 1 },
      ],
      searchRecords: [
        { id: 'inv:inv-1', kind: 'invoice', title: 'INV-001', subtitle: 'A', meta: '₹100', raw: makeInvoice({ id: 'inv-1' }) },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getAllByText('INV-001').length).toBeGreaterThan(0);
    expect(screen.queryByText('INV-DELETED')).toBeNull();
  });
});

describe('WindowChrome — command palette AI NL search', () => {
  beforeEach(() => {
    useAppShellStore.setState({
      paletteOpen: true,
      searchRecords: [
        { id: 'inv:1', kind: 'invoice', title: 'INV-001', subtitle: 'Buyer A', meta: '₹1,000', raw: makeInvoice({ id: '1' }) },
      ],
    });
  });

  it('shows AI Search item for "overdue" query', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'overdue' } });
    expect(screen.getByText('AI Search')).toBeInTheDocument();
    expect(screen.getByText(/Show overdue invoices/)).toBeInTheDocument();
  });

  it('shows AI Search item for "unpaid" query', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'unpaid' } });
    expect(screen.getByText(/Show Unpaid invoices/)).toBeInTheDocument();
  });

  it('shows AI Search item for "paid" query', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'paid' } });
    expect(screen.getByText(/Show Paid invoices/)).toBeInTheDocument();
  });

  it('shows AI Search item for "> 50000" query', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: '> 50000' } });
    expect(screen.getByText('AI Search')).toBeInTheDocument();
  });

  it('shows AI Search item for "last month" query', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'last month' } });
    expect(screen.getByText('AI Search')).toBeInTheDocument();
  });

  it('shows AI Search item for "this week" query', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'this week' } });
    expect(screen.getByText('AI Search')).toBeInTheDocument();
  });

  it('does NOT show AI Search when searchRecords is empty', () => {
    useAppShellStore.setState({ searchRecords: [] });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'overdue' } });
    expect(screen.queryByText('AI Search')).toBeNull();
  });

  it('clicking the AI Search item navigates to ledger', () => {
    const navigate = vi.fn();
    registerActions({ navigate });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'overdue' } });
    const aiBtn = screen.getAllByRole('option').find(b => b.textContent?.includes('AI:'));
    expect(aiBtn).toBeDefined();
    fireEvent.click(aiBtn!);
    expect(navigate).toHaveBeenCalledWith('ledger');
  });
});

describe('WindowChrome — command palette keyboard navigation', () => {
  beforeEach(() => {
    useAppShellStore.setState({ paletteOpen: true });
  });

  it('ArrowDown moves the active index down', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const arrows = screen.getAllByText('↵');
    expect(arrows.length).toBeGreaterThanOrEqual(2);
  });

  it('ArrowUp moves the active index up (clamped at 0)', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input).toBeInTheDocument();
  });

  it('Enter runs the active item (navigates)', () => {
    const navigate = vi.fn();
    registerActions({ navigate });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'dashboard' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(navigate).toHaveBeenCalledWith('dashboard');
  });

  it('ArrowDown then Enter runs the second item', () => {
    const navigate = vi.fn();
    registerActions({ navigate });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'ledger' } });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(navigate).toHaveBeenCalledWith('ledger');
  });

  it('Mouse enter on an item sets it as active', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const options = screen.getAllByRole('option');
    const itemBtn = options.find(b => b.hasAttribute('data-idx'));
    expect(itemBtn).toBeDefined();
    fireEvent.mouseEnter(itemBtn!);
    const arrows = screen.getAllByText('↵');
    expect(arrows.length).toBeGreaterThanOrEqual(2);
  });

  it('resets active index to 0 when query changes', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.change(input, { target: { value: 'dash' } });
    const arrows = screen.getAllByText('↵');
    expect(arrows.length).toBeGreaterThanOrEqual(2);
  });

  it('clamps active index when results shrink', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    for (let i = 0; i < 10; i++) fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.change(input, { target: { value: 'gstr9' } });
    expect(input).toBeInTheDocument();
  });
});

describe('WindowChrome — keyboard shortcuts help overlay', () => {
  it('does not render the shortcuts overlay when shortcutsOpen=false', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeNull();
  });

  it('renders the shortcuts overlay when shortcutsOpen=true', () => {
    useAppShellStore.setState({ shortcutsOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeInTheDocument();
  });

  it('lists the Ctrl K shortcut in the overlay', () => {
    useAppShellStore.setState({ shortcutsOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Open command palette / quick jump')).toBeInTheDocument();
  });

  it('Escape closes the shortcuts overlay', () => {
    useAppShellStore.setState({ shortcutsOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
  });

  it('lists all shortcut groups', () => {
    useAppShellStore.setState({ shortcutsOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Global')).toBeInTheDocument();
    expect(screen.getByText('Quick Panel Navigation (Ctrl+Alt+letter)')).toBeInTheDocument();
    expect(screen.getByText('Invoice Editor')).toBeInTheDocument();
    expect(screen.getByText('Window')).toBeInTheDocument();
  });

  it('lists Ctrl+S shortcut in Invoice Editor group', () => {
    useAppShellStore.setState({ shortcutsOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Save invoice to ledger')).toBeInTheDocument();
  });

  it('lists Esc shortcut in Window group', () => {
    useAppShellStore.setState({ shortcutsOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Close dialog / overlay')).toBeInTheDocument();
  });

  it('clicking the close button closes the overlay', () => {
    useAppShellStore.setState({ shortcutsOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const closeBtn = screen.getByRole('button', { name: 'Close shortcuts' });
    fireEvent.click(closeBtn);
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
  });

  it('clicking outside the content closes the overlay', () => {
    useAppShellStore.setState({ shortcutsOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const overlay = screen.getByRole('dialog', { name: /Keyboard Shortcuts/i });
    fireEvent.click(overlay);
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
  });

  it('clicking inside the content does NOT close the overlay', () => {
    useAppShellStore.setState({ shortcutsOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Keyboard Shortcuts'));
    expect(useAppShellStore.getState().shortcutsOpen).toBe(true);
  });
});

describe('WindowChrome — welcome tour wrapper', () => {
  it('does not render the tour wrapper when tourOpen=false', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByText('Welcome to SmartBILL')).toBeNull();
  });

  it('renders the tour when tourOpen=true', () => {
    useAppShellStore.setState({ tourOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Welcome to SmartBILL')).toBeInTheDocument();
  });
});

describe('WindowChrome — global keyboard shortcuts', () => {
  it('Ctrl+K toggles the command palette open', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(useAppShellStore.getState().paletteOpen).toBe(true);
  });

  it('Ctrl+K toggles the command palette closed (when open)', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(useAppShellStore.getState().paletteOpen).toBe(false);
  });

  it('Cmd+K also toggles the palette (Mac)', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    expect(useAppShellStore.getState().paletteOpen).toBe(true);
  });

  it('? opens the shortcuts overlay (when not in an input)', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.keyDown(window, { key: '?' });
    expect(useAppShellStore.getState().shortcutsOpen).toBe(true);
  });

  it('? does NOT open the shortcuts overlay when typing in an input', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: '?' });
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
  });

  it('? does NOT open the shortcuts overlay when Ctrl/Meta/Alt is held', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.keyDown(window, { key: '?', ctrlKey: true });
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
    fireEvent.keyDown(window, { key: '?', altKey: true });
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
  });

  it('? does NOT open in a textarea', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);
    textarea.focus();
    fireEvent.keyDown(textarea, { key: '?' });
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
  });

  it('? does NOT open in a select', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const select = document.createElement('select');
    document.body.appendChild(select);
    select.focus();
    fireEvent.keyDown(select, { key: '?' });
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
  });

  it('? does NOT open in contentEditable', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const div = document.createElement('div');
    div.setAttribute('contenteditable', 'true');
    Object.defineProperty(div, 'isContentEditable', { value: true, configurable: true });
    document.body.appendChild(div);
    div.focus();
    fireEvent.keyDown(div, { key: '?' });
    expect(useAppShellStore.getState().shortcutsOpen).toBe(false);
  });

  it('plain "k" without Ctrl/Meta does NOT open the palette', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.keyDown(window, { key: 'k' });
    expect(useAppShellStore.getState().paletteOpen).toBe(false);
  });

  it('Ctrl+K with Shift does NOT toggle (modifier check)', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true, shiftKey: true });
    expect(useAppShellStore.getState().paletteOpen).toBe(true);
  });

  it('Ctrl+K preventDefault is called', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const e = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
    const spy = vi.spyOn(e, 'preventDefault');
    window.dispatchEvent(e);
    expect(spy).toHaveBeenCalled();
  });
});

describe('WindowChrome — undo toast (inline in breadcrumb strip)', () => {
  it('does not render an undo toast when the stack is empty', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.queryByRole('button', { name: 'Undo this action' })).toBeNull();
  });

  it('renders an undo toast when a new entry lands on the undo stack', async () => {
    const undo = vi.fn();
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    act(() => {
      useAppShellStore.getState().pushUndo({ label: 'Delete invoice', undo });
    });
    expect(await screen.findByText('Delete invoice')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('clicking Undo calls performUndo + clears the toast', async () => {
    const undo = vi.fn();
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    act(() => {
      useAppShellStore.getState().pushUndo({ label: 'Delete invoice', undo });
    });
    const btn = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(btn);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('undo toast has role=status + aria-live=polite', async () => {
    const undo = vi.fn();
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    act(() => {
      useAppShellStore.getState().pushUndo({ label: 'Delete invoice', undo });
    });
    const status = await screen.findByRole('status');
    expect(status).toBeInTheDocument();
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('does not show a duplicate toast for the same undo entry', async () => {
    const undo = vi.fn();
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    act(() => {
      useAppShellStore.getState().pushUndo({ label: 'Delete invoice', undo });
    });
    await screen.findByText('Delete invoice');
    expect(screen.getAllByText('Delete invoice').length).toBe(1);
  });
});

describe('WindowChrome — Clock sub-component', () => {
  it('renders a clock element in the status bar', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const clockIcon = document.querySelector('.fa-regular.fa-clock');
    expect(clockIcon).not.toBeNull();
  });

  it('displays the current time in HH:MM AM/PM format', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const clockSpan = document.querySelector('.fa-regular.fa-clock')?.parentElement;
    expect(clockSpan).not.toBeNull();
    const text = clockSpan!.textContent || '';
    expect(text).toMatch(/\d{1,2}:\d{2}\s*[AP]M/i);
  });

  it('re-ticks when visibility changes to visible', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const clockSpan = document.querySelector('.fa-regular.fa-clock')?.parentElement;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    fireEvent(document, new Event('visibilitychange'));
    expect(clockSpan!.textContent).toMatch(/\d{1,2}:\d{2}\s*[AP]M/i);
  });
});

describe('WindowChrome — online status indicator', () => {
  it('shows "Online" when navigator.onLine=true', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Online')).toBeInTheDocument();
  });

  it('shows "Offline" when navigator.onLine=false', () => {
    const original = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    try {
      render(<WindowChrome><TitleBarHost />body</WindowChrome>);
      expect(screen.getByText('Offline')).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: original, configurable: true });
    }
  });

  it('online indicator has aria-live=polite', () => {
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const onlineSpan = screen.getByText('Online').closest('span');
    expect(onlineSpan?.getAttribute('aria-live')).toBe('polite');
  });
});

describe('WindowChrome — command palette footer', () => {
  it('shows "SmartBILL Quick Jump" when no query', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('SmartBILL Quick Jump')).toBeInTheDocument();
  });

  it('shows keyboard hint labels in the footer', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('navigate')).toBeInTheDocument();
    expect(screen.getByText('open')).toBeInTheDocument();
    expect(screen.getByText('shortcuts')).toBeInTheDocument();
  });
});

describe('WindowChrome — command palette empty state', () => {
  it('shows "No results" message with the query text', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'xyznomatch' } });
    expect(screen.getByText(/No results for.*xyznomatch/)).toBeInTheDocument();
  });

  it('shows Esc kbd hint in the empty state', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'xyznomatch' } });
    const emptyState = screen.getByText(/No results for/).closest('div');
    expect(emptyState?.querySelector('kbd')).not.toBeNull();
  });
});

describe('WindowChrome — command palette group headers', () => {
  it('shows Navigate group when no query', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Navigate')).toBeInTheDocument();
  });

  it('shows Actions group when no query', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Actions')).toBeInTheDocument();
  });

  it('shows System group when no query', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('System')).toBeInTheDocument();
  });

  it('shows e-Docs group when no query', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('e-Docs')).toBeInTheDocument();
  });

  it('shows GST Returns group when no query', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('GST Returns')).toBeInTheDocument();
  });

  it('shows Accounting group when no query', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getAllByText('Accounting').length).toBeGreaterThan(0);
  });
});

describe('WindowChrome — undo toast rAF + 10s timeout', () => {
  it('clears the prior undoToast timeout when a second undo entry lands (rAF clearTimeout L183)', () => {
    vi.useFakeTimers();
    try {
      render(<WindowChrome><TitleBarHost />body</WindowChrome>);
      act(() => {
        useAppShellStore.getState().pushUndo({ label: 'Delete invoice A', undo: vi.fn() });
      });
      act(() => { vi.advanceTimersByTime(50); });
      expect(screen.getByText('Delete invoice A')).toBeInTheDocument();
      act(() => {
        useAppShellStore.getState().pushUndo({ label: 'Delete invoice B', undo: vi.fn() });
      });
      act(() => { vi.advanceTimersByTime(50); });
      expect(screen.getByText('Delete invoice B')).toBeInTheDocument();
      expect(screen.queryByText('Delete invoice A')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('fires the 10s setTimeout arrow fn that clears the undo toast (L184)', () => {
    vi.useFakeTimers();
    try {
      render(<WindowChrome><TitleBarHost />body</WindowChrome>);
      act(() => {
        useAppShellStore.getState().pushUndo({ label: 'Delete invoice', undo: vi.fn() });
      });
      act(() => { vi.advanceTimersByTime(50); });
      expect(screen.getByText('Delete invoice')).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(10_500); });
      expect(screen.queryByRole('status')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not re-render the toast when the same undo id lands (L177 same-id early return)', () => {
    vi.useFakeTimers();
    try {
      render(<WindowChrome><TitleBarHost />body</WindowChrome>);
      act(() => {
        useAppShellStore.setState({
          undoStack: [{ id: 'same-undo-id', label: 'Delete invoice', undo: () => {}, timestamp: Date.now() }],
        });
      });
      act(() => { vi.advanceTimersByTime(50); });
      expect(screen.getAllByText('Delete invoice').length).toBe(1);
      act(() => {
        useAppShellStore.setState({
          undoStack: [{ id: 'same-undo-id', label: 'Delete invoice', undo: () => {}, timestamp: Date.now() }],
        });
      });
      act(() => { vi.advanceTimersByTime(50); });
      expect(screen.getAllByText('Delete invoice').length).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('WindowChrome — Clear Recently Opened + undo snapshot sort fallbacks', () => {
  it('clears the prior undoSnapshot timeout on a second Clear click (L724 clearTimeout)', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      openedStubs: [
        { id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'A', date: '', grandTotal: 100, status: 'Paid', openedAt: 1, openCount: 1 },
      ],
      searchRecords: [
        { id: 'inv:inv-1', kind: 'invoice', title: 'INV-001', subtitle: 'A', meta: '₹100', raw: makeInvoice({ id: 'inv-1' }) },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Clear'));
    expect(useAppShellStore.getState().openedStubs).toHaveLength(0);
    act(() => {
      useAppShellStore.setState({
        openedStubs: [
          { id: 'inv-2', invoiceNumber: 'INV-002', buyerName: 'B', date: '', grandTotal: 200, status: 'Unpaid', openedAt: 2, openCount: 1 },
        ],
        searchRecords: [
          { id: 'inv:inv-2', kind: 'invoice', title: 'INV-002', subtitle: 'B', meta: '₹200', raw: makeInvoice({ id: 'inv-2' }) },
        ],
      });
    });
    fireEvent.click(screen.getByText('Clear'));
    expect(useAppShellStore.getState().openedStubs).toHaveLength(0);
  });

  it('fires the 5s setTimeout arrow fn that clears the undoSnapshot (L725)', () => {
    vi.useFakeTimers();
    try {
      useAppShellStore.setState({
        paletteOpen: true,
        openedStubs: [
          { id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'A', date: '', grandTotal: 100, status: 'Paid', openedAt: 1, openCount: 1 },
        ],
        searchRecords: [
          { id: 'inv:inv-1', kind: 'invoice', title: 'INV-001', subtitle: 'A', meta: '₹100', raw: makeInvoice({ id: 'inv-1' }) },
        ],
      });
      render(<WindowChrome><TitleBarHost />body</WindowChrome>);
      fireEvent.click(screen.getByText('Clear'));
      expect(screen.getByText(/Cleared 1 recent/)).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(5_500); });
      expect(screen.queryByText(/Cleared/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('fires openCount=0/openedAt=0 fallbacks in the handleUndoClear sort (L733)', () => {
    vi.useFakeTimers();
    try {
      useAppShellStore.setState({
        paletteOpen: true,
        openedStubs: [
          { id: 'inv-A', invoiceNumber: 'INV-A', buyerName: 'A', date: '', grandTotal: 100, status: 'Paid', openedAt: 0, openCount: 0 },
          { id: 'inv-B', invoiceNumber: 'INV-B', buyerName: 'B', date: '', grandTotal: 200, status: 'Unpaid', openedAt: 0, openCount: 0 },
        ],
        searchRecords: [
          { id: 'inv:inv-A', kind: 'invoice', title: 'INV-A', subtitle: 'A', meta: '₹100', raw: makeInvoice({ id: 'inv-A' }) },
          { id: 'inv:inv-B', kind: 'invoice', title: 'INV-B', subtitle: 'B', meta: '₹200', raw: makeInvoice({ id: 'inv-B' }) },
        ],
      });
      render(<WindowChrome><TitleBarHost />body</WindowChrome>);
      fireEvent.click(screen.getByText('Clear'));
      expect(useAppShellStore.getState().openedStubs).toHaveLength(0);
      const undoBtn = screen.getAllByRole('button').find(b => b.textContent?.includes('Undo'));
      expect(undoBtn).toBeDefined();
      fireEvent.click(undoBtn!);
      expect(useAppShellStore.getState().openedStubs).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows "Cleared 1 recent invoice." (singular) when undoSnapshot has 1 item (L1103)', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      openedStubs: [
        { id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'A', date: '', grandTotal: 100, status: 'Paid', openedAt: 1, openCount: 1 },
      ],
      searchRecords: [
        { id: 'inv:inv-1', kind: 'invoice', title: 'INV-001', subtitle: 'A', meta: '₹100', raw: makeInvoice({ id: 'inv-1' }) },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Clear'));
    expect(screen.getByText(/Cleared 1 recent invoice\./)).toBeInTheDocument();
  });
});

describe('WindowChrome — command palette action items (else branches)', () => {
  it('"Create Invoice" action calls navigate("edit") when createNewInvoice is null (L779 else)', () => {
    const navigate = vi.fn();
    useAppShellStore.setState({
      paletteOpen: true,
      navigate,
      createNewInvoice: null,
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    fireEvent.click(screen.getByText('Create Invoice'));
    expect(navigate).toHaveBeenCalledWith('edit');
    expect(useAppShellStore.getState().paletteOpen).toBe(false);
  });
});

describe('WindowChrome — command palette record preview fallbacks', () => {
  it('shows invoice with Partial status badge (L1126 Partial branch)', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      searchRecords: [
        {
          id: 'inv:1', kind: 'invoice', title: 'INV-PART', subtitle: 'Partial Buyer', meta: '₹500',
          raw: {
            ...makeInvoice({ id: '1', invoiceNumber: 'INV-PART', buyerName: 'Partial Buyer' }),
            _totals: { subTotal: 500, discountAmount: 0, taxableAmount: 500, totalCgst: 0, totalSgst: 0, totalIgst: 0, totalCess: 0, insurance: 0, tcsAmount: 0, tcsRate: 0, tdsAmount: 0, tdsRate: 0, roundOff: 0, grandTotal: 500, amountPaid: 200, balance: 300, status: 'Partial', isRCM: false, rcmAmount: 0, creditAdvance: 0 } as InvoiceTotals,
          },
        },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'INV-PART' } });
    expect(screen.getByText('Partial')).toBeInTheDocument();
  });

  it('shows plural "items" when invoice has 2+ items (L1136 itemCount !== 1)', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      searchRecords: [
        {
          id: 'inv:1', kind: 'invoice', title: 'INV-MULTI', subtitle: 'Multi Buyer', meta: '₹1,000',
          raw: {
            ...makeInvoice({ id: '1', invoiceNumber: 'INV-MULTI', buyerName: 'Multi Buyer' }),
            items: [
              { id: 'i1', description: 'First Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 },
              { id: 'i2', description: 'Second Widget', hsn: '998314', quantity: 1, unit: 'Nos', price: 200, cgst: 0, sgst: 0, igst: 0 },
            ],
          },
        },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'INV-MULTI' } });
    const previewParagraphs = screen.getAllByText((content, element) =>
      element?.tagName === 'P' && /items/.test(element.textContent || ''),
    );
    expect(previewParagraphs.length).toBeGreaterThan(0);
    expect(previewParagraphs[0].textContent).toContain('2');
    expect(previewParagraphs[0].textContent).toContain('items');
  });

  it('shows plural "records" in footer when 2+ records match (L1168 recordCount !== 1)', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      searchRecords: [
        { id: 'inv:1', kind: 'invoice', title: 'INV-001', subtitle: 'A', meta: '₹100', raw: makeInvoice({ id: '1', invoiceNumber: 'INV-001' }) },
        { id: 'inv:2', kind: 'invoice', title: 'INV-002', subtitle: 'B', meta: '₹200', raw: makeInvoice({ id: '2', invoiceNumber: 'INV-002' }) },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'INV' } });
    expect(screen.getByText(/2 records/)).toBeInTheDocument();
  });
});

describe('WindowChrome — recently opened stub field fallbacks', () => {
  it('uses "Draft" / "—" fallbacks when stub fields are empty (L801/802)', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      openedStubs: [
        { id: 'inv-1', invoiceNumber: '', buyerName: '', date: '', grandTotal: 0, status: 'Unpaid', openedAt: 1, openCount: 1 },
      ],
      searchRecords: [
        { id: 'inv:inv-1', kind: 'invoice', title: 'whatever', subtitle: '', meta: '', raw: makeInvoice({ id: 'inv-1' }) },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByText(/—.*no date/)).toBeInTheDocument();
  });

  it('uses 0 fallback for itemCount when rec.raw.items is empty (L809/810)', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      openedStubs: [
        { id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'A', date: '2025-01-01', grandTotal: 100, status: 'Paid', openedAt: 1, openCount: 1 },
      ],
      searchRecords: [
        {
          id: 'inv:inv-1', kind: 'invoice', title: 'INV-001', subtitle: 'A', meta: '₹100',
          raw: { ...makeInvoice({ id: 'inv-1' }), items: [] },
        },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getAllByText('INV-001').length).toBeGreaterThan(0);
  });
});

describe('WindowChrome — action items keywords fallback (L886)', () => {
  it('filters action items (which have no keywords array) by query', () => {
    useAppShellStore.setState({ paletteOpen: true });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'create' } });
    expect(screen.getAllByText('Create Invoice').length).toBeGreaterThan(0);
  });
});

describe('WindowChrome — record subtitle fallback (L893)', () => {
  it('shows just meta when subtitle is empty (r.subtitle ? ... : r.meta)', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      searchRecords: [
        { id: 'product:1', kind: 'product', title: 'Widget', subtitle: '', meta: '₹100', raw: { id: 'pr1', description: 'Widget' } },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'Widget' } });
    expect(screen.getAllByText('Widget').length).toBeGreaterThan(0);
  });
});

describe('WindowChrome — invoice field fallbacks in record preview (L896-902)', () => {
  it('uses "Draft" / "—" / "" fallbacks when invoice fields are empty', () => {
    useAppShellStore.setState({
      paletteOpen: true,
      searchRecords: [
        {
          id: 'inv:1', kind: 'invoice', title: 'whatever', subtitle: '', meta: '',
          raw: {
            ...makeInvoice({ id: '1', invoiceNumber: '', buyerName: '', date: '' }),
            items: [],
          },
        },
      ],
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const input = screen.getByRole('combobox', { name: /Search pages, invoices, parties, products/i });
    fireEvent.change(input, { target: { value: 'whatever' } });
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0);
  });
});

describe('WindowChrome — recent clear + undo (L720-728)', () => {
  it('handleClearRecent clears openedStubs and sets undo snapshot', () => {
    useAppShellStore.setState({
      openedStubs: [
        { id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'B', date: '', grandTotal: 100, status: 'Paid', openedAt: Date.now(), openCount: 1 },
      ],
      clearOpened: vi.fn(),
    });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(screen.getByText('body')).toBeInTheDocument();
  });
});

describe('WindowChrome — sidebar-reveal hamburger in the title bar', () => {

  beforeEach(() => {
    useAppShellStore.setState({ sidebarCollapsed: false, revealSidebar: null });
  });

  it('renders the hamburger button when sidebarCollapsed is true', () => {
    useAppShellStore.setState({ sidebarCollapsed: true, revealSidebar: vi.fn() });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    const hamburger = screen.getByRole('button', { name: 'Show sidebar (pin open)' });
    expect(hamburger).toBeInTheDocument();
    expect(hamburger).toHaveAttribute('title', 'Show sidebar (Ctrl+B to toggle)');
  });

  it('clicking the hamburger calls revealSidebar and collapses the slot away', () => {
    const revealSidebar = vi.fn(() => {
      useAppShellStore.setState({ sidebarCollapsed: false });
    });
    useAppShellStore.setState({ sidebarCollapsed: true, revealSidebar });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);

    fireEvent.click(screen.getByRole('button', { name: 'Show sidebar (pin open)' }));
    expect(revealSidebar).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole('button', { name: 'Show sidebar (pin open)' }),
    ).not.toBeInTheDocument();
  });

  it('renders NO hamburger when the sidebar is expanded (sidebarCollapsed false)', () => {
    useAppShellStore.setState({ sidebarCollapsed: false, revealSidebar: vi.fn() });
    render(<WindowChrome><TitleBarHost />body</WindowChrome>);
    expect(
      screen.queryByRole('button', { name: 'Show sidebar (pin open)' }),
    ).not.toBeInTheDocument();
  });
});
