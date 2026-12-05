import {
  DIAG_QUOTA_WARN_RATIO,
  DIAG_MAX_EVENTS,
  ISSUE_CODE_META,
} from '../constants';
import type { DiagnosticsIssue, CrashMarker } from '../types';
import { logger } from '@/services/logger';
import { formatDateTime } from '@/utils';

interface EnvironmentSnapshot {
  quotaBytes: number | null;
  usageBytes: number | null;
  usageRatio: number | null;
}

function issue(
  code: keyof typeof ISSUE_CODE_META,
  title: string,
  detail: string,
  opts: { repairable?: boolean; severity?: DiagnosticsIssue['severity'] } = {},
): DiagnosticsIssue {
  const meta = ISSUE_CODE_META[code];
  return {
    id: `${code}::`,
    code,
    severity: opts.severity ?? meta.severity,
    category: meta.category,
    title,
    detail,
    detectedAt: Date.now(),
    repairable: opts.repairable ?? false,
  };
}

export async function verifyEnvironment(lastCrashMarker: CrashMarker | null): Promise<{ issues: DiagnosticsIssue[]; snapshot: EnvironmentSnapshot }> {
  const issues: DiagnosticsIssue[] = [];

  if (typeof indexedDB === 'undefined') {
    issues.push(issue('STORAGE_UNAVAILABLE', 'IndexedDB is unavailable', 'This browser/session has no IndexedDB (private mode or a hard-locked down embed). Nothing can be saved — export any data immediately.'));
  }

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  let usageRatio: number | null = null;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (est && typeof est.quota === 'number') quotaBytes = est.quota;
      if (est && typeof est.usage === 'number') usageBytes = est.usage;
      if (quotaBytes && usageBytes !== null) usageRatio = usageBytes / quotaBytes;
      if (usageRatio !== null && usageRatio >= DIAG_QUOTA_WARN_RATIO) {
        issues.push(issue(
          'STORAGE_QUOTA_HIGH',
          'Browser storage is nearly full',
          `IndexedDB usage is at ${(usageRatio * 100).toFixed(1)}% of the browser quota${usageBytes !== null && quotaBytes !== null ? ` (${(usageBytes / 1048576).toFixed(1)} MB of ${(quotaBytes / 1048576).toFixed(0)} MB)` : ''}. At 100% every save silently fails. Export a backup and archive old financial years.`,
          { severity: 'error' },
        ));
      }
    }
  } catch {  }

  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      issues.push(issue('WEBCRYPTO_MISSING', 'WebCrypto SubtleCrypto is unavailable', 'The audit log hash chain falls back to a non-tamper-evident mode. This usually only happens on non-secure (http://) origins.'));
    }
  } catch {  }

  if (lastCrashMarker) {
    const when = formatDateTime(lastCrashMarker.crashedAt);
    issues.push({
      ...issue(
        'PENDING_CRASH',
        `A crash was captured on ${when}`,
        `The app caught a ${lastCrashMarker.kind === 'boundary' ? 'render error' : lastCrashMarker.kind === 'rejection' ? 'unhandled promise rejection' : 'uncaught error'}: "${lastCrashMarker.message}". The full stack is in the exported diagnostics report. Acknowledge it once reviewed.`,
        { severity: 'error', repairable: true },
      ),
      id: `PENDING_CRASH:${lastCrashMarker.crashedAt}`,
      entityRef: { kind: 'session', id: 'crash' },
    });
  }

  try {
    const persistedLog = await logger.getPersistedLog();
    if (persistedLog.length >= DIAG_MAX_EVENTS - 50) {
      issues.push(issue('LOGGER_BUFFER_NEAR_CAP', 'System log buffer is near its cap', `The warn/error log ring buffer holds ${persistedLog.length} entries (cap ${DIAG_MAX_EVENTS}). Oldest entries will be evicted — export the diagnostics report to keep them.`, { severity: 'info' }));
    }
  } catch {  }

  return { issues, snapshot: { quotaBytes, usageBytes, usageRatio } };
}
