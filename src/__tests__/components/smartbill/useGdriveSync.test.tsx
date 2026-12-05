import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { Company, Invoice, Expense, GdriveState } from '@/types';
import { idb } from '@/services';

const engineMock = vi.hoisted(() => ({
  configure: vi.fn(),
  syncNow: vi.fn(async () => 'up-to-date' as const),
  setCallbacks: vi.fn(),
  clearCallbacks: vi.fn(),
  subscribe: vi.fn(() => () => {}),
  reset: vi.fn(),
  canAuthenticate: vi.fn(() => true),
}));
vi.mock('@/components/smartbill/gdriveSyncEngine', () => ({
  gdriveSyncEngine: engineMock,
  SYNC_POLL_INTERVAL_MS: 120_000,
}));

import { useGdriveSync } from '@/components/smartbill/useGdriveSync';
import { gdriveSyncEngine } from '@/components/smartbill/gdriveSyncEngine';
import { useAppShellStore } from '@/components/smartbill/useAppShellStore';

const makeCompany = (id: string, name: string, over: Partial<Company> = {}): Company =>
  ({ id, name, gstNo: '', address: '', ledger: [], parties: [], products: [], templates: [], ...over } as Company);

const makeGdriveState = (over: Partial<GdriveState> = {}): GdriveState => ({
  loading: false,
  error: null,
  clientId: 'cid',
  signedIn: true,
  autoBackup: false,
  syncEnabled: true,
  lastBackup: null,
  lastSyncAt: null,
  syncStatus: 'disabled',
  backups: [],
  ...over,
});

const makeArgs = (over: Partial<Parameters<typeof useGdriveSync>[0]> = {}) => ({
  isAppLoading: false,
  gdriveState: makeGdriveState(),
  setGdriveState: vi.fn(),
  companies: {} as Record<string, Company>,
  setCompanies: vi.fn(),
  setExpenses: vi.fn(),
  setAuditLog: vi.fn(),
  setFyArchives: vi.fn(),
  syncChannelRef: { current: null } as unknown as React.MutableRefObject<BroadcastChannel | null>,
  showToast: vi.fn(),
  ...over,
});

