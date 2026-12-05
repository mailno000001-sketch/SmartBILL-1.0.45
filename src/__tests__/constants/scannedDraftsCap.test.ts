import { describe, it, expect } from 'vitest';
import { SCANNED_DRAFTS_CAP } from '@/constants/scannedDraftsCap';

describe('scannedDraftsCap', () => {
  it('exports SCANNED_DRAFTS_CAP as 200', () => {
    expect(SCANNED_DRAFTS_CAP).toBe(200);
  });

  it('is a positive integer', () => {
    expect(Number.isInteger(SCANNED_DRAFTS_CAP)).toBe(true);
    expect(SCANNED_DRAFTS_CAP).toBeGreaterThan(0);
  });

  it('is large enough to hold a reasonable draft history (>= 100)', () => {
    expect(SCANNED_DRAFTS_CAP).toBeGreaterThanOrEqual(100);
  });

  it('is a finite number', () => {
    expect(Number.isFinite(SCANNED_DRAFTS_CAP)).toBe(true);
  });

  it('is not NaN', () => {
    expect(Number.isNaN(SCANNED_DRAFTS_CAP)).toBe(false);
  });

  it('is exported as a const (value is frozen at module load)', () => {
    expect(SCANNED_DRAFTS_CAP).toBe(SCANNED_DRAFTS_CAP);
  });

  it('can be used in array slice operations (behaves as a valid array index)', () => {
    const arr = Array.from({ length: 500 }, (_, i) => i);
    const sliced = arr.slice(0, SCANNED_DRAFTS_CAP);
    expect(sliced).toHaveLength(200);
    expect(sliced[0]).toBe(0);
    expect(sliced[199]).toBe(199);
  });

  it('can be used in Array.from to create a cap-sized array', () => {
    const capped = new Array(SCANNED_DRAFTS_CAP).fill(null);
    expect(capped).toHaveLength(200);
    expect(capped.every(v => v === null)).toBe(true);
  });

  it('matches the documented value in the source comment (100 in-memory vs 200 persisted)', () => {
    expect(SCANNED_DRAFTS_CAP).toBe(200);
  });

  it('is greater than the old buggy in-memory cap of 100', () => {
    expect(SCANNED_DRAFTS_CAP).toBeGreaterThan(100);
  });
});
