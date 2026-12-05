'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Icons, EmptyTableState } from '@/components/Common';
import { downloadCsv, csvCell, dateToLocalISO, todayISO, formatDateTime } from '@/utils';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { AuditLogEntry } from '@/types';
import {
  AUDIT_GENESIS_PREV_HASH,
  computeAuditEntryHash,
  verifyAuditChainIncremental,
  verifyAuditChainFull,
  type AuditChainVerification,
  type AuditChainFullVerification,
  type VerifyCursor,
} from '@/utils/scan-audit';
import ThemedSelect from '@/components/Common/ThemedSelect';

export { computeAuditEntryHash, AUDIT_GENESIS_PREV_HASH };

export interface AuditLogPanelProps {
  auditLog: AuditLogEntry[];
  setAuditLog: React.Dispatch<React.SetStateAction<AuditLogEntry[]>>;
  auditActionFilter: string;
  setAuditActionFilter: React.Dispatch<React.SetStateAction<string>>;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string) => void;
  handleClearAuditLog: () => void;
}

function AuditLogPanel(props: AuditLogPanelProps) {
  const {
    auditLog,
    auditActionFilter, setAuditActionFilter,
    showToast, confirmAction,
    handleClearAuditLog,
  } = props;

const [auditEntityFilter, setAuditEntityFilter] = useState('');
const [auditSearchQuery, setAuditSearchQuery] = useState('');
const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
useEffect(() => { const t = setTimeout(() => setDebouncedSearchQuery(auditSearchQuery), 200); return () => clearTimeout(t); }, [auditSearchQuery]);

const [chainVerification, setChainVerification] = useState<AuditChainVerification>({ status: 'verified', message: '' });
const verifyCursorRef = useRef<VerifyCursor>({ length: 0, newestHash: null });
useEffect(() => {
  let cancelled = false;
  verifyAuditChainIncremental(auditLog, verifyCursorRef.current).then(({ result, cursor }) => {
    if (!cancelled) {
      verifyCursorRef.current = cursor;
      setChainVerification(result);
    }
  }).catch(err => {
    if (!cancelled) setChainVerification({ status: 'broken', message: 'Audit log verification failed: ' + (err?.message || String(err)) });
  });
  return () => { cancelled = true; };
}, [auditLog]);

const [fullVerifyResult, setFullVerifyResult] = useState<AuditChainFullVerification | null>(null);
const [fullVerifyRunning, setFullVerifyRunning] = useState(false);
const auditLogRef = useRef(auditLog);
useEffect(() => { auditLogRef.current = auditLog; }, [auditLog]);

const fullVerifyRunningRef = useRef(false);
useEffect(() => { fullVerifyRunningRef.current = fullVerifyRunning; }, [fullVerifyRunning]);

const runFullVerify = React.useCallback(async () => {
  setFullVerifyRunning(true);
  try {
    const result = await verifyAuditChainFull(auditLogRef.current);
    setFullVerifyResult(result);
  } catch (err: unknown) {
    setFullVerifyResult({
      status: 'broken',
      tamperedIndices: [],
      tamperedIds: [],
      checkedCount: 0,
      message: 'Full verification failed: ' + (err instanceof Error ? err.message : String(err)),
    });
  } finally {
    setFullVerifyRunning(false);
  }
}, []);

useEffect(() => {
  const initialTimer = setTimeout(() => { runFullVerify(); }, 1500);
  const intervalId = setInterval(() => {
    if (!fullVerifyRunningRef.current) runFullVerify();
  }, 60_000);
  return () => { clearTimeout(initialTimer); clearInterval(intervalId); };
}, [runFullVerify]);

const tamperedIdSet = useMemo(() => {
  if (!fullVerifyResult || fullVerifyResult.tamperedIds.length === 0) return new Set<string>();
  return new Set(fullVerifyResult.tamperedIds);
}, [fullVerifyResult]);

const now = new Date();
const todayStr = dateToLocalISO(now);
const weekStartMs = useMemo(() => {
  void todayStr;
  const d = new Date(); d.setDate(d.getDate() - 7); return d.getTime();
}, [todayStr]);
const [, setMidnightTick] = useState(0);
useEffect(() => {
  const msUntilMidnight = (() => {
    const next = new Date(); next.setHours(24, 0, 0, 0);
    return next.getTime() - Date.now() + 1000;
  })();
  const t = setTimeout(() => setMidnightTick(n => n + 1), msUntilMidnight);
  return () => clearTimeout(t);
}, []);
const todayCount = useMemo(() => auditLog.filter(a => dateToLocalISO(new Date(a.timestamp)) === todayStr).length, [auditLog, todayStr]);
const weekCount = useMemo(() => auditLog.filter(a => a.timestamp >= weekStartMs).length, [auditLog, weekStartMs]);
const actionTypes = useMemo(() => Array.from(new Set(auditLog.map(a => a.action).filter(Boolean))).sort(), [auditLog]);
const entityTypes = useMemo(() => Array.from(new Set(auditLog.map(a => a.entity).filter(Boolean))).sort(), [auditLog]);
const filtered = useMemo(() => auditLog
  .filter(a => !auditActionFilter || a.action === auditActionFilter)
  .filter(a => !auditEntityFilter || a.entity === auditEntityFilter)
  .filter(a => {
    if (!debouncedSearchQuery) return true;
    const q = debouncedSearchQuery.toLowerCase();
    return (a.entityName && String(a.entityName).toLowerCase().includes(q))
        || (a.details && String(a.details).toLowerCase().includes(q))
        || (a.user && String(a.user).toLowerCase().includes(q));
  }), [auditLog, auditActionFilter, auditEntityFilter, debouncedSearchQuery]);
const actionBadge = (a: string) => a === 'DELETE' ? 'badge-danger' : a === 'CREATE' ? 'badge-success' : a === 'UPDATE' ? 'badge-success' : a === 'PAYMENT' ? 'badge-success' : a === 'REMINDER' ? 'badge-warning' : 'bg-secondary text-muted-foreground border-border';
const handleExportAuditCsv = (exportAll = false) => {
  const data = exportAll ? auditLog : filtered;
  if (data.length === 0) { showToast('Nothing to export.', 'error'); return; }
  const rows = ['Timestamp,Action,Entity,Entity Name,Details,User'];
  for (let i = data.length - 1; i >= 0; i--) {
    const a = data[i];
    rows.push([
      csvCell(formatDateTime(a.timestamp)),
      csvCell(a.action),
      csvCell(a.entity),
      csvCell(a.entityName || ''),
      csvCell(a.details || ''),
      csvCell(a.user || ''),
    ].join(','));
  }
  const suffix = exportAll ? 'all' : 'filtered';
  downloadCsv(`AuditLog_Export_${suffix}_${todayISO()}.csv`, rows);
  showToast(`Exported ${data.length} audit-log entr${data.length === 1 ? 'y' : 'ies'} to CSV.`, 'success');
};
const hasActiveFilters = auditActionFilter || auditEntityFilter || auditSearchQuery;
const clearAllFilters = () => { setAuditActionFilter(''); setAuditEntityFilter(''); setAuditSearchQuery(''); };
const scrollRef = useRef<HTMLDivElement>(null);

// eslint-disable-next-line react-hooks/incompatible-library -- advisory only: no React Compiler in this build
const rowVirtualizer = useVirtualizer({
  count: filtered.length,
  getScrollElement: () => scrollRef.current,
  estimateSize: () => 60,
  overscan: 10,
  measureElement: (el) => el?.getBoundingClientRect().height || 60,
});
return (
<div className="space-y-4 animate-fade-in">

<div className="flex items-center justify-between pb-2 border-b border-border">
<h2 className="section-title"><Icons.ListCheck className="mr-3 text-primary" /> Audit Log</h2>

<div className="eq-row">

<button type="button" onClick={runFullVerify} disabled={auditLog.length === 0 || fullVerifyRunning} className="btn-secondary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed" title="Recompute the SHA-256 hash chain from genesis to the latest entry and flag any tampered rows." aria-label="Verify full audit-log hash chain">{fullVerifyRunning ? <Icons.Loader size={14} className="mr-2 animate-spin" /> : <Icons.Shield size={14} className="mr-2" />}{fullVerifyRunning ? 'Verifying…' : 'Verify All'}</button>

<button type="button" onClick={() => handleExportAuditCsv(false)} disabled={filtered.length === 0} className="btn-secondary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed" title="Export filtered entries"><Icons.FileCsv size={14} className="mr-2" /> Export CSV</button>

<button type="button" onClick={() => handleExportAuditCsv(true)} disabled={auditLog.length === 0} className="btn-secondary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed" title="Export ALL entries (ignores filters)"><Icons.FileCsv size={14} className="mr-2" /> Export All</button>
<button type="button" onClick={() => confirmAction('Clear the ENTIRE audit log? This is IRREVERSIBLE and violates the 6-year GST retention guideline. Export to CSV first for archival. Type CLEAR to confirm.', handleClearAuditLog, null, 'CLEAR')} disabled={auditLog.length === 0} className="btn-danger text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"><Icons.Trash size={14} className="mr-2" /> Clear Log</button>
</div>
</div>
<p className="text-muted-foreground text-sm font-medium">Auto-recorded key actions (invoices saved/deleted, payments, company switches, reminders). The log is uncapped by default so nothing is auto-pruned; GST records must be retained for 6 years per the CGST Act, so export to CSV regularly for long-term archival.</p>

{chainVerification.status === 'broken' && (
  <div className="p-3 bg-[var(--sb-danger-soft)] text-[var(--sb-danger-ink)] rounded-lg flex items-start gap-2 border border-[color-mix(in_oklch,var(--sb-danger)_20%,transparent)] text-sm font-medium" role="alert">
    <Icons.AlertCircle size={16} className="mt-0.5 shrink-0" />
    <div>
      <span className="block font-bold uppercase tracking-wider text-xs mb-1">Audit Log Tamper Detected</span>
      {chainVerification.message}
    </div>
  </div>
)}
{chainVerification.status === 'legacy' && auditLog.length > 0 && (
  <div className="p-3 bg-[var(--sb-warning-soft)] text-[var(--sb-warning-ink)] rounded-lg flex items-start gap-2 border border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] text-sm font-medium" role="status">
    <Icons.Shield size={16} className="mt-0.5 shrink-0" />
    <div>
      <span className="block font-bold uppercase tracking-wider text-xs mb-1">Audit Log Not Yet Tamper-Evident</span>
      {chainVerification.message}
    </div>
  </div>
)}
{chainVerification.status === 'verified' && auditLog.length > 0 && (
  <div className="p-2 badge-success-strong rounded-lg flex items-center gap-2 border border-primary/20 text-xs font-medium" role="status">
    <Icons.Shield size={14} className="shrink-0" />
    <span>Audit log integrity verified — SHA-256 hash chain intact.</span>
  </div>
)}

{fullVerifyResult && fullVerifyResult.status === 'broken' && (
  <div className="p-3 bg-[var(--sb-danger-soft)] text-[var(--sb-danger-ink)] rounded-lg flex items-start gap-2 border border-[color-mix(in_oklch,var(--sb-danger)_20%,transparent)] text-sm font-medium" role="alert">
    <Icons.AlertCircle size={16} className="mt-0.5 shrink-0" />
    <div>
      <span className="block font-bold uppercase tracking-wider text-xs mb-1">Full-Chain Tamper Detected (Periodic Verify)</span>
      {fullVerifyResult.message}
      {fullVerifyResult.tamperedIds.length > 0 && <span className="block mt-1 text-xs text-destructive">{fullVerifyResult.tamperedIds.length} row{fullVerifyResult.tamperedIds.length === 1 ? '' : 's'} flagged below — look for the “TAMPERED” badge in the Action column.</span>}
    </div>
  </div>
)}
{fullVerifyResult && fullVerifyResult.status === 'verified' && auditLog.length > 0 && (
  <div className="p-2 bg-[var(--sb-info-soft)] text-[var(--sb-info-ink)] rounded-lg flex items-center gap-2 border border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)] text-xs font-medium" role="status">
    <Icons.Shield size={14} className="shrink-0" />
    <span>{fullVerifyResult.message} (Periodic full-verify — re-runs every 60s.)</span>
  </div>
)}
{fullVerifyResult && fullVerifyResult.status === 'legacy' && auditLog.length > 0 && (
  <div className="p-2 bg-[var(--sb-warning-soft)] text-[var(--sb-warning-ink)] rounded-lg flex items-center gap-2 border border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] text-xs font-medium" role="status">
    <Icons.Shield size={14} className="shrink-0" />
    <span>{fullVerifyResult.message}</span>
  </div>
)}

<div className="stat-grid">
<div className="card p-5 flex items-center gap-4">
<span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-secondary text-muted-foreground shrink-0"><Icons.ListCheck /></span>
<div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Actions</span><span className="text-lg font-bold text-foreground tabular-nums">{auditLog.length}</span></div>
</div>
<div className="card p-5 flex items-center gap-4">
<span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><i className="fa-solid fa-calendar-day" aria-hidden="true"></i></span>
<div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Today's Actions</span><span className="text-lg font-bold text-primary tabular-nums">{todayCount}</span></div>
</div>
<div className="card p-5 flex items-center gap-4">
<span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><i className="fa-solid fa-calendar-week" aria-hidden="true"></i></span>
<div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">This Week</span><span className="text-lg font-bold text-primary tabular-nums">{weekCount}</span></div>
</div>
</div>

<div className="card p-0 overflow-hidden">
<div className="p-4 border-b border-border bg-card flex flex-row items-center gap-3">
<div className="flex items-center gap-3">
<label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="audit-action-filter">Action:</label>
<ThemedSelect id="audit-action-filter" value={auditActionFilter} onChange={e => setAuditActionFilter(e.target.value)} className="input-field w-auto cursor-pointer shadow-none border-border text-sm">
<option value="">All Actions</option>
{actionTypes.map(a => <option key={a} value={a}>{a}</option>)}
</ThemedSelect>
</div>

<div className="flex items-center gap-3">
<label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="audit-entity-filter">Entity:</label>
<ThemedSelect id="audit-entity-filter" value={auditEntityFilter} onChange={e => setAuditEntityFilter(e.target.value)} className="input-field w-auto cursor-pointer shadow-none border-border text-sm">
<option value="">All Entities</option>
{entityTypes.map(e => <option key={e} value={e}>{e}</option>)}
</ThemedSelect>
</div>

<div className="flex-1 min-w-[200px] relative">
<span className="absolute left-3 top-2.5 text-muted-foreground"><Icons.Search size={14} /></span>
<input type="text" aria-label="Search audit log by entity name, details, or user" placeholder="Search entity name, details, user..." value={auditSearchQuery} onChange={e => setAuditSearchQuery(e.target.value)} className="input-field pl-9 shadow-none border-border text-sm" />
</div>
{hasActiveFilters && <button type="button" onClick={clearAllFilters} className="text-xs font-semibold text-destructive hover:text-destructive/80 font-semibold px-2 py-1 transition-colors whitespace-nowrap"><Icons.Times size={12} className="mr-1 inline" />Clear Filters</button>}
</div>
<div className="px-4 py-2 border-b border-border bg-muted/50 text-xs font-semibold text-muted-foreground">
Showing {filtered.length} of {auditLog.length} entr{filtered.length === 1 ? 'y' : 'ies'}
</div>
<div ref={scrollRef} className="overflow-auto scrollbar-thin max-h-[60vh]">

<table className="sb-col-rules w-full text-left virtualized-table" aria-label="Audit log entries">
<thead className="bg-muted sticky top-0 z-[var(--z-sticky)]">
<tr>
<th scope="col" className="table-header border-none pl-5">Timestamp</th>
<th scope="col" className="table-header border-none">Action</th>
<th scope="col" className="table-header border-none">Entity</th>
<th scope="col" className="table-header border-none">Name</th>
<th scope="col" className="table-header border-none">Details</th>
<th scope="col" className="table-header border-none pr-5">User</th>
</tr>
</thead>
<tbody>
{filtered.length === 0 ? (
<EmptyTableState cols={6}>
<div className="flex flex-col items-center">
<div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-muted to-card flex items-center justify-center mb-4 ring-1 ring-border"><Icons.ListCheck size={26} className="text-muted-foreground" /></div>
<p className="text-base font-bold text-muted-foreground mb-1">{hasActiveFilters ? 'No entries match your filters' : 'No actions logged yet'}</p>
<p className="text-sm text-muted-foreground font-medium max-w-sm">{hasActiveFilters ? 'Try adjusting the action / entity / search filters above.' : 'Save, delete, or pay an invoice — then come back here to see the audit trail.'}</p>
{hasActiveFilters && <button type="button" onClick={clearAllFilters} className="mt-4 px-4 py-2 bg-secondary text-muted-foreground rounded-lg hover:bg-accent transition-colors text-sm">Clear All Filters</button>}
</div>
</EmptyTableState>
) : (
<>
{rowVirtualizer.getVirtualItems()[0]?.start > 0 && (
  <tr aria-hidden="true" style={{ background: 'transparent', height: rowVirtualizer.getVirtualItems()[0].start }}><td colSpan={6} style={{ height: rowVirtualizer.getVirtualItems()[0].start, padding: 0, border: 0, background: 'transparent' }} /></tr>
)}
{rowVirtualizer.getVirtualItems().map(virtualRow => {
const a = filtered[filtered.length - 1 - virtualRow.index];
return (
<tr key={a.id} className={`border-b border-border hover:bg-muted/50 transition-colors ${tamperedIdSet.has(a.id) ? 'bg-destructive/10 hover:bg-destructive/20' : ''}`}>
<td className="table-cell pl-5 text-muted-foreground font-mono whitespace-nowrap text-sm">{formatDateTime(a.timestamp)}</td>
<td className="table-cell"><span className={`px-2 py-1 rounded text-xs font-bold uppercase tracking-wider border ${actionBadge(a.action)}`}>{a.action}</span>{tamperedIdSet.has(a.id) && <span className="ml-1 px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider border border-destructive/30 bg-destructive/20 text-destructive" title="This entry failed full-chain verification — its stored hash doesn't match the recomputed hash, or its prevHash link is broken.">Tampered</span>}</td>
<td className="table-cell text-muted-foreground font-medium">{a.entity}</td>
<td className="table-cell font-semibold text-foreground">{a.entityName || '—'}</td>
<td className="table-cell text-muted-foreground text-sm">{a.details || '—'}</td>
<td className="table-cell text-muted-foreground text-sm pr-5">{a.user}</td>
</tr>
);
})
}
{(() => { const vi = rowVirtualizer.getVirtualItems(); const pad = vi.length ? rowVirtualizer.getTotalSize() - vi[vi.length - 1].end : 0; return pad > 0 ? (<tr aria-hidden="true" style={{ background: 'transparent', height: pad }}><td colSpan={6} style={{ height: pad, padding: 0, border: 0, background: 'transparent' }} /></tr>) : null; })()}
</>
)}
</tbody>
</table>
</div>
</div>
</div>
);
}

export default React.memo(AuditLogPanel);
