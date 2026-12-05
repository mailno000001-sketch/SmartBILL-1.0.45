import { describe, it, expect } from 'vitest';
import {
  parseExcelPaste,
  validateHsn,
  computeIsLargeTaxpayer,
  hsnKey,
  autoFillPlaceOfSupply,
  LARGE_TAXPAYER_TURNOVER_THRESHOLD,
} from '@/components/smartbill/panels/editor/editorUtils';
import type { Invoice, InvoiceItem } from '@/types';
import type { EditorCompany } from '@/components/smartbill/panels/editor/editorTypes';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0,
    ...overrides,
  } as unknown as InvoiceItem;
}

describe('parseExcelPaste', () => {
  it('returns [] when pasted text is empty', () => {
    expect(parseExcelPaste('')).toEqual([]);
  });

  it('returns [] when pasted text has no tab character', () => {
    expect(parseExcelPaste('Widget,998314,1,Nos,100')).toEqual([]);
  });

  it('returns [] when pasted text has no newline', () => {
    expect(parseExcelPaste('Widget\t998314\t1\tNos\t100')).toEqual([]);
  });

  it('parses a single-row tab-separated paste (with trailing newline)', () => {
    const text = 'Widget\t998314\t2\tNos\t100\t9\t9\t0\n';
    const rows = parseExcelPaste(text);
    expect(rows).toHaveLength(1);
    expect(rows[0].description).toBe('Widget');
    expect(rows[0].hsn).toBe('998314');
    expect(rows[0].quantity).toBe(2);
    expect(rows[0].unit).toBe('Nos');
    expect(rows[0].price).toBe(100);
    expect(rows[0].cgst).toBe(9);
    expect(rows[0].sgst).toBe(9);
    expect(rows[0].igst).toBe(0);
  });

  it('parses multi-row tab-separated paste with CRLF line endings', () => {
    const text = 'Widget\t998314\t2\tNos\t100\t9\t9\t0\r\nGadget\t998315\t3\tNos\t200\t0\t0\t18';
    const rows = parseExcelPaste(text);
    expect(rows).toHaveLength(2);
    expect(rows[0].description).toBe('Widget');
    expect(rows[1].description).toBe('Gadget');
    expect(rows[1].igst).toBe(18);
  });

  it('parses multi-row tab-separated paste with LF line endings', () => {
    const text = 'Widget\t998314\t2\tNos\t100\t9\t9\t0\nGadget\t998315\t3\tNos\t200\t0\t0\t18';
    const rows = parseExcelPaste(text);
    expect(rows).toHaveLength(2);
    expect(rows[1].description).toBe('Gadget');
  });

  it('defaults quantity to 1 when missing/invalid', () => {
    const text = 'Widget\t998314\t\tNos\t100\t9\t9\t0\n';
    const rows = parseExcelPaste(text);
    expect(rows[0].quantity).toBe(1);
  });

  it('defaults unit to "Nos" when missing', () => {
    const text = 'Widget\t998314\t2\t\t100\t9\t9\t0\n';
    const rows = parseExcelPaste(text);
    expect(rows[0].unit).toBe('Nos');
  });

  it('defaults price to 0 when missing/invalid', () => {
    const text = 'Widget\t998314\t2\tNos\t\t9\t9\t0\n';
    const rows = parseExcelPaste(text);
    expect(rows[0].price).toBe(0);
  });

  it('defaults cgst/sgst/igst to 0 when missing', () => {
    const text = 'Widget\t998314\t2\tNos\t100\n';
    const rows = parseExcelPaste(text);
    expect(rows[0].cgst).toBe(0);
    expect(rows[0].sgst).toBe(0);
    expect(rows[0].igst).toBe(0);
  });

  it('uses empty string for empty description (first col empty)', () => {
    const text = 'A     998314  2\tNos\t100\t9\t9\t0\n\t998314\t2\tNos\t100\t9\t9\t0\n';
    const rows = parseExcelPaste(text);
    expect(rows[1].description).toBe('');
  });

  it('skips trailing blank lines (trim + filter)', () => {
    const text = 'Widget\t998314\t2\tNos\t100\t9\t9\t0\n\n\n';
    const rows = parseExcelPaste(text);
    expect(rows).toHaveLength(1);
  });

  it('assigns unique ids per row (id includes Date.now + idx)', () => {
    const text = 'A\t1\t1\tNos\t1\t0\t0\t0\nB\t2\t1\tNos\t1\t0\t0\t0\nC\t3\t1\tNos\t1\t0\t0\t0';
    const rows = parseExcelPaste(text);
    const ids = rows.map(r => r.id);
    expect(new Set(ids).size).toBe(3);
  });

  it('handles short rows (fewer than 8 columns) gracefully', () => {
    const text = 'Widget\t998314\t2\n';
    const rows = parseExcelPaste(text);
    expect(rows).toHaveLength(1);
    expect(rows[0].description).toBe('Widget');
    expect(rows[0].hsn).toBe('998314');
    expect(rows[0].quantity).toBe(2);
    expect(rows[0].unit).toBe('Nos'); 
    expect(rows[0].price).toBe(0);    
  });

  it('does NOT include rows with only whitespace', () => {
    const text = '   \n\nWidget\t998314\t2\tNos\t100\t9\t9\t0';
    const rows = parseExcelPaste(text);
    expect(rows).toHaveLength(1);
    expect(rows[0].description).toBe('Widget');
  });

  it('trims leading/trailing whitespace from the whole paste (outer trim only)', () => {
    const text = '  Widget  \t998314\t2\tNos\t100\t9\t9\t0\n';
    const rows = parseExcelPaste(text);
    expect(rows[0].description).toBe('Widget  ');
  });
});

