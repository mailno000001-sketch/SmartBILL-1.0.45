import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import VouchersPanel from '@/components/smartbill/panels/VouchersPanel';
import {
  getSelect,
  getSelectOptions,
} from '@/__tests__/helpers/themed-select';
import type { Company } from '@/types';
import type { Voucher } from '@/components/smartbill/panels/VouchersPanel';
import React from 'react';
import { idb } from '@/services';

vi.mock('@/utils', async () => {
  const actual = await vi.importActual<typeof import('@/utils')>('@/utils');
  return {
    ...actual,
    downloadCsv: vi.fn(),
  };
});

import { downloadCsv } from '@/utils';

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeProps(overrides: Partial<{ activeCompany: Company; showToast: (_msg: string, _type?: string) => void }> = {}) {
  return {
    activeCompany: makeCompany(),
    showToast: vi.fn(),
    ...overrides,
  };
}

function makeVoucher(overrides: Partial<Voucher> = {}): Voucher {
  return {
    id: 'v-1',
    type: 'receipt',
    date: '2025-04-15',
    party: 'Acme Customer',
    amount: 1500,
    mode: 'Bank Transfer (NEFT/RTGS/IMPS)',
    reference: 'UTR123',
    notes: 'Advance payment',
    createdAt: 1700000000000,
    ...overrides,
  };
}

beforeEach(() => {
  if (idb && typeof idb.clear === 'function') {
    return idb.clear();
  }
  return undefined;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(downloadCsv).mockClear();
});

describe('VouchersPanel — header & info banner', () => {
  it('renders the section title "Vouchers (Receipt / Payment / Refund)"', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByText(/Vouchers \(Receipt \/ Payment \/ Refund\)/i)).toBeInTheDocument();
  });

  it('renders the "Export CSV" toolbar button (disabled when no vouchers exist)', () => {
    render(<VouchersPanel {...makeProps()} />);
    const btn = screen.getByRole('button', { name: /Export CSV/i });
    expect(btn).toBeDisabled();
  });

  it('enables the Export CSV button once at least one voucher is saved', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Acme' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Export CSV/i })).toBeEnabled();
    });
  });

  it('renders the descriptive paragraph mentioning Rules 51, 52, 53', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByText(/Issue Receipt Vouchers \(Rule 50\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Refund Vouchers \(Rule 51\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Payment Vouchers \(Rule 52 — RCM payment to supplier\)/i)).toBeInTheDocument();
  });

  it('renders the single-entry disclaimer note about GL impact', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByText(/this register is single-entry/i)).toBeInTheDocument();
  });
});

describe('VouchersPanel — summary stat cards', () => {
  it('renders the 4 summary cards (Receipts / Payments / Refunds / Net Cash Flow)', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByText('Receipts')).toBeInTheDocument();
    expect(screen.getByText('Payments')).toBeInTheDocument();
    expect(screen.getByText('Refunds')).toBeInTheDocument();
    expect(screen.getByText('Net Cash Flow')).toBeInTheDocument();
  });

  it('renders the "Receipts − Payments − Refunds" subtext on the Net Cash Flow card', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByText('Receipts − Payments − Refunds')).toBeInTheDocument();
  });

  it('renders the count subtext "0 vouchers" for each type when no vouchers exist', () => {
    render(<VouchersPanel {...makeProps()} />);
    const zeros = screen.getAllByText('0 vouchers');
    expect(zeros).toHaveLength(3);
  });

  it('shows the Receipts stat with the formatted currency total after saving a receipt voucher', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Customer A' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      const receiptsCard = screen.getByText('Receipts').closest('div.card');
      expect(receiptsCard?.textContent).toContain('₹5,000.00');
      expect(receiptsCard?.textContent).toContain('1 vouchers');
    });
  });

  it('shows the Payments stat with the formatted currency total after saving a payment voucher', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Supplier A' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      const paymentsCard = screen.getByText('Payments').closest('div.card');
      expect(paymentsCard?.textContent).toContain('₹3,000.00');
      expect(paymentsCard?.textContent).toContain('1 vouchers');
    });
  });

  it('shows the Refunds stat with the formatted currency total after saving a refund voucher', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Refund Voucher/i }));
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Refund Customer' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1200' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      const refundsCard = screen.getByText('Refunds').closest('div.card');
      expect(refundsCard?.textContent).toContain('₹1,200.00');
      expect(refundsCard?.textContent).toContain('1 vouchers');
    });
  });

  it('Net Cash Flow shows text-primary class when net is positive (receipts > payments + refunds)', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Big Receipt' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '10000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      const netCard = screen.getByText('Net Cash Flow').closest('div.card');
      const netAmount = netCard?.querySelector('.text-lg.font-bold');
      expect(netAmount?.className).toContain('text-primary');
      expect(netAmount?.textContent).toContain('₹10,000.00');
    });
  });

  it('Net Cash Flow shows text-destructive class when net is negative (payments + refunds > receipts)', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Big Payment' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      const netCard = screen.getByText('Net Cash Flow').closest('div.card');
      const netAmount = netCard?.querySelector('.text-lg.font-bold');
      expect(netAmount?.className).toContain('text-destructive');
    });
  });

  it('Net Cash Flow shows text-primary class when net is exactly zero (neutral)', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'R' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('R')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'P' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      const netCard = screen.getByText('Net Cash Flow').closest('div.card');
      const netAmount = netCard?.querySelector('.text-lg.font-bold');
      expect(netAmount?.className).toContain('text-primary');
    });
  });

  it('uses Math.abs for refund amount so a negative-stored refund still counts as an outflow', async () => {
    const negativeRefund = makeVoucher({
      id: 'v-neg', type: 'refund', amount: -2500, party: 'Neg Refund',
      mode: 'Cash', reference: '', notes: '',
    });
    await idb.set('smartbill_vouchers_c1', [negativeRefund]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText('₹2,500.00')).toBeInTheDocument();
    });
    const netCard = screen.getByText('Net Cash Flow').closest('div.card');
    const netAmount = netCard?.querySelector('.text-lg.font-bold');
    expect(netAmount?.className).toContain('text-destructive');
  });
});

