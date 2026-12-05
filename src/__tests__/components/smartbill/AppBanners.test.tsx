import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  NarrowViewportWarning,
  OfflineBanner,
  BackupPermissionBanner,
  AppLoadingSpinner,
} from '@/components/smartbill/AppBanners';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('NarrowViewportWarning', () => {
  beforeEach(() => {
    window.sessionStorage.removeItem('sb:narrow-warning-dismissed');
  });

  it('renders an alertdialog with the correct role + aria attributes while blocking', () => {
    render(<NarrowViewportWarning />);
    const dlg = screen.getByRole('alertdialog');
    expect(dlg).toBeInTheDocument();
    expect(dlg).toHaveAttribute('aria-modal', 'true');
    expect(dlg).toHaveAttribute('aria-labelledby', 'narrow-viewport-title');
    expect(dlg).toHaveAttribute('aria-describedby', 'narrow-viewport-desc');
  });

  it('renders the title + description copy', () => {
    render(<NarrowViewportWarning />);
    expect(screen.getByText('Narrow Screen Detected')).toHaveAttribute('id', 'narrow-viewport-title');
    expect(screen.getByText(/below 640px/)).toHaveAttribute('id', 'narrow-viewport-desc');
  });

  it('renders the desktop recommendation text', () => {
    render(<NarrowViewportWarning />);
    expect(screen.getByText(/1024px or wider/)).toBeInTheDocument();
  });

  it('has the fixed inset-0 high-z-index classes for full-screen overlay', () => {
    render(<NarrowViewportWarning />);
    const dlg = screen.getByRole('alertdialog');
    expect(dlg.className).toContain('fixed');
    expect(dlg.className).toContain('inset-0');
    expect(dlg.className).toContain('z-[var(--z-toast)]');
  });

  it('offers a "Continue anyway" button that dismisses the blocking overlay', () => {
    render(<NarrowViewportWarning />);
    fireEvent.click(screen.getByRole('button', { name: /continue anyway/i }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const banner = screen.getByRole('status');
    expect(banner).toHaveAttribute('aria-live', 'polite');
    expect(banner.className).not.toContain('inset-0');
    expect(banner.textContent).toContain('Narrow screen detected');
  });

  it('persists the dismissal in sessionStorage for the session', () => {
    window.sessionStorage.removeItem('sb:narrow-warning-dismissed');
    const { unmount } = render(<NarrowViewportWarning />);
    fireEvent.click(screen.getByRole('button', { name: /continue anyway/i }));
    expect(window.sessionStorage.getItem('sb:narrow-warning-dismissed')).toBe('1');
    unmount();
    render(<NarrowViewportWarning />);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('re-warns in a fresh session (sessionStorage cleared)', () => {
    window.sessionStorage.removeItem('sb:narrow-warning-dismissed');
    render(<NarrowViewportWarning />);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('renders the blocking overlay via a body-level portal, escaping any stacking-context-trapping ancestor', () => {
    window.sessionStorage.removeItem('sb:narrow-warning-dismissed');
    const trap = document.createElement('div');
    trap.style.position = 'relative';
    trap.style.zIndex = '20';
    document.body.appendChild(trap);
    render(<NarrowViewportWarning />, { container: trap });
    expect(trap.querySelector('[role="alertdialog"]')).toBeNull();
    const dlg = screen.getByRole('alertdialog');
    expect(dlg.parentElement).toBe(document.body);
    expect(dlg.className).toContain('z-[var(--z-toast)]');
  });
});

describe('OfflineBanner', () => {
  it('renders an alert with the offline message', () => {
    render(<OfflineBanner />);
    const alert = screen.getByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(alert.textContent).toContain("You're offline");
    expect(alert.textContent).toContain('Changes will save locally and sync when reconnected');
  });

  it('is a fixed top banner (not full-screen)', () => {
    render(<OfflineBanner />);
    const alert = screen.getByRole('alert');
    expect(alert.className).toContain('fixed');
    expect(alert.className).toContain('top-12');
    expect(alert.className).toContain('left-0');
    expect(alert.className).toContain('right-0');
    expect(alert.className).not.toContain('inset-0');
  });

  it('uses the warning palette + center-aligned text', () => {
    render(<OfflineBanner />);
    const alert = screen.getByRole('alert');
    expect(alert.className).toContain('bg-[var(--sb-warning)]');
    expect(alert.className).toContain('text-center');
  });
});

describe('BackupPermissionBanner', () => {
  it('returns null when needsBackupPermission is false', () => {
    const { container } = render(
      <BackupPermissionBanner
        needsBackupPermission={false}
        backupDirHandle={null}
        onDismiss={vi.fn()}
        onShowToast={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders the banner when needsBackupPermission is true', () => {
    const fakeHandle = { requestPermission: vi.fn() } as unknown as FileSystemDirectoryHandle;
    render(
      <BackupPermissionBanner
        needsBackupPermission={true}
        backupDirHandle={fakeHandle}
        onDismiss={vi.fn()}
        onShowToast={vi.fn()}
      />,
    );
    expect(screen.getByText(/Auto-backup folder needs re-authorization/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Authorize' })).toBeInTheDocument();
  });

  it('renders the re-select state (not a dead Authorize button) when backupDirHandle is null', () => {
    const onSelectBackupDir = vi.fn();
    render(
      <BackupPermissionBanner
        needsBackupPermission={true}
        backupDirHandle={null}
        onDismiss={vi.fn()}
        onShowToast={vi.fn()}
        onSelectBackupDir={onSelectBackupDir}
      />,
    );
    expect(screen.getByText(/Auto-backup folder needs to be re-selected/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Re-select backup folder' }));
    expect(onSelectBackupDir).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Authorize' })).not.toBeInTheDocument();
  });

  it('falls back to a Settings-directed toast when no folder-picker handler is wired', () => {
    const onDismiss = vi.fn();
    const onShowToast = vi.fn();
    render(
      <BackupPermissionBanner
        needsBackupPermission={true}
        backupDirHandle={null}
        onDismiss={onDismiss}
        onShowToast={onShowToast}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go to Settings' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onShowToast).toHaveBeenCalledWith(
      'Open Settings → Google Drive to re-select the backup folder.', 'info',
    );
  });

  it('uses role=status with aria-live=polite', () => {
    render(
      <BackupPermissionBanner
        needsBackupPermission={true}
        backupDirHandle={null}
        onDismiss={vi.fn()}
        onShowToast={vi.fn()}
      />,
    );
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
  });

  it('calls onDismiss + onShowToast when permission is granted', async () => {
    const onDismiss = vi.fn();
    const onShowToast = vi.fn();
    const requestPermission = vi.fn().mockResolvedValue('granted');
    const fakeHandle = { requestPermission } as unknown as FileSystemDirectoryHandle;
    render(
      <BackupPermissionBanner
        needsBackupPermission={true}
        backupDirHandle={fakeHandle}
        onDismiss={onDismiss}
        onShowToast={onShowToast}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Authorize' }));
    await vi.waitFor(() => {
      expect(requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(onShowToast).toHaveBeenCalledWith('Backup authorized!');
    });
  });

  it('does nothing when permission is denied (not granted, not throwing)', async () => {
    const onDismiss = vi.fn();
    const onShowToast = vi.fn();
    const requestPermission = vi.fn().mockResolvedValue('denied');
    const fakeHandle = { requestPermission } as unknown as FileSystemDirectoryHandle;
    render(
      <BackupPermissionBanner
        needsBackupPermission={true}
        backupDirHandle={fakeHandle}
        onDismiss={onDismiss}
        onShowToast={onShowToast}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Authorize' }));
    await vi.waitFor(() => {
      expect(requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
    });
    expect(onDismiss).not.toHaveBeenCalled();
    expect(onShowToast).not.toHaveBeenCalled();
  });

  it('shows an error toast when requestPermission throws', async () => {
    const onShowToast = vi.fn();
    const onDismiss = vi.fn();
    const fakeHandle = {
      requestPermission: vi.fn().mockRejectedValue(new Error('boom')),
    } as unknown as FileSystemDirectoryHandle;
    render(
      <BackupPermissionBanner
        needsBackupPermission={true}
        backupDirHandle={fakeHandle}
        onDismiss={onDismiss}
        onShowToast={onShowToast}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Authorize' }));
    await vi.waitFor(() => {
      expect(onShowToast).toHaveBeenCalledWith('Authorization failed.', 'error');
      expect(onDismiss).not.toHaveBeenCalled();
    });
  });

  it('does not call requestPermission when backupDirHandle is null', async () => {
    const onDismiss = vi.fn();
    const onShowToast = vi.fn();
    const onSelectBackupDir = vi.fn();
    render(
      <BackupPermissionBanner
        needsBackupPermission={true}
        backupDirHandle={null}
        onDismiss={onDismiss}
        onShowToast={onShowToast}
        onSelectBackupDir={onSelectBackupDir}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Re-select backup folder' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(onSelectBackupDir).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();
    expect(onShowToast).not.toHaveBeenCalled();
  });
});

describe('AppLoadingSpinner', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a role=status with aria-live=polite', () => {
    render(<AppLoadingSpinner />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
  });

  it('renders the loading message', () => {
    render(<AppLoadingSpinner />);
    expect(screen.getByText(/Loading SmartBILL Database/i)).toBeInTheDocument();
  });

  it('uses min-h-screen + center alignment', () => {
    render(<AppLoadingSpinner />);
    const status = screen.getByRole('status');
    expect(status.className).toContain('min-h-screen');
    expect(status.className).toContain('items-center');
    expect(status.className).toContain('justify-center');
  });

  it('renders the loader icon with spin class', () => {
    const { container } = render(<AppLoadingSpinner />);
    const icon = container.querySelector('.fa-spin');
    expect(icon).not.toBeNull();
  });
});
