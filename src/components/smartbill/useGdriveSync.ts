'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { Company, Invoice, Expense, AuditLogEntry, GdriveState } from '@/types';
import { idb, logger } from '@/services';
import { sha256 } from '@/services/crypto';
import type { BackupPayload } from './panels/settings/backupValidation';
import { restoreBackupKv, persistRestoredCompaniesImmediately } from './panels/settings/backupRestore';
import { gdriveSyncEngine, SYNC_POLL_INTERVAL_MS, type ApplyRemoteResult } from './gdriveSyncEngine';
import { normalizeAuditLogToAppendOrder } from '@/utils/scan-audit';
import { mergeCompaniesForSync, mergeKvForSync, mergeAuditLogForSync, type SyncEvent } from '@/services/syncCore';
import { useAppShellStore } from './useAppShellStore';

type ShowToast = (_msg: string, _type?: string, _opts?: { retryAction?: () => void; persistent?: boolean }) => void;

export interface UseGdriveSyncArgs {
  isAppLoading: boolean;
  gdriveState: GdriveState;
  setGdriveState: React.Dispatch<React.SetStateAction<GdriveState>>;
  companies: Record<string, Company>;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  setExpenses: React.Dispatch<React.SetStateAction<Expense[]>>;
  setAuditLog: React.Dispatch<React.SetStateAction<AuditLogEntry[]>>;
  setFyArchives: React.Dispatch<React.SetStateAction<Array<{ year: string; ledger?: Invoice[]; closedAt?: string; archivedAt?: number; counts?: { invoices: number; expenses: number } }>>>;
  syncChannelRef: React.MutableRefObject<BroadcastChannel | null>;
  showToast: ShowToast;
}

type FyArchiveEntry = { year: string; ledger?: Invoice[]; closedAt?: string; archivedAt?: number; counts?: { invoices: number; expenses: number } };