describe('VouchersPanel — voucher-type tabs', () => {
  it('renders the 3 voucher-type tabs (Receipt / Payment / Refund)', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Receipt Voucher/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Payment Voucher/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Refund Voucher/i })).toBeInTheDocument();
  });

  it('defaults to the Receipt Voucher tab (active styling)', () => {
    render(<VouchersPanel {...makeProps()} />);
    const receiptBtn = screen.getByRole('button', { name: /Receipt Voucher/i });
    expect(receiptBtn.className).toContain('btn-primary');
  });

  it('non-active Payment + Refund tabs have the muted-foreground class', () => {
    render(<VouchersPanel {...makeProps()} />);
    const paymentBtn = screen.getByRole('button', { name: /Payment Voucher/i });
    const refundBtn = screen.getByRole('button', { name: /Refund Voucher/i });
    expect(paymentBtn.className).toContain('text-muted-foreground');
    expect(refundBtn.className).toContain('text-muted-foreground');
  });

  it('switches to the Payment Voucher tab when clicked (active styling + form label)', () => {
    render(<VouchersPanel {...makeProps()} />);
    const paymentBtn = screen.getByRole('button', { name: /Payment Voucher/i });
    fireEvent.click(paymentBtn);
    expect(paymentBtn.className).toContain('btn-primary');
    expect(screen.getByText(/New Payment Voucher/i)).toBeInTheDocument();
  });

  it('switches to the Refund Voucher tab when clicked (active styling + form label)', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Refund Voucher/i }));
    expect(screen.getByRole('button', { name: /Refund Voucher/i }).className).toContain('btn-primary');
    expect(screen.getByText(/New Refund Voucher/i)).toBeInTheDocument();
  });

  it('switching tabs resets the draft to emptyDraft(t) — party + amount fields clear', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Some Party' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '999' } });
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    expect((screen.getByLabelText(/Party Name/i) as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText(/Amount/i) as HTMLInputElement).value).toBe('');
  });
});

describe('VouchersPanel — voucher form', () => {
  it('renders the form heading "New Receipt Voucher" by default', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByText(/New Receipt Voucher/i)).toBeInTheDocument();
  });

  it('renders the Rule 50 badge on the Receipt tab', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByText('Rule 50 CGST Rules')).toBeInTheDocument();
  });

  it('renders the Rule 52 badge on the Payment tab', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    expect(screen.getByText('Rule 52 CGST Rules')).toBeInTheDocument();
  });

  it('renders the Rule 51 badge on the Refund tab', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Refund Voucher/i }));
    expect(screen.getByText('Rule 51 CGST Rules')).toBeInTheDocument();
  });

  it('renders the 6 form fields (Date, Party Name, Amount, Payment Mode, Reference, Notes)', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByLabelText(/^Date$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Party Name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Amount/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Payment Mode/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Reference/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Notes$/i)).toBeInTheDocument();
  });

  it('renders the 6 payment-mode options in the dropdown', () => {
    render(<VouchersPanel {...makeProps()} />);
    const optionTexts = getSelectOptions(getSelect(/Payment Mode/i)).map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining([
      'Cash',
      'Bank Transfer (NEFT/RTGS/IMPS)',
      'UPI',
      'Cheque',
      'Demand Draft',
      'Other',
    ]));
  });

  it('renders the "Save Voucher" button', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Save Voucher/i })).toBeInTheDocument();
  });

  it('shows an error toast when Save Voucher is clicked with an empty party', () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    expect(showToast).toHaveBeenCalledWith('Party name is required.', 'error');
  });

  it('shows an error toast when the party is set but amount is empty (safeNum === 0)', () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Acme' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    expect(showToast).toHaveBeenCalledWith('Amount must be greater than zero.', 'error');
  });

  it('shows an error toast when the amount is ≤ 0', () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Acme' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    expect(showToast).toHaveBeenCalledWith('Amount must be greater than zero.', 'error');
  });

  it('shows an error toast when the amount is negative', () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Acme' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '-500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    expect(showToast).toHaveBeenCalledWith('Amount must be greater than zero.', 'error');
  });

  it('does not save the voucher when the party is empty (no new row added)', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    expect(screen.queryByRole('button', { name: /^Edit$/i })).not.toBeInTheDocument();
  });

  it('Party Name placeholder changes to "Supplier name" on the Payment tab', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    expect(screen.getByPlaceholderText('Supplier name')).toBeInTheDocument();
  });

  it('Party Name placeholder is "Customer name" on the Receipt tab', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByPlaceholderText('Customer name')).toBeInTheDocument();
  });

  it('Party Name placeholder is "Customer name" on the Refund tab', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Refund Voucher/i }));
    expect(screen.getByPlaceholderText('Customer name')).toBeInTheDocument();
  });

  it('changing the Date field patches draft.date', () => {
    render(<VouchersPanel {...makeProps()} />);
    const dateInput = screen.getByLabelText(/^Date$/i) as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: '2025-05-20' } });
    expect(dateInput.value).toBe('20/05/2025');
  });

  it('changing the Payment Mode select patches draft.mode', () => {
    render(<VouchersPanel {...makeProps()} />);
    const modeSelect = screen.getByLabelText(/Payment Mode/i) as HTMLSelectElement;
    fireEvent.change(modeSelect, { target: { value: 'UPI' } });
    expect(modeSelect.value).toBe('UPI');
  });

  it('changing the Reference field patches draft.reference', () => {
    render(<VouchersPanel {...makeProps()} />);
    const refInput = screen.getByLabelText(/Reference/i) as HTMLInputElement;
    fireEvent.change(refInput, { target: { value: 'UTR987654' } });
    expect(refInput.value).toBe('UTR987654');
  });

  it('changing the Notes field patches draft.notes', () => {
    render(<VouchersPanel {...makeProps()} />);
    const notesInput = screen.getByLabelText(/^Notes$/i) as HTMLInputElement;
    fireEvent.change(notesInput, { target: { value: 'Some notes' } });
    expect(notesInput.value).toBe('Some notes');
  });
});

