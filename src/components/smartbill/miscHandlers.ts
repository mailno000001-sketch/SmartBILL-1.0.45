'use client';
 
import React, { useCallback, useRef } from 'react';
import { idb, savePreRestoreSnapshot } from '@/services';
import { useAppShellStore } from './useAppShellStore';
import { csvCell } from '@/utils';
import type {
  Company,
  Expense,
  AuditLogEntry,
  Invoice,
  AuditAction,
} from '@/types';

interface CustomResetState {
  open: boolean;
  type: string;
  year: string;
  month: string;
  startDate: string;
  endDate: string;
}

interface BackupPromptState {
  open: boolean;
  onConfirm: (() => void) | null;
}

interface FyArchiveEntry {
  year: string;
  ledger?: Invoice[];
  closedAt?: string;
  archivedAt?: number;
  counts?: { invoices: number; expenses: number };
}

export interface MiscHandlerContext {
  activeCompanyId: string;
  companies: Record<string, Company>;
  activeCompany: Company;
  expenses: Expense[];
  fyArchives: Array<{ year: string; ledger?: Invoice[]; closedAt?: string; archivedAt?: number; counts?: { invoices: number; expenses: number } }>;
  customResetState: CustomResetState;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  setActiveCompanyId: React.Dispatch<React.SetStateAction<string>>;
  setExpenses: React.Dispatch<React.SetStateAction<Expense[]>>;
  setFyArchives: React.Dispatch<React.SetStateAction<FyArchiveEntry[]>>;
  setFyViewArchive: React.Dispatch<React.SetStateAction<{ year: string; ledger: Invoice[] } | null>>;
  setAuditLog: React.Dispatch<React.SetStateAction<AuditLogEntry[]>>;
  setCustomResetState: React.Dispatch<React.SetStateAction<CustomResetState>>;
  setBackupPromptState: React.Dispatch<React.SetStateAction<BackupPromptState>>;
  auditLogRef: React.MutableRefObject<AuditLogEntry[]>;
  showToast: (_msg: string, _type?: string) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  logAction: (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
}

const FY_YEAR_REGEX = /^\d{4}-\d{2}$/;

export function useMiscHandlers(ctx: MiscHandlerContext) {
  const {
    activeCompanyId, companies, setCompanies, setActiveCompanyId,
    activeCompany, updateActiveCompanyFn,
    expenses, setExpenses,
    fyArchives, setFyArchives, setFyViewArchive,
    setAuditLog, auditLogRef,
    customResetState, setCustomResetState,
    setBackupPromptState,
    showToast, confirmAction, logAction,
  } = ctx;

const isClosingFYRef = useRef(false);
const handleCloseFinancialYear = useCallback((year: string) => {
if (!year) return showToast('Select a financial year to close.', 'error');
if (!FY_YEAR_REGEX.test(String(year))) {
  showToast(`Invalid financial year format "${year}". Expected "YYYY-YY" (e.g. "2025-26").`, 'error');
  return;
}
if (isClosingFYRef.current) {
  showToast('A financial-year close is already in progress. Please wait for it to finish.', 'info');
  return;
}
confirmAction(`Close financial year ${year}? A read-only snapshot will be created. (Live data is NOT deleted.)`, async () => {
isClosingFYRef.current = true;
try {
const archivedAt = Date.now();
const counts = {
companies: Object.keys(companies).length,
invoices: (activeCompany?.ledger || []).length,
expenses: expenses.length,
};
const archiveBaseKey = `smartbill_fy_archive_${year}`;
await idb.set(`${archiveBaseKey}_meta`, { year, archivedAt, activeCompanyId, counts });
await Promise.all(Object.entries(companies).map(async ([cId, company]) => {
  const comp = company;
  const companySnapshot = {
    ...comp,
    ledger: comp.ledger ? structuredClone(comp.ledger) : [],
  };
  await idb.set(`${archiveBaseKey}_company_${cId}`, companySnapshot);
}));
await idb.set(`${archiveBaseKey}_expenses`, structuredClone(expenses));
const newArchives = [
{ year, archivedAt, counts },
...fyArchives.filter(a => a.year !== year),
];
setFyArchives(newArchives);
showToast(`Financial year ${year} archived successfully.`);
} catch (e) {
  showToast('Failed to archive financial year: ' + (e instanceof Error ? e.message : 'unknown error'), 'error');
} finally {
  isClosingFYRef.current = false;
}
});
}, [showToast, confirmAction, activeCompanyId, companies, expenses, activeCompany, fyArchives, setFyArchives]);
const handleRestoreFyArchive = useCallback((year: string) => {
confirmAction(`Restore ${year}? This will OVERWRITE your current live data with the archived snapshot.`, async () => {
try {
await savePreRestoreSnapshot(companies, activeCompanyId);
const archiveBaseKey = `smartbill_fy_archive_${year}`;
const meta = await idb.get(`${archiveBaseKey}_meta`) as Record<string, unknown> | null;
if (meta) {
  const companies: Record<string, Company> = {};
  const allKeys = await idb.getAllKeys(`${archiveBaseKey}_company_`);
  for (const key of allKeys) {
    const cId = key.replace(`${archiveBaseKey}_company_`, '');
    const companyData = await idb.get(key);
    if (companyData) companies[cId] = companyData as Company;
  }
  const expenses = await idb.get(`${archiveBaseKey}_expenses`) || [];
  if (Object.keys(companies).length === 0) return showToast('Archive is empty or corrupted.', 'error');
  for (const [cId, comp] of Object.entries(companies)) {
    if (!comp || typeof comp !== 'object' || !Array.isArray(comp.ledger) || !Array.isArray(comp.parties) || !Array.isArray(comp.products)) {
      return showToast(`Archive corrupted: company "${cId}" has invalid shape.`, 'error');
    }
  }
  setCompanies(companies);
  if (meta && meta.activeCompanyId) setActiveCompanyId(meta.activeCompanyId as string);
  if (Array.isArray(expenses)) setExpenses(expenses);
  showToast(`Financial year ${year} restored from archive.`);
  return;
}
const snapshot = await idb.get(`smartbill_fy_archive_${year}`) as Record<string, unknown> | null;
if (!snapshot || !snapshot.companies) return showToast('Archive not found or corrupted.', 'error');
setCompanies(snapshot.companies as Record<string, Company>);
if (snapshot.activeCompanyId) setActiveCompanyId(snapshot.activeCompanyId as string);
if (Array.isArray(snapshot.expenses)) setExpenses(snapshot.expenses as Expense[]);
showToast(`Financial year ${year} restored from archive.`);
} catch (err) {
console.error('FY archive restore failed:', err);
showToast(`Restore failed: ${err instanceof Error ? err.message : String(err)}. A pre-restore snapshot was saved.`, 'error');
}
});
}, [confirmAction, showToast, setActiveCompanyId, setCompanies, setExpenses, companies, activeCompanyId]);
const handleViewFyArchive = useCallback(async (year: string) => {
try {
const archiveBaseKey = `smartbill_fy_archive_${year}`;
const meta = await idb.get(`${archiveBaseKey}_meta`) as Record<string, unknown> | null;
if (meta) {
  const companies: Record<string, Company> = {};
  try {
    const allKeys = await idb.getAllKeys(`${archiveBaseKey}_company_`);
    for (const key of allKeys) {
      const cId = key.replace(`${archiveBaseKey}_company_`, '');
      const companyData = await idb.get(key);
      if (companyData) companies[cId] = companyData as Company;
    }
  } catch {  }
  const expenses = await idb.get(`${archiveBaseKey}_expenses`) || [];
  const flatLedger: Invoice[] = [];
  Object.values(companies).forEach((c: Company) => {
    if (Array.isArray(c?.ledger)) flatLedger.push(...c.ledger);
  });
  const snapshot = {
    year,
    archivedAt: meta.archivedAt,
    activeCompanyId: meta.activeCompanyId,
    counts: meta.counts,
    companies,
    expenses,
    ledger: flatLedger,
  };
  setFyViewArchive(snapshot);
  return;
}
const snapshot = await idb.get(`smartbill_fy_archive_${year}`) as Record<string, unknown> | null;
if (!snapshot) return showToast('Archive not found.', 'error');
setFyViewArchive(snapshot as unknown as { year: string; ledger: Invoice[] } | null);
} catch (err) {
console.error('FY archive view failed:', err);
showToast(`Could not read the ${year} archive: ${err instanceof Error ? err.message : String(err)}`, 'error');
}
}, [showToast, setFyViewArchive]);

const handleClearAuditLog = useCallback(() => {
const logToExport = auditLogRef.current || [];
if (logToExport.length === 0) {
  showToast('Audit log is already empty.', 'info');
  return;
}
const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const headers = ['Timestamp', 'Action', 'Entity Type', 'Entity ID', 'Entity Name', 'User', 'Details', 'Hash', 'PrevHash'];
const iso = (t: unknown): string => {
  if (typeof t === 'number' && !isNaN(t)) return new Date(t).toISOString();
  if (typeof t === 'string' && t) return t; 
  return '';
};
const rows = logToExport.map((e: AuditLogEntry) => [
  iso(e.timestamp),
  e.action || '',
  e.entity || '',
  e.entityId || '',
  e.entityName || '',
  e.user || '',
  e.details || '',
  e.hash || '',
  e.prevHash || '',
]);
const chainHeadHash = (logToExport[0] && logToExport[0].hash) || '';
const csv = [headers, ...rows].map(r => r.map((c: string) => csvCell(c)).join(',')).join('\n')
  + `\n${csvCell('chain-head-hash')},${csvCell(chainHeadHash)}\n${csvCell('exported-at')},${csvCell(ts)}\n${csvCell('entry-count')},${csvCell(logToExport.length)}\n`;
try {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `audit_log_backup_${ts}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
} catch(_e) {  }
confirmAction(
  `Clear the audit log? A CSV backup (${logToExport.length} entries + chain-head hash) has been downloaded. Type DELETE to confirm. The chain will be preserved with a CLEARED marker — the prior history will be removed from the live log but the chain-head hash links to the archived CSV.`,
  () => {
    try {
      logAction('CLEARED', 'AuditLog', 'all', 'Audit Log',
        `Cleared ${logToExport.length} entries. CSV backup exported at ${ts}. Chain-head hash of archived portion: ${chainHeadHash || '(genesis)'}`);
    } catch(_e) {  }
    const waitAndTrim = async () => {
      for (let i = 0; i < 20; i++) {
        const clearedEntry = auditLogRef.current.find((e: AuditLogEntry) => e.action === 'CLEARED' && (e.details || '').includes(ts));
        if (clearedEntry) {
          auditLogRef.current = [clearedEntry];
          setAuditLog([clearedEntry]);
          try { await idb.set('smartbill_audit_log', [clearedEntry]); } catch(_e) {  }
          return;
        }
        await new Promise(r => setTimeout(r, 50));
      }
      console.warn('[audit] CLEARED entry did not land within 1s — log not trimmed.');
    };
    void waitAndTrim();
    showToast(`Audit log cleared. CSV backup of ${logToExport.length} entries + chain-head hash downloaded. A CLEARED marker has been appended to the chain.`, 'success');
  },
  undefined,
  'DELETE'  
);
}, [confirmAction, showToast, auditLogRef, logAction, setAuditLog]);

const executeCustomReset = useCallback(() => {
const { type, year, month, startDate, endDate } = customResetState;
if (type === 'range' && startDate && endDate && startDate > endDate) return showToast("Start date must be before end date.", "error");
const keepPredicate = (inv: Invoice): boolean => {
  const invDate = inv.date || '';
  if (!invDate) return true;
  if (type === 'year') return invDate.substring(0, 4) !== year;
  else if (type === 'month') { const [y, m] = month.split('-'); return !(invDate.substring(0, 4) === y && invDate.substring(5, 7) === m); }
  else if (type === 'range') { return !(invDate >= startDate && invDate <= endDate); }
  return true;
};
const currentLedger = activeCompany.ledger || [];
const filteredLedger = currentLedger.filter(keepPredicate);
const removedCount = currentLedger.length - filteredLedger.length;
const filteredIds = new Set(filteredLedger.map(inv => inv.id));
const removedInvoices = currentLedger.filter(inv => !filteredIds.has(inv.id));
const snapshotForUndo = { type, year, month, startDate, endDate };
updateActiveCompanyFn(cur => {
const liveFiltered = (cur.ledger || []).filter(keepPredicate);
return { ledger: liveFiltered };
});
if (removedInvoices.length > 0) {
  try {
    useAppShellStore.getState().pushUndo({
      label: `Custom reset (${snapshotForUndo.type}): ${removedCount} invoice(s) removed`,
      undo: () => {
        updateActiveCompanyFn(cur => {
          const existingIds = new Set((cur.ledger || []).map((inv: Invoice) => inv.id));
          const toRestore = removedInvoices.filter(inv => !existingIds.has(inv.id));
          return { ledger: [...toRestore, ...(cur.ledger || [])] };
        });
        showToast(`Custom reset undone — ${removedInvoices.length} invoice(s) restored.`, 'success');
      },
    });
  } catch {  }
}
showToast(`Custom reset complete. ${removedCount} invoice(s) removed. (Undo available for 10s — click the toast.)`); setCustomResetState({ open: false, type: 'range', year: '', month: '', startDate: '', endDate: '' });
}, [showToast, customResetState, activeCompany, updateActiveCompanyFn, setCustomResetState]);

const askBackupBeforeReset = useCallback((onConfirm: () => void) => setBackupPromptState({ open: true, onConfirm }), [setBackupPromptState]);

  return {
    handleCloseFinancialYear,
    handleRestoreFyArchive,
    handleViewFyArchive,
    handleClearAuditLog,
    executeCustomReset,
    askBackupBeforeReset,
}
}
