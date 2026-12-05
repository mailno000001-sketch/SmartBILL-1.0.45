'use client';
import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Icons, AutoTextarea } from '@/components/Common';
import ThemedSelect from '@/components/Common/ThemedSelect';
import {
  diagnosticsEngine,
  REPAIR_REGISTRY,
  DIAG_ENGINE_VERSION,
} from '@/engines/diagnostics';
import { formatDateTime } from '@/utils';
import type {
  DiagnosticsIssue,
  DiagnosticsState,
  DiagEvent,
  DiagSeverity,
} from '@/engines/diagnostics/types';

export interface DiagnosticsPanelProps {
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
}

const SEVERITY_ORDER: DiagSeverity[] = ['critical', 'error', 'warning', 'info'];
const SEVERITY_META: Record<DiagSeverity, { label: string; icon: React.ReactNode; badge: string; text: string }> = {
  critical: { label: 'Critical', icon: <Icons.TriangleExclamation size={14} />, badge: 'bg-[var(--sb-danger-soft)] border-[var(--sb-danger)]', text: 'text-[var(--sb-danger)]' },
  error: { label: 'Error', icon: <Icons.CircleExclamation size={14} />, badge: 'bg-[var(--sb-danger-soft)] border-[var(--sb-danger)]', text: 'text-[var(--sb-danger)]' },
  warning: { label: 'Warning', icon: <Icons.TriangleExclamation size={14} />, badge: 'bg-[var(--sb-warning-soft)] border-[var(--sb-warning)]', text: 'text-[var(--sb-warning-ink)]' },
  info: { label: 'Info', icon: <Icons.CircleInfo size={14} />, badge: 'bg-[var(--sb-info-soft)] border-[var(--sb-info)]', text: 'text-[var(--sb-info)]' },
};

const STATUS_COLOR: Record<string, string> = {
  excellent: 'text-[var(--sb-success)]',
  good: 'text-[var(--sb-success)]',
  fair: 'text-[var(--sb-warning)]',
  poor: 'text-[var(--sb-danger)]',
};
const STATUS_BAR: Record<string, string> = {
  excellent: 'bg-[var(--sb-success)]',
  good: 'bg-[var(--sb-success)]',
  fair: 'bg-[var(--sb-warning)]',
  poor: 'bg-[var(--sb-danger)]',
};

const LEVEL_BADGE: Record<string, string> = {
  error: 'bg-[var(--sb-danger-soft)] text-[var(--sb-danger)] border-[var(--sb-danger)]',
  warn: 'bg-[var(--sb-warning-soft)] text-[var(--sb-warning-ink)] border-[var(--sb-warning)]',
  info: 'bg-[var(--sb-info-soft)] text-[var(--sb-info)] border-[var(--sb-info)]',
};

function formatTime(ts: number): string {
  try {
    return formatDateTime(ts, true);
  } catch {
    return String(ts);
  }
}

