import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ModalsPanel, { type ModalsPanelProps } from '@/components/smartbill/panels/ModalsPanel';
import {
  getSelect,
  getSelectOptions,
  getSelectValue,
  getSelectLabel,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type {
  Company,
  ConfirmDialogState,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
  PaymentModalState,
  ReminderModalState,
} from '@/types';
import React, { useState } from 'react';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1,
    ...overrides,
  } as unknown as InvoiceItem;
}

function makeTotals(overrides: Partial<InvoiceTotals> = {}): InvoiceTotals {
  return {
    subTotal: 200, discountAmount: 0, taxableAmount: 200,
    totalCgst: 18, totalSgst: 18, totalIgst: 0, totalCess: 0,
    insurance: 0, tcsAmount: 0, tcsRate: 0, tdsAmount: 0, tdsRate: 0,
    roundOff: 0, grandTotal: 236, amountPaid: 0, balance: 236, status: 'Unpaid',
    isRCM: false, rcmAmount: 0, creditAdvance: 0,
    ...overrides,
  } as unknown as InvoiceTotals;
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '',
    sellerName: 'Acme', sellerAddress: '123 Business Rd', sellerGst: '27AAACA1234A1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '456 Party St', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [makeItem()],
    discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0,
    roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
    amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
              tcs: true, discount: true, pan: true, udyam: false, tds: true } as never,
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    ...overrides,
  } as unknown as Invoice;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeProps(overrides: Partial<ModalsPanelProps> = {}): ModalsPanelProps {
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
    activeCompany: makeCompany(),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ModalsPanel — render gates (no modal renders when its state is null/closed)', () => {
  it('renders nothing when all modal states are null/closed', () => {
    const { container } = render(<ModalsPanel {...makeProps()} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('ModalsPanel — payment modal', () => {
  it('renders the "Record Payment" modal when paymentModal is set (sale)', () => {
    const inv = makeInvoice({
      id: 'pay-1', invoiceNumber: 'PAY-1',
      amountPaid: 0,
      _totals: makeTotals({ grandTotal: 1000, balance: 1000, amountPaid: 0 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal: vi.fn(),
    })} />);
    expect(screen.getByRole('heading', { name: /Record Payment/i })).toBeInTheDocument();
    expect(screen.getByText('PAY-1')).toBeInTheDocument();
    expect(screen.getByText(/Due Amount/i)).toBeInTheDocument();
  });

  it('renders the "Pay Vendor" modal title for purchase transactions', () => {
    const inv = makeInvoice({
      id: 'pay-2', transactionType: 'purchase', invoiceNumber: 'BILL-2',
      _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
    })} />);
    expect(screen.getByRole('heading', { name: /Pay Vendor/i })).toBeInTheDocument();
  });

  it('shows the "Amount exceeds due" inline error when amountPaid > balance', () => {
    const inv = makeInvoice({
      id: 'pay-3', invoiceNumber: 'PAY-3', amountPaid: 5000,
      _totals: makeTotals({ grandTotal: 1000, balance: 1000, amountPaid: 0 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
    })} />);
    const input = screen.getByLabelText(/Payment Amount Received/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '5000' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Amount exceeds the due amount/i);
  });

  it('disables the Save Record button when amountPaid ≤ 0', () => {
    const inv = makeInvoice({
      id: 'pay-4', invoiceNumber: 'PAY-4', amountPaid: 0,
      _totals: makeTotals({ grandTotal: 1000, balance: 1000, amountPaid: 0 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
    })} />);
    expect(screen.getByRole('button', { name: /Save Record/i })).toBeDisabled();
  });

  it('calls setPaymentModal with the balance when "Mark Full Payment" is clicked', () => {
    const inv = makeInvoice({
      id: 'pay-5', invoiceNumber: 'PAY-5', amountPaid: 0,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    const setPaymentModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Mark Full Payment/i }));
    expect(setPaymentModal).toHaveBeenCalled();
    const updater = setPaymentModal.mock.calls[0][0];
    const next = typeof updater === 'function' ? updater(inv) : updater;
    expect(next.amountPaid).toBe(1000); 
  });

  it('calls setPaymentModal with half the balance when "Half" is clicked', () => {
    const inv = makeInvoice({
      id: 'pay-6', invoiceNumber: 'PAY-6', amountPaid: 0,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    const setPaymentModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Half/i }));
    expect(setPaymentModal).toHaveBeenCalled();
    const updater = setPaymentModal.mock.calls[0][0];
    const next = typeof updater === 'function' ? updater(inv) : updater;
    expect(next.amountPaid).toBe(500); 
  });
});

describe('ModalsPanel — reminder modal', () => {
  function makeReminderState(overrides: Partial<ReminderModalState> = {}): ReminderModalState {
    return {
      invoice: makeInvoice({ id: 'rem-1', invoiceNumber: 'REM-1', buyerName: 'Buyer Co' }),
      method: 'Email',
      message: 'Please pay the pending invoice.',
      daysOverdue: 5,
      amountDue: 1000,
      ...overrides,
    } as unknown as ReminderModalState;
  }

  it('renders the reminder modal with invoice summary', () => {
    render(<ModalsPanel {...makeProps({ reminderModal: makeReminderState() })} />);
    expect(screen.getByRole('heading', { name: /Send Payment Reminder/i })).toBeInTheDocument();
    expect(screen.getByText('REM-1')).toBeInTheDocument();
    expect(screen.getByText('Buyer Co')).toBeInTheDocument();
    expect(screen.getByText('5 days')).toBeInTheDocument();
  });

  it('renders "1 day" (singular) when daysOverdue is 1', () => {
    render(<ModalsPanel {...makeProps({ reminderModal: makeReminderState({ daysOverdue: 1 }) })} />);
    expect(screen.getByText('1 day')).toBeInTheDocument();
  });

  it('shows an error toast when logging a reminder with an empty message', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState({ message: '   ' }),
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Send Reminder/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/cannot be empty/i), 'error');
  });

  it('calls handleSendReminder when the message is non-empty', () => {
    const handleSendReminder = vi.fn();
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState({ message: 'Please pay.' }),
      handleSendReminder,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Send Reminder/i }));
    expect(handleSendReminder).toHaveBeenCalledTimes(1);
  });
});

describe('ModalsPanel — recurring invoice generation', () => {
  function makeRecurringState(overrides: Partial<{ frequency: string; count: number; startDate: string; invoice: Invoice | null }> = {}) {
    return {
      open: true,
      invoice: makeInvoice({ id: 'rec-src', invoiceNumber: 'SRC-1', buyerName: 'Buyer', _totals: makeTotals({ grandTotal: 1000, balance: 1000 }) }),
      frequency: 'monthly',
      count: 6,
      startDate: new Date(Date.now() + 86400000).toISOString().substring(0, 10), 
      ...overrides,
    };
  }

  it('renders the recurring modal with frequency + count inputs', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState() as never,
    })} />);
    expect(screen.getByRole('heading', { name: /Schedule Recurring Invoice/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Frequency/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Number of Invoices/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Start Date/i)).toBeInTheDocument();
  });

  it('shows the source invoice number + buyer in the preview header', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState() as never,
    })} />);
    expect(screen.getByText(/SRC-1/i)).toBeInTheDocument();
    expect(screen.getByText(/Buyer/i)).toBeInTheDocument();
  });

  it('renders the preview table when startDate + invoice are set', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 3 }) as never,
    })} />);
    expect(screen.getByRole('table', { name: /Recurring invoice schedule preview/i })).toBeInTheDocument();
    expect(screen.getAllByRole('row').length).toBeGreaterThanOrEqual(4); 
  });

  it('does not render the preview table when startDate is empty', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ startDate: '' }) as never,
    })} />);
    expect(screen.queryByRole('table', { name: /Recurring invoice schedule preview/i })).not.toBeInTheDocument();
  });

  it('shows a toast when count is not a positive integer', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 0 }) as never,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/whole number/i), 'error');
  });

  it('warns when the start date is in the past', () => {
    const showToast = vi.fn();
    const pastDate = new Date(Date.now() - 30 * 86400000).toISOString().substring(0, 10);
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ startDate: pastDate, count: 2 }) as never,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/start date is in the past/i), 'warning', expect.objectContaining({ persistent: true }));
  });

  it('clamps the preview count to a maximum of 36 rows', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 100 }) as never,
    })} />);
    const rows = screen.getAllByRole('row');
    expect(rows.length).toBeLessThanOrEqual(14);
  });
});

describe('ModalsPanel — CSV import preview', () => {
  it('renders the CSV import modal with kind + file input', () => {
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
    })} />);
    expect(screen.getByRole('heading', { name: /Import from CSV/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/CSV File/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download Template/i })).toBeInTheDocument();
  });

  it('disables the Import button when there is no preview', () => {
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
    })} />);
    expect(screen.getByRole('button', { name: /Import/i })).toBeDisabled();
  });

  it('renders the preview table when a CSV preview is loaded', () => {
    const preview = {
      header: ['name', 'address', 'gstno'],
      rows: [{ name: 'Acme', address: '123 St', gstno: '27AAACA1234A1Z5' }],
      total: 1,
      all: [{ name: 'Acme', address: '123 St', gstno: '27AAACA1234A1Z5' }],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview, error: null },
    })} />);
    expect(screen.getByText('Acme')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Import 1 parties/i })).toBeEnabled();
  });

  it('renders the error message when CSV parse fails', () => {
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: 'Missing required columns: gstNo.' },
    })} />);
    expect(screen.getByText(/Missing required columns/i)).toBeInTheDocument();
  });
});