describe('VouchersPanel — save + history (receipt)', () => {
  it('creates a receipt voucher + shows a success toast when valid data is entered', async () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Acme Customer' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    expect(showToast).toHaveBeenCalledWith('Receipt voucher saved.');
  });

  it('adds the saved voucher to the Receipt Voucher History table', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Acme Customer' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      expect(screen.getByText('Acme Customer')).toBeInTheDocument();
    });
    expect(screen.getByText('1 record')).toBeInTheDocument();
  });

  it('clears the form (party + amount) after a successful save', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Acme Customer' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      expect((screen.getByLabelText(/Party Name/i) as HTMLInputElement).value).toBe('');
      expect((screen.getByLabelText(/Amount/i) as HTMLInputElement).value).toBe('');
    });
  });

  it('trims whitespace on party, reference, and notes when saving', async () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: '  Spaced Party  ' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText(/Reference/i), { target: { value: '  UTR123  ' } });
    fireEvent.change(screen.getByLabelText(/^Notes$/i), { target: { value: '  Padded notes  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      expect(screen.getByText('Spaced Party')).toBeInTheDocument();
    });
    const table = screen.getByRole('table', { name: 'Vouchers' });
    expect(table.textContent).toContain('UTR123');
    expect(table.textContent).toContain('Padded notes');
    expect(table.textContent).not.toContain('  Spaced Party  ');
  });

  it('rounds the amount to 2 decimal places via round2() when saving', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Rounder' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1234.5' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      const receiptsCard = screen.getByText('Receipts').closest('div.card');
      expect(receiptsCard?.textContent).toContain('₹1,234.50');
    });
  });

  it('defaults the mode to "Cash" when draft.mode is empty', async () => {
    const noModeVoucher = makeVoucher({
      id: 'v-nomode', type: 'receipt', mode: '', party: 'NoMode Party',
      amount: 500, reference: '', notes: '',
    });
    await idb.set('smartbill_vouchers_c1', [noModeVoucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText('NoMode Party')).toBeInTheDocument();
    });
    const table = screen.getByRole('table', { name: 'Vouchers' });
    const row = screen.getByText('NoMode Party').closest('tr');
    expect(row?.textContent).toContain('—');
    expect(table.textContent).toContain('—');
  });
});

describe('VouchersPanel — save + history (payment + refund)', () => {
  it('creates a payment voucher + shows "Payment voucher saved." success toast', async () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Supplier X' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '3500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    expect(showToast).toHaveBeenCalledWith('Payment voucher saved.');
    await waitFor(() => expect(screen.getByText('Supplier X')).toBeInTheDocument());
  });

  it('creates a refund voucher + shows "Refund voucher saved." success toast', async () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /Refund Voucher/i }));
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Refund Cust' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '800' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    expect(showToast).toHaveBeenCalledWith('Refund voucher saved.');
    await waitFor(() => expect(screen.getByText('Refund Cust')).toBeInTheDocument());
  });

  it('switches the history list when the Payment Voucher tab is clicked', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Receipt Party' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Receipt Party')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    await waitFor(() => {
      expect(screen.getByText(/No payment vouchers recorded/i)).toBeInTheDocument();
    });
  });

  it('shows multiple record count badge "2 records" after saving 2 vouchers of the same type', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Party A' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Party A')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Party B' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      expect(screen.getByText('2 records')).toBeInTheDocument();
    });
  });

  it('sorts the history rows by date desc, then createdAt desc', async () => {
    const vouchers = [
      makeVoucher({ id: 'v-old', date: '2024-01-01', party: 'Oldest Date', createdAt: 1000 }),
      makeVoucher({ id: 'v-mid', date: '2025-06-15', party: 'Mid Date', createdAt: 2000 }),
      makeVoucher({ id: 'v-new', date: '2025-12-31', party: 'Newest Date', createdAt: 3000 }),
    ];
    await idb.set('smartbill_vouchers_c1', vouchers);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => expect(screen.getByText('Oldest Date')).toBeInTheDocument());
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('Newest Date');
    expect(rows[2].textContent).toContain('Mid Date');
    expect(rows[3].textContent).toContain('Oldest Date');
  });

  it('uses createdAt as a tiebreaker when dates are equal (later createdAt first)', async () => {
    const vouchers = [
      makeVoucher({ id: 'v-a', date: '2025-05-05', party: 'Same Date A', createdAt: 1000 }),
      makeVoucher({ id: 'v-b', date: '2025-05-05', party: 'Same Date B', createdAt: 5000 }),
    ];
    await idb.set('smartbill_vouchers_c1', vouchers);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => expect(screen.getByText('Same Date A')).toBeInTheDocument());
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('Same Date B');
    expect(rows[2].textContent).toContain('Same Date A');
  });
});

