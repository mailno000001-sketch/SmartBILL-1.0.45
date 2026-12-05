import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/utils/gst-returns', () => ({
  calculateGstr3b: vi.fn(),
  calculateGstr9: vi.fn(),
  buildGstr1Json: vi.fn(),
  calculateGstr4: vi.fn(),
  calculateGstr9c: vi.fn(),
  calculateRefund: vi.fn(),
  reconcileWithPurchases: vi.fn(),
}));

vi.mock('@/utils/itc-reversal', () => ({
  check180DayRule: vi.fn(),
  calculateRule42Reversal: vi.fn(),
}));

import { _localeFormatterSupported } from '@/services/gst-calc-worker';
import * as gstReturns from '@/utils/gst-returns';
import * as itcReversal from '@/utils/itc-reversal';

function dispatch(data: unknown): Promise<void> {
  const handler = self.onmessage as
    | ((_e: MessageEvent) => Promise<void> | void)
    | null;
  if (!handler) return Promise.resolve();
  return Promise.resolve(handler(new MessageEvent('message', { data })));
}

describe('gst-calc-worker message routing', () => {
  let postMessageSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    postMessageSpy = vi.fn();
    vi.stubGlobal('postMessage', postMessageSpy);
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('routes gstr3b → calculateGstr3b and echoes reqId + result', async () => {
    vi.mocked(gstReturns.calculateGstr3b).mockResolvedValue({ total: 100 } as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr3b>>);
    const payload = { salesLedger: [1], purchaseLedger: [2], period: { year: '2024', month: '04' }, options: { filingDate: '2024-05-02', dueDate: '2024-04-20' } };
    await dispatch({ type: 'gstr3b', payload, reqId: 42 });
    expect(gstReturns.calculateGstr3b).toHaveBeenCalledWith([1], [2], payload.period, payload.options);
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr3b', reqId: 42, result: { total: 100 } });
  });

  it('routes gstr9 → calculateGstr9 with company (+ itcReversals forwarded, v43 H5)', async () => {
    vi.mocked(gstReturns.calculateGstr9).mockResolvedValue({ summary: 'ok' } as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr9>>);
    const payload = { salesLedger: [], purchaseLedger: [], fy: '2024-25', activeCompany: { id: 'c1' }, itcReversals: { cgst: 10, sgst: 0, igst: 0, cess: 0 } };
    await dispatch({ type: 'gstr9', payload, reqId: 7 });
    expect(gstReturns.calculateGstr9).toHaveBeenCalledWith([], [], '2024-25', { id: 'c1' }, { cgst: 10, sgst: 0, igst: 0, cess: 0 });
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr9', reqId: 7, result: { summary: 'ok' } });
  });

  it('routes gstr9c → calculateGstr9c with company (+ options.itcReversals forwarded, v43 H5)', async () => {
    vi.mocked(gstReturns.calculateGstr9c).mockResolvedValue({ recon: 'ok' } as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr9c>>);
    const payload = { salesLedger: [], purchaseLedger: [], fy: '2024-25', activeCompany: { id: 'c1' }, options: { itcReversals: { cgst: 5, sgst: 0, igst: 0, cess: 0 } } };
    await dispatch({ type: 'gstr9c', payload, reqId: 19 });
    expect(gstReturns.calculateGstr9c).toHaveBeenCalledWith([], [], '2024-25', { id: 'c1' }, { itcReversals: { cgst: 5, sgst: 0, igst: 0, cess: 0 } });
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr9c', reqId: 19, result: { recon: 'ok' } });
  });

  it('routes gstr1 → buildGstr1Json with gstin + period', async () => {
    vi.mocked(gstReturns.buildGstr1Json).mockResolvedValue({ b2b: [] } as unknown as Awaited<ReturnType<typeof gstReturns.buildGstr1Json>>);
    const payload = { ledger: [], gstin: '27ABCDE1234F1Z5', period: { year: '2024', month: '04' } };
    await dispatch({ type: 'gstr1', payload, reqId: 11 });
    expect(gstReturns.buildGstr1Json).toHaveBeenCalledWith([], '27ABCDE1234F1Z5', payload.period);
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr1', reqId: 11, result: { b2b: [] } });
  });

  it('routes gstr4 → calculateGstr4 with compositionRate', async () => {
    vi.mocked(gstReturns.calculateGstr4).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr4>>);
    const payload = { salesLedger: [], purchaseLedger: [], fy: '2024-25', compositionRate: 1, activeCompany: undefined };
    await dispatch({ type: 'gstr4', payload, reqId: 4 });
    expect(gstReturns.calculateGstr4).toHaveBeenCalledWith([], [], '2024-25', 1, undefined);
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr4', reqId: 4, result: {} });
  });

  it('routes itc180day → check180DayRule with purchases + options', async () => {
    vi.mocked(itcReversal.check180DayRule).mockResolvedValue([]);
    const payload = { purchases: [{ id: 'p1' }], options: { asOf: '2024-04-01' } };
    await dispatch({ type: 'itc180day', payload, reqId: 18 });
    expect(itcReversal.check180DayRule).toHaveBeenCalledWith([{ id: 'p1' }], payload.options);
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'itc180day', reqId: 18, result: [] });
  });

  it('routes rule42 → calculateRule42Reversal with turnover args', async () => {
    vi.mocked(itcReversal.calculateRule42Reversal).mockResolvedValue({ cgst: 10, sgst: 10, igst: 0 } as unknown as Awaited<ReturnType<typeof itcReversal.calculateRule42Reversal>>);
    const payload = { commonInputs: { cgst: 100, sgst: 100, igst: 0 }, exemptTurnover: 1000, totalTurnover: 10000 };
    await dispatch({ type: 'rule42', payload, reqId: 42 });
    expect(itcReversal.calculateRule42Reversal).toHaveBeenCalledWith(payload.commonInputs, 1000, 10000);
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'rule42', reqId: 42, result: { cgst: 10, sgst: 10, igst: 0 } });
  });

  it('routes refund → calculateRefund with type + data', async () => {
    vi.mocked(gstReturns.calculateRefund).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateRefund>>);
    const payload = { type: 'export', data: { igstPaid: 5000 } };
    await dispatch({ type: 'refund', payload, reqId: 99 });
    expect(gstReturns.calculateRefund).toHaveBeenCalledWith('export', { igstPaid: 5000 });
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'refund', reqId: 99, result: {} });
  });

  it('routes reconcile2b → reconcileWithPurchases with gstr2b + purchases', async () => {
    vi.mocked(gstReturns.reconcileWithPurchases).mockResolvedValue([] as unknown as Awaited<ReturnType<typeof gstReturns.reconcileWithPurchases>>);
    const payload = { gstr2b: [], purchases: [] };
    await dispatch({ type: 'reconcile2b', payload, reqId: 22 });
    expect(gstReturns.reconcileWithPurchases).toHaveBeenCalledWith([], []);
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'reconcile2b', reqId: 22, result: [] });
  });

  it('posts { type, reqId, error } when the calc function throws', async () => {
    vi.mocked(gstReturns.calculateGstr3b).mockRejectedValue(new Error('boom'));
    const payload = { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } };
    await dispatch({ type: 'gstr3b', payload, reqId: 5 });
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr3b', reqId: 5, error: 'boom' });
  });

  it('posts { type, reqId, error } when the calc function throws a non-Error object', async () => {
    vi.mocked(gstReturns.calculateGstr3b).mockRejectedValue('string error' as unknown as Error);
    const payload = { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } };
    await dispatch({ type: 'gstr3b', payload, reqId: 6 });
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr3b', reqId: 6, error: undefined });
  });

  it('posts { type, reqId, error } for unknown message type', async () => {
    await dispatch({ type: 'unknown-type', payload: {}, reqId: 3 });
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'unknown-type', reqId: 3, error: 'Unknown GST calculation type: unknown-type' });
  });

  it('locale assertion: _localeFormatterSupported returns true after a message (modern Node has full ICU)', async () => {
    vi.mocked(gstReturns.calculateGstr3b).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr3b>>);
    await dispatch({ type: 'gstr3b', payload: { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } }, reqId: 1 });
    expect(_localeFormatterSupported()).toBe(true);
  });

  it('awaits the async calc result before posting (no raw Promise posted)', async () => {
    let resolveFn: (_v: unknown) => void = () => undefined;
    vi.mocked(gstReturns.calculateGstr3b).mockImplementation(() => new Promise(resolve => { resolveFn = resolve; }) as unknown as ReturnType<typeof gstReturns.calculateGstr3b>);
    const payload = { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } };
    const dispatchP = dispatch({ type: 'gstr3b', payload, reqId: 77 });
    expect(postMessageSpy).not.toHaveBeenCalled();
    resolveFn({ done: true });
    await dispatchP;
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr3b', reqId: 77, result: { done: true } });
  });

  it('passes payload fields verbatim to the calc function (gstr9c)', async () => {
    vi.mocked(gstReturns.calculateGstr9c).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr9c>>);
    const payload = {
      salesLedger: [{ id: 's1' }],
      purchaseLedger: [{ id: 'p1' }],
      fy: '2023-24',
      activeCompany: { id: 'c9', name: 'Test Co' },
    };
    await dispatch({ type: 'gstr9c', payload, reqId: 8 });
    expect(gstReturns.calculateGstr9c).toHaveBeenCalledWith(
      [{ id: 's1' }], [{ id: 'p1' }], '2023-24', { id: 'c9', name: 'Test Co' }, undefined,
    );
  });

  it('passes payload fields verbatim to the calc function (gstr9)', async () => {
    vi.mocked(gstReturns.calculateGstr9).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr9>>);
    const payload = {
      salesLedger: [{ id: 's2' }],
      purchaseLedger: [{ id: 'p2' }],
      fy: '2022-23',
      activeCompany: { id: 'c2' },
    };
    await dispatch({ type: 'gstr9', payload, reqId: 9 });
    expect(gstReturns.calculateGstr9).toHaveBeenCalledWith(
      [{ id: 's2' }], [{ id: 'p2' }], '2022-23', { id: 'c2' }, undefined,
    );
  });

  it('passes payload fields verbatim to the calc function (gstr4)', async () => {
    vi.mocked(gstReturns.calculateGstr4).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr4>>);
    const payload = {
      salesLedger: [{ id: 's3' }],
      purchaseLedger: [{ id: 'p3' }],
      fy: '2021-22',
      compositionRate: 0.5,
      activeCompany: { id: 'c3' },
    };
    await dispatch({ type: 'gstr4', payload, reqId: 10 });
    expect(gstReturns.calculateGstr4).toHaveBeenCalledWith(
      [{ id: 's3' }], [{ id: 'p3' }], '2021-22', 0.5, { id: 'c3' },
    );
  });

  it('passes payload fields verbatim to the calc function (gstr1)', async () => {
    vi.mocked(gstReturns.buildGstr1Json).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.buildGstr1Json>>);
    const payload = {
      ledger: [{ id: 'l1' }],
      gstin: '29PQRST5678G1Z2',
      period: { year: '2024', month: '05' },
    };
    await dispatch({ type: 'gstr1', payload, reqId: 12 });
    expect(gstReturns.buildGstr1Json).toHaveBeenCalledWith(
      [{ id: 'l1' }], '29PQRST5678G1Z2', { year: '2024', month: '05' },
    );
  });

  it('passes payload fields verbatim to the calc function (itc180day)', async () => {
    vi.mocked(itcReversal.check180DayRule).mockResolvedValue([]);
    const payload = {
      purchases: [{ id: 'p4', invoiceDate: '2024-01-01' }],
      options: { asOf: '2024-07-01', thresholdDays: 180 },
    };
    await dispatch({ type: 'itc180day', payload, reqId: 13 });
    expect(itcReversal.check180DayRule).toHaveBeenCalledWith(
      [{ id: 'p4', invoiceDate: '2024-01-01' }],
      { asOf: '2024-07-01', thresholdDays: 180 },
    );
  });

  it('passes payload fields verbatim to the calc function (rule42)', async () => {
    vi.mocked(itcReversal.calculateRule42Reversal).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof itcReversal.calculateRule42Reversal>>);
    const payload = {
      commonInputs: { cgst: 50, sgst: 50, igst: 10 },
      exemptTurnover: 500,
      totalTurnover: 5000,
    };
    await dispatch({ type: 'rule42', payload, reqId: 14 });
    expect(itcReversal.calculateRule42Reversal).toHaveBeenCalledWith(
      { cgst: 50, sgst: 50, igst: 10 }, 500, 5000,
    );
  });

  it('passes payload fields verbatim to the calc function (refund)', async () => {
    vi.mocked(gstReturns.calculateRefund).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateRefund>>);
    const payload = {
      type: 'inverted_duty',
      data: { igstPaid: 7500, taxableValue: 50000 },
    };
    await dispatch({ type: 'refund', payload, reqId: 15 });
    expect(gstReturns.calculateRefund).toHaveBeenCalledWith('inverted_duty', { igstPaid: 7500, taxableValue: 50000 });
  });

  it('passes payload fields verbatim to the calc function (reconcile2b)', async () => {
    vi.mocked(gstReturns.reconcileWithPurchases).mockResolvedValue([] as unknown as Awaited<ReturnType<typeof gstReturns.reconcileWithPurchases>>);
    const payload = {
      gstr2b: [{ gstin: '27A...' }],
      purchases: [{ id: 'p5' }],
    };
    await dispatch({ type: 'reconcile2b', payload, reqId: 16 });
    expect(gstReturns.reconcileWithPurchases).toHaveBeenCalledWith([{ gstin: '27A...' }], [{ id: 'p5' }]);
  });

  it('handles a payload with undefined sub-fields (gstr9 with undefined activeCompany)', async () => {
    vi.mocked(gstReturns.calculateGstr9).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr9>>);
    const payload = { salesLedger: [], purchaseLedger: [], fy: '2024-25', activeCompany: undefined };
    await dispatch({ type: 'gstr9', payload, reqId: 17 });
    expect(gstReturns.calculateGstr9).toHaveBeenCalledWith([], [], '2024-25', undefined, undefined);
  });

  it('echoes reqId=0 correctly (falsy reqId)', async () => {
    vi.mocked(gstReturns.calculateGstr3b).mockResolvedValue({ ok: true } as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr3b>>);
    const payload = { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } };
    await dispatch({ type: 'gstr3b', payload, reqId: 0 });
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr3b', reqId: 0, result: { ok: true } });
  });

  it('echoes negative reqId correctly', async () => {
    vi.mocked(gstReturns.calculateGstr3b).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr3b>>);
    const payload = { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } };
    await dispatch({ type: 'gstr3b', payload, reqId: -1 });
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr3b', reqId: -1, result: {} });
  });

  it('echoes string reqId correctly', async () => {
    vi.mocked(gstReturns.calculateGstr3b).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr3b>>);
    const payload = { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } };
    await dispatch({ type: 'gstr3b', payload, reqId: 'abc-123' });
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr3b', reqId: 'abc-123', result: {} });
  });

  it('echoes the original message type even for unknown types', async () => {
    await dispatch({ type: 'foo-bar-baz', payload: {}, reqId: 99 });
    expect(postMessageSpy).toHaveBeenCalledWith({
      type: 'foo-bar-baz',
      reqId: 99,
      error: 'Unknown GST calculation type: foo-bar-baz',
    });
  });

  it('error message includes the unknown type verbatim', async () => {
    await dispatch({ type: 'very-specific-unknown-type', payload: {}, reqId: 1 });
    const call = postMessageSpy.mock.calls[0][0] as { error: string };
    expect(call.error).toContain('very-specific-unknown-type');
  });

  it('does NOT call any calc function for an unknown type', async () => {
    await dispatch({ type: 'totally-unknown', payload: {}, reqId: 2 });
    expect(gstReturns.calculateGstr3b).not.toHaveBeenCalled();
    expect(gstReturns.calculateGstr9).not.toHaveBeenCalled();
    expect(gstReturns.calculateGstr9c).not.toHaveBeenCalled();
    expect(gstReturns.buildGstr1Json).not.toHaveBeenCalled();
    expect(gstReturns.calculateGstr4).not.toHaveBeenCalled();
    expect(gstReturns.calculateRefund).not.toHaveBeenCalled();
    expect(gstReturns.reconcileWithPurchases).not.toHaveBeenCalled();
    expect(itcReversal.check180DayRule).not.toHaveBeenCalled();
    expect(itcReversal.calculateRule42Reversal).not.toHaveBeenCalled();
  });

  it('posts exactly one message per dispatch (no duplicate posts)', async () => {
    vi.mocked(gstReturns.calculateGstr3b).mockResolvedValue({} as unknown as Awaited<ReturnType<typeof gstReturns.calculateGstr3b>>);
    const payload = { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } };
    await dispatch({ type: 'gstr3b', payload, reqId: 33 });
    expect(postMessageSpy).toHaveBeenCalledTimes(1);
  });

  it('posts exactly one error message when the calc throws (no duplicate posts)', async () => {
    vi.mocked(gstReturns.calculateGstr3b).mockRejectedValue(new Error('fail'));
    const payload = { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } };
    await dispatch({ type: 'gstr3b', payload, reqId: 34 });
    expect(postMessageSpy).toHaveBeenCalledTimes(1);
  });

  it('handles a thrown object with no .message property (error becomes undefined)', async () => {
    vi.mocked(gstReturns.calculateGstr3b).mockRejectedValue({ code: 500 } as unknown as Error);
    const payload = { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } };
    await dispatch({ type: 'gstr3b', payload, reqId: 35 });
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'gstr3b', reqId: 35, error: undefined });
  });
});

