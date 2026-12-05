import { describe, it, expect } from 'vitest';
import type {
  GstSummaryEntry,
  GstSummary,
  GstFilter,
  PurchaseStats,
  Gstr4OutwardDetail,
  LogAction,
  ShowToast,
  GstReportsPanelProps,
} from '@/components/smartbill/panels/gst/gstReportsTypes';
import type { Company, InvoiceItem } from '@/components/smartbill/panels/gst/gstReportsTypes';

describe('gstReportsTypes — module loads', () => {
  it('imports the GstSummaryEntry type without error', () => {
    const _check: GstSummaryEntry = {
      ym: '2025-04', cgst: 18, sgst: 18, igst: 0,
      taxable: 200, grand: 236, count: 1, totalTax: 36,
    };
    expect(_check).not.toBeNull();
    expect(_check.ym).toBe('2025-04');
  });

  it('imports the GstSummary type without error', () => {
    const _check: GstSummary = {
      totalCgst: 100, totalSgst: 100, totalIgst: 50, totalTax: 250,
      totalTaxable: 1000, totalGrand: 1250, totalPaid: 800,
      totalOutstanding: 450, monthlyArr: [], invoiceCount: 3,
    };
    expect(_check).not.toBeNull();
    expect(_check.invoiceCount).toBe(3);
  });

  it('GstSummary accepts the optional output* fields', () => {
    const _check: GstSummary = {
      totalCgst: 0, totalSgst: 0, totalIgst: 0, totalTax: 0,
      totalTaxable: 0, totalGrand: 0, totalPaid: 0,
      totalOutstanding: 0, monthlyArr: [], invoiceCount: 0,
      outputCgst: 100, outputSgst: 100, outputIgst: 50, outputTaxTotal: 250,
      outputPaid: 800, outputOutstanding: 450,
      inputPaid: 200, inputOutstanding: 100,
    };
    expect(_check.outputCgst).toBe(100);
    expect(_check.outputOutstanding).toBe(450);
  });

  it('imports the GstFilter type without error', () => {
    const _check: GstFilter = { year: '2025', quarter: 'Q1', month: '2025-04' };
    expect(_check).not.toBeNull();
    expect(_check.year).toBe('2025');
  });

  it('imports the PurchaseStats type without error', () => {
    const _check: PurchaseStats = {
      totalPurchases: 1000,
      totalItcCgst: 50, totalItcSgst: 50, totalItcIgst: 20, totalItc: 120,
      totalPaid: 500, totalOutstanding: 500, count: 4,
    };
    expect(_check).not.toBeNull();
    expect(_check.totalItc).toBe(120);
  });

  it('imports the Gstr4OutwardDetail type without error', () => {
    const _check: Gstr4OutwardDetail = {
      inum: 'INV-001', idt: '2025-04-15', txval: 1000,
      rate: 1, taxable: 1000, tax: 10, total: 1010,
    };
    expect(_check).not.toBeNull();
    expect(_check.inum).toBe('INV-001');
  });

  it('imports the LogAction type without error', () => {
    const calls: Array<{ action: string; entity: string; entityId: string; entityName: string; details?: string }> = [];
    const _check: LogAction = (action, entity, entityId, entityName, details) => {
      calls.push({ action, entity, entityId, entityName, details });
    };
    expect(_check).not.toBeNull();
    expect(typeof _check).toBe('function');
    _check('FILE', 'GSTR1', '2025-04', 'GSTR1 filed for 2025-04', 'Filed on 2025-04-20');
    expect(calls[0].action).toBe('FILE');
    expect(calls[0].entity).toBe('GSTR1');
  });

  it('imports the ShowToast type without error', () => {
    const calls: Array<{ msg: string; type?: string; opts?: { persistent?: boolean } }> = [];
    const _check: ShowToast = (msg, type, opts) => {
      calls.push({ msg, type, opts });
    };
    expect(_check).not.toBeNull();
    expect(typeof _check).toBe('function');
    _check('Hello', 'success', { persistent: true });
    expect(calls[0].msg).toBe('Hello');
    expect(calls[0].type).toBe('success');
  });

  it('imports the GstReportsPanelProps type without error', () => {
    const _check: GstReportsPanelProps = {
      gstSummary: {
        totalCgst: 0, totalSgst: 0, totalIgst: 0, totalTax: 0,
        totalTaxable: 0, totalGrand: 0, totalPaid: 0,
        totalOutstanding: 0, monthlyArr: [], invoiceCount: 0,
      },
      gstFilter: { year: '', quarter: '', month: '' },
      setGstFilter: () => {},
      gstTab: 'summary',
      setGstTab: () => {},
      purchaseStats: {
        totalPurchases: 0, totalItcCgst: 0, totalItcSgst: 0, totalItcIgst: 0,
        totalItc: 0, totalPaid: 0, totalOutstanding: 0, count: 0,
      },
      handleToggleItcVerified: () => {},
      activeCompany: {} as Company,
      showToast: () => {},
      navigateTo: () => {},
    };
    expect(_check).not.toBeNull();
    expect(_check.gstTab).toBe('summary');
  });

  it('GstReportsPanelProps accepts an optional logAction', () => {
    const _check: GstReportsPanelProps = {
      gstSummary: {
        totalCgst: 0, totalSgst: 0, totalIgst: 0, totalTax: 0,
        totalTaxable: 0, totalGrand: 0, totalPaid: 0,
        totalOutstanding: 0, monthlyArr: [], invoiceCount: 0,
      },
      gstFilter: { year: '', quarter: '', month: '' },
      setGstFilter: () => {},
      gstTab: 'summary',
      setGstTab: () => {},
      purchaseStats: {
        totalPurchases: 0, totalItcCgst: 0, totalItcSgst: 0, totalItcIgst: 0,
        totalItc: 0, totalPaid: 0, totalOutstanding: 0, count: 0,
      },
      handleToggleItcVerified: () => {},
      activeCompany: {} as Company,
      showToast: () => {},
      navigateTo: () => {},
      logAction: () => {},
    };
    expect(_check.logAction).toBeDefined();
  });

  it('re-exports the Company type from @/types', () => {
    const _check: Company = {
      id: 'c1', name: 'Acme', gstNo: '', panNo: '', udyogAadhaar: '',
      address: '', bankDetails: '', defaultNotes: '', terms: '',
      logo: null, ledger: [], parties: [], products: [], templates: [],
    };
    expect(_check).not.toBeNull();
    expect(_check.id).toBe('c1');
  });

  it('re-exports the InvoiceItem type from @/types', () => {
    const _check: InvoiceItem = {
      id: 'i1', description: 'Widget', hsn: '998314',
      quantity: 2, unit: 'Nos', price: 100,
      cgst: 9, sgst: 9, igst: 0, originalIndex: 1,
    };
    expect(_check).not.toBeNull();
    expect(_check.hsn).toBe('998314');
  });
});