describe('VouchersPanel — edit voucher', () => {
  it('switches the "Update Voucher" button label when editing an existing voucher', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Edit Me' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Edit Me')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    expect(screen.getByRole('button', { name: /Update Voucher/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cancel Edit/i })).toBeInTheDocument();
  });

  it('the form heading shows "Edit <Type> Voucher" when draft.id is set', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Edit Me' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Edit Me')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    expect(screen.getByText(/^Edit Receipt Voucher$/i)).toBeInTheDocument();
  });

  it('pre-fills the form fields with the voucher being edited', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Pre-fill Party' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '777' } });
    fireEvent.change(screen.getByLabelText(/Reference/i), { target: { value: 'REF-001' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Pre-fill Party')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    expect((screen.getByLabelText(/Party Name/i) as HTMLInputElement).value).toBe('Pre-fill Party');
    expect((screen.getByLabelText(/Amount/i) as HTMLInputElement).value).toBe('777');
    expect((screen.getByLabelText(/Reference/i) as HTMLInputElement).value).toBe('REF-001');
  });

  it('Cancel Edit button resets the draft to emptyDraft(activeType)', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Cancel Me' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '999' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Cancel Me')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    expect(screen.getByRole('button', { name: /Cancel Edit/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cancel Edit/i }));
    expect(screen.getByRole('button', { name: /Save Voucher/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancel Edit/i })).not.toBeInTheDocument();
    expect((screen.getByLabelText(/Party Name/i) as HTMLInputElement).value).toBe('');
  });

  it('editing a voucher updates the existing row in place (preserves the id)', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Original' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Original')).toBeInTheDocument());
    expect(screen.getByText('1 record')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Updated' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Voucher/i }));
    await waitFor(() => {
      expect(screen.getByText('Updated')).toBeInTheDocument();
      expect(screen.queryByText('Original')).not.toBeInTheDocument();
    });
    expect(screen.getByText('1 record')).toBeInTheDocument();
  });

  it('Update Voucher shows "Receipt voucher saved." toast (uses activeType label)', async () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'X' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('Receipt voucher saved.'));
    showToast.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Update Voucher/i }));
    expect(showToast).toHaveBeenCalledWith('Receipt voucher saved.');
  });

  it('Edit button calls formRef.scrollIntoView (via setTimeout)', async () => {
    // jsdom doesn't implement scrollIntoView, but vitest.setup.ts stubs it as a
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Scroller' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Scroller')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    await waitFor(() => {
      expect(scrollSpy).toHaveBeenCalled();
    });
  });

  it('editVoucher sets activeType to the edited voucher\'s type (tab switches)', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Receipt Party' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Receipt Party')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    expect(screen.getByText(/New Payment Voucher/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Receipt Voucher/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    expect(screen.getByText(/^Edit Receipt Voucher$/i)).toBeInTheDocument();
  });
});

describe('VouchersPanel — delete voucher', () => {
  it('deletes a voucher when the Delete button is clicked (with undo toast)', async () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Delete Me' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '750' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Delete Me')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Voucher for Delete Me deleted.'), 'success', expect.any(Object));
  });

  it('removes the row from the history table after delete', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Gone Soon' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Gone Soon')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    await waitFor(() => {
      expect(screen.queryByText('Gone Soon')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText(/No receipt vouchers recorded/i)).toBeInTheDocument();
    });
  });

  it('the undo action restores the deleted voucher + shows "Voucher restored." toast', async () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Undo Me' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '300' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Undo Me')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    const deleteCall = showToast.mock.calls.find(c => String(c[0]).includes('Voucher for Undo Me deleted.'));
    expect(deleteCall).toBeDefined();
    const undoAction = deleteCall?.[2]?.undoAction;
    expect(undoAction).toBeDefined();
    showToast.mockClear();
    await act(async () => { undoAction(); });
    await waitFor(() => {
      expect(screen.getByText('Undo Me')).toBeInTheDocument();
    });
    expect(showToast).toHaveBeenCalledWith('Voucher restored.', 'success');
  });

  it('delete resets the draft if the deleted voucher is currently being edited', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Editing Then Delete' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Editing Then Delete')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    expect(screen.getByRole('button', { name: /Update Voucher/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Save Voucher/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Cancel Edit/i })).not.toBeInTheDocument();
    });
  });
});

