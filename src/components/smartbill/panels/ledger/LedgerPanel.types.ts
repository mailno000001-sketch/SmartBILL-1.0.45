import type React from 'react';
import type {
  Invoice,
  InvoiceItem,
  InvoiceTotals,
  Company,
  LedgerFilter,
  PaymentModalState,
  DispatchStatus,
  AuditAction,
} from '@/types';

export interface LedgerStats {
  partiesInLedger: string[];
  chipCounts: { all: number; paid: number; unpaid: number; partial: number; overdue: number };
}

export interface RecurringModalState {
  open: boolean;
  invoice: Invoice | null;
  frequency: string;
  count: number;
  startDate: string;
}

export interface PrintPageCtx {
  companies: Record<string, Company>;
  activeCompany: Company;
  previewMode: string;
}

export interface LedgerPanelProps {
  filteredLedger: Invoice[];
  filteredLedgerTotal: number;
  filteredLedgerBalance: number;
  selectedInvoiceIds: string[];
  setSelectedInvoiceIds: React.Dispatch<React.SetStateAction<string[]>>;
  ledgerFilter: LedgerFilter;
  setLedgerFilter: React.Dispatch<React.SetStateAction<LedgerFilter>>;
  ledgerSort: string;
  setLedgerSort: React.Dispatch<React.SetStateAction<string>>;
  selectedStatementParty: string;
  setSelectedStatementParty: React.Dispatch<React.SetStateAction<string>>;
  ledgerStats: LedgerStats;
  showQuotationsOnly: boolean;
  setShowQuotationsOnly: React.Dispatch<React.SetStateAction<boolean>>;
  activeCompany: Company;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string, _opts?: { force?: boolean }) => void;
  handleExportLedgerToCSV: () => void;
  isExporting: boolean;
  exportBulkToExcel: (_invoices: Invoice[]) => Promise<void>;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
  handleUpdateDispatchStatus: (_id: string, _status: DispatchStatus) => void;
  setPaymentModal: React.Dispatch<React.SetStateAction<PaymentModalState | null>>;
  setRecurringModal: React.Dispatch<React.SetStateAction<RecurringModalState>>;
  isDirty?: boolean;
  setIsDirty?: (_value: boolean) => void;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  logAction: (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details: string) => void;
  openReminderModal: (_inv: Invoice) => void;
  renderSingleInvoicePageMarkup: (
    _activeInvoice: Invoice,
    _totalsData: InvoiceTotals,
    _pageItemsArray: InvoiceItem[],
    _pageIndex: number,
    _totalPagesCount: number,
    _ctx: PrintPageCtx,
  ) => React.ReactNode;
  companies: Record<string, Company>;
  previewMode: string;
}

export type LedgerColumnKey = 'date' | 'invNo' | 'party' | 'total' | 'balance' | 'status' | 'dispatch';
