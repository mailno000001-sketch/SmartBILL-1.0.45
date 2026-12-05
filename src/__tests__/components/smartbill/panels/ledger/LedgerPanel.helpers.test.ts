import { describe, it, expect } from 'vitest';
import { ariaSortFor, sortIndicator, toggleColumn } from '@/components/smartbill/panels/ledger/LedgerPanel.helpers';
import type { LedgerColumnKey } from '@/components/smartbill/panels/ledger/LedgerPanel.types';

describe('LedgerPanel.helpers — ariaSortFor', () => {
  it('returns "ascending" when ledgerSort is "date_asc" and col is "date"', () => {
    expect(ariaSortFor('date_asc', 'date')).toBe('ascending');
  });

  it('returns "descending" when ledgerSort is "date_desc" and col is "date"', () => {
    expect(ariaSortFor('date_desc', 'date')).toBe('descending');
  });

  it('returns "none" for "date" when ledgerSort is unrelated (e.g. bill_asc)', () => {
    expect(ariaSortFor('bill_asc', 'date')).toBe('none');
  });

  it('maps invNo → bill prefix', () => {
    expect(ariaSortFor('bill_asc', 'invNo')).toBe('ascending');
    expect(ariaSortFor('bill_desc', 'invNo')).toBe('descending');
  });

  it('maps total → total prefix', () => {
    expect(ariaSortFor('total_asc', 'total')).toBe('ascending');
    expect(ariaSortFor('total_desc', 'total')).toBe('descending');
  });

  it('maps balance → balance prefix', () => {
    expect(ariaSortFor('balance_asc', 'balance')).toBe('ascending');
    expect(ariaSortFor('balance_desc', 'balance')).toBe('descending');
  });

  it('returns "none" when col is not in the sortable map (e.g. status)', () => {
    expect(ariaSortFor('date_asc', 'status')).toBe('none');
    expect(ariaSortFor('date_desc', 'dispatch')).toBe('none');
  });

  it('returns "none" for an unknown ledgerSort value', () => {
    expect(ariaSortFor('unknown_sort', 'date')).toBe('none');
  });

  it('returns "none" when ledgerSort is empty string', () => {
    expect(ariaSortFor('', 'date')).toBe('none');
  });
});

describe('LedgerPanel.helpers — sortIndicator', () => {
  it('returns " ▲" for "ascending"', () => {
    expect(sortIndicator('ascending')).toBe(' ▲');
  });

  it('returns " ▼" for "descending"', () => {
    expect(sortIndicator('descending')).toBe(' ▼');
  });

  it('returns "" for "none"', () => {
    expect(sortIndicator('none')).toBe('');
  });

  it('returns "" for an unknown aria-sort value', () => {
    expect(sortIndicator('other')).toBe('');
  });

  it('returns "" for empty string', () => {
    expect(sortIndicator('')).toBe('');
  });

  it('returns " ▲" when chained from ariaSortFor("date_asc","date")', () => {
    expect(sortIndicator(ariaSortFor('date_asc', 'date'))).toBe(' ▲');
  });

  it('returns " ▼" when chained from ariaSortFor("balance_desc","balance")', () => {
    expect(sortIndicator(ariaSortFor('balance_desc', 'balance'))).toBe(' ▼');
  });
});

describe('LedgerPanel.helpers — toggleColumn', () => {
  it('adds a key when it is not present in the set', () => {
    const next = toggleColumn(new Set<LedgerColumnKey>(['date']), 'party');
    expect(next.has('party')).toBe(true);
    expect(next.has('date')).toBe(true);
    expect(next.size).toBe(2);
  });

  it('removes a key when it is already present in the set', () => {
    const next = toggleColumn(new Set<LedgerColumnKey>(['date', 'party']), 'party');
    expect(next.has('party')).toBe(false);
    expect(next.has('date')).toBe(true);
    expect(next.size).toBe(1);
  });

  it('does NOT mutate the input set (returns a new Set)', () => {
    const input = new Set<LedgerColumnKey>(['date']);
    const snapshot = new Set(input);
    toggleColumn(input, 'party');
    expect(input).toEqual(snapshot);
  });

  it('toggles the same key twice to restore the original set', () => {
    const input = new Set<LedgerColumnKey>(['date', 'party']);
    const once = toggleColumn(input, 'total');
    expect(once.has('total')).toBe(true);
    const twice = toggleColumn(once, 'total');
    expect(twice.has('total')).toBe(false);
    expect(twice.has('date')).toBe(true);
    expect(twice.has('party')).toBe(true);
  });

  it('can toggle every LedgerColumnKey value', () => {
    const allKeys: LedgerColumnKey[] = ['date', 'invNo', 'party', 'total', 'balance', 'status', 'dispatch'];
    let s = new Set<LedgerColumnKey>();
    for (const k of allKeys) {
      s = toggleColumn(s, k);
    }
    expect(s.size).toBe(allKeys.length);
  });

  it('handles an empty input set (just adds the key)', () => {
    const next = toggleColumn(new Set<LedgerColumnKey>(), 'dispatch');
    expect(next.size).toBe(1);
    expect(next.has('dispatch')).toBe(true);
  });

  it('preserves all unrelated keys when toggling one', () => {
    const next = toggleColumn(new Set<LedgerColumnKey>(['date', 'invNo', 'party']), 'total');
    expect(next.has('date')).toBe(true);
    expect(next.has('invNo')).toBe(true);
    expect(next.has('party')).toBe(true);
    expect(next.has('total')).toBe(true);
  });
});
