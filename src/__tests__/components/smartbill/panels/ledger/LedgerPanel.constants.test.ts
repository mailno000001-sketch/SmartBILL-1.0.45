import { describe, it, expect } from 'vitest';
import {
  COL_WIDTHS_KEY,
  DEFAULT_COL_WIDTHS,
  ALL_LEDGER_COLUMNS,
  LEDGER_COLUMNS_KEY,
} from '@/components/smartbill/panels/ledger/LedgerPanel.constants';
import type { LedgerColumnKey } from '@/components/smartbill/panels/ledger/LedgerPanel.types';

describe('LedgerPanel.constants', () => {
  describe('COL_WIDTHS_KEY', () => {
    it('is the localStorage key for persisted column widths', () => {
      expect(COL_WIDTHS_KEY).toBe('smartbill_ledger_col_widths');
    });

    it('is a non-empty string', () => {
      expect(typeof COL_WIDTHS_KEY).toBe('string');
      expect(COL_WIDTHS_KEY.length).toBeGreaterThan(0);
    });

    it('uses the smartbill_ namespace prefix', () => {
      expect(COL_WIDTHS_KEY.startsWith('smartbill_')).toBe(true);
    });
  });

  describe('DEFAULT_COL_WIDTHS', () => {
    it('is an array of 9 pixel widths (matching 9 <col> elements)', () => {
      expect(DEFAULT_COL_WIDTHS).toHaveLength(9);
    });

    it('first width is 48 (checkbox column)', () => {
      expect(DEFAULT_COL_WIDTHS[0]).toBe(48);
    });

    it('fourth width is 0 (the "auto" total column)', () => {
      expect(DEFAULT_COL_WIDTHS[3]).toBe(0);
    });

    it('contains only non-negative integers', () => {
      for (const w of DEFAULT_COL_WIDTHS) {
        expect(Number.isInteger(w)).toBe(true);
        expect(w).toBeGreaterThanOrEqual(0);
      }
    });

    it('is frozen at module load (no consumer can mutate it)', () => {
      expect([...DEFAULT_COL_WIDTHS]).toEqual([48, 100, 120, 0, 130, 120, 100, 110, 120]);
    });
  });

  describe('ALL_LEDGER_COLUMNS', () => {
    it('is an array of 7 toggleable columns', () => {
      expect(ALL_LEDGER_COLUMNS).toHaveLength(7);
    });

    it('first column is date with label "Date"', () => {
      expect(ALL_LEDGER_COLUMNS[0]).toEqual({ key: 'date', label: 'Date' });
    });

    it('last column is dispatch with label "Dispatch"', () => {
      expect(ALL_LEDGER_COLUMNS[6]).toEqual({ key: 'dispatch', label: 'Dispatch' });
    });

    it('every entry has a non-empty key and label', () => {
      for (const col of ALL_LEDGER_COLUMNS) {
        expect(typeof col.key).toBe('string');
        expect(col.key.length).toBeGreaterThan(0);
        expect(typeof col.label).toBe('string');
        expect(col.label.length).toBeGreaterThan(0);
      }
    });

    it('every key matches the LedgerColumnKey union', () => {
      const allowed: LedgerColumnKey[] = ['date', 'invNo', 'party', 'total', 'balance', 'status', 'dispatch'];
      for (const col of ALL_LEDGER_COLUMNS) {
        expect(allowed).toContain(col.key);
      }
    });

    it('keys are unique', () => {
      const keys = ALL_LEDGER_COLUMNS.map(c => c.key);
      expect(new Set(keys).size).toBe(keys.length);
    });

    it('labels are unique', () => {
      const labels = ALL_LEDGER_COLUMNS.map(c => c.label);
      expect(new Set(labels).size).toBe(labels.length);
    });

    it('includes the "Inv No." column with the period inside the label', () => {
      const invNo = ALL_LEDGER_COLUMNS.find(c => c.key === 'invNo');
      expect(invNo).toBeDefined();
      expect(invNo?.label).toBe('Inv No.');
    });

    it('includes the "Party Name" column', () => {
      const party = ALL_LEDGER_COLUMNS.find(c => c.key === 'party');
      expect(party?.label).toBe('Party Name');
    });

    it('includes the "Total Amount" column', () => {
      const total = ALL_LEDGER_COLUMNS.find(c => c.key === 'total');
      expect(total?.label).toBe('Total Amount');
    });

    it('includes the "Balance" column', () => {
      const balance = ALL_LEDGER_COLUMNS.find(c => c.key === 'balance');
      expect(balance?.label).toBe('Balance');
    });

    it('includes the "Status" column', () => {
      const status = ALL_LEDGER_COLUMNS.find(c => c.key === 'status');
      expect(status?.label).toBe('Status');
    });

    it('preserves column order (date → invNo → party → total → balance → status → dispatch)', () => {
      const keys = ALL_LEDGER_COLUMNS.map(c => c.key);
      expect(keys).toEqual(['date', 'invNo', 'party', 'total', 'balance', 'status', 'dispatch']);
    });
  });

  describe('LEDGER_COLUMNS_KEY', () => {
    it('is the localStorage key for the persisted hidden-columns state', () => {
      expect(LEDGER_COLUMNS_KEY).toBe('ledger-columns');
    });

    it('is a non-empty string', () => {
      expect(typeof LEDGER_COLUMNS_KEY).toBe('string');
      expect(LEDGER_COLUMNS_KEY.length).toBeGreaterThan(0);
    });

    it('differs from COL_WIDTHS_KEY (different persisted state)', () => {
      expect(LEDGER_COLUMNS_KEY).not.toBe(COL_WIDTHS_KEY);
    });
  });
});
