import { describe, it, expect } from 'vitest';
import type {
  LedgerStats,
  RecurringModalState,
  PrintPageCtx,
  LedgerPanelProps,
  LedgerColumnKey,
} from '@/components/smartbill/panels/ledger/LedgerPanel.types';
import type {
  Invoice,
  InvoiceItem,
  InvoiceTotals,
  Company,
  LedgerFilter,
  PaymentModalState,
} from '@/types';
import type React from 'react';

describe('LedgerPanel.types', () => {
  it('LedgerStats has a partiesInLedger string array', () => {
    const stats: LedgerStats = {
      partiesInLedger: ['Acme', 'Globex'],
      chipCounts: { all: 0, paid: 0, unpaid: 0, partial: 0, overdue: 0 },
    };
    expect(Array.isArray(stats.partiesInLedger)).toBe(true);
    expect(stats.partiesInLedger).toHaveLength(2);
  });

  it('LedgerStats.chipCounts has all five chip keys', () => {
    const stats: LedgerStats = {
      partiesInLedger: [],
      chipCounts: { all: 10, paid: 5, unpaid: 3, partial: 1, overdue: 1 },
    };
    expect(stats.chipCounts).toEqual({ all: 10, paid: 5, unpaid: 3, partial: 1, overdue: 1 });
  });

  it('RecurringModalState can represent the closed state', () => {
    const state: RecurringModalState = {
      open: false,
      invoice: null,
      frequency: 'monthly',
      count: 12,
      startDate: '',
    };
    expect(state.open).toBe(false);
    expect(state.invoice).toBeNull();
  });

  it('RecurringModalState can represent the open state with an invoice', () => {
    const inv = { id: 'inv-1' } as Invoice;
    const state: RecurringModalState = {
      open: true,
      invoice: inv,
      frequency: 'weekly',
      count: 4,
      startDate: '2025-04-15',
    };
    expect(state.open).toBe(true);
    expect(state.invoice).toBe(inv);
    expect(state.frequency).toBe('weekly');
    expect(state.count).toBe(4);
  });

  it('PrintPageCtx carries companies map + activeCompany + previewMode', () => {
    const ctx: PrintPageCtx = {
      companies: { c1: { id: 'c1', name: 'Acme' } as Company },
      activeCompany: { id: 'c1', name: 'Acme' } as Company,
      previewMode: 'single',
    };
    expect(ctx.activeCompany.id).toBe('c1');
    expect(ctx.companies['c1'].name).toBe('Acme');
    expect(ctx.previewMode).toBe('single');
  });

  it('LedgerColumnKey union covers all 7 columns', () => {
    const keys: LedgerColumnKey[] = ['date', 'invNo', 'party', 'total', 'balance', 'status', 'dispatch'];
    expect(keys).toHaveLength(7);
    expect(new Set(keys).size).toBe(7);
  });

  it('LedgerPanelProps accepts the full prop surface', () => {
    const props: LedgerPanelProps = {
      filteredLedger: [],
      filteredLedgerTotal: 0,
      filteredLedgerBalance: 0,
      selectedInvoiceIds: [],
      setSelectedInvoiceIds: (() => undefined) as React.Dispatch<React.SetStateAction<string[]>>,
      ledgerFilter: { query: '', year: '', month: '', status: '' } as LedgerFilter,
      setLedgerFilter: (() => undefined) as React.Dispatch<React.SetStateAction<LedgerFilter>>,
      ledgerSort: 'date_desc',
      setLedgerSort: (() => undefined) as React.Dispatch<React.SetStateAction<string>>,
      selectedStatementParty: '',
      setSelectedStatementParty: (() => undefined) as React.Dispatch<React.SetStateAction<string>>,
      ledgerStats: { partiesInLedger: [], chipCounts: { all: 0, paid: 0, unpaid: 0, partial: 0, overdue: 0 } },
      showQuotationsOnly: false,
      setShowQuotationsOnly: (() => undefined) as React.Dispatch<React.SetStateAction<boolean>>,
      activeCompany: { id: 'c1', name: 'Acme' } as Company,
      showToast: (() => undefined) as (_msg: string, _type?: string) => void,
      confirmAction: (() => undefined) as (_msg: string, _onConfirm: () => void) => void,
      navigateTo: (() => undefined) as (_tab: string) => void,
      handleExportLedgerToCSV: () => undefined,
      isExporting: false,
      setInvoice: (() => undefined) as React.Dispatch<React.SetStateAction<Invoice>>,
      setPreviewMode: (() => undefined) as React.Dispatch<React.SetStateAction<string>>,
      handleUpdateDispatchStatus: (() => undefined) as (_id: string, _status: string) => void,
      setPaymentModal: (() => undefined) as React.Dispatch<React.SetStateAction<PaymentModalState | null>>,
      setRecurringModal: (() => undefined) as React.Dispatch<React.SetStateAction<RecurringModalState>>,
      updateActiveCompanyFn: (() => undefined) as (_fn: (_cur: Company) => Partial<Company> | null) => void,
      logAction: (() => undefined) as (_action: string, _entity: string, _entityId: string, _entityName: string, _details: string) => void,
      openReminderModal: (() => undefined) as (_inv: Invoice) => void,
      renderSingleInvoicePageMarkup: (() => null) as (
        _activeInvoice: Invoice,
        _totalsData: InvoiceTotals,
        _pageItemsArray: InvoiceItem[],
        _pageIndex: number,
        _totalPagesCount: number,
        _ctx: PrintPageCtx,
      ) => React.ReactNode,
      companies: {},
      previewMode: 'single',
    };
    expect(props.ledgerSort).toBe('date_desc');
    expect(props.isExporting).toBe(false);
    expect(props.previewMode).toBe('single');
  });

  it('LedgerPanelProps.isDirty is optional', () => {
    const props: LedgerPanelProps = {
      filteredLedger: [],
      filteredLedgerTotal: 0,
      filteredLedgerBalance: 0,
      selectedInvoiceIds: [],
      setSelectedInvoiceIds: (() => undefined) as React.Dispatch<React.SetStateAction<string[]>>,
      ledgerFilter: { query: '', year: '', month: '', status: '' } as LedgerFilter,
      setLedgerFilter: (() => undefined) as React.Dispatch<React.SetStateAction<LedgerFilter>>,
      ledgerSort: 'date_desc',
      setLedgerSort: (() => undefined) as React.Dispatch<React.SetStateAction<string>>,
      selectedStatementParty: '',
      setSelectedStatementParty: (() => undefined) as React.Dispatch<React.SetStateAction<string>>,
      ledgerStats: { partiesInLedger: [], chipCounts: { all: 0, paid: 0, unpaid: 0, partial: 0, overdue: 0 } },
      showQuotationsOnly: false,
      setShowQuotationsOnly: (() => undefined) as React.Dispatch<React.SetStateAction<boolean>>,
      activeCompany: { id: 'c1', name: 'Acme' } as Company,
      showToast: (() => undefined) as (_msg: string, _type?: string) => void,
      confirmAction: (() => undefined) as (_msg: string, _onConfirm: () => void) => void,
      navigateTo: (() => undefined) as (_tab: string) => void,
      handleExportLedgerToCSV: () => undefined,
      isExporting: false,
      setInvoice: (() => undefined) as React.Dispatch<React.SetStateAction<Invoice>>,
      setPreviewMode: (() => undefined) as React.Dispatch<React.SetStateAction<string>>,
      handleUpdateDispatchStatus: (() => undefined) as (_id: string, _status: string) => void,
      setPaymentModal: (() => undefined) as React.Dispatch<React.SetStateAction<PaymentModalState | null>>,
      setRecurringModal: (() => undefined) as React.Dispatch<React.SetStateAction<RecurringModalState>>,
      updateActiveCompanyFn: (() => undefined) as (_fn: (_cur: Company) => Partial<Company> | null) => void,
      logAction: (() => undefined) as (_action: string, _entity: string, _entityId: string, _entityName: string, _details: string) => void,
      openReminderModal: (() => undefined) as (_inv: Invoice) => void,
      renderSingleInvoicePageMarkup: (() => null) as (
        _activeInvoice: Invoice,
        _totalsData: InvoiceTotals,
        _pageItemsArray: InvoiceItem[],
        _pageIndex: number,
        _totalPagesCount: number,
        _ctx: PrintPageCtx,
      ) => React.ReactNode,
      companies: {},
      previewMode: 'single',
      isDirty: true,
    };
    expect(props.isDirty).toBe(true);
  });
});