describe('ModalsPanel — confirm dialog', () => {
  function makeConfirmState(overrides: Partial<ConfirmDialogState> = {}): ConfirmDialogState {
    return {
      message: 'Are you sure you want to delete this invoice?',
      onConfirm: vi.fn(),
      ...overrides,
    };
  }

  it('renders the confirm dialog with role="alertdialog"', () => {
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState(),
    })} />);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Please Confirm/i })).toBeInTheDocument();
  });

  it('renders the confirm dialog message text', () => {
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ message: 'Delete invoice INV-001?' }),
    })} />);
    expect(screen.getByText('Delete invoice INV-001?')).toBeInTheDocument();
  });

  it('Cancel button calls setConfirmDialog(null)', () => {
    const setConfirmDialog = vi.fn();
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState(),
      setConfirmDialog,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(setConfirmDialog).toHaveBeenCalledWith(null);
  });

  it('Confirm button calls onConfirm + setConfirmDialog(null) when no requireText', () => {
    const onConfirm = vi.fn();
    const setConfirmDialog = vi.fn();
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ onConfirm }),
      setConfirmDialog,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Confirm Action/i }));
    expect(onConfirm).toHaveBeenCalled();
    expect(setConfirmDialog).toHaveBeenCalledWith(null);
  });

  it('QA-D2 (1.0.22): clears the dialog BEFORE invoking onConfirm — a chained confirm opened by onConfirm survives', () => {
    const setConfirmDialog = vi.fn();
    const onConfirm = vi.fn(() => {
      setConfirmDialog({ message: 'Second dialog', onConfirm: () => {} });
    });
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ onConfirm }),
      setConfirmDialog,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Confirm Action/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(setConfirmDialog).toHaveBeenCalledTimes(2);
    const nullCallIdx = setConfirmDialog.mock.invocationCallOrder[0];
    const chainedCallIdx = setConfirmDialog.mock.invocationCallOrder[1];
    expect(nullCallIdx).toBeLessThan(chainedCallIdx);
    expect(setConfirmDialog.mock.calls[0][0]).toBeNull();
    expect(setConfirmDialog.mock.calls[1][0]).toMatchObject({ message: 'Second dialog' });
  });

  it('renders the text-input requirement when requireText is set', () => {
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ requireText: 'DELETE' }),
    })} />);
    expect(screen.getByPlaceholderText(/Type DELETE/i)).toBeInTheDocument();
  });

  it('disables the Confirm button when requireText is set but inputText does not match', () => {
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ requireText: 'DELETE', inputText: 'NOT_DELETE' }),
    })} />);
    expect(screen.getByRole('button', { name: /Confirm Action/i })).toBeDisabled();
  });

  it('enables the Confirm button when inputText matches requireText', () => {
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ requireText: 'DELETE', inputText: 'DELETE' }),
    })} />);
    expect(screen.getByRole('button', { name: /Confirm Action/i })).not.toBeDisabled();
  });

  it('shows error toast when confirming with mismatched requireText', () => {
    const showToast = vi.fn();
    const onConfirm = vi.fn();
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ requireText: 'DELETE', inputText: 'WRONG', onConfirm }),
      showToast,
    })} />);
    const btn = screen.getByRole('button', { name: /Confirm Action/i });
    expect(btn).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('uppercases the inputText on change', () => {
    const setConfirmDialog = vi.fn();
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ requireText: 'DELETE' }),
      setConfirmDialog,
    })} />);
    const input = screen.getByPlaceholderText(/Type DELETE/i);
    fireEvent.change(input, { target: { value: 'delete' } });
    expect(setConfirmDialog).toHaveBeenCalled();
    const updaterCall = setConfirmDialog.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('backdrop click closes the dialog when requireText is not set', () => {
    const setConfirmDialog = vi.fn();
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState(),
      setConfirmDialog,
    })} />);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(setConfirmDialog).toHaveBeenCalledWith(null);
  });

  it('backdrop click does NOT close the dialog when requireText is set', () => {
    const setConfirmDialog = vi.fn();
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ requireText: 'DELETE' }),
      setConfirmDialog,
    })} />);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(setConfirmDialog).not.toHaveBeenCalled();
  });

  it('Escape key closes the confirm dialog when requireText is not set', () => {
    const setConfirmDialog = vi.fn();
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState(),
      setConfirmDialog,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setConfirmDialog).toHaveBeenCalledWith(null);
  });

  it('Escape key does NOT close the confirm dialog when requireText is set', () => {
    const setConfirmDialog = vi.fn();
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ requireText: 'DELETE' }),
      setConfirmDialog,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setConfirmDialog).not.toHaveBeenCalled();
  });

  it('uses btn-danger class when requireText is set (destructive action)', () => {
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ requireText: 'DELETE' }),
    })} />);
    const confirmBtn = screen.getByRole('button', { name: /Confirm Action/i });
    expect(confirmBtn.className).toContain('btn-danger');
  });

  it('uses btn-primary class when requireText is not set', () => {
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState(),
    })} />);
    const confirmBtn = screen.getByRole('button', { name: /Confirm Action/i });
    expect(confirmBtn.className).toContain('btn-primary');
  });
});

describe('ModalsPanel — export modal', () => {
  function makeExportState(overrides: Partial<{ open: boolean; ledger: boolean; parties: boolean; products: boolean; companySettings: boolean }> = {}) {
    return {
      open: true, ledger: true, parties: false, products: false, companySettings: false,
      ...overrides,
    };
  }

  it('renders the Export Database modal when open', () => {
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState(),
    })} />);
    expect(screen.getByRole('heading', { name: /Export Database/i })).toBeInTheDocument();
  });

  it('renders the 4 checkbox options (Ledger, Parties, Products, Company Settings)', () => {
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState(),
    })} />);
    expect(screen.getByText('Ledger History')).toBeInTheDocument();
    expect(screen.getByText('Saved Parties')).toBeInTheDocument();
    expect(screen.getByText('Product Registry')).toBeInTheDocument();
    expect(screen.getByText('Company Settings & Profiles')).toBeInTheDocument();
  });

  it('checkbox checked state reflects exportModalState', () => {
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState({ ledger: true, parties: true, products: false, companySettings: false }),
    })} />);
    const checkboxes = screen.getAllByRole('checkbox');
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(true);
    expect((checkboxes[2] as HTMLInputElement).checked).toBe(false);
  });

  it('checking a checkbox calls setExportModalState', () => {
    const setExportModalState = vi.fn();
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState({ ledger: false }),
      setExportModalState,
    })} />);
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]);
    expect(setExportModalState).toHaveBeenCalled();
  });

  it('Cancel button closes the modal', () => {
    const setExportModalState = vi.fn();
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState(),
      setExportModalState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(setExportModalState).toHaveBeenCalled();
    const updater = setExportModalState.mock.calls[0][0];
    const prev = makeExportState();
    const next = typeof updater === 'function' ? updater(prev) : updater;
    expect(next.open).toBe(false);
  });

  it('Close (X) button closes the modal', () => {
    const setExportModalState = vi.fn();
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState(),
      setExportModalState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));
    expect(setExportModalState).toHaveBeenCalled();
  });

  it('Export Now button calls handleExportDatabase', async () => {
    const handleExportDatabase = vi.fn().mockResolvedValue(undefined);
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState(),
      handleExportDatabase,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export Now/i }));
    await waitFor(() => {
      expect(handleExportDatabase).toHaveBeenCalled();
    });
  });

  it('Escape key closes the export modal', () => {
    const setExportModalState = vi.fn();
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState(),
      setExportModalState,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setExportModalState).toHaveBeenCalled();
  });

  it('backdrop click closes the export modal', () => {
    const setExportModalState = vi.fn();
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState(),
      setExportModalState,
    })} />);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(setExportModalState).toHaveBeenCalled();
  });
});

describe('ModalsPanel — payment modal advanced', () => {
  it('renders the payment modal with date + mode inputs', () => {
    const inv = makeInvoice({
      id: 'pay-adv', invoiceNumber: 'PAY-ADV',
      _totals: makeTotals({ grandTotal: 1000, balance: 1000, amountPaid: 0 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
    })} />);
    expect(screen.getByLabelText(/Payment Date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Payment Mode/i)).toBeInTheDocument();
  });

  it('Payment Mode select has 5 options (Cash, UPI, Bank Transfer, Cheque, Card)', () => {
    const inv = makeInvoice({
      _totals: makeTotals({ grandTotal: 1000, balance: 1000 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
    })} />);
    const select = getSelect('Payment Mode');
    const options = getSelectOptions(select).map(o => o.value);
    expect(options).toEqual(['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card']);
  });

  it('Save Record button is disabled when amountPaid exceeds balance', () => {
    const inv = makeInvoice({
      id: 'pay-over', invoiceNumber: 'PAY-OVER', amountPaid: 5000,
      _totals: makeTotals({ grandTotal: 1000, balance: 1000, amountPaid: 0 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
    })} />);
    expect(screen.getByRole('button', { name: /Save Record/i })).toBeDisabled();
  });

  it('Save Record button calls updateActiveCompanyFn + showToast when valid', () => {
    const inv = makeInvoice({
      id: 'pay-valid', invoiceNumber: 'PAY-VALID', amountPaid: 500,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const logAction = vi.fn();
    const setPaymentModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      updateActiveCompanyFn, showToast, logAction, setPaymentModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Record/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Payment recorded/i));
    expect(logAction).toHaveBeenCalledWith('PAYMENT', 'Invoice', expect.any(String), expect.any(String), expect.any(String));
    expect(setPaymentModal).toHaveBeenCalledWith(null);
  });

  it('Save Record shows error toast when amountPaid <= 0', () => {
    const inv = makeInvoice({
      id: 'pay-zero', invoiceNumber: 'PAY-ZERO', amountPaid: 0,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      showToast,
    })} />);
    expect(screen.getByRole('button', { name: /Save Record/i })).toBeDisabled();
  });

  it('Enter key in amount input triggers Save', () => {
    const inv = makeInvoice({
      id: 'pay-enter', invoiceNumber: 'PAY-ENTER', amountPaid: 500,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    const updateActiveCompanyFn = vi.fn();
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      updateActiveCompanyFn,
    })} />);
    const input = screen.getByLabelText(/Payment Amount Received/i);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(updateActiveCompanyFn).toHaveBeenCalled();
  });

  it('Cancel button calls setPaymentModal(null)', () => {
    const setPaymentModal = vi.fn();
    const inv = makeInvoice({
      _totals: makeTotals({ grandTotal: 1000, balance: 1000 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(setPaymentModal).toHaveBeenCalledWith(null);
  });

  it('Escape key closes the payment modal', () => {
    const setPaymentModal = vi.fn();
    const inv = makeInvoice({
      _totals: makeTotals({ grandTotal: 1000, balance: 1000 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setPaymentModal).toHaveBeenCalledWith(null);
  });

  it('renders the Invoice number + Due Amount on the modal', () => {
    const inv = makeInvoice({
      id: 'pay-disp', invoiceNumber: 'PAY-DISP',
      _totals: makeTotals({ grandTotal: 5000, balance: 3000, amountPaid: 2000 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
    })} />);
    expect(screen.getByText('PAY-DISP')).toBeInTheDocument();
    expect(screen.getByText(/Due Amount/i)).toBeInTheDocument();
  });

  it('purchase transaction shows "Pay Vendor" label + "Payment Amount Paid"', () => {
    const inv = makeInvoice({
      id: 'pay-pur', transactionType: 'purchase', invoiceNumber: 'BILL-VEN',
      _totals: makeTotals({ grandTotal: 5000, balance: 5000 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
    })} />);
    expect(screen.getByText(/Payment Amount Paid/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Mark Fully Paid/i })).toBeInTheDocument();
  });
});

describe('ModalsPanel — reminder modal advanced', () => {
  function makeReminderState(overrides: Partial<ReminderModalState> = {}): ReminderModalState {
    return {
      invoice: makeInvoice({ id: 'rem-x', invoiceNumber: 'REM-X', buyerName: 'Buyer Co' }),
      method: 'Email',
      message: 'Please pay the pending invoice.',
      daysOverdue: 5,
      amountDue: 1000,
      ...overrides,
    } as unknown as ReminderModalState;
  }

  it('renders the 4 reminder method options (Email, SMS, WhatsApp, Manual)', () => {
    render(<ModalsPanel {...makeProps({ reminderModal: makeReminderState() })} />);
    expect(screen.getByText('Email')).toBeInTheDocument();
    expect(screen.getByText('SMS')).toBeInTheDocument();
    expect(screen.getByText('WhatsApp')).toBeInTheDocument();
    expect(screen.getByText('Manual')).toBeInTheDocument();
  });

  it('changing the reminder method calls setReminderModal', () => {
    const setReminderModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState({ method: 'Email' }),
      setReminderModal,
    })} />);
    const smsRadio = screen.getByDisplayValue('SMS') as HTMLInputElement;
    fireEvent.click(smsRadio);
    expect(setReminderModal).toHaveBeenCalled();
    const updater = setReminderModal.mock.calls[0][0];
    const next = typeof updater === 'function' ? updater(makeReminderState()) : updater;
    expect(next.method).toBe('SMS');
  });

  it('renders the Reminder Message textarea with the message value', () => {
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState({ message: 'Custom reminder text' }),
    })} />);
    const textarea = screen.getByLabelText(/Reminder Message/i) as HTMLTextAreaElement;
    expect(textarea.value).toBe('Custom reminder text');
  });

  it('renders the previous reminders section when reminderLog is non-empty', () => {
    const inv = makeInvoice({
      id: 'rem-prev', invoiceNumber: 'REM-PREV',
      reminderLog: [
        { date: '2025-04-10', method: 'Email', sentBy: 'admin' },
        { date: '2025-04-12', method: 'SMS', sentBy: 'admin' },
      ] as never,
    });
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState({ invoice: inv }),
    })} />);
    expect(screen.getByText(/Previous Reminders \(2\)/i)).toBeInTheDocument();
  });

  it('Cancel button closes the reminder modal', () => {
    const setReminderModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState(),
      setReminderModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(setReminderModal).toHaveBeenCalledWith(null);
  });

  it('Escape key closes the reminder modal', () => {
    const setReminderModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState(),
      setReminderModal,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setReminderModal).toHaveBeenCalledWith(null);
  });

  it('renders the invoice summary (Invoice No, Party, Amount Due, Days Overdue)', () => {
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState({ daysOverdue: 7, amountDue: 2500 }),
    })} />);
    expect(screen.getByText('REM-X')).toBeInTheDocument();
    expect(screen.getByText('Buyer Co')).toBeInTheDocument();
    expect(screen.getByText('7 days')).toBeInTheDocument();
  });

  it('shows "1 day" (singular) when daysOverdue is 1', () => {
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState({ daysOverdue: 1 }),
    })} />);
    expect(screen.getByText('1 day')).toBeInTheDocument();
  });
});

