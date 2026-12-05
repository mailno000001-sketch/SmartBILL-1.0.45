import { describe, it, expect } from 'vitest';
import {
  isInterState,
  GST_RATE_CONFIG,
  b2clThresholdFor,
  INDIAN_STATES,
  getGstRateForHsn,
  getStateCodeFromGst,
  getStateCodeFromPos,
  getStateOptions,
  validateGstin,
  validateVehicleNo,
  defaultGstFilingPeriod,
  fyRange} from '@/utils/gst';

describe('isInterState', () => {
  it('returns false for same state (intra-state)', () => {
    expect(isInterState('27ABCDE1234F1Z5', '27-Maharashtra')).toBe(false);
  });

  it('returns true for different states (inter-state)', () => {
    expect(isInterState('27ABCDE1234F1Z5', '29-Karnataka')).toBe(true);
  });

  it('returns null when sellerGst is empty', () => {
    expect(isInterState('', '27-Maharashtra')).toBe(null);
  });

  it('returns null when placeOfSupply is empty', () => {
    expect(isInterState('27ABCDE1234F1Z5', '')).toBe(null);
  });

  it('returns null for invalid GSTIN', () => {
    expect(isInterState('INVALID', '27-Maharashtra')).toBe(null);
  });

  it('handles placeOfSupply without state code prefix', () => {
    expect(isInterState('27ABCDE1234F1Z5', '29')).toBe(true);
    expect(isInterState('27ABCDE1234F1Z5', '27')).toBe(false);
  });

  it('returns true for export (placeOfSupply = Other Territory 96)', () => {
    expect(isInterState('27ABCDE1234F1Z5', '96-Other Territory')).toBe(true);
  });
});

describe('GST_RATE_CONFIG', () => {
  it('has correct statutory caps', () => {
    expect(GST_RATE_CONFIG.GST_RATE_MAX).toBe(100);
    expect(GST_RATE_CONFIG.TCS_RATE_MAX).toBe(1);   
    expect(GST_RATE_CONFIG.TDS_RATE_MAX).toBe(10);   
    expect(GST_RATE_CONFIG.B2CL_THRESHOLD_PRE_2024_08).toBe(250000);
    expect(GST_RATE_CONFIG.B2CL_THRESHOLD_FROM_2024_08).toBe(100000);
  });

  it('b2clThresholdFor: ₹2.5L before 2024-08-01, ₹1L on/after (Notification 12/2024-CT)', () => {
    expect(b2clThresholdFor('2024-07-31')).toBe(250000);
    expect(b2clThresholdFor('2024-08-01')).toBe(100000);
    expect(b2clThresholdFor('2025-01-15')).toBe(100000);
    expect(b2clThresholdFor('')).toBe(250000);
    expect(b2clThresholdFor('not-a-date')).toBe(250000);
  });

  it('has late fee configuration (Notification 19/2021-CT)', () => {
    expect(GST_RATE_CONFIG.LATE_FEE.NIL_PER_DAY_CGST).toBe(10);
    expect(GST_RATE_CONFIG.LATE_FEE.NIL_CAP_CGST).toBe(250);
    expect(GST_RATE_CONFIG.LATE_FEE.NON_NIL_PER_DAY_CGST).toBe(25);
    expect(GST_RATE_CONFIG.LATE_FEE.NON_NIL_CAP_CGST_DEFAULT).toBe(2500);
  });

  it('has turnover-tiered non-nil caps (no fabricated 15-day reduced tier)', () => {
    expect(GST_RATE_CONFIG.LATE_FEE.NON_NIL_TIERS).toEqual([
      { maxPrevTurnover: 15000000, capCgst: 1000 },   
      { maxPrevTurnover: 50000000, capCgst: 2500 },   
      { maxPrevTurnover: Infinity, capCgst: 5000 },   
    ]);
    expect((GST_RATE_CONFIG.LATE_FEE as Record<string, unknown>).NON_NIL_TIER1_DAYS).toBeUndefined();
    expect((GST_RATE_CONFIG.LATE_FEE as Record<string, unknown>).NON_NIL_REDUCED_PER_DAY_CGST).toBeUndefined();
    expect(GST_RATE_CONFIG.GSTR1_LATE_FEE.PER_DAY_CGST).toBe(25);
    expect(GST_RATE_CONFIG.GSTR1_LATE_FEE.CAP_CGST_AATO_LE_5CR).toBe(2000);
    expect(GST_RATE_CONFIG.GSTR1_LATE_FEE.CAP_CGST_AATO_GT_5CR).toBe(5000);
  });

  it('has interest rates (Section 50 CGST Act)', () => {
    expect(GST_RATE_CONFIG.INTEREST_RATE_LATE_ITC).toBe(0.18); 
    expect(GST_RATE_CONFIG.INTEREST_RATE_LATE_TAX).toBe(0.18); 
  });

  it('has Rule 37 / 43 configuration', () => {
    expect(GST_RATE_CONFIG.RULE_37_DAYS).toBe(180);
    expect(GST_RATE_CONFIG.CAPITAL_GOODS_USEFUL_LIFE_MONTHS).toBe(60);
  });

  it('has recon tolerance config', () => {
    expect(GST_RATE_CONFIG.RECON_TOLERANCE.FLOOR).toBe(1);
    expect(GST_RATE_CONFIG.RECON_TOLERANCE.RATE).toBe(0.00001);
    expect(GST_RATE_CONFIG.RECON_TOLERANCE.CEIL).toBe(100);
  });

  it('has wastage tolerance + default reorder level', () => {
    expect(GST_RATE_CONFIG.WASTAGE_TOLERANCE_PERCENT).toBe(5);
    expect(GST_RATE_CONFIG.DEFAULT_REORDER_LEVEL).toBe(5);
  });
});

