import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { persistIdbQuiet } from '@/services/persist';
import type { PersistToastFn } from '@/services/persist';
import { idb } from '@/services/idb';

type ToastCall = [string, string | undefined, Record<string, unknown> | undefined];

function flushMicrotasks(): Promise<void> {
  return Promise.resolve().then(() => Promise.resolve()).then(() => undefined);
}

function quotaError(): Error {
  return Object.assign(new Error('The quota has been exceeded'), {
    name: 'QuotaExceededError',
  });
}

describe('persistIdbQuiet', () => {
  let setSpy: ReturnType<typeof vi.spyOn>;
  let showToast: ReturnType<typeof vi.fn<PersistToastFn>>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    setSpy = vi.spyOn(idb, 'set');
    showToast = vi.fn<PersistToastFn>();
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    setSpy.mockRestore();
    warnSpy.mockRestore();
    vi.restoreAllMocks();
  });

  it('is fire-and-forget — returns undefined immediately (no promise)', () => {
    let resolveSet: (_v: undefined) => void = () => {};
    setSpy.mockImplementation(
      () => new Promise<void>((r) => { resolveSet = r; })
    );
    const result = persistIdbQuiet('k', { a: 1 }, showToast, 'test label');
    expect(result).toBeUndefined();
    resolveSet(undefined);
  });

  it('passes key + value straight through to idb.set', () => {
    setSpy.mockResolvedValue(undefined as never);
    persistIdbQuiet('smartbill_gst_payments_c1', { challans: [] }, showToast, 'GST payment challans');
    expect(setSpy).toHaveBeenCalledWith('smartbill_gst_payments_c1', { challans: [] });
  });

  it('successful write: NO toast, NO console.warn (silent by design)', async () => {
    setSpy.mockResolvedValue(undefined as never);
    persistIdbQuiet('k', 1, showToast, 'label');
    await flushMicrotasks();
    expect(showToast).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('QuotaExceededError → persistent error toast with label + guidance', async () => {
    setSpy.mockRejectedValue(quotaError());
    persistIdbQuiet('k', 1, showToast, 'GST payment challans');
    await flushMicrotasks();
    expect(showToast).toHaveBeenCalledTimes(1);
    const [msg, type, opts] = showToast.mock.calls[0] as ToastCall;
    expect(msg).toBe(
      'Storage limit reached! GST payment challans could not be saved. ' +
      'Export a backup and clear old records (Settings → Data Management).'
    );
    expect(type).toBe('error');
    expect(opts).toEqual({ persistent: true });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('QuotaExceededError WITHOUT a toast callback → console.warn fallback (no crash)', async () => {
    setSpy.mockRejectedValue(quotaError());
    persistIdbQuiet('k', 1, undefined, 'label');
    await flushMicrotasks();
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('non-quota Error → console.warn with the key + label (no toast)', async () => {
    setSpy.mockRejectedValue(new Error('SecurityError: storage denied'));
    persistIdbQuiet('smartbill_vouchers_c1', [], showToast, 'voucher data');
    await flushMicrotasks();
    expect(showToast).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const [prefix, err] = warnSpy.mock.calls[0] as unknown as [string, unknown];
    expect(prefix).toContain('[persist] idb.set("smartbill_vouchers_c1") failed (voucher data):');
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe('SecurityError: storage denied');
  });

  it('default label "panel data" is used when the label argument is omitted', async () => {
    setSpy.mockRejectedValue(new Error('boom'));
    persistIdbQuiet('k', 1, showToast);
    await flushMicrotasks();
    expect(warnSpy.mock.calls[0][0]).toContain('(panel data):');
  });

  it('non-Error rejection (plain string) → treated as non-quota → console.warn', async () => {
    setSpy.mockRejectedValue('plain string failure');
    persistIdbQuiet('k', 1, showToast, 'label');
    await flushMicrotasks();
    expect(showToast).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain('[persist] idb.set("k") failed (label):');
  });

  it('error name is read via instanceof Error (non-Error quota-like name must NOT toast)', async () => {
    setSpy.mockRejectedValue({ name: 'QuotaExceededError' });
    persistIdbQuiet('k', 1, showToast, 'label');
    await flushMicrotasks();
    expect(showToast).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});