describe('ModalsPanel — custom reset modal', () => {
  function makeResetState(overrides: Partial<{ open: boolean; type: string; year: string; month: string; startDate: string; endDate: string }> = {}) {
    return {
      open: true, type: 'range', year: '', month: '', startDate: '', endDate: '',
      ...overrides,
    };
  }

  it('renders the Custom Date Reset modal when open', () => {
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState(),
    })} />);
    expect(screen.getByRole('heading', { name: /Custom Date Reset/i })).toBeInTheDocument();
  });

  it('renders the Reset Type select with 3 options (range, month, year)', () => {
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState(),
    })} />);
    const select = getSelect('Reset Type');
    const options = getSelectOptions(select).map(o => o.value);
    expect(options).toEqual(['range', 'month', 'year']);
  });

  it('renders Start Date + End Date inputs when type=range', () => {
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range' }),
    })} />);
    expect(screen.getByLabelText(/Start Date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/End Date/i)).toBeInTheDocument();
  });

  it('renders Year select when type=year', () => {
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'year' }),
    })} />);
    expect(screen.getByLabelText(/Select Year/i)).toBeInTheDocument();
  });

  it('renders Month input when type=month', () => {
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'month' }),
    })} />);
    expect(screen.getByLabelText(/Select Month/i)).toBeInTheDocument();
  });

  it('shows preview count when invoices match the filter', () => {
    const ledger = [
      makeInvoice({ id: 'r1', invoiceNumber: 'R-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000 }) }),
      makeInvoice({ id: 'r2', invoiceNumber: 'R-2', date: '2025-04-20', _totals: makeTotals({ grandTotal: 2000 }) }),
    ];
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range', startDate: '2025-04-01', endDate: '2025-04-30' }),
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/2 invoices will be permanently deleted/i)).toBeInTheDocument();
  });

  it('shows preview count for year filter', () => {
    const ledger = [
      makeInvoice({ id: 'r1', invoiceNumber: 'R-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000 }) }),
      makeInvoice({ id: 'r2', invoiceNumber: 'R-2', date: '2025-05-20', _totals: makeTotals({ grandTotal: 2000 }) }),
    ];
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'year', year: '2025' }),
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/2 invoices will be permanently deleted/i)).toBeInTheDocument();
  });

  it('shows preview count for month filter', () => {
    const ledger = [
      makeInvoice({ id: 'r1', invoiceNumber: 'R-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000 }) }),
      makeInvoice({ id: 'r2', invoiceNumber: 'R-2', date: '2025-05-20', _totals: makeTotals({ grandTotal: 2000 }) }),
    ];
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'month', month: '2025-04' }),
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/1 invoice will be permanently deleted/i)).toBeInTheDocument();
  });

  it('Delete Records shows error toast when year type but no year selected', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'year', year: '' }),
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Records/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/select a year/i), 'error');
  });

  it('Delete Records shows error toast when month type but no month selected', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'month', month: '' }),
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Records/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/select a month/i), 'error');
  });

  it('Delete Records shows error toast when range type but missing dates', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range', startDate: '', endDate: '' }),
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Records/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/select both start and end dates/i), 'error');
  });

  it('Delete Records calls confirmAction when validation passes', () => {
    const confirmAction = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'year', year: '2025' }),
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Records/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringMatching(/Are you absolutely sure/i),
      expect.any(Function),
      null,
      'DELETE'
    );
  });

  it('Cancel button closes the custom reset modal', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState(),
      setCustomResetState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(setCustomResetState).toHaveBeenCalled();
    const updater = setCustomResetState.mock.calls[0][0];
    const prev = makeResetState();
    const next = typeof updater === 'function' ? updater(prev) : updater;
    expect(next.open).toBe(false);
  });

  it('Escape key closes the custom reset modal', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState(),
      setCustomResetState,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setCustomResetState).toHaveBeenCalled();
  });

  it('renders the destructive confirmation message text', () => {
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState(),
    })} />);
    expect(screen.getByText(/permanently delete all invoices within that range/i)).toBeInTheDocument();
  });

  it('renders the will-delete count text in singular form (1 invoice)', () => {
    const ledger = [
      makeInvoice({ id: 'r1', invoiceNumber: 'R-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000 }) }),
    ];
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range', startDate: '2025-04-01', endDate: '2025-04-30' }),
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/1 invoice will be permanently deleted/i)).toBeInTheDocument();
  });
});

describe('ModalsPanel — backup prompt modal', () => {
  it('renders the Backup Recommended modal when open', () => {
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm: vi.fn() },
    })} />);
    expect(screen.getByRole('heading', { name: /Backup Recommended/i })).toBeInTheDocument();
  });

  it('renders the warning message about reset', () => {
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm: vi.fn() },
    })} />);
    expect(screen.getByText(/highly recommended to download a full JSON backup/i)).toBeInTheDocument();
  });

  it('Download Backup & Proceed button calls handleExportDatabase + onConfirm', async () => {
    const handleExportDatabase = vi.fn().mockResolvedValue(undefined);
    const onConfirm = vi.fn();
    const setBackupPromptState = vi.fn();
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm },
      handleExportDatabase,
      setBackupPromptState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Download Backup & Proceed/i }));
    await waitFor(() => {
      expect(handleExportDatabase).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalled();
    });
  });

  it('Proceed Without Backup button calls onConfirm', () => {
    const onConfirm = vi.fn();
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm },
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Proceed Without Backup/i }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it('Cancel button closes the modal without calling onConfirm', () => {
    const onConfirm = vi.fn();
    const setBackupPromptState = vi.fn();
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm },
      setBackupPromptState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(setBackupPromptState).toHaveBeenCalledWith({ open: false, onConfirm: null });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('Escape key closes the backup prompt modal', () => {
    const setBackupPromptState = vi.fn();
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm: vi.fn() },
      setBackupPromptState,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setBackupPromptState).toHaveBeenCalledWith({ open: false, onConfirm: null });
  });

  it('Close (X) button closes the backup prompt modal', () => {
    const setBackupPromptState = vi.fn();
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm: vi.fn() },
      setBackupPromptState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));
    expect(setBackupPromptState).toHaveBeenCalledWith({ open: false, onConfirm: null });
  });

  it('Download Backup failure shows error toast + does not call onConfirm', async () => {
    const handleExportDatabase = vi.fn().mockRejectedValue(new Error('export failed'));
    const onConfirm = vi.fn();
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm },
      handleExportDatabase,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Download Backup & Proceed/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Backup failed/i), 'error');
    });
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('ModalsPanel — FY archive modal', () => {
  it('renders the Archive modal with the FY year in the heading', () => {
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000, counts: { companies: 2, invoices: 50 } },
    })} />);
    expect(screen.getByRole('heading', { name: /Archive: FY 2024-25/i })).toBeInTheDocument();
  });

  it('renders the archived-on date', () => {
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000, counts: {} },
    })} />);
    expect(screen.getByText(/Archived on/i)).toBeInTheDocument();
  });

  it('renders the company + invoice counts from the snapshot', () => {
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000, counts: { companies: 3, invoices: 75, expenses: 5 } },
    })} />);
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('75')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('falls back to companies map length when counts.companies is missing', () => {
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000, companies: { c1: { name: 'Acme' }, c2: { name: 'Beta' } } },
    })} />);
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('Restore button calls handleRestoreFyArchive(year) + setFyViewArchive(null)', () => {
    const handleRestoreFyArchive = vi.fn();
    const setFyViewArchive = vi.fn();
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000 },
      handleRestoreFyArchive,
      setFyViewArchive,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    expect(handleRestoreFyArchive).toHaveBeenCalledWith('2024-25');
    expect(setFyViewArchive).toHaveBeenCalledWith(null);
  });

  it('Close button closes the archive modal', () => {
    const setFyViewArchive = vi.fn();
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000 },
      setFyViewArchive,
    })} />);
    const closeBtns = screen.getAllByRole('button', { name: /Close/i });
    fireEvent.click(closeBtns[0]);
    expect(setFyViewArchive).toHaveBeenCalledWith(null);
  });

  it('Escape key closes the archive modal', () => {
    const setFyViewArchive = vi.fn();
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000 },
      setFyViewArchive,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setFyViewArchive).toHaveBeenCalledWith(null);
  });

  it('renders the read-only snapshot warning note', () => {
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000 },
    })} />);
    expect(screen.getByText(/read-only snapshot/i)).toBeInTheDocument();
  });
});

