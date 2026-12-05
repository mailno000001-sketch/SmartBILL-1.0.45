import { describe, it, expect, vi } from 'vitest';
import { safeNum, round2, validateGSTIN, validatePAN, fieldError } from '@/utils/validation';

describe('safeNum', () => {
  it('returns 0 for null/undefined/empty', () => {
    expect(safeNum(null)).toBe(0);
    expect(safeNum(undefined)).toBe(0);
    expect(safeNum('')).toBe(0);
  });

  it('parses numbers correctly', () => {
    expect(safeNum(42)).toBe(42);
    expect(safeNum('42')).toBe(42);
    expect(safeNum(3.14)).toBe(3.14);
    expect(safeNum('3.14')).toBe(3.14);
  });

  it('returns 0 for non-numeric strings', () => {
    expect(safeNum('abc')).toBe(0);
    expect(safeNum({} as unknown)).toBe(0);
    expect(safeNum([] as unknown)).toBe(0);
  });

  it('handles negative numbers', () => {
    expect(safeNum(-5)).toBe(-5);
    expect(safeNum('-5')).toBe(-5);
  });

  it('returns 0 for Symbol input (line 65: typeof === "symbol")', () => {
    expect(safeNum(Symbol('test'))).toBe(0);
    expect(safeNum(Symbol('') as unknown)).toBe(0);
    expect(safeNum(Symbol.iterator as unknown)).toBe(0);
  });

  it('returns 0 for BigInt input (line 65: typeof === "bigint")', () => {
    expect(safeNum(0n)).toBe(0);
    expect(safeNum(42n)).toBe(0);
    expect(safeNum(99999999999999999999n)).toBe(0);
    expect(safeNum(-123n)).toBe(0);
  });
});

describe('round2', () => {
  it('rounds to 2 decimal places', () => {
    expect(round2(3.14159)).toBe(3.14);
    expect(round2(3.145)).toBe(3.15);
    expect(round2(3.1)).toBe(3.1);
    expect(round2(3)).toBe(3);
  });

  it('handles edge cases', () => {
    expect(round2(0)).toBe(0);
    expect(round2(NaN)).toBe(0);
    expect(round2(Infinity)).toBe(0);
  });

  it('handles the 1.005 rounding issue (IEEE 754 bias)', () => {
    expect(round2(1.005)).toBe(1.01);
  });
});

describe('validateGSTIN', () => {
  it('validates a correct GSTIN (format + checksum)', () => {
    const result = validateGSTIN('27ABCFD1234F1ZX');
    expect(result.format).toBe(true);
    expect(result.checksum).toBe(true);
    expect(result.valid).toBe(true);
  });

  it('rejects too-short GSTIN', () => {
    const result = validateGSTIN('27ABCFD1234');
    expect(result.valid).toBe(false);
    expect(result.format).toBe(false);
  });

  it('rejects GSTIN with wrong checksum (format passes, checksum fails)', () => {
    const result = validateGSTIN('27ABCFD1234F1Z5');
    expect(result.format).toBe(true);
    expect(result.checksum).toBe(false);
    expect(result.valid).toBe(false);
  });

  it('treats empty string as "not provided" (valid=true)', () => {
    const result = validateGSTIN('');
    expect(result.valid).toBe(true);
  });

  it('treats null/undefined as "not provided" (valid=true)', () => {
    expect(validateGSTIN(null as unknown as string).valid).toBe(true);
    expect(validateGSTIN(undefined as unknown as string).valid).toBe(true);
  });

  it('rejects GSTIN containing non-alphanumeric characters before checksum validation', () => {
    const r1 = validateGSTIN('27ABCDE1234F1!X');  
    expect(r1.format).toBe(false);
    expect(r1.checksum).toBe(false);  
    expect(r1.valid).toBe(false);

    const r2 = validateGSTIN('27ABCDE1234F1@X');
    expect(r2.format).toBe(false);
    expect(r2.checksum).toBe(false);
    expect(r2.valid).toBe(false);

    const r3 = validateGSTIN('27ABCDE1234F1~X');
    expect(r3.format).toBe(false);
    expect(r3.checksum).toBe(false);
    expect(r3.valid).toBe(false);

  });

  it('line 14: returns "" from calculateGstinChecksum when a char is not in GSTIN_CHARS', () => {
    const origTest = RegExp.prototype.test;
    const spy = vi.spyOn(RegExp.prototype, 'test').mockImplementation(function (this: RegExp, s: string) {
      if (typeof s === 'string' && s === '27ABCDE1234F1!X') return true;
      return origTest.call(this, s);
    });
    try {
      const r = validateGSTIN('27ABCDE1234F1!X');
      expect(r.format).toBe(true);
      expect(r.checksum).toBe(false);
      expect(r.valid).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('validatePAN', () => {
  it('validates a correct PAN', () => {
    expect(validatePAN('ABCDE1234F')).toBe(true);
  });

  it('rejects too-short PAN', () => {
    expect(validatePAN('ABCDE123')).toBe(false);
  });

  it('treats empty string as "not provided" (valid=true)', () => {
    expect(validatePAN('')).toBe(true);
  });
});

describe('fieldError', () => {
  it('returns null for undefined/null values', () => {
    expect(fieldError(undefined, () => true)).toBe(null);
    expect(fieldError(null, () => true)).toBe(null);
  });

  it('returns "valid" when validator returns true', () => {
    expect(fieldError('test', () => true)).toBe('valid');
  });

  it('returns "invalid" when validator returns false', () => {
    expect(fieldError('test', () => false)).toBe('invalid');
  });

  it('returns "invalid" when validator returns { valid: false }', () => {
    expect(fieldError('test', () => ({ valid: false }))).toBe('invalid');
  });

  it('returns "valid" when validator returns { valid: true }', () => {
    expect(fieldError('test', () => ({ valid: true }))).toBe('valid');
  });
});