const IssueCard = React.memo(function IssueCard({
  issue,
  repairing,
  onRepair,
}: {
  issue: DiagnosticsIssue;
  repairing: boolean;
  onRepair: (_issue: DiagnosticsIssue) => void;
}) {
  const handler = REPAIR_REGISTRY[issue.code];
  const meta = SEVERITY_META[issue.severity];
  return (
    <div className={`border rounded-xl p-4 ${meta.badge}`} role="article" aria-label={`${meta.label}: ${issue.title}`}>
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 shrink-0 ${meta.text}`} aria-hidden="true">{meta.icon}</span>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className={`text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${meta.badge} ${meta.text}`}>{meta.label}</span>
            <h4 className="text-sm font-semibold text-foreground">{issue.title}</h4>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed mb-2">{issue.detail}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground font-medium mb-2">
            {issue.entityRef?.label && <span>Record: <span className="text-foreground font-semibold">{issue.entityRef.label}</span></span>}
            <span>Code: <span className="font-mono">{issue.code}</span></span>
            {issue.expected !== undefined && issue.actual !== undefined && (
              <span>Expected <span className="font-mono text-[var(--sb-success)]">{issue.expected}</span> · Found <span className="font-mono text-[var(--sb-danger)]">{issue.actual}</span></span>
            )}
          </div>
          {issue.repairable && handler ? (
            <button
              type="button"
              onClick={() => onRepair(issue)}
              disabled={repairing}
              className="btn-primary text-xs py-1.5 px-3 inline-flex items-center gap-1.5 disabled:opacity-60"
              aria-label={`Repair: ${handler.label}`}
            >
              {repairing ? <Icons.Loader size={12} spin /> : <Icons.Wrench size={12} />}
              {repairing ? 'Repairing…' : handler.label}
            </button>
          ) : (
            <p className="text-xs text-muted-foreground italic">
              {issue.repairable ? 'Manual fix — review the record in its panel.' : 'Not auto-repairable — see the detail above.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
});

const LogRow = React.memo(function LogRow({ event }: { event: DiagEvent }) {
  const badge = LEVEL_BADGE[event.level] || LEVEL_BADGE.info;
  return (
    <div className="flex items-start gap-2 py-1.5 border-b border-border/50 last:border-b-0">
      <span className="text-xs text-muted-foreground font-mono shrink-0 pt-0.5 w-26">{formatTime(event.timestamp)}</span>
      <span className={`text-xs font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${badge}`}>{event.level}</span>
      <span className="text-xs min-w-0 flex-1">
        <span className="font-mono text-muted-foreground">{event.code}</span>
        <span className="text-muted-foreground"> — </span>
        <span className="text-foreground">{event.message}</span>
        {(event.count || 1) > 1 && <span className="text-muted-foreground font-semibold tabular-nums"> ×{event.count}</span>}
      </span>
    </div>
  );
});

function DiagnosticsPanel({ showToast }: DiagnosticsPanelProps) {
  const state: DiagnosticsState = useSyncExternalStore(
    diagnosticsEngine.subscribe,
    diagnosticsEngine.getState,
  );
  const [scanning, setScanning] = useState(false);
  const [repairingIds, setRepairingIds] = useState<Set<string>>(new Set());
  const [repairingAll, setRepairingAll] = useState(false);
  const [logFilter, setLogFilter] = useState('problems');
  const [severityFilter, setSeverityFilter] = useState<'all' | DiagSeverity>('all');
  const [feedbackText, setFeedbackText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [organizedList, setOrganizedList] = useState('');
  const [feedbackError, setFeedbackError] = useState('');
  const [storageUsage, setStorageUsage] = useState<{ usage: number; quota: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    try {
      navigator.storage?.estimate?.().then((est) => {
        if (!cancelled && typeof est.usage === 'number' && typeof est.quota === 'number') {
          setStorageUsage({ usage: est.usage, quota: est.quota });
        }
      }).catch(() => {  });
    } catch {  }
    return () => { cancelled = true; };
  }, []);
  const report = state.report;
  const settings = state.settings;

  const sortedIssues = useMemo(() => {
    if (!report) return [];
    return [...report.issues].sort((a, b) => {
      const s = SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
      if (s !== 0) return s;
      return a.category.localeCompare(b.category);
    });
  }, [report]);

  const visibleIssues = useMemo(
    () => (severityFilter === 'all' ? sortedIssues : sortedIssues.filter((i) => i.severity === severityFilter)),
    [sortedIssues, severityFilter],
  );

  const filteredEvents = useMemo(() => {
    const events = [...state.events].reverse();
    if (logFilter === 'problems') return events.filter((e) => e.level === 'error' || e.level === 'warn');
    if (logFilter === 'info') return events.filter((e) => e.level === 'info');
    return events;
  }, [state.events, logFilter]);

  const repairableCount = useMemo(
    () => (report?.issues || []).filter((i) => i.repairable && REPAIR_REGISTRY[i.code]).length,
    [report],
  );

  const handleScan = useCallback(async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const result = await diagnosticsEngine.runScan('manual');
      showToast(`Scan complete — health score ${result.score} (${result.status}). ${result.issues.length} issue(s) found.`, result.status === 'poor' ? 'error' : 'success');
    } catch (e) {
      showToast(`Scan failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setScanning(false);
    }
  }, [scanning, showToast]);

  const handleRepairOne = useCallback(async (issue: DiagnosticsIssue) => {
    setRepairingIds((prev) => new Set(prev).add(issue.id));
    try {
      const summary = await diagnosticsEngine.repairOne(issue.id);
      const outcome = summary.outcomes[0];
      if (summary.repaired > 0) showToast(outcome?.message || 'Repaired.', 'success');
      else showToast(outcome?.message || 'Repair failed.', 'error');
    } catch (e) {
      showToast(`Repair failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setRepairingIds((prev) => { const next = new Set(prev); next.delete(issue.id); return next; });
    }
  }, [showToast]);

  const handleRepairAll = useCallback(async () => {
    if (repairingAll || repairableCount === 0) return;
    setRepairingAll(true);
    try {
      const summary = await diagnosticsEngine.repairAll();
      showToast(`Repaired ${summary.repaired} issue(s)${summary.failed ? `, ${summary.failed} failed` : ''}. Run a scan to verify.`, summary.failed > 0 ? 'error' : 'success');
    } catch (e) {
      showToast(`Repair failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setRepairingAll(false);
    }
  }, [repairingAll, repairableCount, showToast]);

  const handleExportJson = useCallback(async () => {
    try {
      const filename = await diagnosticsEngine.exportJson();
      showToast(`Diagnostics report downloaded: ${filename}`, 'success');
    } catch (e) {
      showToast(`Export failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  }, [showToast]);

  const handleExportCsv = useCallback(async () => {
    try {
      const filename = await diagnosticsEngine.exportCsv();
      showToast(`Log exported: ${filename}`, 'success');
    } catch (e) {
      showToast(`Export failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  }, [showToast]);

  const handleClearLogs = useCallback(() => {
    diagnosticsEngine.clearEvents();
    showToast('Diagnostics event log cleared.', 'success');
  }, [showToast]);

  const handleOrganizeFeedback = useCallback(async () => {
    const text = feedbackText.trim();
    if (!text || aiBusy) return;
    setAiBusy(true);
    setFeedbackError('');
    setOrganizedList('');
    try {
      const resp = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feedback: text }),
      });
      const data = (await resp.json()) as { list?: string; error?: string };
      if (!resp.ok || !data.list) {
        throw new Error(data.error || `Request failed (${resp.status}).`);
      }
      setOrganizedList(data.list);
      showToast('Feedback translated and organized into an English list.', 'success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setFeedbackError(msg);
      showToast(`Could not organize feedback: ${msg}`, 'error');
    } finally {
      setAiBusy(false);
    }
  }, [aiBusy, feedbackText, showToast]);

  const handleDownloadFeedback = useCallback(() => {
    if (!organizedList) return;
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const md = [
      '# SmartBILL — User Feedback Report (AI-organized)',
      '',
      `- **Generated:** ${formatDateTime(Date.now())}`,
      `- **Health score:** ${report ? `${report.score}/100 (${report.status})` : 'not scanned'}`,
      `- **Open issues:** ${report?.issues.length ?? 0}`,
      '',
      '## Original feedback (user\u2019s language)',
      '',
      feedbackText.trim(),
      '',
      '## Organized English list (for the developer / fixing AI)',
      '',
      organizedList,
      '',
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartbill-feedback-${stamp}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
    showToast('Feedback report downloaded.', 'success');
  }, [feedbackText, organizedList, report, showToast]);

  const handleCopyFeedback = useCallback(async () => {
    if (!organizedList) return;
    try {
      await navigator.clipboard.writeText(organizedList);
      showToast('English list copied to clipboard.', 'success');
    } catch {
      showToast('Clipboard copy failed — select the text manually.', 'error');
    }
  }, [organizedList, showToast]);

  const [baselineDataVersion] = useState(state.dataVersion);
  const showReloadBanner = state.dataVersion > baselineDataVersion;

  return (
    <div className="space-y-4 animate-fade-in">

      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-border">
        <h2 className="section-title"><Icons.HeartPulse className="mr-3 text-[var(--sb-success)]" /> Diagnostics &amp; Repair</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={handleScan} disabled={scanning} className="btn-primary text-sm py-2 px-4 inline-flex items-center gap-2 disabled:opacity-60">
            {scanning ? <Icons.Loader size={16} spin /> : <Icons.ArrowsRotate size={16} />}
            {scanning ? 'Scanning…' : 'Run Full Scan'}
          </button>
          <button type="button" onClick={handleExportJson} className="btn-secondary text-sm py-2 px-4 inline-flex items-center gap-2">
            <Icons.FileExport size={16} /> Download Report (JSON)
          </button>
          <button type="button" onClick={handleExportCsv} className="btn-secondary text-sm py-2 px-4 inline-flex items-center gap-2">
            <Icons.FileCsv size={16} /> Download Logs (CSV)
          </button>
        </div>
      </div>
      <p className="text-muted-foreground text-sm font-medium">
        The engine watches for crashes, errors, invoice math drift, and data-integrity faults — then repairs what it safely can. Engine v{DIAG_ENGINE_VERSION}.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        <div className="card p-6 flex flex-col">
          <div className="flex items-center gap-2 mb-3">
            <Icons.ClipboardCheck size={18} className="text-[var(--sb-success)]" />
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">Health Score</h3>
          </div>
          {report ? (
            <>
              <div className="flex items-baseline gap-2 mb-2">
                <span className={`text-5xl font-extrabold tabular-nums ${STATUS_COLOR[report.status]}`} aria-label={`Health score ${report.score} out of 100, status ${report.status}`}>{report.score}</span>
                <span className="text-sm text-muted-foreground font-semibold">/ 100 · {report.status.charAt(0).toUpperCase() + report.status.slice(1)}</span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden mb-3" role="progressbar" aria-valuenow={report.score} aria-valuemin={0} aria-valuemax={100} aria-label="Health score progress">
                <div className={`h-full rounded-full transition-all ${STATUS_BAR[report.status]}`} style={{ width: `${Math.min(100, report.score)}%` }} />
              </div>
              <dl className="text-xs text-muted-foreground space-y-1 mt-auto">
                <div className="flex justify-between"><dt>Last scan</dt><dd className="text-foreground font-semibold tabular-nums">{formatTime(report.scannedAt)}</dd></div>
                <div className="flex justify-between"><dt>Duration</dt><dd className="text-foreground font-semibold tabular-nums">{report.durationMs} ms</dd></div>
                <div className="flex justify-between"><dt>Records checked</dt><dd className="text-foreground font-semibold tabular-nums">{report.stats.companies} companies · {report.stats.invoices} invoices</dd></div>
                <div className="flex justify-between"><dt>Checks run</dt><dd className="text-foreground font-semibold tabular-nums">{report.stats.checksRun}</dd></div>

                {report.autoRepairedCount > 0 && (
                  <div className="flex justify-between"><dt>Auto-repaired</dt><dd className="text-[var(--sb-success-ink)] font-semibold tabular-nums" title="Safe fixes applied automatically by the engine's background pass">{report.autoRepairedCount} safe fix{report.autoRepairedCount === 1 ? '' : 'es'}</dd></div>
                )}
                {storageUsage && (
                  <div className="flex justify-between"><dt>Local storage</dt><dd className="text-foreground font-semibold tabular-nums" title={`${storageUsage.usage.toLocaleString()} of ${storageUsage.quota.toLocaleString()} bytes`}>{(storageUsage.usage / 1_048_576).toFixed(1)} MB used</dd></div>
                )}
              </dl>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
              <Icons.Loader size={28} spin className="text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">The startup scan is running. Click <span className="text-foreground font-semibold">Run Full Scan</span> to scan now.</p>
            </div>
          )}
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-2 mb-3">
            <Icons.Bug size={18} className="text-[var(--sb-success)]" />
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">Issues Found</h3>
          </div>
          {report && report.issues.length > 0 ? (
            <div className="space-y-2">

              {SEVERITY_ORDER.map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter((prev) => (prev === sev ? 'all' : sev))}
                  aria-pressed={severityFilter === sev}
                  className={`w-full flex items-center justify-between rounded-md px-1.5 py-0.5 -mx-1.5 transition-colors ${severityFilter === sev ? 'bg-muted' : 'hover:bg-muted/60'}`}
                  title={`Show only ${SEVERITY_META[sev].label} issues`}
                >
                  <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${SEVERITY_META[sev].text}`}>{SEVERITY_META[sev].icon}{SEVERITY_META[sev].label}</span>
                  <span className={`text-sm font-bold tabular-nums px-2 py-0.5 rounded border ${SEVERITY_META[sev].badge} ${SEVERITY_META[sev].text}`}>{report.issueCounts[sev]}</span>
                </button>
              ))}
              <div className="pt-2 mt-2 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                <span>Repairable now</span>
                <span className="text-foreground font-bold tabular-nums">{repairableCount}</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Icons.Check size={32} className="text-[var(--sb-success)] mb-2" />
              <p className="text-sm font-semibold text-foreground">All clear</p>
              <p className="text-xs text-muted-foreground">{report ? 'No issues found in the last scan.' : 'No scan yet — run one to verify.'}</p>
            </div>
          )}
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-2 mb-3">
            <Icons.ScrewdriverWrench size={18} className="text-[var(--sb-success)]" />
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">Engine Settings</h3>
          </div>
          <div className="space-y-3">
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoScan}
              onClick={() => { diagnosticsEngine.updateSettings({ autoScan: !settings.autoScan }); }}
              className="w-full flex items-center justify-between gap-3 border rounded-lg px-3 py-2 text-sm hover:bg-accent transition-colors"
            >
              <span className="text-left">
                <span className="block font-semibold text-foreground">Automatic scanning</span>
                <span className="block text-xs text-muted-foreground">Startup + every {settings.scanIntervalMinutes} min</span>
              </span>
              <span className={`text-xs font-bold px-2 py-1 rounded border ${settings.autoScan ? 'bg-[var(--sb-success-soft)] border-[var(--sb-success)] text-[var(--sb-success)]' : 'bg-muted border-border text-muted-foreground'}`}>
                {settings.autoScan ? 'ON' : 'OFF'}
              </span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoRepair}
              onClick={() => { diagnosticsEngine.updateSettings({ autoRepair: !settings.autoRepair }); }}
              className="w-full flex items-center justify-between gap-3 border rounded-lg px-3 py-2 text-sm hover:bg-accent transition-colors"
            >
              <span className="text-left">
                <span className="block font-semibold text-foreground">Auto-repair safe issues</span>
                <span className="block text-xs text-muted-foreground">Shape, dates, references, counts</span>
              </span>
              <span className={`text-xs font-bold px-2 py-1 rounded border ${settings.autoRepair ? 'bg-[var(--sb-success-soft)] border-[var(--sb-success)] text-[var(--sb-success)]' : 'bg-muted border-border text-muted-foreground'}`}>
                {settings.autoRepair ? 'ON' : 'OFF'}
              </span>
            </button>
            <div>
              <label htmlFor="diag-scan-interval" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Scan interval</label>
              <ThemedSelect
                id="diag-scan-interval"
                value={String(settings.scanIntervalMinutes)}
                onChange={(e) => { diagnosticsEngine.updateSettings({ scanIntervalMinutes: Math.max(1, parseInt(e.target.value, 10) || 15) }); }}
                className="input-field cursor-pointer text-sm py-2"
              >
                {[5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>Every {m} minutes</option>)}
              </ThemedSelect>
            </div>
          </div>
        </div>
      </div>

      {showReloadBanner && (
        <div role="status" aria-live="polite" className="border border-[var(--sb-warning)] bg-[var(--sb-warning-soft)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--sb-warning-ink)] font-medium flex items-center gap-2">
            <Icons.TriangleExclamation size={16} />
            Repairs updated your saved data. Reload the app to refresh all panels.
          </p>
          <button type="button" onClick={() => window.location.reload()} className="btn-primary text-sm py-2 px-4">Reload App</button>
        </div>
      )}

      <div className="card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
            <Icons.Wrench size={18} className="text-[var(--sb-success)]" /> Issues ({visibleIssues.length}{severityFilter !== 'all' ? ` of ${report?.issues.length || 0}` : ''})
          </h3>
          <div className="flex flex-wrap items-center gap-2">

            <div className="w-40">
              <label htmlFor="diag-severity-filter" className="sr-only">Filter issues by severity</label>
              <ThemedSelect id="diag-severity-filter" value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value as 'all' | DiagSeverity)} className="input-field cursor-pointer text-xs py-1.5">
                <option value="all">All severities</option>
                <option value="critical">Critical only</option>
                <option value="error">Errors only</option>
                <option value="warning">Warnings only</option>
                <option value="info">Info only</option>
              </ThemedSelect>
            </div>
            {repairableCount > 0 && (
              <button type="button" onClick={handleRepairAll} disabled={repairingAll} className="btn-primary text-sm py-2 px-4 inline-flex items-center gap-2 disabled:opacity-60">
                {repairingAll ? <Icons.Loader size={16} spin /> : <Icons.Wrench size={16} />}
                {repairingAll ? 'Repairing…' : `Repair All (${repairableCount})`}
              </button>
            )}
          </div>
        </div>
        {visibleIssues.length > 0 ? (
          <div className="space-y-3 max-h-96 overflow-y-auto pr-1" role="list" aria-label="Diagnostics issues">
            {visibleIssues.map((issue) => (
              <div role="listitem" key={issue.id}>
                <IssueCard issue={issue} repairing={repairingIds.has(issue.id)} onRepair={handleRepairOne} />
              </div>
            ))}
          </div>
        ) : (
          <div className="py-10 text-center">
            <Icons.Check size={36} className="text-[var(--sb-success)] mx-auto mb-3" />
            <p className="text-sm font-semibold text-foreground mb-1">{sortedIssues.length === 0 ? (report ? 'No issues found' : 'No scan yet') : 'No issues match this filter'}</p>
            <p className="text-xs text-muted-foreground">{sortedIssues.length === 0 ? (report ? 'Every check passed — math, integrity, storage, and crash logs are clean.' : 'Click "Run Full Scan" to check math, data integrity, storage, and crash logs.') : 'Switch the severity filter to "All severities" to see the rest.'}</p>
          </div>
        )}
      </div>

      <div className="card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
            <Icons.ListCheck size={18} className="text-[var(--sb-success)]" /> Event Log
            <span className="text-xs font-medium text-muted-foreground normal-case tracking-normal tabular-nums">({state.events.length} events)</span>
          </h3>
          <div className="flex items-center gap-2">
            <div className="w-40">
              <label htmlFor="diag-log-filter" className="sr-only">Filter events by level</label>
              <ThemedSelect id="diag-log-filter" value={logFilter} onChange={(e) => setLogFilter(e.target.value)} className="input-field cursor-pointer text-xs py-1.5">
                <option value="problems">Errors &amp; warnings</option>
                <option value="info">Info only</option>
                <option value="all">All events</option>
              </ThemedSelect>
            </div>
            <button type="button" onClick={handleClearLogs} disabled={state.events.length === 0} className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5 disabled:opacity-50">
              <Icons.Trash size={12} /> Clear
            </button>
          </div>
        </div>
        {filteredEvents.length > 0 ? (
          <div className="max-h-96 overflow-y-auto pr-1 font-mono" role="log" aria-label="Diagnostics event log">
            {filteredEvents.map((event) => <LogRow key={event.id} event={event} />)}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">No events match the filter.</p>
        )}
      </div>

      <div className="card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h3 className="text-sm font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
            <Icons.Pen size={18} className="text-[var(--sb-success)]" /> Feedback &amp; Issue Reporter
          </h3>
          <span className="text-xs font-bold uppercase tracking-widest px-2 py-1 rounded-full border border-primary/30 bg-primary/10 text-primary flex items-center gap-1.5"><Icons.Sparkles size={12} /> AI-powered</span>
        </div>
        <p className="text-xs text-muted-foreground font-medium mb-4 leading-relaxed">
          Write your feedback, issues, or problems in <strong className="text-foreground">your own language</strong> — Marathi, Hindi, Tamil, Hinglish, anything. AI translates it accurately and organizes it into a clean English list you can download and give to the developer, so an AI can fix the issues directly.
        </p>
        <AutoTextarea
          id="diag-feedback-text"
          aria-label="Your feedback in your own language"
          value={feedbackText}
          onChange={(e) => { setFeedbackText(e.target.value); }}
          className="input-field resize-none leading-relaxed"
          placeholder="तुमची समस्या किंवा सूचना तुमच्या भाषेत लिहा… / Write your feedback, issue, or suggestion in your own language…"
        />
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button
            type="button"
            onClick={handleOrganizeFeedback}
            disabled={aiBusy || feedbackText.trim().length < 3}
            className="btn-primary text-sm py-2 px-4 inline-flex items-center gap-2 disabled:opacity-60"
            title="Translate and organize your feedback into a clean English list"
          >
            {aiBusy ? <Icons.Loader size={16} spin /> : <Icons.Sparkles size={16} />}
            {aiBusy ? 'Organizing…' : 'Organize with AI'}
          </button>
          {organizedList && (
            <>
              <button
                type="button"
                onClick={handleDownloadFeedback}
                className="btn-secondary text-sm py-2 px-4 inline-flex items-center gap-2"
                title="Download the English list as a Markdown file for the developer"
              >
                <Icons.Download size={16} /> Download List (.md)
              </button>
              <button
                type="button"
                onClick={handleCopyFeedback}
                className="btn-secondary text-sm py-2 px-4 inline-flex items-center gap-2"
                title="Copy the English list to the clipboard"
              >
                <Icons.Copy size={16} /> Copy
              </button>
            </>
          )}
        </div>
        {aiBusy && (
          <p className="text-xs text-muted-foreground font-medium mt-2 flex items-center gap-1.5" role="status" aria-live="polite">
            <Icons.CircleInfo size={12} /> Translating and organizing your feedback — this can take a few seconds…
          </p>
        )}
        {feedbackError && (
          <p className="text-xs text-destructive font-semibold mt-2" role="alert">
            <Icons.CircleExclamation size={12} className="mr-1 inline" />{feedbackError}
          </p>
        )}
        {organizedList && (
          <div className="mt-4">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5"><Icons.Check size={12} className="text-[var(--sb-success)]" /> Organized English list</p>

            <div className="max-h-96 overflow-y-auto rounded-xl border border-border bg-muted/40 p-4 text-sm leading-relaxed whitespace-pre-wrap" aria-live="polite">
              {organizedList}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default DiagnosticsPanel;