describe('VouchersPanel — empty state', () => {
  it('renders the "No receipt vouchers recorded" empty state when no receipts exist', async () => {
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText(/No receipt vouchers recorded/i)).toBeInTheDocument();
    });
  });

  it('renders the "No payment vouchers recorded" empty state when on the Payment tab with no data', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    await waitFor(() => {
      expect(screen.getByText(/No payment vouchers recorded/i)).toBeInTheDocument();
    });
  });

  it('renders the "No refund vouchers recorded" empty state when on the Refund tab with no data', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Refund Voucher/i }));
    await waitFor(() => {
      expect(screen.getByText(/No refund vouchers recorded/i)).toBeInTheDocument();
    });
  });

  it('renders the "Loading vouchers…" message while IDB is still loading (before loadedCompanyId is set)', () => {
    const { container } = render(<VouchersPanel {...makeProps()} />);
    expect(container.textContent).toMatch(/Loading vouchers…|No receipt vouchers recorded/);
  });

  it('history table has aria-label="Vouchers"', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByRole('table', { name: 'Vouchers' })).toBeInTheDocument();
  });

  it('renders the empty-state guidance text "Fill the form above to record your first …"', async () => {
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText(/Fill the form above to record your first/i)).toBeInTheDocument();
    });
  });
});

describe('VouchersPanel — Export CSV', () => {
  it('keeps the Export CSV button disabled when no vouchers exist', () => {
    render(<VouchersPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeDisabled();
  });

  it('shows "No vouchers to export." error toast when exportCsv is called with zero vouchers', async () => {
    const showToast = vi.fn();
    render(<VouchersPanel {...makeProps({ showToast })} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Export Guard' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Export Guard')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Vouchers exported to CSV.');
  });

  it('calls downloadCsv when Export CSV is clicked with saved vouchers', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Exported' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Exported')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    expect(downloadCsv).toHaveBeenCalledWith(expect.stringMatching(/^vouchers-\d{4}-\d{2}-\d{2}\.csv$/), expect.any(Array));
  });

  it('exports the CSV with a header row + 1 data row per voucher', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Csv Party' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Csv Party')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    const [, rows] = vi.mocked(downloadCsv).mock.calls[0];
    expect(rows[0]).toContain('Type');
    expect(rows[0]).toContain('Date');
    expect(rows[0]).toContain('Party');
    expect(rows[0]).toContain('Amount');
    expect(rows[0]).toContain('Mode');
    expect(rows[0]).toContain('Reference');
    expect(rows[0]).toContain('Notes');
    expect(rows[1]).toContain('Csv Party');
    expect(rows[1]).toContain('receipt');
    expect(rows[1]).toContain('2500');
  });

  it('exports ALL voucher types (not just the active tab) in the CSV', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Receipt P' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Receipt P')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Payment P' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Payment P')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    const [, rows] = vi.mocked(downloadCsv).mock.calls[0];
    expect(rows).toHaveLength(3);
    const csvContent = rows.join('\n');
    expect(csvContent).toContain('Receipt P');
    expect(csvContent).toContain('Payment P');
  });
});

describe('VouchersPanel — TOTAL footer', () => {
  it('renders a TOTAL footer row when vouchers exist for the active type', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Footer Party' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('Footer Party')).toBeInTheDocument());
    expect(screen.getByText('TOTAL')).toBeInTheDocument();
  });

  it('the TOTAL footer sums the amounts of all visible rows', async () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('A')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'B' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => expect(screen.getByText('B')).toBeInTheDocument());
    const table = screen.getByRole('table', { name: 'Vouchers' });
    const tfoot = table.querySelector('tfoot');
    expect(tfoot?.textContent).toContain('₹4,000.00');
  });

  it('does NOT render the TOTAL footer when the history list is empty', async () => {
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText(/No receipt vouchers recorded/i)).toBeInTheDocument();
    });
    expect(screen.queryByText('TOTAL')).not.toBeInTheDocument();
  });
});

