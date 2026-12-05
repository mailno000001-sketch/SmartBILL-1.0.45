import { describe, it, expect, beforeEach } from 'vitest';
import { verifyInvoiceMath, verifyCompanyProfile } from '@/engines/diagnostics';
import { __resetStoreForTests } from '@/engines/diagnostics';
import { makeInvoice, makeCompany, makeItem } from './fixtures';

beforeEach(() => {
  __resetStoreForTests();
});

describe('verifyInvoiceMath', () => {
  it('returns zero issues for a clean, consistent invoice', () => {
    const issues = verifyInvoiceMath(makeInvoice(), 'comp-1');
    expect(issues).toEqual([]);
  });

  it('flags a locked total that drifted from the line items', () => {
    const inv = makeInvoice({ lockTotal: true, lockedGrandTotal: '250' });
    const issues = verifyInvoiceMath(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('MATH_LOCK_DRIFT');
    expect(issues[0].severity).toBe('error');
    expect(issues[0].expected).toBe('236.00');
    expect(issues[0].actual).toBe('250.00');
    expect(issues[0].id).toBe('MATH_LOCK_DRIFT:inv-1:comp-1');
    expect(issues[0].entityRef).toMatchObject({ kind: 'invoice', id: 'inv-1', companyId: 'comp-1', label: 'INV-001' });
  });

  it('accepts a locked total within the paise tolerance', () => {
    const inv = makeInvoice({ lockTotal: true, lockedGrandTotal: '236.01' });
    const issues = verifyInvoiceMath(inv, 'comp-1');
    expect(issues.filter((i) => i.code === 'MATH_LOCK_DRIFT')).toHaveLength(0);
  });

  it('flags a negative amount paid', () => {
    const inv = makeInvoice({ amountPaid: -50 });
    const issues = verifyInvoiceMath(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('MATH_NEGATIVE_PAID');
    expect(issues[0].severity).toBe('error');
    expect(issues[0].actual).toBe('-50.00');
  });

  it('reports overpayment as info (tracked as advance credit)', () => {
    const inv = makeInvoice({ amountPaid: 300 });
    const issues = verifyInvoiceMath(inv, 'comp-1');
    const overpaid = issues.filter((i) => i.code === 'MATH_OVERPAID');
    expect(overpaid).toHaveLength(1);
    expect(overpaid[0].severity).toBe('info');
    expect(overpaid[0].actual).toBe('300.00');
    expect(overpaid[0].expected).toBe('236.00');
  });

  it('does not report overpayment for credit notes (clamped by design)', () => {
    const inv = makeInvoice({ transactionType: 'credit_note', amountPaid: 300 });
    const issues = verifyInvoiceMath(inv, 'comp-1');
    expect(issues.filter((i) => i.code === 'MATH_OVERPAID')).toHaveLength(0);
  });

  it('flags a stored round-off that no longer matches the arithmetic', () => {
    const inv = makeInvoice({ roundOff: 5 });
    const issues = verifyInvoiceMath(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('MATH_ROUNDOFF_DRIFT');
    expect(issues[0].severity).toBe('warning');
  });

  it('flags negative quantity on a sale but not on a credit note', () => {
    const sale = makeInvoice({ items: [makeItem({ quantity: -2 })] });
    expect(verifyInvoiceMath(sale, 'comp-1').some((i) => i.code === 'MATH_LINE_ANOMALY')).toBe(true);

    const note = makeInvoice({ transactionType: 'credit_note', items: [makeItem({ quantity: -2 })] });
    expect(verifyInvoiceMath(note, 'comp-1').some((i) => i.code === 'MATH_LINE_ANOMALY')).toBe(false);
  });

  it('flags a manual total that disagrees with qty × price', () => {
    const inv = makeInvoice({ items: [makeItem({ manualTotal: 150 })] });
    const issues = verifyInvoiceMath(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('MATH_LINE_ANOMALY');
    expect(issues[0].detail).toContain('manual total');
    expect(issues[0].repairable).toBe(false);
  });

  it('flags IGST rates on an intra-state invoice', () => {
    const inv = makeInvoice({ items: [makeItem({ cgst: 0, sgst: 0, igst: 18 })] });
    const issues = verifyInvoiceMath(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('MATH_TAX_SPLIT');
    expect(issues[0].title).toContain('Intra-state');
  });

  it('flags CGST/SGST rates on an inter-state invoice', () => {
    const inv = makeInvoice({ placeOfSupply: '29' });
    const issues = verifyInvoiceMath(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('MATH_TAX_SPLIT');
    expect(issues[0].title).toContain('Inter-state');
  });

  it('skips the tax-split check when the supply state is unknown', () => {
    const inv = makeInvoice({ placeOfSupply: '' });
    expect(verifyInvoiceMath(inv, 'comp-1')).toEqual([]);
  });

  it('returns no issues for a null invoice record', () => {
    expect(verifyInvoiceMath(null as unknown as import('@/types').Invoice, 'comp-1')).toEqual([]);
  });

  describe('freight × _calcVersion (v1.0.42 item 2.9)', () => {
    it('does NOT flag a LEGACY invoice with freight (freight non-taxable)', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 2, price: 100 })],
        insurance: 100,
        roundOff: 0,
      });
      expect(verifyInvoiceMath(inv, 'comp-1')).toEqual([]);
    });

    it('does not flag a STAMPED invoice whose persisted totals include taxable freight', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 2, price: 100 })],
        insurance: 100,
        _calcVersion: 2,
        roundOff: 0,
      });
      expect(verifyInvoiceMath(inv, 'comp-1')).toEqual([]);
    });

    it('flags drift the same way for stamped invoices (lock honoured)', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 2, price: 100 })],
        insurance: 100,
        _calcVersion: 2,
        lockTotal: true,
        lockedGrandTotal: '400', 
      });
      const issues = verifyInvoiceMath(inv, 'comp-1');
      expect(issues).toHaveLength(1);
      expect(issues[0].code).toBe('MATH_LOCK_DRIFT');
      expect(issues[0].expected).toBe('354.00');
    });
  });
});

describe('verifyCompanyProfile', () => {
  it('accepts a checksum-valid GSTIN', () => {
    expect(verifyCompanyProfile(makeCompany(), 'comp-1')).toEqual([]);
  });

  it('flags a checksum-invalid GSTIN (non-repairable — fix the profile)', () => {
    const issues = verifyCompanyProfile(makeCompany({ gstNo: '27ABCFD1234F1Z5' }), 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('COMPANY_GSTIN_INVALID');
    expect(issues[0].repairable).toBe(false);
    expect(issues[0].id).toBe('COMPANY_GSTIN_INVALID:comp-1');
  });

  it('skips companies with no GSTIN (unregistered)', () => {
    expect(verifyCompanyProfile(makeCompany({ gstNo: '' }), 'comp-1')).toEqual([]);
  });
});
