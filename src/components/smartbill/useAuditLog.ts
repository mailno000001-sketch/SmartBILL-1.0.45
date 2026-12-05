'use client';
import { useState, useRef, useCallback, useEffect } from 'react';
import { computeAuditEntryHash, AUDIT_GENESIS_PREV_HASH } from '@/utils/scan-audit';
import { uuid } from '@/utils';
import type { AuditLogEntry, AuditAction } from '@/types';
import { emitSmartBillToast } from './toastBridge';

export function useAuditLog() {
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const auditLogRef = useRef<AuditLogEntry[]>([]);
  useEffect(() => { auditLogRef.current = auditLog; }, [auditLog]);

  const auditLogAppendChainRef = useRef<Promise<void> | null>(null);
  const logAction = useCallback(async (action: AuditAction, entity: string, entityId: string, entityName: string, details?: string, opts?: { before?: Record<string, unknown>; after?: Record<string, unknown> }) => {
  const prior = auditLogAppendChainRef.current || Promise.resolve();
  const run = prior.then(async () => {
  const AUDIT_LOG_CAP = (() => { try { return parseInt(localStorage.getItem('smartbill_audit_log_cap') || '0', 10) || 0; } catch { return 0; } })();
  const lastIdx = auditLogRef.current.length - 1;
  const prevHash = (auditLogRef.current[lastIdx]?.hash as string | undefined) || AUDIT_GENESIS_PREV_HASH;
  const entryPayload = { id: uuid(), timestamp: Date.now(), action, entity, entityId, entityName: entityName || '', details: details || '', user: 'Owner', before: opts?.before, after: opts?.after, prevHash };
  let hash = '';
  try {
    hash = await computeAuditEntryHash(prevHash, entryPayload);
  } catch(_e) {
    hash = 'INSECURE:fallback:' + (entryPayload.timestamp).toString(36) + ':' + (entryPayload.id || '').slice(0, 8);
    try { console.warn('[audit] WebCrypto unavailable — entry hash is NOT tamper-evident:', hash); } catch {  }
  }
  const entry = { ...entryPayload, hash };
  const next = AUDIT_LOG_CAP > 0
    ? [...auditLogRef.current, entry].slice(Math.max(0, auditLogRef.current.length + 1 - AUDIT_LOG_CAP))
    : [...auditLogRef.current, entry];
  auditLogRef.current = next;
  setAuditLog(next);
  if (typeof window !== 'undefined') {
    window.__SMARTBILL_LAST_ACTION = `${action} ${entity}:${entityName || entityId}`;
  }
  });
  auditLogAppendChainRef.current = run.catch((e) => {
    console.error('logAction append failed:', e);
    try {
      emitSmartBillToast('Audit log entry failed to persist. See console.', 'error');
    } catch {  }
  });
  return run.catch(() => undefined);
  }, []);

  return { auditLog, setAuditLog, auditLogRef, logAction };
}