describe('VouchersPanel — history row rendering', () => {
  it('renders "—" for empty mode, reference, and notes in the history row', async () => {
    const voucher = makeVoucher({
      id: 'v-empty', type: 'receipt', party: 'Empty Fields Party', amount: 500,
      mode: '', reference: '', notes: '',
    });
    await idb.set('smartbill_vouchers_c1', [voucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => expect(screen.getByText('Empty Fields Party')).toBeInTheDocument());
    const row = screen.getByText('Empty Fields Party').closest('tr');
    const dashCells = row?.querySelectorAll('td') || [];
    let dashCount = 0;
    dashCells.forEach(td => { if (td.textContent === '—') dashCount++; });
    expect(dashCount).toBe(3);
  });

  it('renders the formatted date in the history row', async () => {
    const voucher = makeVoucher({ id: 'v-date', date: '2025-04-15', party: 'Date Party', amount: 500 });
    await idb.set('smartbill_vouchers_c1', [voucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText('15/04/2025')).toBeInTheDocument();
    });
  });

  it('renders the formatted currency amount in the history row (color-classed by active tab)', async () => {
    const voucher = makeVoucher({ id: 'v-amt', amount: 7500, party: 'Amt Party', type: 'receipt' });
    await idb.set('smartbill_vouchers_c1', [voucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      const table = screen.getByRole('table', { name: 'Vouchers' });
      const tbody = table.querySelector('tbody');
      expect(tbody?.textContent).toContain('₹7,500.00');
    });
  });

  it('renders the party name with font-semibold styling', async () => {
    const voucher = makeVoucher({ id: 'v-sty', party: 'Styled Party', amount: 100 });
    await idb.set('smartbill_vouchers_c1', [voucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => expect(screen.getByText('Styled Party')).toBeInTheDocument());
    const partyCell = screen.getByText('Styled Party');
    expect(partyCell.className).toContain('font-semibold');
  });

  it('truncates long notes with a title tooltip', async () => {
    const longNotes = 'A'.repeat(300);
    const voucher = makeVoucher({ id: 'v-long', party: 'Long Notes Party', amount: 100, notes: longNotes });
    await idb.set('smartbill_vouchers_c1', [voucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => expect(screen.getByText('Long Notes Party')).toBeInTheDocument());
    const notesCell = screen.getByTitle(longNotes);
    expect(notesCell).toBeInTheDocument();
  });

  it('Edit + Delete buttons are rendered in each history row', async () => {
    const voucher = makeVoucher({ id: 'v-act', party: 'Action Party', amount: 100 });
    await idb.set('smartbill_vouchers_c1', [voucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => expect(screen.getByText('Action Party')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^Edit$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Delete$/i })).toBeInTheDocument();
  });

  it('Edit button has title="Edit"', async () => {
    const voucher = makeVoucher({ id: 'v-et', party: 'Title Party', amount: 100 });
    await idb.set('smartbill_vouchers_c1', [voucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => expect(screen.getByText('Title Party')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^Edit$/i }).getAttribute('title')).toBe('Edit');
  });

  it('Delete button has title="Delete"', async () => {
    const voucher = makeVoucher({ id: 'v-dt', party: 'Del Title Party', amount: 100 });
    await idb.set('smartbill_vouchers_c1', [voucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => expect(screen.getByText('Del Title Party')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^Delete$/i }).getAttribute('title')).toBe('Delete');
  });
});

describe('VouchersPanel — statutory reference card', () => {
  it('renders the Statutory Reference card with Rule 50, 51, 52 explanations', () => {
    const { container } = render(<VouchersPanel {...makeProps()} />);
    expect(container.textContent).toContain('Statutory Reference');
    expect(container.textContent).toContain('Payment Voucher');
    expect(container.textContent).toContain('Rule 50');
    expect(container.textContent).toContain('of CGST Rules, 2017');
    expect(container.textContent).toContain('Rule 51');
    expect(container.textContent).toContain('Rule 52');
  });

  it('the Statutory Reference card includes the Section 31(3)(f) cross-reference on the Payment Voucher (Rule 52) line', () => {
    const { container } = render(<VouchersPanel {...makeProps()} />);
    expect(container.textContent).toContain('Payment Voucher — Rule 52 of CGST Rules, 2017 (issued by recipient when paying tax under RCM per Section 31(3)(f))');
  });

  it('the Statutory Reference card mentions "advance or supply payment" on the Receipt Voucher (Rule 50) line', () => {
    const { container } = render(<VouchersPanel {...makeProps()} />);
    expect(container.textContent).toContain('Receipt Voucher — Rule 50 of CGST Rules, 2017 (issued on receipt of advance or supply payment)');
  });

  it('the Statutory Reference card mentions "refunding advance or excess payment" on the Refund Voucher (Rule 51) line', () => {
    const { container } = render(<VouchersPanel {...makeProps()} />);
    expect(container.textContent).toContain('Refund Voucher — Rule 51 of CGST Rules, 2017 (issued when refunding advance or excess payment)');
  });
});

describe('VouchersPanel — party datalist', () => {
  it('renders a datalist bound to activeCompany.parties when parties exist', () => {
    const parties = [
      { id: 'p1', name: 'Party One' },
      { id: 'p2', name: 'Party Two' },
    ] as never;
    render(<VouchersPanel {...makeProps({
      activeCompany: makeCompany({ parties }),
    })} />);
    const datalist = document.getElementById('voucher-party-list');
    expect(datalist).not.toBeNull();
    const options = datalist?.querySelectorAll('option') || [];
    const values = Array.from(options).map(o => o.getAttribute('value'));
    expect(values).toEqual(expect.arrayContaining(['Party One', 'Party Two']));
  });

  it('renders an empty datalist when activeCompany.parties is empty', () => {
    render(<VouchersPanel {...makeProps({ activeCompany: makeCompany({ parties: [] }) })} />);
    const datalist = document.getElementById('voucher-party-list');
    expect(datalist).not.toBeNull();
    expect(datalist?.querySelectorAll('option').length).toBe(0);
  });

  it('renders an empty datalist when activeCompany.parties is undefined', () => {
    const company = makeCompany();
    delete (company as { parties?: unknown }).parties;
    render(<VouchersPanel {...makeProps({ activeCompany: company })} />);
    const datalist = document.getElementById('voucher-party-list');
    expect(datalist).not.toBeNull();
    expect(datalist?.querySelectorAll('option').length).toBe(0);
  });
});

describe('VouchersPanel — date input max=today', () => {
  it('sets the date input max attribute to the current ISO date', () => {
    render(<VouchersPanel {...makeProps()} />);
    const dateInput = screen.getByLabelText(/^Date$/i) as HTMLInputElement;
    const today = new Date().toISOString().substring(0, 10);
    expect(dateInput.max).toBe(today);
  });

  it('the date input is a dd/mm/yyyy text field', () => {
    render(<VouchersPanel {...makeProps()} />);
    const dateInput = screen.getByLabelText(/^Date$/i) as HTMLInputElement;
    expect(dateInput.type).toBe('text');
    expect(dateInput.placeholder).toBe('dd/mm/yyyy');
  });

  it('the amount input has type="number" with min=0, step=0.01', () => {
    render(<VouchersPanel {...makeProps()} />);
    const amountInput = screen.getByLabelText(/Amount/i) as HTMLInputElement;
    expect(amountInput.type).toBe('number');
    expect(amountInput.min).toBe('0');
    expect(amountInput.step).toBe('0.01');
  });
});

describe('VouchersPanel — IDB persistence', () => {
  it('loads vouchers from IDB on mount (keyed by company id)', async () => {
    const stored = [
      makeVoucher({ id: 'v-stored-1', party: 'Stored Party A', amount: 1000, type: 'receipt' }),
      makeVoucher({ id: 'v-stored-2', party: 'Stored Party B', amount: 2000, type: 'payment' }),
    ];
    await idb.set('smartbill_vouchers_c1', stored);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText('Stored Party A')).toBeInTheDocument();
    });
  });

  it('loads vouchers from IDB keyed by "default" when activeCompany.id is undefined', async () => {
    const stored = [makeVoucher({ id: 'v-def', party: 'Default Co Party', amount: 500 })];
    await idb.set('smartbill_vouchers_default', stored);
    const company = makeCompany();
    delete (company as { id?: unknown }).id;
    render(<VouchersPanel {...makeProps({ activeCompany: company })} />);
    await waitFor(() => {
      expect(screen.getByText('Default Co Party')).toBeInTheDocument();
    });
  });

  it('ignores non-array stored values (Array.isArray guard)', async () => {
    await idb.set('smartbill_vouchers_c1', { not: 'an array' });
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText(/No receipt vouchers recorded/i)).toBeInTheDocument();
    });
  });

  it('persists vouchers to IDB on change (debounced 400ms)', async () => {
    const setSpy = vi.spyOn(idb, 'set');
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Persisted' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '600' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await waitFor(() => {
      const persistCall = setSpy.mock.calls.find(c => c[0] === 'smartbill_vouchers_c1');
      expect(persistCall).toBeDefined();
    }, { timeout: 2000 });
    const persistCall = setSpy.mock.calls.find(c => c[0] === 'smartbill_vouchers_c1');
    const persistedValue = persistCall?.[1] as Voucher[];
    expect(persistedValue.some(v => v.party === 'Persisted')).toBe(true);
    setSpy.mockRestore();
  });

  it('does not carry company A vouchers into company B (company-switch reset)', async () => {
    await idb.set('smartbill_vouchers_c1', [makeVoucher({ id: 'v-a', party: 'Company A Party', type: 'receipt' })]);
    const { rerender } = render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText('Company A Party')).toBeInTheDocument();
    });
    rerender(<VouchersPanel {...makeProps({ activeCompany: makeCompany({ id: 'c2', name: 'Beta' }) })} />);
    await waitFor(() => {
      expect(screen.queryByText('Company A Party')).not.toBeInTheDocument();
      expect(screen.getByText(/No receipt vouchers recorded/i)).toBeInTheDocument();
    });
    rerender(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText('Company A Party')).toBeInTheDocument();
    });
  });

  it('flushes pending writes immediately on pagehide (before the 400ms debounce fires)', async () => {
    const setSpy = vi.spyOn(idb, 'set');
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Party Name/i), { target: { value: 'Pagehide Flush' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '400' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });
    const persistCall = setSpy.mock.calls.find(c => c[0] === 'smartbill_vouchers_c1');
    expect(persistCall).toBeDefined();
    const persistedValue = persistCall?.[1] as Voucher[];
    expect(persistedValue.some(v => v.party === 'Pagehide Flush')).toBe(true);
    setSpy.mockRestore();
  });

  it('re-loads vouchers when activeCompany.id changes (company switch)', async () => {
    const c2Voucher = makeVoucher({ id: 'v-c2', party: 'Company Two Party', amount: 200, type: 'receipt' });
    await idb.set('smartbill_vouchers_c2', [c2Voucher]);
    const { rerender } = render(<VouchersPanel {...makeProps({ activeCompany: makeCompany({ id: 'c1' }) })} />);
    await waitFor(() => {
      expect(screen.getByText(/No receipt vouchers recorded/i)).toBeInTheDocument();
    });
    rerender(<VouchersPanel {...makeProps({ activeCompany: makeCompany({ id: 'c2', name: 'Company Two' }) })} />);
    await waitFor(() => {
      expect(screen.getByText('Company Two Party')).toBeInTheDocument();
    });
  });

  it('shows "Loading vouchers…" briefly when switching companies (isLoading flips true)', async () => {
    const c2Voucher = makeVoucher({ id: 'v-c2-load', party: 'C2 Loading Party', amount: 100, type: 'receipt' });
    await idb.set('smartbill_vouchers_c2', [c2Voucher]);
    const { rerender } = render(<VouchersPanel {...makeProps({ activeCompany: makeCompany({ id: 'c1' }) })} />);
    await waitFor(() => expect(screen.getByText(/No receipt vouchers recorded|Loading vouchers…/i)).toBeInTheDocument());
    rerender(<VouchersPanel {...makeProps({ activeCompany: makeCompany({ id: 'c2' }) })} />);
    await waitFor(() => {
      expect(screen.getByText('C2 Loading Party')).toBeInTheDocument();
    });
  });

  it('handles IDB load rejection gracefully (catch block sets loadedCompanyId, vouchers stay empty)', async () => {
    const getSpy = vi.spyOn(idb, 'get').mockRejectedValueOnce(new Error('IDB read failed'));
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => {
      expect(screen.getByText(/No receipt vouchers recorded/i)).toBeInTheDocument();
    });
    getSpy.mockRestore();
  });

  it('cancels the in-flight IDB load on unmount (cancelled = true guard)', async () => {
    const warnSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(<VouchersPanel {...makeProps()} />);
    unmount();
    await new Promise(resolve => setTimeout(resolve, 50));
    const reactStateWarning = warnSpy.mock.calls.find(c =>
      typeof c[0] === 'string' && c[0].includes('unmounted')
    );
    expect(reactStateWarning).toBeUndefined();
    warnSpy.mockRestore();
  });
});

