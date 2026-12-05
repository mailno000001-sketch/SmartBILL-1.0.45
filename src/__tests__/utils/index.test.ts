import { describe, it, expect } from 'vitest';
import * as Utils from '@/utils/index';

describe('utils/index barrel', () => {
  it('re-exports safeNum from validation', () => {
    expect(typeof Utils.safeNum).toBe('function');
  });

  it('re-exports round2 from validation', () => {
    expect(typeof Utils.round2).toBe('function');
  });

  it('re-exports formatCurrency from format', () => {
    expect(typeof Utils.formatCurrency).toBe('function');
  });

  it('re-exports formatDate from format', () => {
    expect(typeof Utils.formatDate).toBe('function');
  });

  it('re-exports csvCell from csv', () => {
    expect(typeof Utils.csvCell).toBe('function');
  });

  it('re-exports deepClone from general', () => {
    expect(typeof Utils.deepClone).toBe('function');
  });

  it('re-exports uuid from general', () => {
    expect(typeof Utils.uuid).toBe('function');
  });

  it('re-exports getInvoiceTotals from gst-engine', () => {
    expect(typeof Utils.getInvoiceTotals).toBe('function');
  });

  it('re-exports getCachedTotals from gst-engine', () => {
    expect(typeof Utils.getCachedTotals).toBe('function');
  });

  it('re-exports generateNextInvoiceNumber from invoice-numbering', () => {
    expect(typeof Utils.generateNextInvoiceNumber).toBe('function');
  });

  it('re-exports getGstRateForHsn from gst', () => {
    expect(typeof Utils.getGstRateForHsn).toBe('function');
  });

  it('re-exports calculateGstr3b from gst-returns', () => {
    expect(typeof Utils.calculateGstr3b).toBe('function');
  });

  it('re-exports check180DayRule from itc-reversal', () => {
    expect(typeof Utils.check180DayRule).toBe('function');
  });

  it('re-exports generateJournalEntries from accounting', () => {
    expect(typeof Utils.generateJournalEntries).toBe('function');
  });

  it('re-exports canonicalEntryFields from scan-audit', () => {
    expect(typeof Utils.canonicalEntryFields).toBe('function');
  });

  it('re-exports createLruCache from lru-cache', () => {
    expect(typeof Utils.createLruCache).toBe('function');
  });

  it('re-exports derivePrintPalette from print-palette', () => {
    expect(typeof Utils.derivePrintPalette).toBe('function');
  });

  it('re-exports safeNum as a function that handles undefined', () => {
    expect(Utils.safeNum(undefined)).toBe(0);
    expect(Utils.safeNum(42)).toBe(42);
  });

  it('re-exports round2 as a function that rounds to 2 decimals', () => {
    expect(Utils.round2(1.005)).toBe(1.01);
  });
});