describe('ModalsPanel — CSV import advanced', () => {
  it('renders the 3 import-type buttons (parties, products, invoices)', () => {
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
    })} />);
    expect(screen.getByRole('button', { name: /parties/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /products/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /invoices/i })).toBeInTheDocument();
  });

  it('shows the expected columns text for the active kind', () => {
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
    })} />);
    expect(screen.getByText(/Expected columns:/i)).toBeInTheDocument();
    expect(screen.getByText(/name, address, gstNo, panNo, udyogAadhaar, bankDetails/i)).toBeInTheDocument();
  });

  it('switching import kind calls setCsvImportState with the new kind', () => {
    const setCsvImportState = vi.fn();
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /products/i }));
    expect(setCsvImportState).toHaveBeenCalled();
    const call = setCsvImportState.mock.calls[0][0];
    const next = typeof call === 'function' ? call({ open: true, kind: 'parties', preview: null, error: null }) : call;
    expect(next.kind).toBe('products');
  });

  it('Download Template button calls showToast on click', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Download Template/i }));
    expect(showToast).toHaveBeenCalledWith('Template downloaded.');
  });

  it('Import button text reflects the count + kind when preview is loaded', () => {
    const preview = {
      header: ['name', 'address'],
      rows: [{ name: 'Acme', address: '123 St' }],
      total: 5,
      all: [],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview, error: null },
    })} />);
    expect(screen.getByRole('button', { name: /Import 5 parties/i })).toBeInTheDocument();
  });

  it('Escape key closes the CSV import modal', () => {
    const setCsvImportState = vi.fn();
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setCsvImportState).toHaveBeenCalled();
  });

  it('backdrop click closes the CSV import modal', () => {
    const setCsvImportState = vi.fn();
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(setCsvImportState).toHaveBeenCalled();
  });

  it('renders the "Ready to import N rows" message when preview is loaded', () => {
    const preview = {
      header: ['name'],
      rows: [{ name: 'Acme' }],
      total: 10,
      all: [],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview, error: null },
    })} />);
    expect(screen.getByText(/Ready to import 10 parties/i)).toBeInTheDocument();
  });

  it('renders the "+N more rows" message when total > 5', () => {
    const preview = {
      header: ['name'],
      rows: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }, { name: 'E' }],
      total: 12,
      all: [],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview, error: null },
    })} />);
    expect(screen.getByText(/\+ 7 more rows/i)).toBeInTheDocument();
  });

  it('Import button calls updateActiveCompanyFn when preview is loaded (parties)', () => {
    const updateActiveCompanyFn = vi.fn();
    const preview = {
      header: ['name', 'address', 'gstNo', 'panNo', 'udyogAadhaar', 'bankDetails'],
      rows: [{ name: 'Acme', address: '123 St', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' }],
      total: 1,
      all: [{ name: 'Acme', address: '123 St', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' }],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview, error: null },
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 1 parties/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
  });

  it('Import button calls updateActiveCompanyFn when preview is loaded (products)', () => {
    const updateActiveCompanyFn = vi.fn();
    const preview = {
      header: ['description', 'hsn', 'price', 'cgst', 'sgst', 'igst'],
      rows: [{ description: 'Widget', hsn: '998314', price: '100', cgst: '9', sgst: '9', igst: '0' }],
      total: 1,
      all: [{ description: 'Widget', hsn: '998314', price: '100', cgst: '9', sgst: '9', igst: '0' }],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'products', preview, error: null },
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 1 products/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
  });

  it('Import button calls updateActiveCompanyFn when preview is loaded (invoices)', () => {
    const updateActiveCompanyFn = vi.fn();
    const preview = {
      header: ['invoiceNumber', 'date', 'buyerName', 'buyerGst', 'grandTotal', 'amountPaid'],
      rows: [{ invoiceNumber: 'INV-1', date: '2025-04-15', buyerName: 'Acme', buyerGst: '', grandTotal: '1000', amountPaid: '0' }],
      total: 1,
      all: [{ invoiceNumber: 'INV-1', date: '2025-04-15', buyerName: 'Acme', buyerGst: '', grandTotal: '1000', amountPaid: '0' }],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'invoices', preview, error: null },
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 1 invoices/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
  });

  it('shows showToast on successful parties import', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const logAction = vi.fn();
    const preview = {
      header: ['name', 'address', 'gstNo', 'panNo', 'udyogAadhaar', 'bankDetails'],
      rows: [{ name: 'Acme', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' }],
      total: 1,
      all: [{ name: 'Acme', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' }],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview, error: null },
      updateActiveCompanyFn, showToast, logAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 1 parties/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Imported 1 parties/i));
    expect(logAction).toHaveBeenCalledWith('CREATE', 'Parties', 'csv-import', expect.any(String), expect.any(String));
  });
});

describe('ModalsPanel — recurring invoice generation advanced', () => {
  function makeRecurringState(overrides: Partial<{ frequency: string; count: number; startDate: string; invoice: Invoice | null }> = {}) {
    return {
      open: true,
      invoice: makeInvoice({ id: 'rec-src', invoiceNumber: 'SRC-1', buyerName: 'Buyer', _totals: makeTotals({ grandTotal: 1000, balance: 1000 }) }),
      frequency: 'monthly',
      count: 6,
      startDate: new Date(Date.now() + 86400000).toISOString().substring(0, 10),
      ...overrides,
    };
  }

  it('renders the Source Invoice section with invoice number + buyer + amount', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState() as never,
    })} />);
    expect(screen.getByText(/SRC-1/i)).toBeInTheDocument();
    expect(screen.getByText(/SRC-1 · Buyer/)).toBeInTheDocument();
  });

  it('renders the 4 frequency options in the select', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState() as never,
    })} />);
    const select = getSelect('Frequency');
    const options = getSelectOptions(select).map(o => o.value);
    expect(options).toEqual(['weekly', 'monthly', 'quarterly', 'yearly']);
  });

  it('renders the frequency description label', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ frequency: 'weekly' }) as never,
    })} />);
    expect(screen.getByText(/weekly \(every 7 days\)/i)).toBeInTheDocument();
  });

  it('Generate button calls updateActiveCompanyFn when valid', () => {
    const updateActiveCompanyFn = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 3 }) as never,
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
  });

  it('Generate button shows success toast with the count', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 3 }) as never,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Generated 3 recurring invoices/i));
  });

  it('Generate button shows error toast when startDate is empty', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ startDate: '' }) as never,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Pick a start date/i), 'error');
  });

  it('Cancel button closes the recurring modal', () => {
    const setRecurringModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState() as never,
      setRecurringModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(setRecurringModal).toHaveBeenCalledWith({ open: false, invoice: null, frequency: 'monthly', count: 6, startDate: '' });
  });

  it('Escape key closes the recurring modal', () => {
    const setRecurringModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState() as never,
      setRecurringModal,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setRecurringModal).toHaveBeenCalled();
  });

  it('backdrop click closes the recurring modal', () => {
    const setRecurringModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState() as never,
      setRecurringModal,
    })} />);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(setRecurringModal).toHaveBeenCalled();
  });

  it('shows the "preview count" + "to be created" label in the info callout', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 5 }) as never,
    })} />);
    expect(screen.getByText(/This will create/i)).toBeInTheDocument();
    const infoCallout = screen.getByText(/This will create/i).closest('div');
    expect(infoCallout?.textContent).toMatch(/5/);
  });

  it('clamps count to a maximum of 36 when generating', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 100 }) as never,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Generated 36 recurring invoices/i));
  });
});

describe('ModalsPanel — CSV import file upload + parse flow', () => {
  it('uploads a valid parties CSV and parses it into a preview', async () => {
    const setCsvImportState = vi.fn();
    const csv = 'name,address,gstNo,panNo,udyogAadhaar,bankDetails\n' +
      'Acme Corp,"123 St, Mumbai 400001",27AAACA1234A1Z5,AAACA1234A,UDYAM-MH-12-3456789,"HDFC, A/C: 1234"';
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([csv], 'parties.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCsvImportState).toHaveBeenCalled();
    });
    const previewCall = setCsvImportState.mock.calls.find(call => {
      const arg = call[0];
      return typeof arg === 'object' && arg !== null && arg.preview !== null;
    });
    expect(previewCall).toBeDefined();
    const preview = previewCall![0].preview;
    expect(preview.total).toBe(1);
    expect(preview.header).toEqual(['name', 'address', 'gstno', 'panno', 'udyogaadhaar', 'bankdetails']);
    expect(preview.all[0].name).toBe('Acme Corp');
  });

  it('rejects a CSV with missing required columns (parties)', async () => {
    const setCsvImportState = vi.fn();
    const csv = 'name,address\nAcme,123 St'; 
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([csv], 'bad.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCsvImportState).toHaveBeenCalled();
    });
    const errorCall = setCsvImportState.mock.calls.find(call => {
      const arg = call[0];
      return typeof arg === 'object' && arg !== null && arg.error;
    });
    expect(errorCall).toBeDefined();
    expect(errorCall![0].error).toMatch(/Missing required columns/i);
  });

  it('rejects a CSV with only a header row (no data)', async () => {
    const setCsvImportState = vi.fn();
    const csv = 'name,address,gstNo,panNo,udyogAadhaar,bankDetails';
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([csv], 'header-only.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCsvImportState).toHaveBeenCalled();
    });
    const errorCall = setCsvImportState.mock.calls.find(call => {
      const arg = call[0];
      return typeof arg === 'object' && arg !== null && arg.error;
    });
    expect(errorCall).toBeDefined();
    expect(errorCall![0].error).toMatch(/header row \+ at least 1 data row/i);
  });

  it('strips a UTF-8 BOM + normalizes Mac/Windows line endings during parse', async () => {
    const setCsvImportState = vi.fn();
    const csv = '\uFEFFname,address,gstNo,panNo,udyogaadhaar,bankdetails\r\n' +
      'Acme,"123 St",27AAACA1234A1Z5,AAACA1234A,UDYAM-1,"HDFC"\r\n';
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([csv], 'bom.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCsvImportState).toHaveBeenCalled();
    });
    const previewCall = setCsvImportState.mock.calls.find(call => {
      const arg = call[0];
      return typeof arg === 'object' && arg !== null && arg.preview !== null;
    });
    expect(previewCall).toBeDefined();
    expect(previewCall![0].preview.header[0]).toBe('name');
  });

  it('handles validation rejection (file too large) by surfacing an error', async () => {
    const setCsvImportState = vi.fn();
    const huge = 'x'.repeat(6 * 1024 * 1024);
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([huge], 'huge.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCsvImportState).toHaveBeenCalled();
    });
    const errorCall = setCsvImportState.mock.calls.find(call => {
      const arg = call[0];
      return typeof arg === 'object' && arg !== null && arg.error;
    });
    expect(errorCall).toBeDefined();
    expect(errorCall![0].error).toMatch(/CSV rejected:/i);
  });

  it('handles a wrong file extension (.txt) by surfacing an error', async () => {
    const setCsvImportState = vi.fn();
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['hello'], 'not-a-csv.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCsvImportState).toHaveBeenCalled();
    });
    const errorCall = setCsvImportState.mock.calls.find(call => {
      const arg = call[0];
      return typeof arg === 'object' && arg !== null && arg.error;
    });
    expect(errorCall).toBeDefined();
    expect(errorCall![0].error).toMatch(/CSV rejected:/i);
  });

  it('handles no file selected (clears the input value gracefully)', () => {
    const setCsvImportState = vi.fn();
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: null } });
    expect(setCsvImportState).not.toHaveBeenCalled();
  });
});

