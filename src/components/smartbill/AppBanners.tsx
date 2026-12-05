'use client';
import { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Icons } from '@/components/Common';

const NARROW_WARNING_SESSION_KEY = 'sb:narrow-warning-dismissed';

const subscribeToNothing = () => () => {};

function readNarrowDismissed(): boolean {
  try {
    return window.sessionStorage.getItem(NARROW_WARNING_SESSION_KEY) === '1';
  } catch {  }
  return false;
}

export function NarrowViewportWarning() {
  const dismissedFromStore = useSyncExternalStore(subscribeToNothing, readNarrowDismissed, () => false);
  const [dismissedByButton, setDismissedByButton] = useState(false);
  const dismissed = dismissedFromStore || dismissedByButton;
  const mounted = useSyncExternalStore(subscribeToNothing, () => true, () => false);

  const handleContinueAnyway = () => {
    try { window.sessionStorage.setItem(NARROW_WARNING_SESSION_KEY, '1'); } catch {  }
    setDismissedByButton(true);
  };

  if (dismissed) {
    return (
      <div className="narrow-viewport-banner fixed top-12 left-0 right-0 z-[var(--z-chrome)] bg-[var(--sb-warning)] text-[var(--sb-warning-foreground)] text-center text-sm py-1.5 px-3 font-medium" role="status" aria-live="polite">
        <span id="narrow-viewport-title">Narrow screen detected.</span>{' '}
        <span id="narrow-viewport-desc">SmartBILL is best on a wider viewport (1024px+), but everything still works.</span>
      </div>
    );
  }

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
<div className="narrow-viewport-warning fixed inset-0 z-[var(--z-toast)] bg-background text-foreground flex flex-col items-center justify-center p-8 text-center" role="alertdialog" aria-modal="true" aria-labelledby="narrow-viewport-title" aria-describedby="narrow-viewport-desc">
  <div className="max-w-md">
    <div className="mx-auto mb-5 w-16 h-16 rounded-2xl bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] flex items-center justify-center">
      <Icons.Desktop size={24} className="text-[var(--sb-warning-ink)]" />
    </div>
    <h1 id="narrow-viewport-title" className="text-xl font-bold mb-2">Narrow Screen Detected</h1>
    <p id="narrow-viewport-desc" className="text-sm text-muted-foreground leading-6 mb-4">
      Your viewport is below 640px, which is too narrow for SmartBILL's desktop layout. For the best experience, use a laptop or desktop computer (1024px or wider), or rotate your device to landscape.
    </p>
    <p className="text-xs text-muted-foreground/70 mb-5">You can continue on this screen — the app remains usable, just cramped.</p>

    <button
      type="button"
      onClick={handleContinueAnyway}
      className="bg-[var(--sb-warning)] text-[var(--sb-warning-foreground)] font-bold text-sm px-6 py-2.5 rounded-lg transition-colors hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-warning-foreground)]"
    >
      Continue anyway
    </button>
  </div>
</div>,
    document.body,
  );
}

export function OfflineBanner() {
  return (
<div role="alert" className="fixed top-12 left-0 right-0 bg-[var(--sb-warning)] text-[var(--sb-warning-foreground)] text-center text-sm py-1.5 z-[var(--z-chrome)] font-medium">
You're offline. Changes will save locally and sync when reconnected.
</div>
  );
}

export function BackupPermissionBanner({ needsBackupPermission, backupDirHandle, onDismiss, onShowToast, onSelectBackupDir }: {
  needsBackupPermission: boolean;
  backupDirHandle: FileSystemDirectoryHandle | null;
  onDismiss: () => void;
  onShowToast: (_msg: string, _type?: string) => void;
  onSelectBackupDir?: () => void | Promise<void>;
}) {
  if (!needsBackupPermission) return null;
  if (!backupDirHandle) {
    return (
      <div role="status" aria-live="polite" className="fixed bottom-24 right-6 z-[var(--z-overlay)] bg-[var(--sb-warning)] text-[var(--sb-warning-foreground)] p-4 rounded-xl shadow-2xl flex items-center gap-3 animate-fade-in">
        <Icons.AlertCircle size={20} />
        <span className="font-medium text-sm">Auto-backup folder needs to be re-selected.</span>
        {onSelectBackupDir ? (
          <button type="button" onClick={() => { void onSelectBackupDir(); }} className="bg-card text-[var(--sb-warning-ink)] px-3 py-1.5 rounded font-bold text-sm hover:bg-[var(--sb-warning-soft)] transition-colors">Re-select backup folder</button>
        ) : (
          <button type="button" onClick={() => { onDismiss(); onShowToast('Open Settings → Google Drive to re-select the backup folder.', 'info'); }} className="bg-card text-[var(--sb-warning-ink)] px-3 py-1.5 rounded font-bold text-sm hover:bg-[var(--sb-warning-soft)] transition-colors">Go to Settings</button>
        )}
      </div>
    );
  }
  return (
<div role="status" aria-live="polite" className="fixed bottom-24 right-6 z-[var(--z-overlay)] bg-[var(--sb-warning)] text-[var(--sb-warning-foreground)] p-4 rounded-xl shadow-2xl flex items-center gap-3 animate-fade-in">
<Icons.AlertCircle size={20} />
<span className="font-medium text-sm">Auto-backup folder needs re-authorization.</span>
<button type="button" onClick={async () => { try { const perm = await (backupDirHandle as FileSystemDirectoryHandle & { requestPermission: (_opts: { mode: string }) => Promise<string> })?.requestPermission({ mode: 'readwrite' }); if (perm === 'granted') { onDismiss(); onShowToast('Backup authorized!'); } } catch(_e) { onShowToast('Authorization failed.', 'error'); } }} className="bg-card text-[var(--sb-warning-ink)] px-3 py-1.5 rounded font-bold text-sm hover:bg-[var(--sb-warning-soft)] transition-colors">Authorize</button>
</div>
  );
}

export function AppLoadingSpinner() {
  return (
<div role="status" aria-live="polite" className="min-h-screen flex flex-col items-center justify-center bg-muted text-muted-foreground">
<Icons.Loader size={40} spin className="text-primary mb-4" />
<p className="text-sm font-medium tracking-widest uppercase">Loading SmartBILL Database...</p>
</div>
  );
}
