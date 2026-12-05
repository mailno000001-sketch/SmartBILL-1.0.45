'use client';

import { create } from 'zustand';
import {
  type AppLockConfig,
  type AppLockRecovery,
  readLockConfig,
  writeLockConfig,
  clearLockConfig,
  createLockConfig,
  changeLockPassword as changeLockPasswordInConfig,
  verifyLockPassword,
  recordFailedUnlock,
  clearFailedUnlock,
  getLockoutRemainingMs,
  maskContact,
  isRecoveryConfigured,
  deriveDataKey,
  newDataEncParams,
  isDataEncryptionProvisioned,
  buildKeyEscrow,
  unwrapKeyEscrow,
} from '@/services/appLock';
import { importAesKey } from '@/services/crypto';
import { diagnosticsEngine } from '@/engines/diagnostics';
import {
  installDataEncryptionKey,
  markDataEncryptionLocked,
  resetDataEncryption,
  migrateStoresToEncrypted,
  migrateStoresToPlaintext,
  rekeyEncryptedStores,
  ensureAtRestScopeCurrent,
  isDataEncryptionActive,
} from '@/services/idb';

export type AppLockStatus = 'locked' | 'unlocked' | 'disabled';
export type AppLockVaultState = 'na' | 'opening' | 'open';

export interface AppLockStoreState {
  status: AppLockStatus;
  config: AppLockConfig | null;
  lockoutRemainingMs: number;
  verifying: boolean;
  vault: AppLockVaultState;
  integrityBlocked: boolean;
  setIntegrityBlocked: (_blocked: boolean) => void;

  refresh: () => void;
  attemptUnlock: (_password: string) => Promise<{ ok: boolean; error?: string; lockoutSec?: number }>;
  lockNow: () => void;
  enableLock: (_params: { password: string; recovery?: AppLockRecovery | null; recoveryAnswers?: Record<string, string>; autoLockMinutes?: number }) => Promise<{ ok: boolean; error?: string }>;
  disableLock: (_password: string) => Promise<{ ok: boolean; error?: string }>;
  changeLockPassword: (_current: string, _next: string) => Promise<{ ok: boolean; error?: string }>;
  updateRecovery: (_password: string, _recovery: AppLockRecovery, _answers?: Record<string, string>) => Promise<{ ok: boolean; error?: string }>;
  updateAutoLockMinutes: (_minutes: number) => void;
  completeRecovery: (_newPassword: string, _answers?: Record<string, string>) => Promise<{ ok: boolean; error?: string }>;
}

function initialState(): Pick<AppLockStoreState, 'status' | 'config' | 'lockoutRemainingMs' | 'verifying' | 'vault' | 'integrityBlocked'> {
  const config = readLockConfig();
  if (!config || !config.enabled) {
    return { status: 'disabled', config: null, lockoutRemainingMs: 0, verifying: false, vault: 'na', integrityBlocked: false };
  }
  markDataEncryptionLocked();
  return { status: 'locked', config, lockoutRemainingMs: getLockoutRemainingMs(config), verifying: false, vault: 'na', integrityBlocked: false };
}

async function openVaultWithPassword(
  config: AppLockConfig,
  password: string,
): Promise<{ key: CryptoKey; keyRaw: Uint8Array; config: AppLockConfig }> {
  let effective = config;
  let dataKey = await deriveDataKey(effective, password);
  if (!dataKey) {
    effective = { ...config, dataEnc: newDataEncParams(), updatedAt: Date.now() };
    dataKey = await deriveDataKey(effective, password);
    if (!dataKey) throw new Error('Could not derive the data encryption key.');
    installDataEncryptionKey(dataKey.key);
    await migrateStoresToEncrypted(dataKey.key);
    writeLockConfig(effective);
    console.info('[appLock] legacy App Lock upgraded to v1.0.40 data-at-rest encryption (stores migrated on unlock).');
  } else {
    installDataEncryptionKey(dataKey.key);
  }
  await ensureAtRestScopeCurrent(dataKey.key);
  return { key: dataKey.key, keyRaw: dataKey.raw, config: effective };
}

async function attachEscrow(
  recovery: AppLockRecovery,
  dataKeyRaw: Uint8Array,
  answers: Record<string, string> | undefined,
): Promise<AppLockRecovery> {
  if (!answers) return recovery;
  try {
    return { ...recovery, keyEscrow: await buildKeyEscrow(dataKeyRaw, recovery, answers) };
  } catch (e) {
    console.warn('[appLock] key escrow build failed (recovery stays without a data-key escrow):', e instanceof Error ? e.message : e);
    return recovery;
  }
}