describe('validateHsn', () => {
  it('returns valid for empty HSN', () => {
    expect(validateHsn('', false)).toEqual({ valid: true, error: null });
  });

  it('returns valid for 4-digit numeric HSN (small taxpayer)', () => {
    expect(validateHsn('1234', false)).toEqual({ valid: true, error: null });
  });

  it('returns invalid for <4 digit numeric HSN (small taxpayer)', () => {
    expect(validateHsn('123', false).valid).toBe(false);
    expect(validateHsn('123', false).error).toContain('4 digits');
  });

  it('returns valid for 6-digit numeric HSN (large taxpayer)', () => {
    expect(validateHsn('123456', true)).toEqual({ valid: true, error: null });
  });

  it('returns invalid for 4-digit numeric HSN (large taxpayer requires 6 digits)', () => {
    expect(validateHsn('1234', true).valid).toBe(false);
    expect(validateHsn('1234', true).error).toContain('6 digits');
  });

  it('allows alphabetic SAC codes ≥ 4 chars', () => {
    expect(validateHsn('9985AB', false)).toEqual({ valid: true, error: null });
  });

  it('rejects alphabetic SAC codes < 4 chars', () => {
    expect(validateHsn('AB', false).valid).toBe(false);
    expect(validateHsn('AB', false).error).toContain('SAC');
  });

  it('treats mixed alphanumeric as a valid SAC (hasLetters branch, length >= 4)', () => {
    expect(validateHsn('12AB', false).valid).toBe(true);
  });

  it('rejects HSN strings containing non-alphanumeric chars (e.g. dashes)', () => {
    expect(validateHsn('12-4', false).valid).toBe(false);
  });
});

describe('computeIsLargeTaxpayer', () => {
  it('returns true when isLargeTaxpayer flag is set', () => {
    expect(computeIsLargeTaxpayer({ isLargeTaxpayer: true } as EditorCompany)).toBe(true);
  });

  it('returns false when no signals are present', () => {
    expect(computeIsLargeTaxpayer(undefined)).toBe(false);
    expect(computeIsLargeTaxpayer({} as EditorCompany)).toBe(false);
  });

  it('returns true when approxTurnover >= 5 crore threshold', () => {
    expect(computeIsLargeTaxpayer({ approxTurnover: LARGE_TAXPAYER_TURNOVER_THRESHOLD } as EditorCompany)).toBe(true);
  });

  it('returns false when approxTurnover < 5 crore threshold', () => {
    expect(computeIsLargeTaxpayer({ approxTurnover: LARGE_TAXPAYER_TURNOVER_THRESHOLD - 1 } as EditorCompany)).toBe(false);
  });

  it('falls back to summing ledger grand totals when neither flag nor turnover present', () => {
    const inv1 = { _totals: { grandTotal: 30_000_000 } } as unknown as Invoice;
    const inv2 = { _totals: { grandTotal: 25_000_000 } } as unknown as Invoice;
    const company = { ledger: [inv1, inv2] } as unknown as EditorCompany;
    expect(computeIsLargeTaxpayer(company)).toBe(true);
  });

  it('returns false when ledger total < 5 crore threshold', () => {
    const inv1 = { _totals: { grandTotal: 100_000 } } as unknown as Invoice;
    const company = { ledger: [inv1] } as unknown as EditorCompany;
    expect(computeIsLargeTaxpayer(company)).toBe(false);
  });

  it('returns false when ledger is empty', () => {
    const company = { ledger: [] } as unknown as EditorCompany;
    expect(computeIsLargeTaxpayer(company)).toBe(false);
  });
});

describe('hsnKey', () => {
  it('returns `hsn-${item.id}` when item.id is set', () => {
    expect(hsnKey(0, makeItem({ id: 'abc' }))).toBe('hsn-abc');
  });

  it('falls back to `hsn-${index}` when item.id is empty', () => {
    expect(hsnKey(5, makeItem({ id: '' }))).toBe('hsn-5');
  });
});

describe('autoFillPlaceOfSupply', () => {
  it('returns the 2-digit state code when first 2 chars are digits', () => {
    expect(autoFillPlaceOfSupply('27AAACA1234A1Z2')).toBe('27');
  });

  it('returns the 2-digit code for a partial GSTIN with leading digits', () => {
    expect(autoFillPlaceOfSupply('29')).toBe('29');
  });

  it('returns null when the GSTIN does not start with 2 digits', () => {
    expect(autoFillPlaceOfSupply('AAACA1234A')).toBeNull();
  });

  it('returns null for empty/whitespace input', () => {
    expect(autoFillPlaceOfSupply('')).toBeNull();
    expect(autoFillPlaceOfSupply('   ')).toBeNull();
  });

  it('uppercases the input before checking (lowercase digits still valid)', () => {
    expect(autoFillPlaceOfSupply('27aaaca')).toBe('27');
  });
});
