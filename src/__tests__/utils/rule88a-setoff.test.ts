import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { applyRule88aSetoff, RULE_88A_OPTIMAL_FROM_PERIOD } from '@/utils/gst-returns';
import { round2 } from '@/utils/validation';
import type { TaxRow } from '@/utils/gst-returns';

const Z: TaxRow = { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };
const totalCash = (r: { netPayable: TaxRow }): number =>
  round2(r.netPayable.cgst + r.netPayable.sgst + r.netPayable.igst + r.netPayable.cess);

describe('applyRule88aSetoff — the spec example (v1.0.42 item 2.2)', () => {
  it('IGST 100, no IGST liability, C=S=100, CGST credit 100, SGST credit 0 → zero cash', () => {
    const output: TaxRow = { ...Z, cgst: 100, sgst: 100 };
    const itc: TaxRow = { ...Z, igst: 100, cgst: 100 };
    const legacy = applyRule88aSetoff(output, itc, { period: '2026-10' });
    const optimal = applyRule88aSetoff(output, itc, { period: '2026-11' });
    expect(totalCash(legacy)).toBe(100);
    expect(totalCash(optimal)).toBe(0);
    expect(legacy.closingItc.cgst).toBe(100);
    expect(optimal.closingItc.cgst).toBe(0);
    expect(optimal.closingItc.igst).toBe(0);
  });
});

describe('applyRule88aSetoff — period gate (v1.0.42 item 2.2)', () => {
  it('RULE_88A_OPTIMAL_FROM_PERIOD is the first period not yet due (2026-11)', () => {
    expect(RULE_88A_OPTIMAL_FROM_PERIOD).toBe('2026-11');
  });

  it('periods before the gate keep the LEGACY order verbatim', () => {
    const output: TaxRow = { ...Z, igst: 50, cgst: 100, sgst: 100 };
    const itc: TaxRow = { ...Z, igst: 150 };
    const r = applyRule88aSetoff(output, itc, { period: '2026-10' });
    expect(r.itcUsed.igst).toBe(50);
    expect(r.itcUsed.cgst).toBe(100);
    expect(r.itcUsed.sgst).toBe(0);
    expect(r.netPayable.sgst).toBe(100);
  });

  it('the gate period itself and undated calls use the optimal split', () => {
    const output: TaxRow = { ...Z, cgst: 100, sgst: 100 };
    const itc: TaxRow = { ...Z, igst: 100, cgst: 100 };
    const atGate = applyRule88aSetoff(output, itc, { period: RULE_88A_OPTIMAL_FROM_PERIOD });
    const undated = applyRule88aSetoff(output, itc);
    expect(totalCash(atGate)).toBe(0);
    expect(totalCash(undated)).toBe(0);
  });
});

describe('applyRule88aSetoff — fast-check properties (v1.0.42 item 2.2)', () => {
  const arbAmount = fc.integer({ min: 0, max: 100000 });
  const arbPair = fc.record({
    outIgst: arbAmount, outCgst: arbAmount, outSgst: arbAmount,
    itcIgst: arbAmount, itcCgst: arbAmount, itcSgst: arbAmount,
  });
  const asRows = (v: {
    outIgst: number; outCgst: number; outSgst: number;
    itcIgst: number; itcCgst: number; itcSgst: number;
  }) => ({
    output: { ...Z, igst: v.outIgst, cgst: v.outCgst, sgst: v.outSgst } as TaxRow,
    itc: { ...Z, igst: v.itcIgst, cgst: v.itcCgst, sgst: v.itcSgst } as TaxRow,
  });

  it('optimized cash ≤ legacy cash, always', () => {
    fc.assert(fc.property(arbPair, (v) => {
      const { output, itc } = asRows(v);
      const legacy = applyRule88aSetoff(output, itc, { period: '2026-10' });
      const optimal = applyRule88aSetoff(output, itc, { period: '2026-11' });
      expect(totalCash(optimal)).toBeLessThanOrEqual(totalCash(legacy) + 0.011);
    }), { numRuns: 800 });
  });

  it('IGST credit is exhausted against available liability before CGST/SGST credit is used', () => {
    fc.assert(fc.property(arbPair, (v) => {
      const { output, itc } = asRows(v);
      const r = applyRule88aSetoff(output, itc, { period: '2026-11' });
      const expectedClosingIgst = Math.max(0, v.itcIgst - v.outIgst - (v.outCgst + v.outSgst));
      expect(r.closingItc.igst).toBeCloseTo(expectedClosingIgst, 1);
    }), { numRuns: 800 });
  });

  it('no CGST↔SGST cross-use: a head\'s cash is never below liability minus credits that may legally pay it', () => {
    fc.assert(fc.property(arbPair, (v) => {
      const { output, itc } = asRows(v);
      const r = applyRule88aSetoff(output, itc, { period: '2026-11' });
      const cgstFloor = Math.max(0, v.outCgst - v.itcCgst - v.itcIgst);
      expect(r.netPayable.cgst).toBeGreaterThanOrEqual(cgstFloor - 0.011);
      const sgstFloor = Math.max(0, v.outSgst - v.itcSgst - v.itcIgst);
      expect(r.netPayable.sgst).toBeGreaterThanOrEqual(sgstFloor - 0.011);
      const igstFloor = Math.max(0, v.outIgst - v.itcIgst - v.itcCgst - v.itcSgst);
      expect(r.netPayable.igst).toBeGreaterThanOrEqual(igstFloor - 0.011);
      expect(r.itcUsed.cgst).toBeLessThanOrEqual(v.outCgst + 0.011);
      expect(r.itcUsed.sgst).toBeLessThanOrEqual(v.outSgst + 0.011);
      expect(r.itcUsed.igst).toBeLessThanOrEqual(v.outIgst + 0.011);
    }), { numRuns: 800 });
  });

  it('amounts are conserved: per head, used + payable === output; credits split used/closing', () => {
    fc.assert(fc.property(arbPair, (v) => {
      const { output, itc } = asRows(v);
      const r = applyRule88aSetoff(output, itc, { period: '2026-11' });
      expect(r.itcUsed.cgst + r.netPayable.cgst).toBeCloseTo(v.outCgst, 1);
      expect(r.itcUsed.sgst + r.netPayable.sgst).toBeCloseTo(v.outSgst, 1);
      expect(r.itcUsed.igst + r.netPayable.igst).toBeCloseTo(v.outIgst, 1);
      const creditsIn = v.itcIgst + v.itcCgst + v.itcSgst;
      const usedTotal = r.itcUsed.cgst + r.itcUsed.sgst + r.itcUsed.igst;
      const closingTotal = r.closingItc.cgst + r.closingItc.sgst + r.closingItc.igst;
      expect(usedTotal + closingTotal).toBeCloseTo(creditsIn, 1);
    }), { numRuns: 800 });
  });
});