const registeredCallbacks = () => {
  expect(engineMock.setCallbacks).toHaveBeenCalled();
  return engineMock.setCallbacks.mock.calls[0][0] as {
    applyRemote: (_p: Record<string, unknown>, _mode: 'replace' | 'merge') => Promise<{ companies: number; replaced: boolean; contentChecksum: string }>;
    onEvent: (_e: Record<string, unknown>) => void;
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  useAppShellStore.getState().setRuntime({ syncStatus: 'disabled', lastSyncAt: null, syncEnabled: false });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useGdriveSync', () => {
  it('1. configures the engine with enabled = syncEnabled AND a configured clientId', () => {
    renderHook(() => useGdriveSync(makeArgs()));
    expect(gdriveSyncEngine.configure).toHaveBeenCalledWith(true, 'cid');
    const { rerender } = renderHook(
      props => useGdriveSync(props),
      { initialProps: makeArgs() },
    );
    rerender(makeArgs({ gdriveState: makeGdriveState({ signedIn: false }) }));
    expect(gdriveSyncEngine.configure).toHaveBeenLastCalledWith(true, 'cid');
    rerender(makeArgs({ gdriveState: makeGdriveState({ syncEnabled: false, signedIn: true }) }));
    expect(gdriveSyncEngine.configure).toHaveBeenLastCalledWith(false, 'cid');
    rerender(makeArgs({ gdriveState: makeGdriveState({ syncEnabled: true, clientId: '' }) }));
    expect(gdriveSyncEngine.configure).toHaveBeenLastCalledWith(false, undefined);
  });

  it('2. applyRemote("replace"): remote replaces local (durable IDB write + React state + kv)', async () => {
    await idb.set('smartbill_companies', { 'c-local': makeCompany('c-local', 'Home PC Co') });
    await idb.set('smartbill_expenses', [{ id: 'e-local', amount: 1 } as Expense]);
    const args = makeArgs({ companies: { 'c-local': makeCompany('c-local', 'Home PC Co') } });
    renderHook(() => useGdriveSync(args));
    const { applyRemote } = registeredCallbacks();
    const payload = {
      version: '2.1',
      checksum: 'abc',
      companies: { 'c-remote': makeCompany('c-remote', 'Office PC Co', { ledger: [{ id: 'inv-1', date: '2026-01-01' } as Invoice] }) },
      activeCompanyId: 'c-remote',
      kv: { smartbill_expenses: [{ id: 'e-remote', amount: 2 } as Expense] },
    };
    const result = await applyRemote(payload, 'replace');
    expect(result.replaced).toBe(true);
    expect(result.companies).toBe(1);
    await waitFor(async () => {
      const blob = await idb.get<Record<string, Company>>('smartbill_companies');
      expect(Object.keys(blob || {})).toEqual(['c-remote']);
    });
    await waitFor(async () => {
      const expenses = await idb.get<Expense[]>('smartbill_expenses');
      expect(expenses).toEqual([{ id: 'e-remote', amount: 2 }]);
    });
    expect(args.setExpenses).toHaveBeenCalledWith([{ id: 'e-remote', amount: 2 }]);
    expect(args.setCompanies).toHaveBeenCalled();
  });

  it('3. applyRemote("merge"): local + remote both survive (union)', async () => {
    await idb.set('smartbill_companies', {
      'c-local': makeCompany('c-local', 'Home PC Co', { _updatedAt: 500, ledger: [{ id: 'inv-local' } as Invoice] }),
    });
    await idb.set('smartbill_expenses', [{ id: 'e-local', amount: 1 } as Expense]);
    const args = makeArgs({
      companies: { 'c-local': makeCompany('c-local', 'Home PC Co', { _updatedAt: 500, ledger: [{ id: 'inv-local' } as Invoice] }) },
    });
    renderHook(() => useGdriveSync(args));
    const { applyRemote } = registeredCallbacks();
    const payload = {
      version: '2.1',
      checksum: 'abc',
      companies: { 'c-remote': makeCompany('c-remote', 'Office PC Co', { ledger: [{ id: 'inv-remote' } as Invoice] }) },
      activeCompanyId: 'c-remote',
      kv: { smartbill_expenses: [{ id: 'e-remote', amount: 2, updatedAt: 100 } as Expense] },
    };
    const result = await applyRemote(payload, 'merge');
    expect(result.replaced).toBe(false);
    await waitFor(async () => {
      const blob = await idb.get<Record<string, Company>>('smartbill_companies');
      expect(Object.keys(blob || {}).sort()).toEqual(['c-local', 'c-remote']);
      const invoices = await (await import('@/services')).invoicesStore.loadByCompany('c-local');
      expect(invoices.map(i => i.id)).toEqual(['inv-local']);
      const expenses = await idb.get<Expense[]>('smartbill_expenses');
      expect((expenses || []).map(e => e.id).sort()).toEqual(['e-local', 'e-remote']);
    });
  });

  it('4. lifecycle events → toast notifications + status-bar publication', () => {
    const args = makeArgs({ gdriveState: makeGdriveState({ signedIn: false }) });
    renderHook(() => useGdriveSync(args));
    const { onEvent } = registeredCallbacks();
    act(() => { onEvent({ type: 'pushed', at: 1000, rev: 3, reason: 'local-change' }); });
    expect(args.showToast).toHaveBeenCalledWith('Changes synced to Google Drive.', 'success');
    expect(args.setGdriveState).toHaveBeenCalledWith(expect.any(Function));
    expect(useAppShellStore.getState().syncStatus).toBe('idle');
    expect(useAppShellStore.getState().lastSyncAt).toBe(1000);
    const updater = args.setGdriveState.mock.calls.at(-1)[0] as (_prev: GdriveState) => GdriveState;
    expect(updater(makeGdriveState({ signedIn: false })).signedIn).toBe(true);

    act(() => { onEvent({ type: 'pulled', at: 2000, companies: 2, reason: 'launch' }); });
    expect(args.showToast).toHaveBeenCalledWith('Data updated from Google Drive — 2 companies now up to date.', 'success');

    act(() => { onEvent({ type: 'error', at: 3000, phase: 'auth', message: 're-auth needed' }); });
    expect(args.showToast).toHaveBeenCalledWith('Google Drive sync needs your attention: re-auth needed', 'error', expect.objectContaining({ persistent: true }));
    expect(useAppShellStore.getState().syncStatus).toBe('error');

    act(() => { onEvent({ type: 'up-to-date', at: 4000, reason: 'launch' }); });
    expect(args.showToast).toHaveBeenCalledWith('Your data is up to date with Google Drive.', 'info');
  });

  it('5. launch pull: fires once after the initial load completes (sync enabled)', async () => {
    vi.useFakeTimers();
    const { rerender } = renderHook(
      props => useGdriveSync(props),
      { initialProps: makeArgs({ isAppLoading: true }) },
    );
    expect(gdriveSyncEngine.syncNow).not.toHaveBeenCalled();
    rerender(makeArgs({ isAppLoading: false }));
    act(() => { vi.advanceTimersByTime(2000); });
    expect(gdriveSyncEngine.syncNow).toHaveBeenCalledWith('launch');
    rerender(makeArgs({ isAppLoading: false }));
    act(() => { vi.advanceTimersByTime(5000); });
    expect(gdriveSyncEngine.syncNow).toHaveBeenCalledTimes(1);
  });

  it('6. poll clock: the 2-minute interval drives remote checks while enabled', async () => {
    vi.useFakeTimers();
    renderHook(() => useGdriveSync(makeArgs()));
    act(() => { vi.advanceTimersByTime(120_000); });
    expect(gdriveSyncEngine.syncNow).toHaveBeenCalledWith('poll');
    const pollCalls = gdriveSyncEngine.syncNow.mock.calls.filter(c => c[0] === 'poll').length;
    expect(pollCalls).toBeGreaterThanOrEqual(1);
  });

  it('6b. poll clock: disabled engine → no interval drives', async () => {
    vi.useFakeTimers();
    renderHook(() => useGdriveSync(makeArgs({ gdriveState: makeGdriveState({ syncEnabled: false, signedIn: true }) })));
    act(() => { vi.advanceTimersByTime(240_000); });
    expect(gdriveSyncEngine.syncNow).not.toHaveBeenCalled();
  });
});