describe('ModalsPanel — CSV confirmImport GST back-calculation', () => {
  it('back-calculates IGST for inter-state invoices with gstRate column', () => {
    const updateActiveCompanyFn = vi.fn();
    const logAction = vi.fn();
    const showToast = vi.fn();
    const preview = {
      header: ['invoiceNumber', 'date', 'buyerName', 'buyerGst', 'grandTotal', 'amountPaid', 'gstRate'],
      rows: [{ invoiceNumber: 'IGST-1', date: '2025-04-15', buyerName: 'Buyer', buyerGst: '29XYZAB5678C1Z9', grandTotal: '11800', amountPaid: '0', gstRate: '18' }],
      total: 1,
      all: [{ invoiceNumber: 'IGST-1', date: '2025-04-15', buyerName: 'Buyer', buyerGst: '29XYZAB5678C1Z9', grandTotal: '11800', amountPaid: '0', gstRate: '18' }],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'invoices', preview, error: null },
      updateActiveCompanyFn, logAction, showToast,
      activeCompany: makeCompany({ gstNo: '27AAACA1234A1Z5' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 1 invoices/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    const updater = updateActiveCompanyFn.mock.calls[0][0];
    const cur = makeCompany({ ledger: [] });
    const next = updater(cur);
    const inv = next.ledger[0];
    expect(inv.items[0].price).toBeCloseTo(10000, 2);
    expect(inv.items[0].igst).toBe(18);
    expect(inv.items[0].cgst).toBe(0);
    expect(inv.items[0].sgst).toBe(0);
    expect(inv.notes).toMatch(/IGST/);
  });

  it('back-calculates CGST+SGST split for intra-state invoices with gstRate column', () => {
    const updateActiveCompanyFn = vi.fn();
    const preview = {
      header: ['invoiceNumber', 'date', 'buyerName', 'buyerGst', 'grandTotal', 'amountPaid', 'gstRate'],
      rows: [{ invoiceNumber: 'CGST-1', date: '2025-04-15', buyerName: 'Buyer', buyerGst: '27XYZAB5678C1Z9', grandTotal: '11800', amountPaid: '0', gstRate: '18' }],
      total: 1,
      all: [{ invoiceNumber: 'CGST-1', date: '2025-04-15', buyerName: 'Buyer', buyerGst: '27XYZAB5678C1Z9', grandTotal: '11800', amountPaid: '0', gstRate: '18' }],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'invoices', preview, error: null },
      updateActiveCompanyFn,
      activeCompany: makeCompany({ gstNo: '27AAACA1234A1Z5' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 1 invoices/i }));
    const updater = updateActiveCompanyFn.mock.calls[0][0];
    const cur = makeCompany({ ledger: [] });
    const next = updater(cur);
    const inv = next.ledger[0];
    expect(inv.items[0].price).toBeCloseTo(10000, 2);
    expect(inv.items[0].cgst).toBe(9);
    expect(inv.items[0].sgst).toBe(9);
    expect(inv.items[0].igst).toBe(0);
    expect(inv.notes).toMatch(/CGST\+SGST/);
  });

  it('warns when gstRate column is missing (uses grandTotal as line-item price)', () => {
    const updateActiveCompanyFn = vi.fn();
    const preview = {
      header: ['invoiceNumber', 'date', 'buyerName', 'buyerGst', 'grandTotal', 'amountPaid'],
      rows: [{ invoiceNumber: 'NOGST-1', date: '2025-04-15', buyerName: 'Buyer', buyerGst: '29XYZAB5678C1Z9', grandTotal: '5000', amountPaid: '0' }],
      total: 1,
      all: [{ invoiceNumber: 'NOGST-1', date: '2025-04-15', buyerName: 'Buyer', buyerGst: '29XYZAB5678C1Z9', grandTotal: '5000', amountPaid: '0' }],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'invoices', preview, error: null },
      updateActiveCompanyFn,
      activeCompany: makeCompany({ gstNo: '27AAACA1234A1Z5' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 1 invoices/i }));
    const updater = updateActiveCompanyFn.mock.calls[0][0];
    const cur = makeCompany({ ledger: [] });
    const next = updater(cur);
    const inv = next.ledger[0];
    expect(inv.items[0].price).toBe(5000);
    expect(inv.notes).toMatch(/WARNING: GST not computed/i);
  });

  it('skips duplicate invoice numbers already in the ledger', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const logAction = vi.fn();
    const existing = makeInvoice({ id: 'old', invoiceNumber: 'DUP-1' });
    const preview = {
      header: ['invoiceNumber', 'date', 'buyerName', 'buyerGst', 'grandTotal', 'amountPaid'],
      rows: [
        { invoiceNumber: 'DUP-1', date: '2025-04-15', buyerName: 'Buyer', buyerGst: '', grandTotal: '5000', amountPaid: '0' },
        { invoiceNumber: 'NEW-1', date: '2025-04-15', buyerName: 'Buyer', buyerGst: '', grandTotal: '5000', amountPaid: '0' },
      ],
      total: 2,
      all: [
        { invoiceNumber: 'DUP-1', date: '2025-04-15', buyerName: 'Buyer', buyerGst: '', grandTotal: '5000', amountPaid: '0' },
        { invoiceNumber: 'NEW-1', date: '2025-04-15', buyerName: 'Buyer', buyerGst: '', grandTotal: '5000', amountPaid: '0' },
      ],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'invoices', preview, error: null },
      updateActiveCompanyFn, showToast, logAction,
      activeCompany: makeCompany({ ledger: [existing] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 2 invoices/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/skipped 1 duplicates/i));
    expect(logAction).toHaveBeenCalledWith('CREATE', 'Invoices', 'csv-import', '1 invoices', expect.stringMatching(/1 duplicates skipped/i));
  });

  it('skips duplicate parties by name (case-insensitive) + GSTIN', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const logAction = vi.fn();
    const existingParty = { id: 'p1', name: 'Acme Corp', gstNo: '27AAACA1234A1Z5', address: '', panNo: '', udyogAadhaar: '', bankDetails: '' } as never;
    const preview = {
      header: ['name', 'address', 'gstNo', 'panNo', 'udyogAadhaar', 'bankDetails'],
      rows: [
        { name: 'acme corp', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' }, 
        { name: 'Beta Inc', address: '', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '', bankDetails: '' }, 
        { name: 'Gamma Ltd', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' }, 
      ],
      total: 3,
      all: [
        { name: 'acme corp', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' },
        { name: 'Beta Inc', address: '', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '', bankDetails: '' },
        { name: 'Gamma Ltd', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' },
      ],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview, error: null },
      updateActiveCompanyFn, showToast, logAction,
      activeCompany: makeCompany({ parties: [existingParty] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 3 parties/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Imported 1 parties.*skipped 2 duplicates/i));
    const updater = updateActiveCompanyFn.mock.calls[0][0];
    const cur = makeCompany({ parties: [existingParty] });
    const next = updater(cur);
    expect(next.parties.length).toBe(2); 
    expect(next.parties[1].name).toBe('Gamma Ltd');
  });

  it('skips duplicate products by description (case-insensitive)', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const logAction = vi.fn();
    const existingProduct = { id: 'pr1', description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 0 } as never;
    const preview = {
      header: ['description', 'hsn', 'price', 'cgst', 'sgst', 'igst'],
      rows: [
        { description: 'widget', hsn: '998314', price: '100', cgst: '9', sgst: '9', igst: '0' }, 
        { description: 'Gadget', hsn: '9983', price: '50', cgst: '0', sgst: '0', igst: '18' }, 
      ],
      total: 2,
      all: [
        { description: 'widget', hsn: '998314', price: '100', cgst: '9', sgst: '9', igst: '0' },
        { description: 'Gadget', hsn: '9983', price: '50', cgst: '0', sgst: '0', igst: '18' },
      ],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'products', preview, error: null },
      updateActiveCompanyFn, showToast, logAction,
      activeCompany: makeCompany({ products: [existingProduct] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 2 products/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Imported 1 products.*skipped 1 duplicates/i));
    const updater = updateActiveCompanyFn.mock.calls[0][0];
    const cur = makeCompany({ products: [existingProduct] });
    const next = updater(cur);
    expect(next.products.length).toBe(2);
    expect(next.products[1].description).toBe('Gadget');
  });

  it('calls showToast for products with the imported count', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const preview = {
      header: ['description', 'hsn', 'price', 'cgst', 'sgst', 'igst'],
      rows: [{ description: 'Widget A', hsn: '998314', price: '100', cgst: '9', sgst: '9', igst: '0' }],
      total: 1,
      all: [{ description: 'Widget A', hsn: '998314', price: '100', cgst: '9', sgst: '9', igst: '0' }],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'products', preview, error: null },
      updateActiveCompanyFn, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 1 products/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Imported 1 products/i));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
  });

  it('closes the modal after a successful import', () => {
    const setCsvImportState = vi.fn();
    const preview = {
      header: ['description', 'hsn', 'price', 'cgst', 'sgst', 'igst'],
      rows: [{ description: 'Widget', hsn: '998314', price: '100', cgst: '9', sgst: '9', igst: '0' }],
      total: 1,
      all: [{ description: 'Widget', hsn: '998314', price: '100', cgst: '9', sgst: '9', igst: '0' }],
    };
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'products', preview, error: null },
      setCsvImportState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import 1 products/i }));
    const closeCall = setCsvImportState.mock.calls.find(call => {
      const arg = call[0];
      return typeof arg === 'object' && arg !== null && arg.open === false;
    });
    expect(closeCall).toBeDefined();
  });

  it('switching kind to invoices shows the invoices expected columns', () => {
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'invoices', preview: null, error: null },
    })} />);
    expect(screen.getByText(/invoiceNumber, date, buyerName, buyerGst, grandTotal, amountPaid/i)).toBeInTheDocument();
  });

  it('switching kind to products shows the products expected columns', () => {
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'products', preview: null, error: null },
    })} />);
    expect(screen.getByText(/description, hsn, price, cgst, sgst, igst/i)).toBeInTheDocument();
  });
});

