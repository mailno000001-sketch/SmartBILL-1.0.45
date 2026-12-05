import { logger } from '@/services/logger';
import {
  DIAG_ENGINE_VERSION,
  DIAG_BUNDLE_SCHEMA,
} from './constants';
import type { DiagnosticsBundle, DiagEvent } from './types';
import { getState } from './store';
import { csvCell } from '@/utils/csv';

function safeFilenameTimestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

export function downloadTextFile(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

async function fetchAppVersion(): Promise<{ version: string; buildId: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2_000);
    try {
      const resp = await fetch('/api/health', { signal: controller.signal });
      if (resp.ok) {
        const data = await resp.json() as { version?: string; buildId?: string };
        return { version: String(data.version || 'unknown'), buildId: String(data.buildId || 'unknown') };
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {  }
  return { version: 'unknown', buildId: 'unknown' };
}

export async function buildDiagnosticsBundle(): Promise<DiagnosticsBundle> {
  const state = getState();
  const version = await fetchAppVersion();

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  let usageRatio: number | null = null;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (est && typeof est.quota === 'number') quotaBytes = est.quota;
      if (est && typeof est.usage === 'number') usageBytes = est.usage;
      if (quotaBytes && usageBytes !== null) usageRatio = usageBytes / quotaBytes;
    }
  } catch {  }

  let loggerEntries: unknown[] = [];
  try { loggerEntries = await logger.getPersistedLog(); } catch {  }

  return {
    schema: DIAG_BUNDLE_SCHEMA,
    generatedAt: new Date().toISOString(),
    app: {
      version: version.version,
      buildId: version.buildId,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
      platform: typeof navigator !== 'undefined' ? (navigator.platform || 'unknown') : 'unknown',
      url: typeof window !== 'undefined' ? window.location.href : 'unknown',
      online: typeof navigator !== 'undefined' ? navigator.onLine : false,
    },
    engine: {
      version: DIAG_ENGINE_VERSION,
      initializedAt: state.initializedAt,
      settings: state.settings,
      dataVersion: state.dataVersion,
    },
    health: state.report,
    issues: state.report?.issues || [],
    events: state.events,
    loggerEntries,
    storage: { quotaBytes, usageBytes, usageRatio },
  };
}

export function eventsToCsv(events: DiagEvent[]): string {
  const header = ['timestamp', 'level', 'source', 'code', 'count', 'message', 'context'];
  const lines = [header.map(csvCell).join(',')];
  for (const event of events) {
    lines.push([
      new Date(event.timestamp).toISOString(),
      event.level,
      event.source,
      event.code,
      String(event.count || 1),
      event.message,
      event.context ? JSON.stringify(event.context) : '',
    ].map(csvCell).join(','));
  }
  return lines.join('\n');
}

export function loggerEntriesToCsv(entries: unknown[]): string {
  const header = ['timestamp', 'level', 'module', 'message'];
  const lines = [header.map(csvCell).join(',')];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as { timestamp?: number; level?: string; module?: string; message?: string };
    lines.push([
      typeof e.timestamp === 'number' ? new Date(e.timestamp).toISOString() : '',
      String(e.level || ''),
      String(e.module || ''),
      String(e.message || ''),
    ].map(csvCell).join(','));
  }
  return lines.join('\n');
}

export async function downloadDiagnosticsJson(): Promise<string> {
  const bundle = await buildDiagnosticsBundle();
  const filename = `smartbill-diagnostics-${safeFilenameTimestamp()}.json`;
  downloadTextFile(filename, JSON.stringify(bundle, null, 2), 'application/json');
  return filename;
}

export async function downloadDiagnosticsCsv(): Promise<string> {
  const state = getState();
  let loggerEntries: unknown[] = [];
  try { loggerEntries = await logger.getPersistedLog(); } catch {  }
  const csv = `${eventsToCsv(state.events)}\n\n${loggerEntriesToCsv(loggerEntries)}`;
  const filename = `smartbill-diagnostics-log-${safeFilenameTimestamp()}.csv`;
  downloadTextFile(filename, csv, 'text/csv');
  return filename;
}
