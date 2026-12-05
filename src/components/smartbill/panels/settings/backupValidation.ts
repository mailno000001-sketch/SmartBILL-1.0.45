import { sha256, constantTimeEqual, MAX_BACKUP_SIZE_BYTES } from '@/services';
import type { Company } from '@/types';

export const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export function stripPrototypePollutionKeys(obj: unknown): void {
  if (obj === null || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const item of obj as unknown[]) stripPrototypePollutionKeys(item);
    return;
  }
  const o = obj as Record<string, unknown>;
  for (const key of Object.keys(o)) {
    if (PROTOTYPE_POLLUTION_KEYS.has(key)) {
      delete o[key];
    } else {
      stripPrototypePollutionKeys(o[key]);
    }
  }
}

export interface BackupPayload {
  version: string;
  checksum: string;
  companies: Record<string, Company>;
  activeCompanyId?: string;
  kv?: Record<string, unknown>;
  warnings?: string[];
  [key: string]: unknown;
}

export async function validateAndSanitizeBackup(rawJson: string, sourceLabel: string): Promise<BackupPayload> {
  if (rawJson.length > MAX_BACKUP_SIZE_BYTES) {
    throw new Error(
      `Backup from ${sourceLabel} is ${(rawJson.length / 1024 / 1024).toFixed(0)} MB — exceeds the ` +
      `${(MAX_BACKUP_SIZE_BYTES / 1024 / 1024).toFixed(0)} MB size cap. Restore aborted.`
    );
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error(`Backup from ${sourceLabel} is not valid JSON — file may be corrupted.`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Backup from ${sourceLabel} is not a JSON object.`);
  }
  if (typeof parsed.version !== 'string' || !parsed.version.startsWith('2.')) {
    throw new Error(
      `Backup from ${sourceLabel} has unsupported version "${parsed.version}" — expected 2.x. ` +
      `Restore aborted. Re-export the backup from a current version of SmartBILL.`
    );
  }
  if (typeof parsed.checksum !== 'string' || !parsed.checksum) {
    throw new Error(
      `Backup from ${sourceLabel} is missing a SHA-256 checksum. SmartBILL requires all ` +
      `backups to carry an integrity checksum — restore aborted. Re-export the backup ` +
      `from a current version of SmartBILL to add the checksum.`
    );
  }
  const { checksum, ...payloadWithoutChecksum } = parsed;
  const recomputed = await sha256(JSON.stringify(payloadWithoutChecksum));
  if (!constantTimeEqual(recomputed, checksum as string)) {
    throw new Error(
      `Backup from ${sourceLabel} FAILED integrity check — checksum mismatch. ` +
      `The file may have been tampered with. Restore aborted.`
    );
  }
  stripPrototypePollutionKeys(parsed);
  if (!parsed.companies || typeof parsed.companies !== 'object' || Array.isArray(parsed.companies)) {
    throw new Error(`Backup from ${sourceLabel} has no 'companies' object — invalid backup shape. Restore aborted.`);
  }
  const companies = parsed.companies as Record<string, unknown>;
  for (const cId of Object.keys(companies)) {
    const c = companies[cId];
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      throw new Error(`Backup from ${sourceLabel} contains an invalid company entry for id "${cId}". Restore aborted.`);
    }
  }
  if (parsed.kv !== undefined) {
    if (typeof parsed.kv !== 'object' || parsed.kv === null || Array.isArray(parsed.kv)) {
      throw new Error(`Backup from ${sourceLabel} has an invalid 'kv' section (expected an object) — invalid backup shape. Restore aborted.`);
    }
    for (const kvKey of Object.keys(parsed.kv as Record<string, unknown>)) {
      const v = (parsed.kv as Record<string, unknown>)[kvKey];
      if (
        v !== null && typeof v === 'object' && !Array.isArray(v) &&
        'dataB64' in (v as Record<string, unknown>) &&
        typeof (v as Record<string, unknown>).dataB64 !== 'string'
      ) {
        throw new Error(`Backup from ${sourceLabel} has an invalid attachment entry under "${kvKey}" (dataB64 must be a string). Restore aborted.`);
      }
    }
  }
  if (parsed.warnings !== undefined) {
    if (!Array.isArray(parsed.warnings) || parsed.warnings.some(w => typeof w !== 'string')) {
      throw new Error(`Backup from ${sourceLabel} has an invalid 'warnings' section (expected string[]) — invalid backup shape. Restore aborted.`);
    }
  }
  return parsed as BackupPayload;
}