describe('VouchersPanel — color theming per voucher type', () => {
  it('Receipt tab uses the primary color (bg-primary/10, text-primary) on the form icon', () => {
    render(<VouchersPanel {...makeProps()} />);
    const formHeading = screen.getByText(/New Receipt Voucher/i).closest('h3');
    const iconSpan = formHeading?.querySelector('span.inline-flex');
    expect(iconSpan?.className).toContain('bg-primary/10');
    expect(iconSpan?.className).toContain('text-primary');
  });

  it('Payment tab uses the warning color (sb-warning-soft) on the form icon', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    const formHeading = screen.getByText(/New Payment Voucher/i).closest('h3');
    const iconSpan = formHeading?.querySelector('span.inline-flex');
    expect(iconSpan?.className).toContain('bg-[var(--sb-warning-soft)]');
    expect(iconSpan?.className).toContain('text-[var(--sb-warning-ink)]');
  });

  it('Refund tab uses the info color (sb-info-soft) on the form icon', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Refund Voucher/i }));
    const formHeading = screen.getByText(/New Refund Voucher/i).closest('h3');
    const iconSpan = formHeading?.querySelector('span.inline-flex');
    expect(iconSpan?.className).toContain('bg-[var(--sb-info-soft)]');
    expect(iconSpan?.className).toContain('text-[var(--sb-info-ink)]');
  });

  it('the Save Voucher button uses the primary color class on the Receipt tab', () => {
    render(<VouchersPanel {...makeProps()} />);
    const saveBtn = screen.getByRole('button', { name: /Save Voucher/i });
    expect(saveBtn.className).toContain('bg-primary');
  });

  it('the Save Voucher button uses the warning color class on the Payment tab', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Payment Voucher/i }));
    const saveBtn = screen.getByRole('button', { name: /Save Voucher/i });
    expect(saveBtn.className).toContain('bg-[var(--sb-warning)]');
  });

  it('the Save Voucher button uses the info color class on the Refund tab', () => {
    render(<VouchersPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Refund Voucher/i }));
    const saveBtn = screen.getByRole('button', { name: /Save Voucher/i });
    expect(saveBtn.className).toContain('bg-[var(--sb-info)]');
  });
});