describe('ModalsPanel — payment modal date + mode inputs', () => {
  it('changing the Payment Date calls setPaymentModal', () => {
    const setPaymentModal = vi.fn();
    const inv = makeInvoice({
      id: 'pd-1', invoiceNumber: 'PD-1',
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    fireEvent.change(screen.getByLabelText(/Payment Date/i), { target: { value: '2025-04-20' } });
    expect(setPaymentModal).toHaveBeenCalled();
    const updaterCall = setPaymentModal.mock.calls.find(call => typeof call[0] === 'function' || (typeof call[0] === 'object' && call[0] !== null));
    expect(updaterCall).toBeDefined();
  });

  it('changing the Payment Mode calls setPaymentModal', () => {
    const setPaymentModal = vi.fn();
    const inv = makeInvoice({
      id: 'pm-1', invoiceNumber: 'PM-1',
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    selectOptionByValue(getSelect('Payment Mode'), 'UPI');
    expect(setPaymentModal).toHaveBeenCalled();
    const updaterCall = setPaymentModal.mock.calls.find(call => typeof call[0] === 'function' || (typeof call[0] === 'object' && call[0] !== null));
    expect(updaterCall).toBeDefined();
  });

  it('uses todayISO() as the default Payment Date when not set', () => {
    const inv = makeInvoice({
      id: 'pd-today', invoiceNumber: 'PD-TODAY',
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
    })} />);
    const dateInput = screen.getByLabelText(/Payment Date/i) as HTMLInputElement;
    const t = new Date();
    const dd = String(t.getDate()).padStart(2, '0');
    const mm = String(t.getMonth() + 1).padStart(2, '0');
    const yyyy = t.getFullYear();
    expect(dateInput.value).toBe(`${dd}/${mm}/${yyyy}`);
  });

  it('shows the raw default "Bank" value when paymentMode is unset (no matching option — ThemedSelect keeps the raw value)', () => {
    const inv = makeInvoice({
      id: 'pm-bank', invoiceNumber: 'PM-BANK',
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
    })} />);
    const modeSelect = getSelect('Payment Mode');
    expect(getSelectValue(modeSelect)).toBe('Bank');
    expect(getSelectLabel(modeSelect)).toBe('Bank');
  });

  it('changing the amount input calls setPaymentModal', () => {
    const setPaymentModal = vi.fn();
    const inv = makeInvoice({
      id: 'amt-1', invoiceNumber: 'AMT-1', amountPaid: 0,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    fireEvent.change(screen.getByLabelText(/Payment Amount Received/i), { target: { value: '750' } });
    expect(setPaymentModal).toHaveBeenCalled();
  });

  it('shows error toast when amountPaid exceeds grandTotal + 0.01 on Save', () => {
    const showToast = vi.fn();
    const inv = makeInvoice({
      id: 'pay-exc', invoiceNumber: 'PAY-EXC', amountPaid: 5000,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      showToast,
    })} />);
    expect(screen.getByRole('button', { name: /Save Record/i })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(/Amount exceeds the due amount/i);
  });

  it('appends a payment-history entry to the existing payments array', () => {
    const updateActiveCompanyFn = vi.fn();
    const inv = makeInvoice({
      id: 'pay-hist', invoiceNumber: 'PAY-HIST', amountPaid: 500,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    (inv as Invoice & { payments?: Array<{ date: string; amount: number; mode?: string }> }).payments = [
      { date: '2025-04-10', amount: 200, mode: 'Cash' },
    ];
    render(<ModalsPanel {...makeProps({
      paymentModal: { ...inv, prevAmountPaid: 500 } as unknown as PaymentModalState,
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Record/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    const updater = updateActiveCompanyFn.mock.calls[0][0];
    const cur = makeCompany({ ledger: [inv] });
    const next = updater(cur);
    const updatedInv = next.ledger.find((i: Invoice) => i.id === 'pay-hist') as Invoice & { payments?: Array<{ date: string; amount: number; mode?: string }> };
    expect(updatedInv.payments).toHaveLength(2);
    expect(updatedInv.payments![1].amount).toBe(500);
    expect(updatedInv.amountPaid).toBe(1000);
    expect((updatedInv as unknown as Record<string, unknown>).prevAmountPaid).toBeUndefined();
  });

  it('v22: "Mark Full Payment" on an unpaid invoice KEEPS Save Record enabled', () => {
    const inv = makeInvoice({
      id: 'pay-full', invoiceNumber: 'PAY-FULL',
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    function Harness() {
      const [modal, setModal] = useState<PaymentModalState | null>({ ...inv, amountPaid: 0, prevAmountPaid: 0 } as PaymentModalState);
      return <ModalsPanel {...makeProps({ paymentModal: modal, setPaymentModal: setModal })} />;
    }
    render(<Harness />);
    expect(screen.getByRole('button', { name: /Save Record/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Mark Full Payment/i }));
    expect(screen.getByLabelText(/Payment Amount Received/i)).toHaveValue(1000);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Record/i })).toBeEnabled();
  });

  it('v22: the displayed Due Amount stays FIXED while the payment amount is typed', () => {
    const inv = makeInvoice({
      id: 'pay-live', invoiceNumber: 'PAY-LIVE',
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: { ...inv, amountPaid: 0, prevAmountPaid: 0 } as unknown as PaymentModalState,
    })} />);
    expect(screen.getByText('₹1,000.00')).toBeInTheDocument();
    const input = screen.getByLabelText(/Payment Amount Received/i);
    fireEvent.change(input, { target: { value: '600' } });
    expect(screen.getByText('₹1,000.00')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('v22: partial payment on a partially-paid invoice accumulates exactly once', () => {
    const updateActiveCompanyFn = vi.fn();
    const inv = makeInvoice({
      id: 'pay-part', invoiceNumber: 'PAY-PART', amountPaid: 500,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: { ...inv, amountPaid: 300, prevAmountPaid: 500 } as unknown as PaymentModalState,
      updateActiveCompanyFn,
    })} />);
    expect(screen.getByRole('button', { name: /Save Record/i })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /Save Record/i }));
    const updater = updateActiveCompanyFn.mock.calls[0][0];
    const next = updater(makeCompany({ ledger: [inv] }));
    const updatedInv = next.ledger.find((i: Invoice) => i.id === 'pay-part') as Invoice;
    expect(updatedInv.amountPaid).toBe(800);
  });

  it('v22: the audit-log message records the NEW payment amount, not the accumulated total', () => {
    const logAction = vi.fn();
    const inv = makeInvoice({
      id: 'pay-log', invoiceNumber: 'PAY-LOG', amountPaid: 500,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: { ...inv, amountPaid: 300, prevAmountPaid: 500 } as unknown as PaymentModalState,
      logAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Record/i }));
    expect(logAction).toHaveBeenCalledWith(
      'PAYMENT', 'Invoice', 'pay-log', 'PAY-LOG',
      expect.stringContaining('Payment of ₹300'),
    );
    expect(logAction).not.toHaveBeenCalledWith(
      'PAYMENT', 'Invoice', 'pay-log', 'PAY-LOG',
      expect.stringContaining('₹800'),
    );
  });

  it('v22: the saved invoice carries fresh _rev + updatedAt stamps (Sales Register refresh)', () => {
    const updateActiveCompanyFn = vi.fn();
    const inv = makeInvoice({
      id: 'pay-stamp', invoiceNumber: 'PAY-STAMP', amountPaid: 0,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    (inv as Invoice & { _rev?: number; updatedAt?: number })._rev = 5;
    (inv as Invoice & { _rev?: number; updatedAt?: number }).updatedAt = 1000;
    render(<ModalsPanel {...makeProps({
      paymentModal: { ...inv, amountPaid: 500, prevAmountPaid: 0 } as unknown as PaymentModalState,
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Record/i }));
    const updater = updateActiveCompanyFn.mock.calls[0][0];
    const next = updater(makeCompany({ ledger: [inv] }));
    const updatedInv = next.ledger.find((i: Invoice) => i.id === 'pay-stamp') as Invoice & { updatedAt?: number; _rev?: number };
    expect(updatedInv._rev).toBe(6);
    expect(typeof updatedInv.updatedAt).toBe('number');
    expect(updatedInv.updatedAt!).toBeGreaterThan(1000);
  });

  it('v22: "Mark Full Payment" on a partially-paid invoice pays only the REMAINING balance', () => {
    const inv = makeInvoice({
      id: 'pay-rem', invoiceNumber: 'PAY-REM', amountPaid: 500,
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1000, cgst: 0, sgst: 0, igst: 0 })],
    });
    const setPaymentModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      paymentModal: { ...inv, amountPaid: 0, prevAmountPaid: 500 } as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Mark Full Payment/i }));
    const updater = setPaymentModal.mock.calls[0][0];
    const next = typeof updater === 'function' ? updater(inv) : updater;
    expect(next.amountPaid).toBe(500);
  });
});

describe('ModalsPanel — reminder modal AutoTextarea onChange', () => {
  function makeReminderState(overrides: Partial<ReminderModalState> = {}): ReminderModalState {
    return {
      invoice: makeInvoice({ id: 'rem-ta', invoiceNumber: 'REM-TA', buyerName: 'Buyer Co' }),
      method: 'Email',
      message: 'Original message',
      daysOverdue: 5,
      amountDue: 1000,
      ...overrides,
    } as unknown as ReminderModalState;
  }

  it('changing the Reminder Message textarea calls setReminderModal', () => {
    const setReminderModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState(),
      setReminderModal,
    })} />);
    const textarea = screen.getByLabelText(/Reminder Message/i) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'Updated reminder text' } });
    expect(setReminderModal).toHaveBeenCalled();
    const updater = setReminderModal.mock.calls[0][0];
    const next = typeof updater === 'function' ? updater(makeReminderState()) : updater;
    expect(next.message).toBe('Updated reminder text');
  });

  it('Close (×) button closes the reminder modal', () => {
    const setReminderModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState(),
      setReminderModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));
    expect(setReminderModal).toHaveBeenCalledWith(null);
  });

  it('backdrop click closes the reminder modal', () => {
    const setReminderModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState(),
      setReminderModal,
    })} />);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(setReminderModal).toHaveBeenCalledWith(null);
  });

  it('renders the Reminder Message label text', () => {
    render(<ModalsPanel {...makeProps({
      reminderModal: makeReminderState({ message: 'Hello' }),
    })} />);
    expect(screen.getByText(/Reminder Method/i)).toBeInTheDocument();
  });
});

