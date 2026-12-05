import type { LedgerColumnKey } from './LedgerPanel.types';

export const COL_WIDTHS_KEY = 'smartbill_ledger_col_widths';
export const DEFAULT_COL_WIDTHS = [48, 100, 120, 0, 130, 120, 100, 110, 120]; 

export const ALL_LEDGER_COLUMNS: { key: LedgerColumnKey; label: string }[] = [
  { key: 'date', label: 'Date' },
  { key: 'invNo', label: 'Inv No.' },
  { key: 'party', label: 'Party Name' },
  { key: 'total', label: 'Total Amount' },
  { key: 'balance', label: 'Balance' },
  { key: 'status', label: 'Status' },
  { key: 'dispatch', label: 'Dispatch' },
];
export const LEDGER_COLUMNS_KEY = 'ledger-columns';
