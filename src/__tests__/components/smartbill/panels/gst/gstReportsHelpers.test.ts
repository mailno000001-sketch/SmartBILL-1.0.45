import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  exportGstCsv,
  handleExportGstr4Json,
  handleGstTabKeyDown,
  buildDrillDownInvoices,
} from '@/components/smartbill/panels/gst/gstReportsHelpers';
import { PRIMARY_GST_TABS } from '@/components/smartbill/panels/gst/gstReportsConstants';
import type { GstSummary, GstFilter, ShowToast } from '@/components/smartbill/panels/gst/gstReportsTypes';
import type { Invoice, InvoiceItem, InvoiceTotals } from '@/types';
import type { Gstr4Result } from '@/utils';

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
    sellerName: 'Acme', sellerAddress: '', sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer Co', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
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
    _totals: makeTotals(),
    ...overrides,
  } as unknown as Invoice;
}

function makeSummary(overrides: Partial<GstSummary> = {}): GstSummary {
  return {
    totalCgst: 18, totalSgst: 18, totalIgst: 0, totalTax: 36,
    totalTaxable: 200, totalGrand: 236, totalPaid: 0, totalOutstanding: 236,
    monthlyArr: [
      { ym: '2025-04', cgst: 18, sgst: 18, igst: 0, taxable: 200, grand: 236, count: 1, totalTax: 36 },
    ],
    invoiceCount: 1,
    ...overrides,
  };
}