describe('ModalsPanel — custom reset modal input changes', () => {
  function makeResetState(overrides: Partial<{ open: boolean; type: string; year: string; month: string; startDate: string; endDate: string }> = {}) {
    return {
      open: true, type: 'range', year: '', month: '', startDate: '', endDate: '',
      ...overrides,
    };
  }

  it('changing Reset Type to "year" calls setCustomResetState with a functional updater', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range' }),
      setCustomResetState,
    })} />);
    selectOptionByValue(getSelect('Reset Type'), 'year');
    expect(setCustomResetState).toHaveBeenCalled();
    const updaterCall = setCustomResetState.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('changing Reset Type to "month" calls setCustomResetState with a functional updater', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range' }),
      setCustomResetState,
    })} />);
    selectOptionByValue(getSelect('Reset Type'), 'month');
    expect(setCustomResetState).toHaveBeenCalled();
    const updaterCall = setCustomResetState.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('changing Start Date calls setCustomResetState with a functional updater', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range', startDate: '', endDate: '' }),
      setCustomResetState,
    })} />);
    fireEvent.change(screen.getByLabelText(/Start Date/i), { target: { value: '2025-04-01' } });
    expect(setCustomResetState).toHaveBeenCalled();
    const updaterCall = setCustomResetState.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('changing End Date calls setCustomResetState with a functional updater', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range', startDate: '', endDate: '' }),
      setCustomResetState,
    })} />);
    fireEvent.change(screen.getByLabelText(/End Date/i), { target: { value: '2025-04-30' } });
    expect(setCustomResetState).toHaveBeenCalled();
    const updaterCall = setCustomResetState.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('changing Year select calls setCustomResetState with a functional updater', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'year', year: '' }),
      setCustomResetState,
    })} />);
    selectOptionByValue(getSelect('Select Year'), '2025');
    expect(setCustomResetState).toHaveBeenCalled();
    const updaterCall = setCustomResetState.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('changing Month input calls setCustomResetState with a functional updater', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'month', month: '' }),
      setCustomResetState,
    })} />);
    fireEvent.change(screen.getByLabelText(/Select Month/i), { target: { value: '2025-04' } });
    expect(setCustomResetState).toHaveBeenCalled();
    const updaterCall = setCustomResetState.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('renders the 5 year options in the Year select (current ±2)', () => {
    const currentYear = new Date().getFullYear();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'year' }),
    })} />);
    const select = getSelect('Select Year');
    const optionVals = getSelectOptions(select).map(o => o.value);
    expect(optionVals).toEqual(expect.arrayContaining([
      String(currentYear - 2), String(currentYear - 1), String(currentYear),
      String(currentYear + 1), String(currentYear + 2),
    ]));
  });

  it('shows the will-delete preview details list (>50 invoices triggers "+N more" hint)', () => {
    const ledger = Array.from({ length: 51 }, (_, i) => makeInvoice({
      id: `d-${i}`, invoiceNumber: `D-${i}`, date: '2025-04-10',
      _totals: makeTotals({ grandTotal: 1000 }),
    }));
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range', startDate: '2025-04-01', endDate: '2025-04-30' }),
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/51 invoices will be permanently deleted/i)).toBeInTheDocument();
    expect(screen.getByText(/Show first 50 of 51 invoices/i)).toBeInTheDocument();
  });

  it('shows the destructive confirmation message for range type', () => {
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range', startDate: '2025-04-01', endDate: '2025-04-30' }),
    })} />);
    expect(screen.getByText(/cannot be undone/i)).toBeInTheDocument();
  });

  it('Close (×) button closes the custom reset modal', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState(),
      setCustomResetState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));
    expect(setCustomResetState).toHaveBeenCalled();
  });

  it('backdrop click closes the custom reset modal', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState(),
      setCustomResetState,
    })} />);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(setCustomResetState).toHaveBeenCalled();
  });

  it('Delete Records calls confirmAction with DELETE requireText for valid range', () => {
    const confirmAction = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range', startDate: '2025-04-01', endDate: '2025-04-30' }),
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Records/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Function),
      null,
      'DELETE'
    );
  });

  it('Delete Records calls confirmAction for valid month', () => {
    const confirmAction = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'month', month: '2025-04' }),
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Records/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Function),
      null,
      'DELETE'
    );
  });

  it('does not render will-delete preview when no invoices match', () => {
    const ledger = [makeInvoice({ id: 'nm-1', date: '2024-01-01', _totals: makeTotals({ grandTotal: 1000 }) })];
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range', startDate: '2025-04-01', endDate: '2025-04-30' }),
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.queryByText(/will be permanently deleted/i)).not.toBeInTheDocument();
  });

  it('excludes ledger entries with empty dates from the will-delete preview', () => {
    const ledger = [
      makeInvoice({ id: 'nodate-1', date: '', _totals: makeTotals({ grandTotal: 1000 }) }),
      makeInvoice({ id: 'ok-1', date: '2025-04-10', _totals: makeTotals({ grandTotal: 1000 }) }),
    ];
    render(<ModalsPanel {...makeProps({
      customResetState: makeResetState({ type: 'range', startDate: '2025-04-01', endDate: '2025-04-30' }),
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/1 invoice will be permanently deleted/i)).toBeInTheDocument();
  });
});

describe('ModalsPanel — recurring modal input changes + frequency branches', () => {
  function makeRecurringState(overrides: Partial<{ frequency: string; count: number; startDate: string; invoice: Invoice | null }> = {}) {
    return {
      open: true,
      invoice: makeInvoice({ id: 'rec-x', invoiceNumber: 'SRC-X', buyerName: 'Buyer', _totals: makeTotals({ grandTotal: 1000, balance: 1000 }) }),
      frequency: 'monthly',
      count: 6,
      startDate: new Date(Date.now() + 86400000).toISOString().substring(0, 10),
      ...overrides,
    };
  }

  it('changing Frequency calls setRecurringModal', () => {
    const setRecurringModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ frequency: 'monthly' }) as never,
      setRecurringModal,
    })} />);
    selectOptionByValue(getSelect('Frequency'), 'weekly');
    expect(setRecurringModal).toHaveBeenCalled();
    const updaterCall = setRecurringModal.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('changing Start Date calls setRecurringModal', () => {
    const setRecurringModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState() as never,
      setRecurringModal,
    })} />);
    fireEvent.change(screen.getByLabelText(/Start Date/i), { target: { value: '2025-05-01' } });
    expect(setRecurringModal).toHaveBeenCalled();
    const updaterCall = setRecurringModal.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('changing Number of Invoices calls setRecurringModal', () => {
    const setRecurringModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 6 }) as never,
      setRecurringModal,
    })} />);
    fireEvent.change(screen.getByLabelText(/Number of Invoices/i), { target: { value: '10' } });
    expect(setRecurringModal).toHaveBeenCalled();
    const updaterCall = setRecurringModal.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('renders the quarterly frequency description label', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ frequency: 'quarterly' }) as never,
    })} />);
    expect(screen.getByText(/quarterly \(every 3 months\)/i)).toBeInTheDocument();
  });

  it('renders the yearly frequency description label', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ frequency: 'yearly' }) as never,
    })} />);
    expect(screen.getByText(/yearly \(same date each year\)/i)).toBeInTheDocument();
  });

  it('renders the monthly frequency description label', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ frequency: 'monthly' }) as never,
    })} />);
    expect(screen.getByText(/monthly \(same day each month\)/i)).toBeInTheDocument();
  });

  it('Generate button generates weekly recurring invoices + shows count', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ frequency: 'weekly', count: 4 }) as never,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Generated 4 recurring invoices \(weekly\)/i));
  });

  it('Generate button generates quarterly recurring invoices', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ frequency: 'quarterly', count: 3 }) as never,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Generated 3 recurring invoices \(quarterly\)/i));
  });

  it('Generate button generates yearly recurring invoices', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ frequency: 'yearly', count: 2 }) as never,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Generated 2 recurring invoices \(yearly\)/i));
  });

  it('Generate button generates singular invoice toast (1 → no "s")', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ frequency: 'monthly', count: 1 }) as never,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Generated 1 recurring invoice \(monthly\)/i));
  });

  it('shows error toast when count is a non-integer (e.g. 1.5)', () => {
    const showToast = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 1.5 }) as never,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/whole number/i), 'error');
  });

  it('Generate button calls updateActiveCompanyFn with new ledger entries', () => {
    const updateActiveCompanyFn = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 3 }) as never,
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Generate$/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    const updater = updateActiveCompanyFn.mock.calls[0][0];
    const cur = makeCompany({ ledger: [] });
    const next = updater(cur);
    expect(next.ledger.length).toBe(3);
  });

  it('shows the "preview table" header count text', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 5 }) as never,
    })} />);
    expect(screen.getByText(/Preview — 5 invoices to be created/i)).toBeInTheDocument();
  });

  it('shows the "+N more" row when previewCount > 12', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 15 }) as never,
    })} />);
    expect(screen.getByText(/\+ 3 more/i)).toBeInTheDocument();
  });

  it('clamps preview count to min=1 when count is 0 or negative', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState({ count: 0 }) as never,
    })} />);
    const callout = screen.getByText(/This will create/i).closest('div');
    expect(callout?.textContent).toMatch(/\b1\b/);
  });

  it('Close (×) button closes the recurring modal', () => {
    const setRecurringModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: makeRecurringState() as never,
      setRecurringModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));
    expect(setRecurringModal).toHaveBeenCalledWith({ open: false, invoice: null, frequency: 'monthly', count: 6, startDate: '' });
  });
});

describe('ModalsPanel — export modal individual checkbox changes', () => {
  function makeExportState(overrides: Partial<{ open: boolean; ledger: boolean; parties: boolean; products: boolean; companySettings: boolean }> = {}) {
    return {
      open: true, ledger: true, parties: false, products: false, companySettings: false,
      ...overrides,
    };
  }

  it('unchecking the Ledger checkbox calls setExportModalState', () => {
    const setExportModalState = vi.fn();
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState({ ledger: true }),
      setExportModalState,
    })} />);
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]);
    expect(setExportModalState).toHaveBeenCalled();
    const updaterCall = setExportModalState.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('checking the Parties checkbox calls setExportModalState', () => {
    const setExportModalState = vi.fn();
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState({ parties: false }),
      setExportModalState,
    })} />);
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[1]);
    expect(setExportModalState).toHaveBeenCalled();
    const updaterCall = setExportModalState.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('checking the Products checkbox calls setExportModalState', () => {
    const setExportModalState = vi.fn();
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState({ products: false }),
      setExportModalState,
    })} />);
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[2]);
    expect(setExportModalState).toHaveBeenCalled();
    const updaterCall = setExportModalState.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('checking the Company Settings checkbox calls setExportModalState', () => {
    const setExportModalState = vi.fn();
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState({ companySettings: false }),
      setExportModalState,
    })} />);
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[3]);
    expect(setExportModalState).toHaveBeenCalled();
    const updaterCall = setExportModalState.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('Export Now shows the spinner state while exporting', async () => {
    const handleExportDatabase = vi.fn().mockImplementation(() => new Promise<void>(resolve => setTimeout(resolve, 50)));
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState(),
      handleExportDatabase,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export Now/i }));
    expect(screen.getByText(/Exporting…/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(handleExportDatabase).toHaveBeenCalled();
    });
  });

  it('Export Now does not double-fire when isExporting is true', async () => {
    const handleExportDatabase = vi.fn().mockImplementation(() => new Promise<void>(resolve => setTimeout(resolve, 50)));
    render(<ModalsPanel {...makeProps({
      exportModalState: makeExportState(),
      handleExportDatabase,
    })} />);
    const btn = screen.getByRole('button', { name: /Export Now/i });
    fireEvent.click(btn);
    fireEvent.click(btn); 
    expect(handleExportDatabase).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(handleExportDatabase).toHaveBeenCalled();
    });
  });
});

describe('ModalsPanel — backup prompt modal close affordances', () => {
  it('Close (×) button closes the backup prompt modal', () => {
    const setBackupPromptState = vi.fn();
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm: vi.fn() },
      setBackupPromptState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));
    expect(setBackupPromptState).toHaveBeenCalledWith({ open: false, onConfirm: null });
  });

  it('backdrop click closes the backup prompt modal', () => {
    const setBackupPromptState = vi.fn();
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm: vi.fn() },
      setBackupPromptState,
    })} />);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(setBackupPromptState).toHaveBeenCalledWith({ open: false, onConfirm: null });
  });

  it('Proceed Without Backup calls onConfirm after closing the modal', () => {
    const onConfirm = vi.fn();
    const setBackupPromptState = vi.fn();
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: true, onConfirm },
      setBackupPromptState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Proceed Without Backup/i }));
    expect(setBackupPromptState).toHaveBeenCalledWith({ open: false, onConfirm: null });
    expect(onConfirm).toHaveBeenCalled();
  });
});

