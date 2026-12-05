import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import CommandPalette from '@/components/smartbill/CommandPalette';
import { useAppShellStore } from '@/components/smartbill/useAppShellStore';

const store = useAppShellStore;
const realNavigate = store.getState().navigate;
const realCreateNewInvoice = store.getState().createNewInvoice;
const realRequestLedgerFilter = store.getState().applyLedgerFilterStatus;

let navigateSpy: ReturnType<typeof vi.fn<(_tab: string) => void>>;
let createInvoiceSpy: ReturnType<typeof vi.fn<() => void>>;
let applyLedgerFilterStatusSpy: ReturnType<typeof vi.fn<(_status: string) => void>>;

beforeEach(() => {
  navigateSpy = vi.fn<(_tab: string) => void>();
  createInvoiceSpy = vi.fn<() => void>();
  applyLedgerFilterStatusSpy = vi.fn<(_status: string) => void>();
  store.setState({
    navigate: navigateSpy,
    createNewInvoice: createInvoiceSpy,
    applyLedgerFilterStatus: applyLedgerFilterStatusSpy,
    openedStubs: [],
    searchRecords: [
      { id: 'rec-1', kind: 'invoice', title: 'INV-1001 Acme Traders', subtitle: 'Acme Traders', meta: '₹11,800', raw: null },
    ],
  });
});

afterEach(() => {
  store.setState({
    navigate: realNavigate,
    createNewInvoice: realCreateNewInvoice,
    applyLedgerFilterStatus: realRequestLedgerFilter,
  });
  vi.restoreAllMocks();
});

const openPalette = () => render(<CommandPalette onClose={vi.fn()} />);

const getSearchInput = () =>
  screen.getByRole('combobox', { name: /search pages, invoices, parties, products/i });

describe('CommandPalette — combobox wiring', () => {
  it('renders a modal dialog with the sr-only palette title', () => {
    openPalette();
    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();
  });

  it('renders the search input with listbox + options (ARIA 1.2 combobox pattern)', () => {
    openPalette();
    const input = getSearchInput();
    expect(input).toHaveAttribute('aria-haspopup', 'listbox');
    expect(screen.getByRole('listbox', { name: /command palette results/i })).toBeInTheDocument();
    const listbox = screen.getByRole('listbox', { name: /command palette results/i });
    expect(within(listbox).getAllByRole('option').length).toBeGreaterThan(3);
  });

  it('focuses the search input on mount', () => {
    openPalette();
    expect(getSearchInput()).toHaveFocus();
  });
});

describe('CommandPalette — filtering', () => {
  it('narrows the option list to matching commands', () => {
    openPalette();
    const input = getSearchInput();
    const allCount = screen.getAllByRole('option').length;
    act(() => {
      fireEvent.change(input, { target: { value: 'credit note' } });
    });
    const filtered = screen.getAllByRole('option');
    expect(filtered.length).toBeLessThan(allCount);
    expect(filtered.length).toBeGreaterThanOrEqual(1);
    expect(filtered.some((o) => /create credit note/i.test(o.textContent || ''))).toBe(true);
  });

  it('arrow keys move the active option and aria-activedescendant follows', () => {
    openPalette();
    const input = getSearchInput();
    const firstId = input.getAttribute('aria-activedescendant');
    act(() => {
      fireEvent.keyDown(input, { key: 'ArrowDown' });
    });
    const secondId = input.getAttribute('aria-activedescendant');
    expect(secondId).toBeTruthy();
    expect(secondId).not.toBe(firstId);
  });
});

describe('CommandPalette — execution + close', () => {
  it('Enter runs the active command (Create Invoice) and calls onClose', () => {
    const onClose = vi.fn();
    render(<CommandPalette onClose={onClose} />);
    const input = getSearchInput();
    act(() => {
      fireEvent.change(input, { target: { value: 'create invoice' } });
    });
    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    expect(createInvoiceSpy).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape closes the palette without running anything', () => {
    const onClose = vi.fn();
    render(<CommandPalette onClose={onClose} />);
    act(() => {
      fireEvent.keyDown(getSearchInput(), { key: 'Escape' });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(createInvoiceSpy).not.toHaveBeenCalled();
  });
});

describe('CommandPalette — REMEDIATION P3.2: NL status filter is applied', () => {
  it('"show overdue invoices" dispatches applyLedgerFilterStatus("overdue") AND navigates to the ledger', () => {
    openPalette();
    const input = getSearchInput();
    act(() => {
      fireEvent.change(input, { target: { value: 'show overdue invoices' } });
    });
    const aiItem = screen.getAllByRole('option').find((o) => /ai:/i.test(o.textContent || ''));
    expect(aiItem).toBeDefined();
    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    expect(applyLedgerFilterStatusSpy).toHaveBeenCalledWith('overdue');
    expect(navigateSpy).toHaveBeenCalledWith('ledger');
  });

  it('"unpaid" queries also apply their parsed status before navigating', () => {
    openPalette();
    const input = getSearchInput();
    act(() => {
      fireEvent.change(input, { target: { value: 'unpaid invoices this month' } });
    });
    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    expect(applyLedgerFilterStatusSpy).toHaveBeenCalledWith('Unpaid');
    expect(navigateSpy).toHaveBeenCalledWith('ledger');
  });
});
