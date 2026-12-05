import {
  DIAG_ENGINE_VERSION,
  DIAG_IDLE_SCAN_TIMEOUT_MS,
} from './constants';
import type {
  HealthReport,
  RepairSummary,
  DiagnosticsIssue,
} from './types';
import {
  loadState,
  getState,
  subscribe,
  appendEvent,
  setInitializedAt,
  setReport,
  clearEvents,
  getSettings,
  updateSettings,
  __resetForTests,
} from './store';
import { installGlobalCapture, reconcileCrashMarkers, captureError } from './capture';
import { runDiagnosticsScan, loadScanContext } from './scanner';
import { repairIssues } from './repair';
import {
  downloadDiagnosticsJson,
  downloadDiagnosticsCsv,
  buildDiagnosticsBundle,
} from './exporter';
import { isDataEncryptionActive, getDataEncryptionKey } from '@/services/idb';

let _initPromise: Promise<void> | null = null;
let _intervalTimer: ReturnType<typeof setInterval> | null = null;
let _scanInFlight: Promise<HealthReport> | null = null;

export function diagnosticsBlockedByLock(): boolean {
  return isDataEncryptionActive() && !getDataEncryptionKey();
}

function emptySkippedReport(): HealthReport {
  return {
    engineVersion: DIAG_ENGINE_VERSION,
    scannedAt: 0,
    durationMs: 0,
    score: 100,
    status: 'excellent',
    issueCounts: { critical: 0, error: 0, warning: 0, info: 0 },
    issues: [],
    stats: { companies: 0, invoices: 0, parties: 0, checksRun: 0 },
    autoRepairedCount: 0,
  };
}

function refreshIntervalTimer(): void {
  if (_intervalTimer) { clearInterval(_intervalTimer); _intervalTimer = null; }
  const settings = getSettings();
  if (!settings.autoScan || typeof window === 'undefined') return;
  _intervalTimer = setInterval(() => {
    void runScan('interval').then((report) => runAutoRepairPass(report)).catch((e: unknown) => {
      appendEvent('error', 'engine', 'INTERVAL_SCAN_FAILED', e instanceof Error ? e.message : String(e));
    });
  }, settings.scanIntervalMinutes * 60_000);
}

async function runScan(reason: 'startup' | 'manual' | 'interval' | 'unlock'): Promise<HealthReport> {
  if (diagnosticsBlockedByLock()) {
    appendEvent('info', 'engine', 'SCAN_SKIPPED_LOCKED', `Scan skipped — the app is locked (reason: ${reason}); scanning resumes on unlock.`);
    return getState().report || emptySkippedReport();
  }
  if (_scanInFlight) return _scanInFlight;
  _scanInFlight = runDiagnosticsScan(reason).finally(() => {
    _scanInFlight = null;
  });
  return _scanInFlight;
}

async function runAutoRepairPass(report: HealthReport): Promise<void> {
  if (diagnosticsBlockedByLock()) return;
  const settings = getSettings();
  if (!settings.autoRepair) return;
  if (!report.issues.some((i) => i.repairable)) return;
  const ctx = await loadScanContext();
  const summary = await repairIssues(report.issues, ctx, true);
  if (summary.repaired <= 0) return;
  appendEvent('info', 'repair', 'AUTO_REPAIR_PASS', `Auto-repaired ${summary.repaired} safe issue(s) (${summary.skipped} left for manual review).`);
  const live = getState().report;
  if (live && live.scannedAt === report.scannedAt) {
    setReport({ ...live, autoRepairedCount: (live.autoRepairedCount || 0) + summary.repaired });
  }
}

export function initDiagnosticsEngine(): Promise<void> {
  if (_initPromise) return _initPromise;
  _initPromise = (async () => {
    await loadState();
    installGlobalCapture();
    setInitializedAt(Date.now());

    const reconciled = reconcileCrashMarkers();
    if (reconciled.crash) {
      appendEvent('warn', 'engine', 'BOOT_CRASH_RECOVERED', 'Previous session ended in a crash — see the crash issue in the report.');
    }

    const scheduleIdle = (): void => {
      const idle = (cb: () => void, opts: { timeout: number }): number => {
        if (typeof requestIdleCallback === 'function') return requestIdleCallback(cb, opts);
        return setTimeout(cb, 300) as unknown as number;
      };
      idle(() => {
        void runScan('startup').then((report) => runAutoRepairPass(report)).catch((e: unknown) => {
          appendEvent('error', 'engine', 'STARTUP_SCAN_FAILED', e instanceof Error ? e.message : String(e));
        });
      }, { timeout: DIAG_IDLE_SCAN_TIMEOUT_MS });
    };
    scheduleIdle();

    refreshIntervalTimer();
    appendEvent('info', 'engine', 'ENGINE_INIT', `Diagnostics & Self-Repair Engine v1.0 initialized (scan every ${getSettings().scanIntervalMinutes} min, auto-repair ${getSettings().autoRepair ? 'on' : 'off'}).`);
  })();
  return _initPromise;
}

export const diagnosticsEngine = {
  init: initDiagnosticsEngine,
  runScan: (reason: 'startup' | 'manual' | 'interval' | 'unlock' = 'manual') => runScan(reason),
  resumeAfterUnlock: () => {
    if (!_initPromise) return;
    void runScan('unlock').then((report) => runAutoRepairPass(report)).catch((e: unknown) => {
      appendEvent('error', 'engine', 'UNLOCK_SCAN_FAILED', e instanceof Error ? e.message : String(e));
    });
  },
  getState,
  subscribe,
  getSettings,
  updateSettings: (partial: Parameters<typeof updateSettings>[0]) => {
    updateSettings(partial);
    refreshIntervalTimer();
  },
  clearEvents,
  captureError,
  repairAll: async (): Promise<RepairSummary> => {
    const state = getState();
    const issues = (state.report?.issues || []).filter((i) => i.repairable);
    const ctx = await loadScanContext();
    return repairIssues(issues, ctx, false);
  },
  repairOne: async (issueId: string): Promise<RepairSummary> => {
    const state = getState();
    const issue = (state.report?.issues || []).find((i) => i.id === issueId);
    if (!issue) {
      return { outcomes: [], repaired: 0, failed: 0, skipped: 0, dataVersion: -1 };
    }
    const ctx = await loadScanContext();
    return repairIssues([issue], ctx, false);
  },
  exportJson: downloadDiagnosticsJson,
  exportCsv: downloadDiagnosticsCsv,
  buildBundle: buildDiagnosticsBundle,
};

export function __resetEngineForTests(): void {
  if (_intervalTimer) { clearInterval(_intervalTimer); _intervalTimer = null; }
  _initPromise = null;
  _scanInFlight = null;
  __resetForTests();
}

export type { DiagnosticsIssue, HealthReport, RepairSummary };