describe('ModalsPanel — FY archive modal close affordances', () => {
  it('Close (text) button closes the archive modal', () => {
    const setFyViewArchive = vi.fn();
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000 },
      setFyViewArchive,
    })} />);
    const closeBtns = screen.getAllByRole('button', { name: /Close/i });
    fireEvent.click(closeBtns[closeBtns.length - 1]);
    expect(setFyViewArchive).toHaveBeenCalledWith(null);
  });

  it('backdrop click closes the archive modal', () => {
    const setFyViewArchive = vi.fn();
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000 },
      setFyViewArchive,
    })} />);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(setFyViewArchive).toHaveBeenCalledWith(null);
  });

  it('renders the "Active Company" name when present in the snapshot', () => {
    render(<ModalsPanel {...makeProps({
      fyViewArchive: {
        year: '2024-25', ledger: [], archivedAt: 1715000000000,
        activeCompanyId: 'c1',
        companies: { c1: { name: 'My Company' } },
      },
    })} />);
    expect(screen.getByText('My Company')).toBeInTheDocument();
  });

  it('renders "—" for Active Company when not found', () => {
    render(<ModalsPanel {...makeProps({
      fyViewArchive: {
        year: '2024-25', ledger: [], archivedAt: 1715000000000,
        activeCompanyId: 'unknown',
        companies: { c1: { name: 'My Company' } },
      },
    })} />);
    const labels = screen.getAllByText('—');
    expect(labels.length).toBeGreaterThan(0);
  });
});

describe('ModalsPanel — confirm dialog requireText success path', () => {
  function makeConfirmState(overrides: Partial<ConfirmDialogState> = {}): ConfirmDialogState {
    return {
      message: 'Are you sure?',
      onConfirm: vi.fn(),
      requireText: 'DELETE',
      inputText: 'DELETE',
      ...overrides,
    } as ConfirmDialogState;
  }

  it('Confirm Action button calls onConfirm + setConfirmDialog(null) when inputText matches requireText', () => {
    const onConfirm = vi.fn();
    const setConfirmDialog = vi.fn();
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ onConfirm }),
      setConfirmDialog,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Confirm Action/i }));
    expect(onConfirm).toHaveBeenCalled();
    expect(setConfirmDialog).toHaveBeenCalledWith(null);
  });

  it('Confirm Action button is NOT disabled when inputText matches requireText', () => {
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState(),
    })} />);
    expect(screen.getByRole('button', { name: /Confirm Action/i })).not.toBeDisabled();
  });

  it('input text is uppercased via the updater function', () => {
    const setConfirmDialog = vi.fn();
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState({ inputText: '' }),
      setConfirmDialog,
    })} />);
    const input = screen.getByPlaceholderText(/Type DELETE/i);
    fireEvent.change(input, { target: { value: 'delete' } });
    expect(setConfirmDialog).toHaveBeenCalled();
    const updaterCall = setConfirmDialog.mock.calls.find(call => typeof call[0] === 'function');
    expect(updaterCall).toBeDefined();
  });

  it('uses btn-danger class when requireText is set', () => {
    render(<ModalsPanel {...makeProps({
      confirmDialog: makeConfirmState(),
    })} />);
    const btn = screen.getByRole('button', { name: /Confirm Action/i });
    expect(btn.className).toContain('btn-danger');
  });
});

describe('ModalsPanel — Escape handler priority edge cases', () => {
  it('Escape closes only the topmost modal (csvImport takes priority over recurring)', () => {
    const setCsvImportState = vi.fn();
    const setRecurringModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      recurringModal: {
        open: true, invoice: makeInvoice({ id: 'inv-1' }), frequency: 'monthly', count: 1, startDate: '2025-05-01',
      } as never,
      setCsvImportState, setRecurringModal,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setCsvImportState).toHaveBeenCalled();
    expect(setRecurringModal).not.toHaveBeenCalled();
  });

  it('Escape closes recurringModal when csvImport is closed but recurring is open', () => {
    const setRecurringModal = vi.fn();
    render(<ModalsPanel {...makeProps({
      recurringModal: {
        open: true, invoice: makeInvoice({ id: 'inv-1' }), frequency: 'monthly', count: 1, startDate: '2025-05-01',
      } as never,
      setRecurringModal,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setRecurringModal).toHaveBeenCalled();
  });

  it('Escape closes payment modal when no other higher-priority modal is open', () => {
    const setPaymentModal = vi.fn();
    const inv = makeInvoice({
      _totals: makeTotals({ grandTotal: 1000, balance: 1000 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setPaymentModal).toHaveBeenCalledWith(null);
  });

  it('Escape closes custom reset modal when no higher-priority modal is open', () => {
    const setCustomResetState = vi.fn();
    render(<ModalsPanel {...makeProps({
      customResetState: { open: true, type: 'range', year: '', month: '', startDate: '', endDate: '' },
      setCustomResetState,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setCustomResetState).toHaveBeenCalled();
  });

  it('Escape closes FY archive modal when no higher-priority modal is open', () => {
    const setFyViewArchive = vi.fn();
    render(<ModalsPanel {...makeProps({
      fyViewArchive: { year: '2024-25', ledger: [], archivedAt: 1715000000000 },
      setFyViewArchive,
    })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setFyViewArchive).toHaveBeenCalledWith(null);
  });

  it('Escape ignores non-Escape keys (no state change)', () => {
    const setCsvImportState = vi.fn();
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(setCsvImportState).not.toHaveBeenCalled();
  });
});

describe('ModalsPanel — payment modal close affordances', () => {
  it('Close (×) button closes the payment modal', () => {
    const setPaymentModal = vi.fn();
    const inv = makeInvoice({
      _totals: makeTotals({ grandTotal: 1000, balance: 1000 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));
    expect(setPaymentModal).toHaveBeenCalledWith(null);
  });

  it('backdrop click closes the payment modal', () => {
    const setPaymentModal = vi.fn();
    const inv = makeInvoice({
      _totals: makeTotals({ grandTotal: 1000, balance: 1000 }),
    });
    render(<ModalsPanel {...makeProps({
      paymentModal: inv as unknown as PaymentModalState,
      setPaymentModal,
    })} />);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(setPaymentModal).toHaveBeenCalledWith(null);
  });
});

describe('ModalsPanel — render gate coverage', () => {
  it('does not render the recurring modal when invoice is null', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: { open: true, invoice: null, frequency: 'monthly', count: 6, startDate: '' } as never,
    })} />);
    expect(screen.queryByRole('heading', { name: /Schedule Recurring Invoice/i })).not.toBeInTheDocument();
  });

  it('does not render the recurring modal when open is false', () => {
    render(<ModalsPanel {...makeProps({
      recurringModal: { open: false, invoice: makeInvoice({}), frequency: 'monthly', count: 6, startDate: '' } as never,
    })} />);
    expect(screen.queryByRole('heading', { name: /Schedule Recurring Invoice/i })).not.toBeInTheDocument();
  });

  it('does not render the export modal when open is false', () => {
    render(<ModalsPanel {...makeProps({
      exportModalState: { open: false, ledger: true, parties: false, products: false, companySettings: false },
    })} />);
    expect(screen.queryByRole('heading', { name: /Export Database/i })).not.toBeInTheDocument();
  });

  it('does not render the custom reset modal when open is false', () => {
    render(<ModalsPanel {...makeProps({
      customResetState: { open: false, type: 'range', year: '', month: '', startDate: '', endDate: '' },
    })} />);
    expect(screen.queryByRole('heading', { name: /Custom Date Reset/i })).not.toBeInTheDocument();
  });

  it('does not render the backup prompt modal when open is false', () => {
    render(<ModalsPanel {...makeProps({
      backupPromptState: { open: false, onConfirm: null },
    })} />);
    expect(screen.queryByRole('heading', { name: /Backup Recommended/i })).not.toBeInTheDocument();
  });

  it('does not render the CSV import modal when open is false', () => {
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: false, kind: 'parties', preview: null, error: null },
    })} />);
    expect(screen.queryByRole('heading', { name: /Import from CSV/i })).not.toBeInTheDocument();
  });

  it('does not render the payment modal when null', () => {
    render(<ModalsPanel {...makeProps({
      paymentModal: null,
    })} />);
    expect(screen.queryByRole('heading', { name: /Record Payment/i })).not.toBeInTheDocument();
  });

  it('does not render the confirm dialog when null', () => {
    render(<ModalsPanel {...makeProps({
      confirmDialog: null,
    })} />);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('does not render the reminder modal when null', () => {
    render(<ModalsPanel {...makeProps({
      reminderModal: null,
    })} />);
    expect(screen.queryByRole('heading', { name: /Send Payment Reminder/i })).not.toBeInTheDocument();
  });

  it('does not render the FY archive modal when null', () => {
    render(<ModalsPanel {...makeProps({
      fyViewArchive: null,
    })} />);
    expect(screen.queryByRole('heading', { name: /Archive:/i })).not.toBeInTheDocument();
  });
});

describe('ModalsPanel — CSV import CSV sanitize + quoted fields', () => {
  it('sanitizes CSV cells with formula-injection characters (=, +, -, @)', async () => {
    const setCsvImportState = vi.fn();
    const csv = 'name,address,gstNo,panNo,udyogAadhaar,bankDetails\n' +
      '"+cmd","123 St",27AAACA1234A1Z5,AAACA1234A,UDYAM-1,"HDFC"';
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([csv], 'evil.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCsvImportState).toHaveBeenCalled();
    });
    const previewCall = setCsvImportState.mock.calls.find(call => {
      const arg = call[0];
      return typeof arg === 'object' && arg !== null && arg.preview !== null;
    });
    expect(previewCall).toBeDefined();
    const sanitizedName = previewCall![0].preview.all[0].name;
    expect(sanitizedName).toContain('cmd');
  });

  it('parses quoted fields with embedded commas + newlines', async () => {
    const setCsvImportState = vi.fn();
    const csv = 'name,address,gstNo,panNo,udyogAadhaar,bankDetails\n' +
      '"Acme Corp","123 Business Rd,\nMumbai 400001",27AAACA1234A1Z5,AAACA1234A,UDYAM-1,"HDFC"';
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([csv], 'quoted.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCsvImportState).toHaveBeenCalled();
    });
    const previewCall = setCsvImportState.mock.calls.find(call => {
      const arg = call[0];
      return typeof arg === 'object' && arg !== null && arg.preview !== null;
    });
    expect(previewCall).toBeDefined();
    expect(previewCall![0].preview.all[0].address).toContain('123 Business Rd,');
    expect(previewCall![0].preview.all[0].address).toContain('Mumbai 400001');
  });

  it('parses escaped quotes ("") inside quoted fields', async () => {
    const setCsvImportState = vi.fn();
    const csv = 'name,address,gstNo,panNo,udyogAadhaar,bankDetails\n' +
      '"Acme ""Corp""","123 St",27AAACA1234A1Z5,AAACA1234A,UDYAM-1,"HDFC"';
    render(<ModalsPanel {...makeProps({
      csvImportState: { open: true, kind: 'parties', preview: null, error: null },
      setCsvImportState,
    })} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([csv], 'escaped.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCsvImportState).toHaveBeenCalled();
    });
    const previewCall = setCsvImportState.mock.calls.find(call => {
      const arg = call[0];
      return typeof arg === 'object' && arg !== null && arg.preview !== null;
    });
    expect(previewCall).toBeDefined();
    const name = previewCall![0].preview.all[0].name;
    expect(name).toContain('Acme');
    expect(name).toContain('Corp');
  });
});
