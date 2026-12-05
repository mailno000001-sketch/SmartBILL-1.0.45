import type { LedgerColumnKey } from './LedgerPanel.types';

export function ariaSortFor(ledgerSort: string, col: string): 'ascending' | 'descending' | 'none' {
  const map: Record<string, string> = { date: 'date', invNo: 'bill', total: 'total', balance: 'balance' };
  const prefix = map[col];
  if (ledgerSort === `${prefix}_asc`) return 'ascending';
  if (ledgerSort === `${prefix}_desc`) return 'descending';
  return 'none';
}

export function sortIndicator(ariaSortValue: string): string {
  return ariaSortValue === 'ascending' ? ' ▲' : ariaSortValue === 'descending' ? ' ▼' : '';
}

export function toggleColumn(hiddenColumns: Set<LedgerColumnKey>, key: LedgerColumnKey): Set<LedgerColumnKey> {
  const next = new Set(hiddenColumns);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}
