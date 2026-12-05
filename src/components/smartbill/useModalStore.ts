'use client';

import { create } from 'zustand';
import type { ConfirmDialogState, PaymentModalState, ReminderModalState, Invoice } from '@/types';

export interface ExportModalState {
  open: boolean;
  ledger: boolean;
  parties: boolean;
  products: boolean;
  companySettings: boolean;
}

export interface CustomResetState {
  open: boolean;
  type: string;
  year: string;
  month: string;
  startDate: string;
  endDate: string;
}

export interface CsvImportState {
  open: boolean;
  kind: string;
  preview: unknown;
  error: unknown;
}

export interface RecurringModalState {
  open: boolean;
  invoice: Invoice | null;
  frequency: string;
  count: number;
  startDate: string;
}

export interface BackupPromptState {
  open: boolean;
  onConfirm: (() => void) | null;
}

export interface FyArchiveSnapshot {
  year: string;
  ledger: Invoice[];
  archivedAt?: number;
  activeCompanyId?: string;
  counts?: {
    companies?: number;
    invoices?: number;
    expenses?: number;
  };
  companies?: Record<string, { name?: string } | undefined>;
}

export interface ExpenseModalState {
  id: string | null;
  date: string;
  category: string;
  description: string;
  amount: number | string;
  paymentMode: string;
  notes: string;
}

type SetStateAction<T> = T | ((_prev: T) => T);

interface ModalStoreState {
  confirmDialog: ConfirmDialogState | null;
  paymentModal: PaymentModalState | null;
  reminderModal: ReminderModalState | null;
  exportModalState: ExportModalState;
  customResetState: CustomResetState;
  fyViewArchive: FyArchiveSnapshot | null;
  csvImportState: CsvImportState;
  recurringModal: RecurringModalState;
  backupPromptState: BackupPromptState;
  expenseModal: ExpenseModalState | null;
  setConfirmDialog: (_v: SetStateAction<ConfirmDialogState | null>) => void;
  setPaymentModal: (_v: SetStateAction<PaymentModalState | null>) => void;
  setReminderModal: (_v: SetStateAction<ReminderModalState | null>) => void;
  setExportModalState: (_v: SetStateAction<ExportModalState>) => void;
  setCustomResetState: (_v: SetStateAction<CustomResetState>) => void;
  setFyViewArchive: (_v: SetStateAction<FyArchiveSnapshot | null>) => void;
  setCsvImportState: (_v: SetStateAction<CsvImportState>) => void;
  setRecurringModal: (_v: SetStateAction<RecurringModalState>) => void;
  setBackupPromptState: (_v: SetStateAction<BackupPromptState>) => void;
  setExpenseModal: (_v: SetStateAction<ExpenseModalState | null>) => void;
}

export const useModalStore = create<ModalStoreState>((set, get) => ({
  confirmDialog: null,
  paymentModal: null,
  reminderModal: null,
  exportModalState: { open: false, ledger: true, parties: true, products: true, companySettings: true },
  customResetState: { open: false, type: 'range', year: '', month: '', startDate: '', endDate: '' },
  fyViewArchive: null,
  csvImportState: { open: false, kind: 'parties', preview: null, error: null },
  recurringModal: { open: false, invoice: null, frequency: 'monthly', count: 6, startDate: '' },
  backupPromptState: { open: false, onConfirm: null },
  expenseModal: null,

  setConfirmDialog: (v) => set({ confirmDialog: typeof v === 'function' ? v(get().confirmDialog) : v }),
  setPaymentModal: (v) => set({ paymentModal: typeof v === 'function' ? v(get().paymentModal) : v }),
  setReminderModal: (v) => set({ reminderModal: typeof v === 'function' ? v(get().reminderModal) : v }),
  setExportModalState: (v) => set({ exportModalState: typeof v === 'function' ? v(get().exportModalState) : v }),
  setCustomResetState: (v) => set({ customResetState: typeof v === 'function' ? v(get().customResetState) : v }),
  setFyViewArchive: (v) => set({ fyViewArchive: typeof v === 'function' ? v(get().fyViewArchive) : v }),
  setCsvImportState: (v) => set({ csvImportState: typeof v === 'function' ? v(get().csvImportState) : v }),
  setRecurringModal: (v) => set({ recurringModal: typeof v === 'function' ? v(get().recurringModal) : v }),
  setBackupPromptState: (v) => set({ backupPromptState: typeof v === 'function' ? v(get().backupPromptState) : v }),
  setExpenseModal: (v) => set({ expenseModal: typeof v === 'function' ? v(get().expenseModal) : v }),
}));