describe('gst-calc-worker locale assertion (en-IN unsupported)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('sets _localeFormatterSupported=false and warns when Intl.NumberFormat throws on en-IN', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('Intl', {
      ...globalThis.Intl,
      NumberFormat: vi.fn().mockImplementation(() => {
        throw new RangeError('Incorrect locale information provided');
      }),
    });

    vi.resetModules();
    vi.doMock('@/utils/gst-returns', () => ({
      calculateGstr3b: vi.fn(async () => ({ ok: true })),
      calculateGstr9: vi.fn(),
      buildGstr1Json: vi.fn(),
      calculateGstr4: vi.fn(),
      calculateGstr9c: vi.fn(),
      calculateRefund: vi.fn(),
      reconcileWithPurchases: vi.fn(),
    }));
    vi.doMock('@/utils/itc-reversal', () => ({
      check180DayRule: vi.fn(),
      calculateRule42Reversal: vi.fn(),
    }));

    const postMessageSpy2 = vi.fn();
    vi.stubGlobal('postMessage', postMessageSpy2);

    const workerMod = await import('@/services/gst-calc-worker');
    const handler = self.onmessage as ((_e: MessageEvent) => Promise<void> | void) | null;
    expect(handler).not.toBeNull();
    if (handler) {
      await Promise.resolve(handler(new MessageEvent('message', {
        data: { type: 'gstr3b', payload: { salesLedger: [], purchaseLedger: [], period: { year: '2024', month: '04' } }, reqId: 1 },
      })));
    }
    expect(workerMod._localeFormatterSupported()).toBe(false);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Intl.NumberFormat does not support en-IN"),
    );
  });
});