describe('INDIAN_STATES', () => {
  it('contains Maharashtra (27) and Karnataka (29)', () => {
    expect(INDIAN_STATES['27']).toBe('Maharashtra');
    expect(INDIAN_STATES['29']).toBe('Karnataka');
  });

  it('includes Delhi (07) and Gujarat (24)', () => {
    expect(INDIAN_STATES['07']).toBe('Delhi');
    expect(INDIAN_STATES['24']).toBe('Gujarat');
  });

  it('includes Other Territory (96) for exports/SEZ', () => {
    expect(INDIAN_STATES['96']).toBe('Other Territory');
  });

  it('includes SEZ (97) and Foreign Territory (99)', () => {
    expect(INDIAN_STATES['97']).toContain('SEZ');
    expect(INDIAN_STATES['99']).toBe('Foreign Territory');
  });

  it('does NOT include retired code 25 (merged into 26 DNH & Daman & Diu)', () => {
    expect(INDIAN_STATES['25']).toBeUndefined();
    expect(INDIAN_STATES['26']).toBe('DNH & Daman & Diu');
  });

  it('has 38+ entries (01–38 + 96/97/99)', () => {
    expect(Object.keys(INDIAN_STATES).length).toBeGreaterThanOrEqual(38);
  });
});

describe('getGstRateForHsn', () => {
  it('returns the rate for a known 4-digit HSN (4804 = 5%)', () => {
    const r = getGstRateForHsn('4804');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(5);
  });

  it('returns the rate for a known 6-digit HSN', () => {
    const r = getGstRateForHsn('480411');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(5);
  });

  it('falls back to 4-digit prefix for unknown 6-digit', () => {
    const r = getGstRateForHsn('480499'); 
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(5);
  });

  it('returns null for invalid length (3 digits)', () => {
    expect(getGstRateForHsn('123')).toBeNull();
  });

  it('returns null for invalid length (5 digits)', () => {
    expect(getGstRateForHsn('12345')).toBeNull();
  });

  it('returns null for empty HSN', () => {
    expect(getGstRateForHsn('')).toBeNull();
  });

  it('returns null for unknown HSN', () => {
    expect(getGstRateForHsn('9999')).toBeNull();
  });

  it('augments result with cgst/sgst/igst split', () => {
    const r = getGstRateForHsn('4804');
    expect(r!.cgst).toBe(2.5); 
    expect(r!.sgst).toBe(2.5);
    expect(r!.igst).toBe(5);
  });

  it('handles cement HSN 2523 (28%)', () => {
    const r = getGstRateForHsn('2523');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(28);
  });

  it('returns 18% for plastic packaging (Ch 39)', () => {
    const r = getGstRateForHsn('3923');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(18);
  });

  it('returns 5% for GTA services (SAC 9965, RCM)', () => {
    const r = getGstRateForHsn('9965');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(5);
  });

  it('returns 12% for HSN 481910 (non-corrugated folding cartons / mono)', () => {
    const r = getGstRateForHsn('481910');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(12);
  });

  it('returns 12% for HSN 48191010 (non-corrugated folding cartons)', () => {
    const r = getGstRateForHsn('48191010');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(12);
    expect(r!.desc.toLowerCase()).toContain('non-corrugated');
  });

  it('returns 12% for HSN 48191090 (duplex boxes — non-corrugated)', () => {
    const r = getGstRateForHsn('48191090');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(12);
  });

  it('returns 5% for HSN 481920 (corrugated boxes — Sep-2025 reduction)', () => {
    const r = getGstRateForHsn('481920');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(5);
  });

  it('returns 5% for HSN 48192010 (corrugated boxes — food)', () => {
    const r = getGstRateForHsn('48192010');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(5);
  });

  it('returns 12% for HSN 4819 parent (conservative default — covers both 481910 12% and 481920 5%)', () => {
    const r = getGstRateForHsn('4819');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(12);
  });

  it('returns 18% for HSN 4818 (paper napkins / tissues / sanitary goods)', () => {
    const r = getGstRateForHsn('4818');
    expect(r).not.toBeNull();
    expect(r!.rate).toBe(18);
  });
});

