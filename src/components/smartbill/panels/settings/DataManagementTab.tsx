'use client';
import React, { useEffect, useState } from 'react';
import { Icons } from '@/components/Common';
import { formatDateTime } from '@/utils';
import { MAX_BACKUP_SIZE_BYTES } from '@/services';
import { decryptString, BACKUP_MAGIC, BACKUP_MAGIC_V1 } from '@/services/crypto';
import { getPreRestoreSnapshot, PRERESTORE_SNAPSHOT_KEY, type PrerestoreSnapshot } from '@/services/backup';
import { idb } from '@/services/idb';
import { validateAndSanitizeBackup, type BackupPayload } from './backupValidation';
import { applyValidatedBackupRestore } from './backupRestore';
import type { CustomResetState, CsvImportState, ExportModalState, SettingsFyArchive } from './settingsTypes';
import type { Company } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

type ShowToast = (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;

export interface DataManagementTabProps {
  setExportModalState: React.Dispatch<React.SetStateAction<ExportModalState>>;
  setCustomResetState: React.Dispatch<React.SetStateAction<CustomResetState>>;
  setCsvImportState: React.Dispatch<React.SetStateAction<CsvImportState>>;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  askBackupBeforeReset: (_onConfirm: () => void) => void;
  handleFactoryReset: () => void;
  companies: Record<string, Company>;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  setActiveCompanyId: React.Dispatch<React.SetStateAction<string>>;
  fyCloseYear: string;
  setFyCloseYear: React.Dispatch<React.SetStateAction<string>>;
  fyYearOptions: string[];
  fyArchives: SettingsFyArchive[];
  handleCloseFinancialYear: (_year: string) => void;
  handleRestoreFyArchive: (_year: string) => void;
  handleViewFyArchive: (_year: string) => void;
  showToast: ShowToast;
  logAction?: (_action: import('@/types').AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
}

export default function DataManagementTab(props: DataManagementTabProps) {
  const {
    setExportModalState,
    setCustomResetState, setCsvImportState,
    confirmAction,
    askBackupBeforeReset,
    handleFactoryReset,
    companies, setCompanies, setActiveCompanyId,
    fyCloseYear, setFyCloseYear, fyYearOptions, fyArchives,
    handleCloseFinancialYear, handleRestoreFyArchive, handleViewFyArchive,
    showToast,
    logAction,
  } = props;

const [pendingEncFile, setPendingEncFile] = useState<{ name: string; text: string } | null>(null);
const [restorePassphrase, setRestorePassphrase] = useState('');
const [prerestoreSnapshot, setPrerestoreSnapshot] = useState<PrerestoreSnapshot | null>(null);

useEffect(() => {
  let cancelled = false;
  void getPreRestoreSnapshot().then(s => { if (!cancelled) setPrerestoreSnapshot(s); }).catch(() => {});
  return () => { cancelled = true; };
}, []);

const runValidatedRestore = async (json: string, label: string): Promise<void> => {
  showToast('Verifying backup integrity...', 'info');
  await new Promise(resolve => setTimeout(resolve, 50));
  let parsed: BackupPayload;
  try {
    parsed = await validateAndSanitizeBackup(json, label);
  } catch (err: unknown) {
    showToast(err instanceof Error ? err.message : 'Restore failed.', 'error');
    return;
  }
  showToast('Backup integrity verified.', 'success');
  await applyValidatedBackupRestore({
    parsed,
    sourceLabel: label,
    companies,
    setCompanies,
    setActiveCompanyId,
    showToast,
    confirmAction,
    logAction,
    onApplied: (applied) => {
      void getPreRestoreSnapshot().then(setPrerestoreSnapshot).catch(() => {});
      showToast(
        `Database restored successfully!${applied.overwriteNames.length > 0 ? ` (${applied.overwriteNames.length} company${applied.overwriteNames.length === 1 ? '' : 's'} overwritten: ${applied.overwriteNames.join(', ')})` : ''}${applied.snapshotSaved ? ' A pre-restore snapshot was saved (Settings → Data Management → restore point).' : ''}`,
        'success',
      );
    },
  });
};

const decryptAndRestore = async (): Promise<void> => {
  if (!pendingEncFile) return;
  if (restorePassphrase.length < 8) {
    showToast('Passphrase must be at least 8 characters.', 'error');
    return;
  }
  try {
    showToast('Decrypting backup...', 'info');
    const json = await decryptString(pendingEncFile.text, restorePassphrase);
    if (json === null) {
      showToast('Decryption failed — wrong passphrase or corrupted backup file.', 'error');
      return;
    }
    const label = `local file "${pendingEncFile.name}" (decrypted)`;
    setPendingEncFile(null);
    setRestorePassphrase('');
    await runValidatedRestore(json, label);
  } catch (err: unknown) {
    showToast('Decryption failed: ' + (err instanceof Error ? err.message : 'unknown error'), 'error');
  }
};

const restoreFromSnapshot = async (): Promise<void> => {
  const snapshot = prerestoreSnapshot;
  if (!snapshot) { showToast('No pre-restore snapshot found.', 'error'); return; }
  try {
    await runValidatedRestore(snapshot.json, `pre-restore snapshot (${formatDateTime(snapshot.savedAt)})`);
  } catch (err: unknown) {
    showToast('Snapshot restore failed: ' + (err instanceof Error ? err.message : 'unknown error'), 'error');
  }
};

const deleteSnapshot = () => {
  idb.delete(PRERESTORE_SNAPSHOT_KEY).then(() => {
    setPrerestoreSnapshot(null);
    showToast('Pre-restore snapshot deleted.');
  }).catch(() => showToast('Could not delete the pre-restore snapshot.', 'error'));
};

const looksEncrypted = (fileName: string, text: string): boolean =>
  fileName.toLowerCase().endsWith('.enc') ||
  text.startsWith(btoa(BACKUP_MAGIC)) ||
  text.startsWith(btoa(BACKUP_MAGIC_V1));

return (
<>

<h3 className="text-lg font-semibold text-foreground mb-4 border-b border-border pb-2">Local Data Management &amp; Resets</h3>

<div role="alert" className="text-xs text-[var(--sb-warning-ink)] bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] p-3 rounded-lg mb-4 flex items-start gap-2">
  <Icons.AlertCircle size={12} className="inline mr-1 text-[var(--sb-warning-ink)] shrink-0 mt-0.5" />
  <span>

    <strong>Backups are AES-GCM encrypted when a passphrase is set (Settings → Google Drive → Auto-Backup System); without one they contain all invoice + party data in plaintext.</strong> Anyone with file-system access to an unencrypted backup file can read it — do NOT store it on a shared drive or cloud-sync folder without additional encryption. Encrypted (<code className="bg-secondary text-primary px-1 py-0.5 rounded">.enc</code>) backups can be restored below — you'll be prompted for the passphrase.
  </span>
</div>
<div className="space-y-4">
<div className="flex flex-row gap-4 flex-wrap">
<button type="button" onClick={() => setExportModalState({ open: true, ledger: true, parties: true, products: true, companySettings: true })} className="btn-secondary">
<Icons.Download size={16} className="mr-2 text-muted-foreground" /> Export Entire Database
</button>
<label className="cursor-pointer btn-secondary px-5 py-2.5 rounded-lg font-medium transition-colors flex items-center shadow-sm">
<Icons.UploadFile size={16} className="mr-2" /> Restore Database

<input type="file" accept=".json,.enc" aria-label="Restore database from JSON or encrypted backup file" className="hidden" onChange={async (e) => {
const file = e.target.files && e.target.files[0]; if (!file) return;
showToast('Reading backup file...', 'info');
try {
if (file.size > MAX_BACKUP_SIZE_BYTES) {
  showToast(`Backup file is ${(file.size / 1024 / 1024).toFixed(0)} MB — exceeds the ${(MAX_BACKUP_SIZE_BYTES / 1024 / 1024).toFixed(0)} MB size cap. Restore aborted.`, 'error');
  e.target.value = '';
  return;
}
const text = await file.text();
if (looksEncrypted(file.name, text)) {
  setPendingEncFile({ name: file.name, text });
  setRestorePassphrase('');
  showToast('Encrypted backup detected — enter its passphrase below to decrypt and restore.', 'info');
  e.target.value = '';
  return;
}
await runValidatedRestore(text, `local file "${file.name}"`);
} catch (err: unknown) { showToast("Failed to read backup file: " + (err instanceof Error ? err.message : 'unknown error'), "error"); }
e.target.value = '';
}} />
</label>
<button type="button" onClick={() => askBackupBeforeReset(() => setCustomResetState({ open: true, type: 'range', year: '', month: '', startDate: '', endDate: '' }))} className="bg-card text-[var(--sb-warning-ink)] px-4 py-2.5 rounded-lg hover:bg-[var(--sb-warning-soft)] font-bold transition-all duration-[var(--transition-fast)] border border-border hover:border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] flex items-center justify-center shadow-sm">
<Icons.Trash size={16} className="mr-2" /> Custom Date Reset
</button>

<button type="button" onClick={() => setCsvImportState({ open: true, kind: 'parties', preview: null, error: null })} className="btn-secondary" title="Import parties, products, or invoices from a CSV file">
<Icons.FileCsv size={16} className="mr-2 text-primary" /> Import CSV
</button>
<button type="button" onClick={() => askBackupBeforeReset(() => confirmAction("This will erase all data including API keys permanently. Type 'RESET' to confirm.", handleFactoryReset, null, 'RESET'))} className="btn-danger">
<Icons.Trash size={16} className="mr-2" /> Factory Reset
</button>
</div>

{pendingEncFile && (
<div className="p-4 rounded-xl border border-primary/30 bg-primary/10">
<label htmlFor="settings-restore-passphrase" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Passphrase for “{pendingEncFile.name}”</label>
<div className="flex items-center gap-2">
<input
  id="settings-restore-passphrase"
  type="password"
  autoComplete="off"
  value={restorePassphrase}
  onChange={(e) => setRestorePassphrase(e.target.value)}
  onKeyDown={(e) => { if (e.key === 'Enter') { void decryptAndRestore(); } }}
  placeholder="Backup passphrase (min 8 characters)"
  className="input-field text-sm flex-1"
/>
<button type="button" onClick={() => { void decryptAndRestore(); }} className="btn-primary text-sm py-2 px-4 whitespace-nowrap">
<Icons.Shield size={14} className="mr-1.5" /> Decrypt &amp; Restore
</button>
<button type="button" onClick={() => { setPendingEncFile(null); setRestorePassphrase(''); }} className="btn-secondary text-sm py-2 px-4 shadow-none whitespace-nowrap">Cancel</button>
</div>
<p className="text-xs text-muted-foreground mt-1.5 font-medium">Wrong passphrases fail the AES-GCM integrity check — your data is not modified until decryption succeeds.</p>
</div>
)}

{prerestoreSnapshot && (
<div className="flex flex-row justify-between items-center p-4 rounded-xl border border-border bg-muted gap-4">
<div className="flex flex-col">
<span className="font-semibold text-foreground text-sm">Pre-restore restore point</span>
<span className="text-xs text-muted-foreground font-medium mt-0.5">Snapshot of your data saved before the last restore — {formatDateTime(prerestoreSnapshot.savedAt)}</span>
</div>
<div className="flex items-center gap-2 shrink-0">
<button type="button" onClick={() => confirmAction('Restore this pre-restore snapshot? Your CURRENT data will be replaced (a new restore point of the current state is saved first).', () => { void restoreFromSnapshot(); })} className="btn-secondary text-sm py-2 whitespace-nowrap">
<Icons.Shield size={14} className="mr-1.5 text-primary" /> Restore pre-restore snapshot
</button>
<button type="button" onClick={deleteSnapshot} aria-label="Delete pre-restore snapshot" className="btn-secondary text-sm py-2 px-3 shadow-none whitespace-nowrap" title="Delete the restore point">
<Icons.Trash size={14} className="text-muted-foreground" />
</button>
</div>
</div>
)}
</div>

<h3 className="text-lg font-semibold text-foreground mb-4 border-b border-border pb-2 flex items-center mt-8"><i className="fa-solid fa-calendar-check mr-2 text-primary" aria-hidden="true"></i> Financial Year Closing</h3>
<div className="space-y-4">
<p className="text-xs text-muted-foreground bg-primary/10 border border-primary/20 p-3 rounded-lg">
<Icons.Shield size={12} className="inline mr-1 text-primary" />
Closing a financial year will archive all invoices, expenses, and production orders for that year. This creates a snapshot you can restore later. <strong>Closing does NOT delete data</strong> — it creates a read-only snapshot.
</p>
<div className="flex flex-row gap-4 items-end p-4 rounded-xl border border-border bg-muted">
<div className="flex-1">
<label htmlFor="settings-fy-close-year" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Financial Year</label>
<ThemedSelect id="settings-fy-close-year" value={fyCloseYear} onChange={e => setFyCloseYear(e.target.value)} className="input-field cursor-pointer text-sm">
<option value="">— Select FY —</option>
{fyYearOptions.map(y => <option key={y} value={y}>{y}</option>)}
</ThemedSelect>
</div>
<button type="button" onClick={() => handleCloseFinancialYear(fyCloseYear)} disabled={!fyCloseYear} className="btn-primary text-sm py-2 px-4 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"><i className="fa-solid fa-box-archive mr-2" aria-hidden="true"></i> Close Financial Year</button>
</div>
{fyArchives.length > 0 ? (
<div className="border border-border rounded-xl overflow-hidden">
<div className="p-3 bg-muted/50 border-b border-border"><h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Archived Years</h4></div>
<div className="divide-y divide-border">
{fyArchives.map(a => (
<div key={a.year} className="flex items-center justify-between p-3 hover:bg-muted/50 transition-colors">
<div>
<span className="block text-sm font-bold text-foreground tabular-nums">{a.year}</span>
<span className="block text-xs text-muted-foreground font-medium">Archived on {formatDateTime(a.archivedAt as number)} · {a.counts?.invoices || 0} invoice{(a.counts?.invoices || 0) === 1 ? '' : 's'}, {a.counts?.expenses || 0} expense{(a.counts?.expenses || 0) === 1 ? '' : 's'}</span>
</div>
<div className="flex items-center gap-1.5 shrink-0">
<button type="button" onClick={() => handleViewFyArchive(a.year)} aria-label={`View FY ${a.year} archive`} className="text-xs font-bold text-muted-foreground bg-card hover:bg-muted border border-border px-2.5 py-1.5 rounded transition-colors">View</button>
<button type="button" onClick={() => handleRestoreFyArchive(a.year)} aria-label={`Restore FY ${a.year} archive`} className="text-xs font-bold text-primary bg-primary/10 hover:bg-primary/20 border border-primary/20 px-2.5 py-1.5 rounded transition-colors">Restore</button>
</div>
</div>
))}
</div>
</div>
) : (
<p className="text-xs text-muted-foreground font-medium p-4 rounded-lg bg-muted border border-border text-center">No financial years archived yet. Select a year above and click "Close Financial Year" to create a snapshot.</p>
)}
</div>
</>
);
}