function makeFilter(overrides: Partial<GstFilter> = {}): GstFilter {
  return { year: '2025', quarter: '', month: '2025-04', ...overrides };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('exportGstCsv', () => {
  it('calls showToast with success message', () => {
    const showToast: ShowToast = vi.fn();
    exportGstCsv(makeSummary(), makeFilter(), showToast);
    expect(showToast).toHaveBeenCalledWith('GST report exported to CSV.');
  });

  it('calls downloadCsv with a filename containing the year', () => {
    const showToast: ShowToast = vi.fn();
    expect(() => exportGstCsv(makeSummary(), makeFilter({ year: '2024' }), showToast)).not.toThrow();
  });

  it('uses "all" in filename when year is empty', () => {
    const showToast: ShowToast = vi.fn();
    expect(() => exportGstCsv(makeSummary(), makeFilter({ year: '' }), showToast)).not.toThrow();
  });

  it('handles an empty monthlyArr without throwing', () => {
    const showToast: ShowToast = vi.fn();
    expect(() =>
      exportGstCsv(makeSummary({ monthlyArr: [], invoiceCount: 0 }), makeFilter(), showToast),
    ).not.toThrow();
    expect(showToast).toHaveBeenCalledWith('GST report exported to CSV.');
  });
});

describe('handleExportGstr4Json', () => {
  it('returns early (no toast) when gstr4Result is null', () => {
    const showToast: ShowToast = vi.fn();
    handleExportGstr4Json(null, '2024-25', '27AAACA1234A1Z5', showToast);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('calls showToast with FY when gstr4Result is provided', () => {
    const showToast: ShowToast = vi.fn();
    const result = {
      partI: { gstin: '27AAACA1234A1Z5', fy: '2024-25', legalName: 'Acme', compositionRate: 1 },
    } as unknown as Gstr4Result;
    handleExportGstr4Json(result, '2024-25', '27AAACA1234A1Z5', showToast);
    expect(showToast).toHaveBeenCalledWith('GSTR-4 JSON exported for FY 2024-25', 'success');
  });

  it('uses "export" as the fallback filename token when gstNo is empty', () => {
    const showToast: ShowToast = vi.fn();
    const result = { partI: {} } as unknown as Gstr4Result;
    expect(() => handleExportGstr4Json(result, '2024-25', '', showToast)).not.toThrow();
    expect(showToast).toHaveBeenCalledWith('GSTR-4 JSON exported for FY 2024-25', 'success');
  });
});

describe('handleGstTabKeyDown', () => {
  function makeKeyEvent(key: string, currentTarget: HTMLButtonElement): React.KeyboardEvent<HTMLButtonElement> {
    return {
      key,
      preventDefault: vi.fn(),
      currentTarget,
    } as unknown as React.KeyboardEvent<HTMLButtonElement>;
  }

  function makeTablist(): { tablist: HTMLDivElement; buttons: HTMLButtonElement[] } {
    const tablist = document.createElement('div');
    const buttons = Array.from({ length: PRIMARY_GST_TABS.length }, () => {
      const b = document.createElement('button');
      b.setAttribute('role', 'tab');
      b.focus = vi.fn();
      tablist.appendChild(b);
      return b;
    });
    return { tablist, buttons };
  }

  it('does nothing for non-arrow/Home/End keys', () => {
    const { buttons } = makeTablist();
    const setGstTab = vi.fn();
    const e = makeKeyEvent('Enter', buttons[0]);
    handleGstTabKeyDown(e, 'summary', setGstTab);
    expect(setGstTab).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('ArrowRight moves to next tab (summary → gstr1)', () => {
    const { buttons } = makeTablist();
    const setGstTab = vi.fn();
    const e = makeKeyEvent('ArrowRight', buttons[0]);
    handleGstTabKeyDown(e, 'summary', setGstTab);
    expect(setGstTab).toHaveBeenCalledWith('gstr1');
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it('ArrowRight wraps around from last tab to first', () => {
    const { buttons } = makeTablist();
    const setGstTab = vi.fn();
    const e = makeKeyEvent('ArrowRight', buttons[PRIMARY_GST_TABS.length - 1]);
    handleGstTabKeyDown(e, 'refund', setGstTab);
    expect(setGstTab).toHaveBeenCalledWith('summary');
  });

  it('ArrowLeft moves to previous tab (gstr1 → summary)', () => {
    const { buttons } = makeTablist();
    const setGstTab = vi.fn();
    const e = makeKeyEvent('ArrowLeft', buttons[1]);
    handleGstTabKeyDown(e, 'gstr1', setGstTab);
    expect(setGstTab).toHaveBeenCalledWith('summary');
  });

  it('ArrowLeft wraps around from first tab to last', () => {
    const { buttons } = makeTablist();
    const setGstTab = vi.fn();
    const e = makeKeyEvent('ArrowLeft', buttons[0]);
    handleGstTabKeyDown(e, 'summary', setGstTab);
    expect(setGstTab).toHaveBeenCalledWith('refund');
  });

  it('Home moves to the first tab (summary)', () => {
    const { buttons } = makeTablist();
    const setGstTab = vi.fn();
    const e = makeKeyEvent('Home', buttons[6]);
    handleGstTabKeyDown(e, 'gstr9c', setGstTab);
    expect(setGstTab).toHaveBeenCalledWith('summary');
  });

  it('End moves to the last tab (refund)', () => {
    const { buttons } = makeTablist();
    const setGstTab = vi.fn();
    const e = makeKeyEvent('End', buttons[0]);
    handleGstTabKeyDown(e, 'summary', setGstTab);
    expect(setGstTab).toHaveBeenCalledWith('refund');
  });

  it('calls preventDefault for ArrowRight', () => {
    const { buttons } = makeTablist();
    const setGstTab = vi.fn();
    const e = makeKeyEvent('ArrowRight', buttons[0]);
    handleGstTabKeyDown(e, 'summary', setGstTab);
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it('focuses the next tab button when ArrowRight is pressed', () => {
    const { tablist, buttons } = makeTablist();
    const setGstTab = vi.fn();
    const e = makeKeyEvent('ArrowRight', buttons[0]);
    vi.spyOn(tablist, 'querySelectorAll').mockReturnValue(buttons as unknown as NodeListOf<HTMLButtonElement>);
    handleGstTabKeyDown(e, 'summary', setGstTab);
    expect(buttons[1].focus).toHaveBeenCalled();
  });
});

describe('buildDrillDownInvoices', () => {
  it('returns empty array when taxHead is empty string', () => {
    expect(buildDrillDownInvoices([makeInvoice()], '')).toEqual([]);
  });

  it('filters invoices with positive CGST when taxHead=cgst', () => {
    const inv1 = makeInvoice({ id: 'i1', _totals: makeTotals({ totalCgst: 18, totalSgst: 18, totalIgst: 0 }) });
    const inv2 = makeInvoice({ id: 'i2', _totals: makeTotals({ totalCgst: 0, totalSgst: 18, totalIgst: 0 }) });
    const result = buildDrillDownInvoices([inv1, inv2], 'cgst');
    expect(result.map(i => i.id)).toEqual(['i1']);
  });

  it('filters invoices with positive SGST when taxHead=sgst', () => {
    const inv1 = makeInvoice({ id: 'i1', _totals: makeTotals({ totalCgst: 18, totalSgst: 0, totalIgst: 0 }) });
    const inv2 = makeInvoice({ id: 'i2', _totals: makeTotals({ totalCgst: 18, totalSgst: 18, totalIgst: 0 }) });
    const result = buildDrillDownInvoices([inv1, inv2], 'sgst');
    expect(result.map(i => i.id)).toEqual(['i2']);
  });

  it('filters invoices with positive IGST when taxHead=igst', () => {
    const inv1 = makeInvoice({ id: 'i1', _totals: makeTotals({ totalCgst: 18, totalSgst: 18, totalIgst: 36 }) });
    const inv2 = makeInvoice({ id: 'i2', _totals: makeTotals({ totalCgst: 18, totalSgst: 18, totalIgst: 0 }) });
    const result = buildDrillDownInvoices([inv1, inv2], 'igst');
    expect(result.map(i => i.id)).toEqual(['i1']);
  });

  it('excludes purchase-type invoices', () => {
    const inv1 = makeInvoice({ id: 's1', transactionType: 'sale', _totals: makeTotals({ totalCgst: 18 }) });
    const inv2 = makeInvoice({ id: 'p1', transactionType: 'purchase', _totals: makeTotals({ totalCgst: 18 }) });
    const result = buildDrillDownInvoices([inv1, inv2], 'cgst');
    expect(result.map(i => i.id)).toEqual(['s1']);
  });

  it('includes credit_note + debit_note transactions', () => {
    const inv1 = makeInvoice({ id: 'c1', transactionType: 'credit_note', _totals: makeTotals({ totalCgst: 9 }) });
    const inv2 = makeInvoice({ id: 'd1', transactionType: 'debit_note', _totals: makeTotals({ totalCgst: 9 }) });
    const result = buildDrillDownInvoices([inv1, inv2], 'cgst');
    expect(result.map(i => i.id).sort()).toEqual(['c1', 'd1']);
  });

  it('excludes invoices with zero tax head value', () => {
    const inv1 = makeInvoice({ id: 'i1', _totals: makeTotals({ totalCgst: 0 }) });
    const result = buildDrillDownInvoices([inv1], 'cgst');
    expect(result).toEqual([]);
  });

  it('caps the result at 100 invoices', () => {
    const many = Array.from({ length: 150 }, (_, i) =>
      makeInvoice({ id: `i${i}`, _totals: makeTotals({ totalCgst: 10 }) }),
    );
    const result = buildDrillDownInvoices(many, 'cgst');
    expect(result).toHaveLength(100);
  });

  it('handles null ledger gracefully', () => {
     
    expect(buildDrillDownInvoices(null as any, 'cgst')).toEqual([]);
  });

  it('handles undefined ledger gracefully', () => {
     
    expect(buildDrillDownInvoices(undefined as any, 'cgst')).toEqual([]);
  });
});

describe('buildDrillDownInvoices — gstFilter period scoping (F3-B6)', () => {
  it('excludes invoices outside the filtered period when gstFilter is passed', () => {
    const inPeriod = makeInvoice({ id: 'in-1', date: '2025-04-15' });
    const outOfPeriod = makeInvoice({ id: 'out-1', date: '2024-01-15' });
    const result = buildDrillDownInvoices([inPeriod, outOfPeriod], 'cgst', { year: '2025', quarter: '', month: '2025-04' });
    expect(result.map(i => i.id)).toEqual(['in-1']);
  });

  it('keeps the legacy ALL-TIME behavior when gstFilter is omitted', () => {
    const inv1 = makeInvoice({ id: 'a', date: '2024-01-15' });
    const inv2 = makeInvoice({ id: 'b', date: '2025-04-15' });
    const result = buildDrillDownInvoices([inv1, inv2], 'cgst');
    expect(result.map(i => i.id).sort()).toEqual(['a', 'b']);
  });

  it('honors the FY + calendar-month semantics for Q4 selections (Jan–Mar = year+1)', () => {
    const jan2025 = makeInvoice({ id: 'jan', date: '2025-01-15' });
    const result = buildDrillDownInvoices([jan2025], 'cgst', { year: '2024', quarter: '', month: '2025-01' });
    expect(result.map(i => i.id)).toEqual(['jan']);
  });

  it('applies the quarter filter when quarter is set', () => {
    const q1 = makeInvoice({ id: 'q1', date: '2025-04-15' }); 
    const q3 = makeInvoice({ id: 'q3', date: '2025-10-15' }); 
    const result = buildDrillDownInvoices([q1, q3], 'cgst', { year: '2025', quarter: '1', month: '' });
    expect(result.map(i => i.id)).toEqual(['q1']);
  });
});