describe('getStateCodeFromGst', () => {
  it('extracts the first 2 chars as state code', () => {
    expect(getStateCodeFromGst('27ABCDE1234F1Z5')).toBe('27');
    expect(getStateCodeFromGst('29XYZAB5678C1Z9')).toBe('29');
  });

  it('returns empty string for GSTIN not 15 chars', () => {
    expect(getStateCodeFromGst('')).toBe('');
    expect(getStateCodeFromGst('27ABC')).toBe('');
    expect(getStateCodeFromGst('27ABCDE1234F1Z5EXTRA')).toBe('');
  });

  it('returns empty string for null/undefined', () => {
    expect(getStateCodeFromGst(null as unknown as string)).toBe('');
    expect(getStateCodeFromGst(undefined as unknown as string)).toBe('');
  });
});

describe('getStateCodeFromPos', () => {
  it('extracts state code from "27-Maharashtra" format', () => {
    expect(getStateCodeFromPos('27-Maharashtra')).toBe('27');
    expect(getStateCodeFromPos('29-Karnataka')).toBe('29');
  });

  it('extracts state code from "27 Maharashtra" (space separator)', () => {
    expect(getStateCodeFromPos('27 Maharashtra')).toBe('27');
  });

  it('extracts state code from bare "27"', () => {
    expect(getStateCodeFromPos('27')).toBe('27');
  });

  it('resolves state name to code', () => {
    expect(getStateCodeFromPos('Maharashtra')).toBe('27');
    expect(getStateCodeFromPos('Karnataka')).toBe('29');
  });

  it('resolves "Jammu and Kashmir" to code 01', () => {
    expect(getStateCodeFromPos('Jammu and Kashmir')).toBe('01');
  });

  it('resolves "Andaman and Nicobar Islands" to code 35', () => {
    expect(getStateCodeFromPos('Andaman and Nicobar Islands')).toBe('35');
  });

  it('returns empty string for unknown state name', () => {
    expect(getStateCodeFromPos('Atlantis')).toBe('');
  });

  it('returns empty string for empty input', () => {
    expect(getStateCodeFromPos('')).toBe('');
  });

  it('rejects 3-digit codes (must be exactly 2 digits)', () => {
    expect(getStateCodeFromPos('277')).toBe('');
  });
});