export function useGdriveSync(args: UseGdriveSyncArgs) {
  const {
    isAppLoading,
    gdriveState, setGdriveState,
    setCompanies, setExpenses, setAuditLog, setFyArchives,
    syncChannelRef,
  } = args;

  const argsRef = useRef(args);
  useEffect(() => { argsRef.current = args; });

  const enabled = gdriveState.syncEnabled && !!gdriveState.clientId;

  const applyRemote = useCallback(async (payload: BackupPayload, mode: 'replace' | 'merge'): Promise<ApplyRemoteResult> => {
    const live = argsRef.current;
    const remoteCompanies = payload.companies || {};
    const safeKeys = Object.keys(remoteCompanies).filter(k => !['__proto__', 'constructor', 'prototype'].includes(k));

    const computeApplied = (base: Record<string, Company>): Record<string, Company> => {
      if (mode === 'merge') {
        return mergeCompaniesForSync(base, remoteCompanies as Record<string, Company>).merged;
      }
      const out: Record<string, Company> = {};
      for (const cId of safeKeys) {
        const remoteComp = remoteCompanies[cId] as unknown as Record<string, unknown>;
        const liveLedger = base[cId]?.ledger;
        if (!Array.isArray(remoteComp.ledger) && Array.isArray(liveLedger)) {
          out[cId] = { ...(remoteComp as unknown as Company), ledger: liveLedger };
        } else {
          out[cId] = remoteComp as unknown as Company;
        }
      }
      return out;
    };
    const merged = computeApplied(live.companies);
    setCompanies(prev => computeApplied(prev));

    let appliedKv: Record<string, unknown> = {};
    if (payload.kv && typeof payload.kv === 'object') {
      if (mode === 'merge') {
        const localKv: Record<string, unknown> = {};
        const keys = Object.keys(payload.kv);
        const batch = await idb.getBatch(keys);
        for (const k of keys) localKv[k] = batch[k];
        appliedKv = mergeKvForSync(localKv, payload.kv);
        const remoteAudit = payload.kv['smartbill_audit_log'];
        if (Array.isArray(remoteAudit)) {
          const localAudit = localKv['smartbill_audit_log'];
          appliedKv['smartbill_audit_log'] = await mergeAuditLogForSync(
            Array.isArray(localAudit) ? (localAudit as AuditLogEntry[]) : [],
            remoteAudit as AuditLogEntry[],
          );
        }
      } else {
        appliedKv = payload.kv;
      }
      const result = await restoreBackupKv(appliedKv);
      if (result.failed.length > 0) {
        logger.warn('Sync kv apply: some keys failed', {
          module: 'useGdriveSync',
          extra: { failed: result.failed.slice(0, 5) },
        });
      }
      const ex = appliedKv['smartbill_expenses'];
      if (Array.isArray(ex)) setExpenses(ex as Expense[]);
      const au = appliedKv['smartbill_audit_log'];
      if (Array.isArray(au)) setAuditLog(normalizeAuditLogToAppendOrder(au as AuditLogEntry[]));
      const fy = appliedKv['smartbill_fy_archive_index'];
      if (Array.isArray(fy)) setFyArchives(fy as FyArchiveEntry[]);
    }

    const allMergedKeys = Object.keys(merged).filter(k => !['__proto__', 'constructor', 'prototype'].includes(k));
    await persistRestoredCompaniesImmediately(merged, allMergedKeys);

    try {
      const channel = syncChannelRef.current;
      channel?.postMessage({
        __schema: 1,
        type: 'STATE_UPDATE',
        companies: merged,
      });
    } catch (e) {
      logger.warn('Sync apply: cross-tab broadcast failed', {
        module: 'useGdriveSync',
        extra: { error: e instanceof Error ? e.message : String(e) },
      });
    }

    const contentChecksum = await sha256(JSON.stringify({
      companies: merged,
      kv: appliedKv,
    }));
    return { companies: safeKeys.length, replaced: mode === 'replace', contentChecksum };
  }, [setCompanies, setExpenses, setAuditLog, setFyArchives, syncChannelRef]);

  const handleEvent = useCallback((event: SyncEvent) => {
    const live = argsRef.current;
    const setSyncStatus = (s: GdriveState['syncStatus'], at?: number) => {
      setGdriveState(prev => ({
        ...prev,
        syncStatus: s,
        ...(at !== undefined ? { lastSyncAt: at } : {}),
        ...(s === 'idle' && !prev.signedIn ? { signedIn: true } : {}),
      }));
      useAppShellStore.getState().setRuntime({ syncStatus: s, ...(at !== undefined ? { lastSyncAt: at } : {}) });
      if (at !== undefined) {
        void idb.get<Record<string, unknown>>('smartbill_gdrive_config').then(cfg => {
          if (cfg) void idb.set('smartbill_gdrive_config', { ...cfg, lastSyncAt: at }).catch(() => {  });
        }).catch(() => {  });
      }
    };
    switch (event.type) {
      case 'pushed': {
        setSyncStatus('idle', event.at);
        live.showToast('Changes synced to Google Drive.', 'success');
        break;
      }
      case 'pulled': {
        setSyncStatus('idle', event.at);
        live.showToast(`Data updated from Google Drive — ${event.companies} compan${event.companies === 1 ? 'y' : 'ies'} now up to date.`, 'success');
        break;
      }
      case 'merged': {
        setSyncStatus('idle', event.at);
        live.showToast('Sync complete — local and Google Drive changes were merged.', 'success');
        break;
      }
      case 'up-to-date': {
        setSyncStatus('idle', event.at);
        if (event.reason === 'launch') live.showToast('Your data is up to date with Google Drive.', 'info');
        break;
      }
      case 'offline': {
        setSyncStatus('offline');
        break;
      }
      case 'error': {
        setSyncStatus('error');
        const prefix = event.phase === 'auth'
          ? 'Google Drive sync needs your attention'
          : event.phase === 'network'
            ? 'Google Drive sync failed (network)'
            : 'Google Drive sync failed';
        live.showToast(`${prefix}: ${event.message}`, 'error', {
          persistent: event.phase === 'auth',
          retryAction: () => { void gdriveSyncEngine.syncNow('manual'); },
        });
        break;
      }
    }
  }, [setGdriveState]);

  useEffect(() => {
    gdriveSyncEngine.setCallbacks({
      applyRemote,
      onEvent: handleEvent,
    });
    return () => {
      gdriveSyncEngine.clearCallbacks();
    };
  }, [applyRemote, handleEvent]);

  useEffect(() => {
    gdriveSyncEngine.configure(enabled, gdriveState.clientId || undefined);
    useAppShellStore.getState().setRuntime({
      syncEnabled: gdriveState.syncEnabled,
      syncStatus: enabled ? 'idle' : 'disabled',
    });
  }, [enabled, gdriveState.syncEnabled, gdriveState.clientId]);

  useEffect(() => {
    return gdriveSyncEngine.subscribe(status => {
      if (status === 'syncing') {
        useAppShellStore.getState().setRuntime({ syncStatus: 'syncing' });
        setGdriveState(prev => (prev.syncStatus === 'syncing' ? prev : { ...prev, syncStatus: 'syncing' }));
      }
    });
  }, [setGdriveState]);

  const launchSyncDoneRef = useRef(false);
  useEffect(() => {
    if (isAppLoading || launchSyncDoneRef.current) return;
    if (!gdriveState.syncEnabled || !gdriveState.clientId) return;
    const t = setTimeout(() => {
      launchSyncDoneRef.current = true;
      void gdriveSyncEngine.syncNow('launch');
    }, 1500);
    return () => clearTimeout(t);
  }, [isAppLoading, gdriveState.syncEnabled, gdriveState.clientId]);

  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (!gdriveSyncEngine.canAuthenticate()) return;
      void gdriveSyncEngine.syncNow('poll');
    };
    const interval = setInterval(tick, SYNC_POLL_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    const onOnline = () => {
      setTimeout(tick, 1000);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [enabled]);

  return {};
}
