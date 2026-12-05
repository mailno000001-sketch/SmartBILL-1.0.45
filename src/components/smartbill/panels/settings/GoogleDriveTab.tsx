'use client';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Icons, Toggle } from '@/components/Common';
import { GoogleLogo } from '../../BrandLogos';
import { idb } from '@/services';
import { getBackupPassphrase, setBackupPassphrase as persistBackupPassphraseToIdb } from '@/services/backup';
import { buildBackupPayload, collectBackupKv } from '@/services/backup';
import { formatDateTime } from '@/utils';
import { initGoogleDrive, signInWithGoogle, signOut as gdriveSignOut, uploadBackup, listBackups, downloadBackup, deleteBackup } from '../../googleDriveService';
import { gdriveSyncEngine } from '../../gdriveSyncEngine';
import { validateAndSanitizeBackup, type BackupPayload } from './backupValidation';
import { applyValidatedBackupRestore } from './backupRestore';
import type { SettingsGdriveState } from './settingsTypes';
import type { AuditAction, Company } from '@/types';

type ShowToast = (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;

export interface GoogleDriveTabProps {
  gdriveState: SettingsGdriveState;
  setGdriveState: React.Dispatch<React.SetStateAction<SettingsGdriveState>>;
  gdriveStateRef: React.MutableRefObject<SettingsGdriveState>;
  isOnline: boolean;
  activeCompanyId: string;
  companies: Record<string, Company>;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  setActiveCompanyId: React.Dispatch<React.SetStateAction<string>>;
  showToast: ShowToast;
  backupDirHandle: FileSystemDirectoryHandle | null;
  handleSelectBackupDir: () => void;
  confirmAction?: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  logAction?: (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
}

export default function GoogleDriveTab(props: GoogleDriveTabProps) {
  const {
    gdriveState, setGdriveState, gdriveStateRef,
    isOnline,
    activeCompanyId, companies,
    setCompanies, setActiveCompanyId,
    showToast,
    backupDirHandle, handleSelectBackupDir,
    confirmAction,
    logAction,
  } = props;

const [backupPassphrase, setBackupPassphrase] = useState('');
const loadedPassphraseRef = useRef('');

useEffect(() => {
  let cancelled = false;
  void getBackupPassphrase().then(v => { if (!cancelled) { setBackupPassphrase(v || ''); loadedPassphraseRef.current = v || ''; } }).catch(() => {});
  return () => { cancelled = true; };
}, []);

const persistPassphrase = () => {
  if (backupPassphrase === loadedPassphraseRef.current) return;
  persistBackupPassphraseToIdb(backupPassphrase).then(() => {
    loadedPassphraseRef.current = backupPassphrase;
    showToast(backupPassphrase ? 'Backup passphrase saved. New auto backups will be AES-GCM encrypted (.enc).' : 'Backup passphrase cleared. New auto backups will be unencrypted JSON.');
  }).catch(() => showToast('Could not save the backup passphrase.', 'error'));
};
return (
<>

<div className="card p-6 mb-6">
<h3 className="text-lg font-semibold text-foreground mb-4 border-b border-border pb-2 flex items-center"><i className="fa-brands fa-google-drive mr-2 text-primary" aria-hidden="true"></i> Google Drive Sync &amp; Backup</h3>

{!gdriveState.signedIn && (
<div className="mb-5 rounded-xl border border-primary/20 bg-primary/10 p-4">
<div className="flex items-start gap-3">
<span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-primary shrink-0 mt-0.5"><i className="fa-solid fa-book-open text-sm" aria-hidden="true"></i></span>
<div className="min-w-0 flex-1">
<h4 className="text-sm font-bold text-foreground mb-2">New here? Set up Google Drive backup in 4 steps</h4>
<ol className="space-y-2 text-xs text-muted-foreground font-medium leading-5">
<li className="flex items-center gap-2"><span className="inline-flex items-center justify-center w-5 h-5 rounded-full btn-primary text-xs font-bold shrink-0 mt-0.5">1</span><span><strong className="text-foreground">Open Google Cloud Console</strong> — go to <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer" className="text-primary underline font-semibold">console.cloud.google.com</a> and sign in with any Google account (free).</span></li>
<li className="flex items-center gap-2"><span className="inline-flex items-center justify-center w-5 h-5 rounded-full btn-primary text-xs font-bold shrink-0 mt-0.5">2</span><span><strong className="text-foreground">Create a project &amp; enable Drive API</strong> — click the project dropdown → "New Project" → name it (e.g. "SmartBILL"). Then open <strong>APIs &amp; Services → Library</strong>, search "Google Drive API", and click <strong>Enable</strong>.</span></li>
<li className="flex items-center gap-2"><span className="inline-flex items-center justify-center w-5 h-5 rounded-full btn-primary text-xs font-bold shrink-0 mt-0.5">3</span><span><strong className="text-foreground">Configure OAuth consent screen</strong> — go to <strong>APIs &amp; Services → OAuth consent screen</strong>. Choose <strong>External</strong>, fill in app name "SmartBILL" + your email. Under <strong>Scopes</strong>, add <code className="bg-secondary text-primary px-1 py-0.5 rounded text-xs">drive.file</code> (only this — it limits access to files SmartBILL creates). Add yourself as a <strong>Test User</strong>.</span></li>
<li className="flex items-center gap-2"><span className="inline-flex items-center justify-center w-5 h-5 rounded-full btn-primary text-xs font-bold shrink-0 mt-0.5">4</span><span><strong className="text-foreground">Create OAuth Client ID</strong> — go to <strong>APIs &amp; Services → Credentials → Create Credentials → OAuth client ID</strong>. Choose <strong>Web application</strong>. Under <strong>Authorized JavaScript origins</strong>, add this page's URL (the address in your browser bar now). Copy the <strong>Client ID</strong> that appears and paste it in the field below.</span></li>
</ol>
<div className="mt-3 flex items-start gap-2 p-2.5 rounded-lg bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)]">
<i className="fa-solid fa-circle-info text-[var(--sb-warning-ink)] text-xs mt-0.5" aria-hidden="true"></i>
<p className="text-xs text-[var(--sb-warning-ink)] font-medium leading-5">Your Client ID and backups are stored only in <strong>this browser</strong> (IndexedDB). SmartBILL never sends your data to any server except Google Drive (which you control). You can disconnect anytime.</p>
</div>
</div>
</div>
</div>
)}

<div className="space-y-4">

<div>
<label htmlFor="settings-gdrive-client-id" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Google OAuth Client ID</label>
<div className="flex items-center gap-2">
<input id="settings-gdrive-client-id" type="text" value={gdriveState.clientId} onChange={(e) => setGdriveState((prev: SettingsGdriveState) => ({ ...prev, clientId: e.target.value }))} placeholder="xxxxx.apps.googleusercontent.com" className="input-field font-mono text-sm flex-1" />
<button type="button" onClick={async () => { const cid = gdriveStateRef.current.clientId.trim(); if (!cid) return showToast('Enter your Client ID first.', 'error'); try { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: true, error: null })); await initGoogleDrive(cid); const cur = gdriveStateRef.current; await idb.set('smartbill_gdrive_config', { clientId: cid, autoBackup: cur.autoBackup, lastBackup: cur.lastBackup, syncEnabled: cur.syncEnabled, lastSyncAt: cur.lastSyncAt }); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false })); showToast('Google Drive configured! Click "Sign in with Google" to connect.'); } catch (e) { const errMsg = (e as Error).message || String(e); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false, error: errMsg })); showToast(errMsg, 'error'); } }} disabled={gdriveState.loading} className="btn-secondary text-sm py-2 px-4 shadow-none whitespace-nowrap">{gdriveState.loading ? <Icons.Loader size={14} className="mr-1.5 animate-spin" /> : <i className="fa-solid fa-link mr-1.5 text-xs" aria-hidden="true"></i>} Save</button>
</div>
<p className="text-xs text-muted-foreground mt-1.5 font-medium">Create a free OAuth Client ID at <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer" className="text-primary underline font-semibold">Google Cloud Console</a>. Follow the step-by-step guide above if you're new to this. Enable the Google Drive API + add this page's URL to authorized JavaScript origins.</p>
</div>

