import { describe, it, expect } from 'vitest';
import * as smartbillUtils from '@/utils/smartbill-utils';

describe('utils/smartbill-utils barrel', () => {
  it('re-exports from ./validation', () => {
    expect(typeof smartbillUtils.validateGSTIN).toBe('function');
    expect(typeof smartbillUtils.validatePAN).toBe('function');
  });

  it('re-exports from ./format', () => {
    expect(typeof smartbillUtils.formatCurrency).toBe('function');
    expect(typeof smartbillUtils.formatDate).toBe('function');
  });

  it('re-exports from ./csv', () => {
    expect(typeof smartbillUtils.csvCell).toBe('function');
    expect(typeof smartbillUtils.downloadCsv).toBe('function');
  });

  it('re-exports from ./ai-extraction', () => {
    expect(typeof smartbillUtils.getV).toBe('function');
    expect(typeof smartbillUtils.extractNum).toBe('function');
  });

  it('re-exports from ./general', () => {
    expect(typeof smartbillUtils.uuid).toBe('function');
    expect(typeof smartbillUtils.deepClone).toBe('function');
  });

  it('re-exports from ./gst-engine', () => {
    expect(typeof smartbillUtils.getInvoiceTotals).toBe('function');
    expect(typeof smartbillUtils.getCachedTotals).toBe('function');
  });

  it('re-exports from ./invoice-numbering', () => {
    expect(typeof smartbillUtils.generateNextInvoiceNumber).toBe('function');
    expect(typeof smartbillUtils.checkDuplicateInvoice).toBe('function');
  });

  it('does NOT re-export from ./gst (that comes from utils/index)', () => {
    expect((smartbillUtils as Record<string, unknown>).getGstRateForHsn).toBeUndefined();
  });
});