describe('getStateOptions', () => {
  it('returns an array of {value, label} for all states', () => {
    const opts = getStateOptions();
    expect(opts.length).toBeGreaterThan(30);
    expect(opts[0]).toHaveProperty('value');
    expect(opts[0]).toHaveProperty('label');
  });

  it('value format is "CODE-NAME"', () => {
    const opts = getStateOptions();
    expect(opts[0].value).toMatch(/^\d{2}-.+$/);
  });
});

describe('validateGstin', () => {
  it('returns true for empty (treated as not provided)', () => {
    expect(validateGstin('')).toBe(true);
  });

  it('returns false for invalid format (wrong length)', () => {
    expect(validateGstin('27ABCDE1234F1Z')).toBe(false); 
    expect(validateGstin('INVALID')).toBe(false);
  });

  it('returns false for invalid entity code at position 5', () => {
    expect(validateGstin('27ABCDE1234F1Z5')).toBe(false);
  });

  it('returns false for missing Z at position 13', () => {
    expect(validateGstin('27AAACR5055K1Y5')).toBe(false);
  });
});

describe('validateVehicleNo', () => {
  it('returns true for standard format KA01AB1234', () => {
    expect(validateVehicleNo('KA01AB1234')).toBe(true);
    expect(validateVehicleNo('MH12CD5678')).toBe(true);
  });

  it('returns true for BH-series 22BH1234A1', () => {
    expect(validateVehicleNo('22BH1234A1')).toBe(true);
  });

  it('returns true for defence plates A123456', () => {
    expect(validateVehicleNo('A123456')).toBe(true);
  });

  it('returns true for diplomatic plates 100CD1', () => {
    expect(validateVehicleNo('100CD1')).toBe(true);
  });

  it('handles spaces (strips them)', () => {
    expect(validateVehicleNo('KA 01 AB 1234')).toBe(true);
  });

  it('returns false for empty input', () => {
    expect(validateVehicleNo('')).toBe(false);
  });

  it('returns false for clearly invalid format', () => {
    expect(validateVehicleNo('NOT-A-VEHICLE')).toBe(false);
  });
});

describe('defaultGstFilingPeriod', () => {
  it('uses the previous month while the day is <= 20', () => {
    expect(defaultGstFilingPeriod(new Date('2026-12-05T10:00:00'))).toEqual({ year: '2026', month: '11' });
    expect(defaultGstFilingPeriod(new Date('2026-12-20T23:59:00'))).toEqual({ year: '2026', month: '11' });
  });

  it('uses the current month after the 20th', () => {
    expect(defaultGstFilingPeriod(new Date('2026-12-21T00:00:00'))).toEqual({ year: '2026', month: '12' });
    expect(defaultGstFilingPeriod(new Date('2026-12-31T10:00:00'))).toEqual({ year: '2026', month: '12' });
  });

  it('rolls the year back on January days <= 20', () => {
    expect(defaultGstFilingPeriod(new Date('2027-01-05T10:00:00'))).toEqual({ year: '2026', month: '12' });
  });

  it('zero-pads the month', () => {
    expect(defaultGstFilingPeriod(new Date('2026-03-21T10:00:00')).month).toBe('03');
  });
});

describe('fyRange', () => {
  it('maps a financial-year label to Apr 1 – Mar 31 ISO dates', () => {
    expect(fyRange('2024-25')).toEqual(['2024-04-01', '2025-03-31']);
    expect(fyRange('2026-27')).toEqual(['2026-04-01', '2027-03-31']);
  });

  it('returns null for malformed labels', () => {
    expect(fyRange('')).toBe(null);
    expect(fyRange('2024')).toBe(null);
    expect(fyRange('24-25')).toBe(null);
    expect(fyRange('abcd-ef')).toBe(null);
  });
});