export const useAppLockStore = create<AppLockStoreState>((set, get) => ({
  ...initialState(),

  setIntegrityBlocked: (blocked) => { set({ integrityBlocked: blocked }); },

  refresh: () => {
    const config = readLockConfig();
    if (!config || !config.enabled) {
      if (isDataEncryptionActive()) resetDataEncryption();
      set({ status: 'disabled', config: null, lockoutRemainingMs: 0, vault: 'na' });
      return;
    }
    const locked = get().status !== 'unlocked';
    set({
      status: locked ? 'locked' : 'unlocked',
      config,
      lockoutRemainingMs: getLockoutRemainingMs(config),
    });
  },

  attemptUnlock: async (password) => {
    const { config, status } = get();
    if (status !== 'locked' || !config) {
      return { ok: true }; 
    }
    const remaining = getLockoutRemainingMs(config);
    if (remaining > 0) {
      set({ lockoutRemainingMs: remaining });
      return { ok: false, error: 'Too many failed attempts.', lockoutSec: Math.ceil(remaining / 1000) };
    }
    set({ verifying: true });
    let ok = false;
    try {
      ok = await verifyLockPassword(config, password);
    } catch {
      ok = false;
    }
    if (!ok) {
      const next = recordFailedUnlock(config);
      const lockoutMs = getLockoutRemainingMs(next);
      set({ verifying: false, config: next, lockoutRemainingMs: lockoutMs });
      return {
        ok: false,
        error: lockoutMs > 0 ? 'Incorrect password. Too many failed attempts.' : 'Incorrect password. Please try again.',
        lockoutSec: lockoutMs > 0 ? Math.ceil(lockoutMs / 1000) : undefined,
      };
    }
    set({ verifying: true, vault: 'opening' });
    try {
      const { config: effective } = await openVaultWithPassword(config, password);
      const next = clearFailedUnlock(effective);
      diagnosticsEngine.resumeAfterUnlock();
      set({ status: 'unlocked', config: next, lockoutRemainingMs: 0, verifying: false, vault: 'open' });
      return { ok: true };
    } catch (e) {
      set({ verifying: false, vault: 'na' });
      if (isDataEncryptionActive()) markDataEncryptionLocked();
      return { ok: false, error: `Password accepted, but decrypting your data failed: ${e instanceof Error ? e.message : String(e)}` };
    }
  },

  lockNow: () => {
    const { config, status } = get();
    if (!config || !config.enabled) return;
    if (status === 'unlocked') set({ status: 'locked' });
  },

  enableLock: async (params) => {
    if (get().config) {
      return { ok: false, error: 'App Lock is already enabled.' };
    }
    try {
      const config = await createLockConfig(params);
      const dataKey = await deriveDataKey(config, params.password);
      if (!dataKey) throw new Error('Could not derive the data encryption key.');
      installDataEncryptionKey(dataKey.key);
      await migrateStoresToEncrypted(dataKey.key);
      const recovery = params.recovery
        ? await attachEscrow(params.recovery, dataKey.raw, params.recoveryAnswers)
        : undefined;
      const finalConfig: AppLockConfig = { ...config, recovery };
      writeLockConfig(finalConfig);
      diagnosticsEngine.resumeAfterUnlock();
      set({ status: 'unlocked', config: finalConfig, lockoutRemainingMs: 0, vault: 'open' });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Could not enable the lock.' };
    }
  },

  disableLock: async (password) => {
    const { config } = get();
    if (!config) return { ok: false, error: 'App Lock is not enabled.' };
    let ok = false;
    try {
      ok = await verifyLockPassword(config, password);
    } catch {
      ok = false;
    }
    if (!ok) return { ok: false, error: 'Incorrect password.' };
    try {
      if (isDataEncryptionProvisioned(config)) {
        const dataKey = await deriveDataKey(config, password);
        if (dataKey) {
          installDataEncryptionKey(dataKey.key);
          await migrateStoresToPlaintext(dataKey.key);
        }
      }
    } catch (e) {
      console.warn('[appLock] decrypt-on-disable migration failed — some records may remain encrypted (restore from a backup if data looks missing):', e instanceof Error ? e.message : e);
    }
    resetDataEncryption();
    clearLockConfig();
    set({ status: 'disabled', config: null, lockoutRemainingMs: 0, vault: 'na' });
    return { ok: true };
  },

  changeLockPassword: async (current, next) => {
    const { config } = get();
    if (!config) return { ok: false, error: 'App Lock is not enabled.' };
    let ok = false;
    try {
      ok = await verifyLockPassword(config, current);
    } catch {
      ok = false;
    }
    if (!ok) return { ok: false, error: 'Current password is incorrect.' };
    let oldKey: CryptoKey | null = null;
    try {
      const dk = await deriveDataKey(config, current);
      oldKey = dk?.key ?? null;
    } catch (e) {
      console.warn('[appLock] old data key derivation failed — stores will be re-encrypted on next save:', e instanceof Error ? e.message : e);
    }
    const updated = await changeLockPasswordInConfig(config, next);
    try {
      const newKey = await deriveDataKey(updated, next);
      if (newKey) {
        installDataEncryptionKey(newKey.key);
        if (oldKey) {
          await rekeyEncryptedStores(oldKey, newKey.key);
        } else {
          await migrateStoresToEncrypted(newKey.key);
        }
      } else {
        console.warn('[appLock] changeLockPassword: no dataEnc on the updated config — stores were not rekeyed.');
      }
    } catch (e) {
      console.warn('[appLock] rekey after password change failed (idempotent migration retries on the next unlock):', e instanceof Error ? e.message : e);
    }
    set({ config: updated });
    return { ok: true };
  },

  updateRecovery: async (password, recovery, answers) => {
    const { config } = get();
    if (!config) return { ok: false, error: 'App Lock is not enabled.' };
    let ok = false;
    try {
      ok = await verifyLockPassword(config, password);
    } catch {
      ok = false;
    }
    if (!ok) return { ok: false, error: 'Password is incorrect.' };
    let nextRecovery = recovery;
    try {
      const dataKey = await deriveDataKey(config, password);
      if (dataKey) {
        nextRecovery = await attachEscrow(recovery, dataKey.raw, answers);
      }
    } catch (e) {
      console.warn('[appLock] escrow rebuild on recovery update failed:', e instanceof Error ? e.message : e);
    }
    const updated: AppLockConfig = { ...config, recovery: nextRecovery, updatedAt: Date.now() };
    writeLockConfig(updated);
    set({ config: updated });
    return { ok: true };
  },

  updateAutoLockMinutes: (minutes) => {
    const { config } = get();
    if (!config) return;
    const updated: AppLockConfig = {
      ...config,
      autoLockMinutes: Number.isFinite(minutes) && minutes >= 0 ? minutes : 0,
      updatedAt: Date.now(),
    };
    writeLockConfig(updated);
    set({ config: updated });
  },

  completeRecovery: async (newPassword, answers) => {
    const { config } = get();
    if (!config || !config.enabled) {
      return { ok: false, error: 'App Lock is not enabled.' };
    }
    const recovery = config.recovery;
    let oldKey: CryptoKey | null = null;
    if (recovery && recovery.keyEscrow && answers) {
      const raw = await unwrapKeyEscrow(recovery, answers);
      if (!raw || raw.length !== 32) {
        return { ok: false, error: 'Could not decrypt your data with those answers — nothing was changed. Try again or restore a backup after resetting.' };
      }
      try {
        oldKey = await importAesKey(raw);
      } catch (e) {
        return { ok: false, error: `Escrow unwrap failed: ${e instanceof Error ? e.message : String(e)}` };
      }
    } else if (isDataEncryptionProvisioned(config)) {
      console.warn('[appLock] completeRecovery: data is encrypted but no key escrow exists — records stay encrypted under the forgotten password (restore a backup to recover data).');
    }
    const updated = await changeLockPasswordInConfig(config, newPassword);
    try {
      const newKey = await deriveDataKey(updated, newPassword);
      if (newKey) {
        installDataEncryptionKey(newKey.key);
        if (oldKey) {
          await rekeyEncryptedStores(oldKey, newKey.key);
        } else {
          await migrateStoresToEncrypted(newKey.key); 
        }
        if (recovery && answers) {
          updated.recovery = await attachEscrow(recovery, newKey.raw, answers);
          writeLockConfig(updated);
        }
      } else {
        console.warn('[appLock] completeRecovery: no dataEnc on the updated config — stores were not rekeyed.');
      }
    } catch (e) {
      console.warn('[appLock] rekey after recovery failed (idempotent migration retries on the next unlock):', e instanceof Error ? e.message : e);
    }
    diagnosticsEngine.resumeAfterUnlock();
    set({ status: 'unlocked', config: updated, lockoutRemainingMs: 0, vault: 'open' });
    return { ok: true };
  },
}));

export function appLockDisplay(config: AppLockConfig | null): {
  enabled: boolean;
  hasRecovery: boolean;
  contactMasked: string;
  contactTypeLabel: string;
  questionCount: number;
  autoLockMinutes: number;
} {
  if (!config || !config.enabled) {
    return { enabled: false, hasRecovery: false, contactMasked: '', contactTypeLabel: '', questionCount: 0, autoLockMinutes: 0 };
  }
  const hasRecovery = isRecoveryConfigured(config);
  const contact = config.recovery?.contact;
  return {
    enabled: true,
    hasRecovery,
    contactMasked: contact ? maskContact(contact.type, contact.value) : '',
    contactTypeLabel: contact?.type === 'phone' ? 'Phone' : 'Email',
    questionCount: config.recovery?.questions.length ?? 0,
    autoLockMinutes: config.autoLockMinutes ?? 0,
  };
}