{gdriveState.clientId && (
<div className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted">
<div className="flex items-center gap-3">
<span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg ${gdriveState.signedIn ? 'bg-primary/10 text-primary' : 'bg-accent text-muted-foreground'}`}><i className={`fa-solid ${gdriveState.signedIn ? 'fa-circle-check' : 'fa-circle'} text-sm`}></i></span>
<div><span className="block text-sm font-semibold text-muted-foreground">{gdriveState.signedIn ? 'Connected to Google Drive' : 'Not connected'}</span>{gdriveState.lastBackup && <span className="block text-xs text-muted-foreground font-medium tabular-nums">Last backup: {formatDateTime(gdriveState.lastBackup)}</span>}</div>
</div>
{gdriveState.signedIn ? (
<button type="button" onClick={() => { gdriveSignOut(); gdriveSyncEngine.reset(); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, signedIn: false, backups: [], syncEnabled: false, syncStatus: 'disabled' }));  const cur = gdriveStateRef.current; void idb.set('smartbill_gdrive_config', { clientId: cur.clientId, autoBackup: cur.autoBackup, lastBackup: cur.lastBackup, syncEnabled: false, lastSyncAt: cur.lastSyncAt }).catch(() => {  }); showToast('Signed out of Google Drive. Sync is now off — data stays on this device.'); }} className="text-xs font-semibold text-destructive hover:text-destructive px-3 py-1.5 rounded-lg hover:bg-destructive/10 transition-colors">Disconnect</button>
) : (
<button type="button" onClick={async () => { if (!isOnline) return showToast('To connect to Google Drive, connect to the internet. Google Drive backup requires an online connection to authenticate and upload.', 'error'); try { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: true, error: null })); await signInWithGoogle(); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, signedIn: true, loading: false })); showToast('Connected to Google Drive!'); } catch (e) { const errMsg = (e as Error).message || String(e); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false, error: errMsg })); showToast(errMsg, 'error'); } }} disabled={gdriveState.loading} className="btn-primary text-sm py-2 px-4">{gdriveState.loading ? <Icons.Loader size={14} className="mr-1.5 animate-spin" /> : <span className="mr-1.5 inline-flex"><GoogleLogo size={14} /></span>} Sign in with Google</button>
)}
</div>
)}

{gdriveState.signedIn && (
<label className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted cursor-pointer hover:bg-secondary transition-colors">
<div>
<span className="font-semibold text-foreground text-sm">Automatic sync across devices</span>
<span className="block text-xs text-muted-foreground font-medium mt-0.5">Keeps every PC signed into this Google Drive account on the exact same data. Every change is pushed to Drive in the background, and the latest data is pulled automatically whenever SmartBILL opens. All data lives inside the dedicated <code className="bg-secondary text-primary px-1 py-0.5 rounded text-xs">SmartBILL</code> folder in your Drive.</span>
{gdriveState.lastSyncAt && <span className="block text-xs text-muted-foreground font-medium tabular-nums mt-1">Last sync: {formatDateTime(gdriveState.lastSyncAt)} · Status: <span className={
  gdriveState.syncStatus === 'error' ? 'text-destructive font-semibold'
  : gdriveState.syncStatus === 'syncing' ? 'text-primary font-semibold'
  : gdriveState.syncStatus === 'offline' ? 'text-[var(--sb-warning-ink)] font-semibold'
  : 'text-primary font-semibold'
}>{gdriveState.syncStatus === 'idle' ? 'up to date' : gdriveState.syncStatus}</span></span>}
</div>
<Toggle checked={gdriveState.syncEnabled} onChange={async (val) => { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, syncEnabled: val })); const cur = gdriveStateRef.current; await idb.set('smartbill_gdrive_config', { clientId: cur.clientId, autoBackup: cur.autoBackup, lastBackup: cur.lastBackup, syncEnabled: val, lastSyncAt: cur.lastSyncAt }); if (val) { showToast('Automatic sync enabled. Your data will sync to Google Drive in the background and pull the latest on every launch.', 'success'); void gdriveSyncEngine.syncNow('manual'); } else { gdriveSyncEngine.reset(); showToast('Automatic sync disabled. Backups still work — data now stays only on this device.', 'info'); } }} />
</label>
)}

{gdriveState.signedIn && gdriveState.syncEnabled && (
<div className="flex flex-row gap-3">
<button type="button" onClick={async () => { if (!isOnline) return showToast('To sync with Google Drive, connect to the internet.', 'error'); try { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: true })); const outcome = await gdriveSyncEngine.syncNow('manual'); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false })); if (outcome === 'disabled' || outcome === 'busy') showToast('Sync is starting — check the status in a moment.', 'info'); } catch (e) { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false })); showToast('Sync failed: ' + (e instanceof Error ? e.message : 'unknown error'), 'error'); } }} disabled={gdriveState.loading} className="btn-primary text-sm py-2 px-4 flex-1">{gdriveState.loading ? <Icons.Loader size={14} className="mr-2 animate-spin" /> : <i className="fa-solid fa-rotate mr-2 text-xs" aria-hidden="true"></i>} Sync Now</button>
</div>
)}

{gdriveState.signedIn && (
<label className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted cursor-pointer hover:bg-secondary transition-colors">
<div><span className="font-semibold text-foreground text-sm">Auto-backup on every save</span><span className="block text-xs text-muted-foreground font-medium mt-0.5">Additionally saves a dated backup file to Google Drive after each invoice save (keeps the last 15). The sync file above is always current — these are point-in-time history copies.</span></div>
<Toggle checked={gdriveState.autoBackup} onChange={async (val) => { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, autoBackup: val })); const cur = gdriveStateRef.current; await idb.set('smartbill_gdrive_config', { clientId: cur.clientId, autoBackup: val, lastBackup: cur.lastBackup, syncEnabled: cur.syncEnabled, lastSyncAt: cur.lastSyncAt }); showToast(val ? 'Auto-backup enabled.' : 'Auto-backup disabled.'); }} />
</label>
)}

{gdriveState.signedIn && (
<div className="flex flex-row gap-3">
<button type="button" onClick={async () => { if (!isOnline) return showToast('To upload a backup to Google Drive, connect to the internet.', 'error'); try { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: true, error: null }));  const extras = await collectBackupKv({ includeHeavy: true, includeAttachments: true }); const exportData = await buildBackupPayload(companies, activeCompanyId, extras); await uploadBackup(JSON.stringify(exportData)); const now = Date.now(); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false, lastBackup: now })); const cur = gdriveStateRef.current; await idb.set('smartbill_gdrive_config', { clientId: cur.clientId, autoBackup: cur.autoBackup, lastBackup: now, syncEnabled: cur.syncEnabled, lastSyncAt: cur.lastSyncAt }); showToast('Backup uploaded to Google Drive!'); } catch (e) { const errMsg = (e as Error).message || String(e); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false, error: errMsg })); showToast('Backup failed: ' + errMsg, 'error'); } }} disabled={gdriveState.loading} className="btn-primary text-sm py-2 px-4 flex-1">{gdriveState.loading ? <Icons.Loader size={14} className="mr-2 animate-spin" /> : <i className="fa-solid fa-cloud-arrow-up mr-2 text-xs" aria-hidden="true"></i>} Backup Now</button>
<button type="button" onClick={async () => { if (!isOnline) return showToast('To browse Google Drive backups, connect to the internet.', 'error'); try { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: true, error: null })); const backups = await listBackups(); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false, backups }));  if (!backups.length) showToast('No backups found in Drive.', 'info'); } catch (e) { const errMsg = (e as Error).message || String(e); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false, error: errMsg })); showToast('Failed to list backups: ' + errMsg, 'error'); } }} className="btn-secondary text-sm py-2 px-4 flex-1 shadow-none"><i className="fa-solid fa-cloud-arrow-down mr-2 text-xs" aria-hidden="true"></i> Browse Backups</button>
</div>
)}

{gdriveState.backups.length > 0 && (
<div className="border border-border rounded-lg overflow-hidden max-h-48 overflow-y-auto">
{gdriveState.backups.map((b) => (
<div key={b.id} className="flex items-center justify-between p-2.5 border-b border-border last:border-0 hover:bg-muted transition-colors">
<div className="min-w-0 flex-1"><span className="block text-xs font-mono font-bold text-muted-foreground truncate">{b.name}</span><span className="block text-xs text-muted-foreground tabular-nums">{formatDateTime(new Date(b.modifiedTime).getTime())} · {Math.round((parseInt(b.size || '0', 10) || 0) / 1024)} KB</span></div>
<div className="flex items-center gap-1.5 shrink-0">
<button type="button" onClick={async () => { try { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: true })); const json = await downloadBackup(b.id); let parsed: BackupPayload; try { parsed = await validateAndSanitizeBackup(json, `Google Drive (${b.name})`); } catch (e: unknown) { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false })); showToast('Restore failed: ' + (e instanceof Error ? e.message : 'unknown error'), 'error'); return; } setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false }));  await applyValidatedBackupRestore({ parsed, sourceLabel: `Google Drive (${b.name})`, companies, setCompanies, setActiveCompanyId, showToast, confirmAction, logAction, onApplied: (applied) => { showToast(`Backup restored from Google Drive! Integrity verified.${applied.overwriteNames.length > 0 ? ` (${applied.overwriteNames.length} company${applied.overwriteNames.length === 1 ? '' : 's'} overwritten)` : ''}${applied.snapshotSaved ? ' A pre-restore snapshot was saved (Settings → Data Management → restore point).' : ''}`, 'success'); } }); } catch (e: unknown) { setGdriveState((prev: SettingsGdriveState) => ({ ...prev, loading: false })); showToast('Restore failed: ' + (e instanceof Error ? e.message : 'unknown error'), 'error'); } }} className="text-xs font-bold text-primary bg-primary/10 hover:bg-primary/20 px-2 py-1 rounded transition-colors">Restore</button>
<button type="button" onClick={async () => { try { await deleteBackup(b.id); setGdriveState((prev: SettingsGdriveState) => ({ ...prev, backups: prev.backups.filter(x => x.id !== b.id) })); showToast('Backup deleted.'); } catch { showToast('Delete failed.', 'error'); } }} className="text-xs font-bold text-destructive bg-destructive/10 hover:bg-destructive/20 px-2 py-1 rounded transition-colors">Delete</button>
</div>
</div>
))}
</div>
)}

{gdriveState.error && <div className="p-3 bg-[var(--sb-danger-soft)] text-[var(--sb-danger-ink)] rounded-lg flex items-center space-x-2 border border-destructive/20 text-sm font-medium"><Icons.AlertCircle size={16} /> {gdriveState.error}</div>}
</div>
</div>

<div className="card p-6">
<h3 className="text-lg font-semibold text-foreground mb-4 border-b border-border pb-2 flex items-center"><Icons.Database className="mr-2 text-primary" /> Auto-Backup System</h3>
<div className="space-y-4">
<div className="flex flex-row justify-between items-center p-4 rounded-xl border border-border bg-muted gap-4">
<div className="flex flex-col">
<span className="font-semibold text-foreground text-sm">Local Auto-Backup Folder</span>
<span className="text-xs text-muted-foreground font-medium mt-0.5">
{backupDirHandle ? `Currently saving to: ${backupDirHandle.name}/SmartBill_Auto_Backups/` : 'No folder selected. Auto-backup is disabled.'}
</span>
</div>
<button type="button" onClick={handleSelectBackupDir} className="btn-secondary text-sm py-2 whitespace-nowrap">
<Icons.Folder size={16} className="mr-2" /> {backupDirHandle ? 'Change Folder' : 'Select Folder'}
</button>
</div>

<div className="p-4 rounded-xl border border-border bg-muted">
<label htmlFor="settings-backup-passphrase" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Passphrase (encrypt backups)</label>
<input
id="settings-backup-passphrase"
type="password"
autoComplete="off"
value={backupPassphrase}
onChange={(e) => setBackupPassphrase(e.target.value)}
onBlur={persistPassphrase}
placeholder="Optional — leave empty for unencrypted .json backups"
className="input-field text-sm"
/>
<p className="text-xs text-muted-foreground mt-1.5 font-medium">When set, every auto backup is AES-GCM encrypted (PBKDF2 600K iterations) and saved as <code className="bg-secondary text-primary px-1 py-0.5 rounded">.enc</code>. Encrypted backups restore from Settings → Data Management — you'll be asked for the passphrase. The passphrase is stored in this browser only.</p>
</div>
<p className="text-xs text-muted-foreground bg-primary/10 border border-primary/20 p-3 rounded-lg">
<Icons.Shield size={12} className="inline mr-1 text-primary" />
When enabled, a backup will be saved automatically after every invoice is saved (and at least once every 24 hours when any data changes). The system keeps the 10 most recent backups, replacing the oldest one automatically. Without a passphrase, backups contain all invoice + party data in plaintext — do not store them on a shared drive without encryption.
</p>
</div>
</div>
</>
);
}