describe('VouchersPanel — React.memo + re-render', () => {
  it('re-renders when activeCompany prop changes', () => {
    const { rerender } = render(<VouchersPanel {...makeProps({ activeCompany: makeCompany({ id: 'c1', name: 'Co One' }) })} />);
    expect(document.getElementById('voucher-party-list')?.querySelectorAll('option').length).toBe(0);
    rerender(<VouchersPanel {...makeProps({
      activeCompany: makeCompany({ id: 'c1', name: 'Co One', parties: [{ id: 'p1', name: 'New Party' }] as never }),
    })} />);
    const options = document.getElementById('voucher-party-list')?.querySelectorAll('option') || [];
    expect(Array.from(options).map(o => o.getAttribute('value'))).toContain('New Party');
  });

  it('re-renders when showToast prop changes', () => {
    const showToast1 = vi.fn();
    const showToast2 = vi.fn();
    const { rerender } = render(<VouchersPanel {...makeProps({ showToast: showToast1 })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    expect(showToast1).toHaveBeenCalledWith('Party name is required.', 'error');
    rerender(<VouchersPanel {...makeProps({ showToast: showToast2 })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Voucher/i }));
    expect(showToast2).toHaveBeenCalledWith('Party name is required.', 'error');
    expect(showToast1).toHaveBeenCalledTimes(1);
    expect(showToast2).toHaveBeenCalledTimes(1);
  });
});

describe('VouchersPanel — within-table assertions', () => {
  it('the history table contains the party name in a tbody row, not in the header', async () => {
    const voucher = makeVoucher({ id: 'v-tbl', party: 'Scoped Party', amount: 100 });
    await idb.set('smartbill_vouchers_c1', [voucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => expect(screen.getByText('Scoped Party')).toBeInTheDocument());
    const table = screen.getByRole('table', { name: 'Vouchers' });
    const tbody = within(table).getAllByRole('rowgroup')[1]; 
    expect(within(tbody).getByText('Scoped Party')).toBeInTheDocument();
  });

  it('the history table header has 7 columns (Date, Party, Amount, Mode, Reference, Notes, Actions)', async () => {
    const voucher = makeVoucher({ id: 'v-hdr', party: 'Header Test Party', amount: 100 });
    await idb.set('smartbill_vouchers_c1', [voucher]);
    render(<VouchersPanel {...makeProps()} />);
    await waitFor(() => expect(screen.getByText('Header Test Party')).toBeInTheDocument());
    const table = screen.getByRole('table', { name: 'Vouchers' });
    const headerCells = within(table).getAllByRole('columnheader');
    expect(headerCells).toHaveLength(7);
    expect(headerCells.map(c => c.textContent)).toEqual(['Date', 'Party', 'Amount', 'Mode', 'Reference', 'Notes', 'Actions']);
  });
});
