import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Toaster from '@/components/smartbill/Toaster';
import {
  NarrowViewportWarning,
  OfflineBanner,
  BackupPermissionBanner,
  AppLoadingSpinner,
} from '@/components/smartbill/AppBanners';
import { SidebarItem } from '@/components/smartbill/SidebarItem';
import type { Toast } from '@/types';

function makeToast(overrides: Partial<Toast> = {}): Toast {
  return {
    id: 1,
    message: 'Hello',
    type: 'success',
    persistent: false,
    ...overrides,
  } as unknown as Toast;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Toaster', () => {
  it('always mounts the aria-live wrapper region (even when queue is empty)', () => {
    const { container } = render(
      <Toaster toastQueue={[]} dismissToast={() => {}} dismissAllToasts={() => {}} />,
    );
    expect(container.firstChild).not.toBeNull();
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper).toHaveAttribute('aria-live', 'polite');
    expect(wrapper.children).toHaveLength(0);
  });

  it('renders each toast message', () => {
    render(
      <Toaster
        toastQueue={[makeToast({ id: 1, message: 'First' }), makeToast({ id: 2, message: 'Second' })]}
        dismissToast={() => {}}
        dismissAllToasts={() => {}}
      />,
    );
    expect(screen.getByText('First')).toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();
  });

  it('renders role=alert for error toasts', () => {
    render(
      <Toaster
        toastQueue={[makeToast({ id: 1, type: 'error', message: 'err' })]}
        dismissToast={() => {}}
        dismissAllToasts={() => {}}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('err');
  });

  it('does not render role=alert for non-error toasts', () => {
    render(
      <Toaster
        toastQueue={[makeToast({ id: 1, type: 'success', message: 'ok' })]}
        dismissToast={() => {}}
        dismissAllToasts={() => {}}
      />,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the Dismiss-all button only when queue.length > 1', () => {
    const { rerender } = render(
      <Toaster toastQueue={[makeToast({ id: 1 })]} dismissToast={() => {}} dismissAllToasts={() => {}} />,
    );
    expect(screen.queryByRole('button', { name: /Dismiss all/ })).not.toBeInTheDocument();
    rerender(
      <Toaster
        toastQueue={[makeToast({ id: 1 }), makeToast({ id: 2 })]}
        dismissToast={() => {}}
        dismissAllToasts={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: /Dismiss all/ })).toBeInTheDocument();
  });

  it('shows the queue length in the Dismiss-all button visible text', () => {
    render(
      <Toaster
        toastQueue={[makeToast({ id: 1 }), makeToast({ id: 2 }), makeToast({ id: 3 })]}
        dismissToast={() => {}}
        dismissAllToasts={() => {}}
      />,
    );
    expect(screen.getByText(/Dismiss all \(3\)/)).toBeInTheDocument();
  });

  it('calls dismissAllToasts when the Dismiss-all button is clicked', () => {
    const dismissAll = vi.fn();
    render(
      <Toaster
        toastQueue={[makeToast({ id: 1 }), makeToast({ id: 2 })]}
        dismissToast={() => {}}
        dismissAllToasts={dismissAll}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Dismiss all/ }));
    expect(dismissAll).toHaveBeenCalledTimes(1);
  });

  it('shows the Retry button for error+retryAction toasts', () => {
    const retry = vi.fn();
    const dismiss = vi.fn();
    render(
      <Toaster
        toastQueue={[makeToast({ id: 1, type: 'error', message: 'failed', retryAction: retry })]}
        dismissToast={dismiss}
        dismissAllToasts={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledWith(1);
  });

  it('shows the Dismiss button for persistent toasts', () => {
    const dismiss = vi.fn();
    render(
      <Toaster
        toastQueue={[makeToast({ id: 7, persistent: true, message: 'stay' })]}
        dismissToast={dismiss}
        dismissAllToasts={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(dismiss).toHaveBeenCalledWith(7);
  });

  it('shows the Undo button when undoAction is provided', () => {
    const undo = vi.fn();
    const dismiss = vi.fn();
    render(
      <Toaster
        toastQueue={[makeToast({ id: 9, undoAction: undo, undoLabel: 'Restore', message: 'undo me' })]}
        dismissToast={dismiss}
        dismissAllToasts={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledWith(9);
  });

  it('uses the default "Undo" label when undoLabel is omitted', () => {
    render(
      <Toaster
        toastQueue={[makeToast({ id: 9, undoAction: () => {}, message: 'undo me' })]}
        dismissToast={() => {}}
        dismissAllToasts={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('swallows errors thrown by retryAction (does not propagate)', () => {
    const retry = vi.fn(() => { throw new Error('boom'); });
    const dismiss = vi.fn();
    expect(() =>
      fireEvent.click(
        render(
          <Toaster
            toastQueue={[makeToast({ id: 1, type: 'error', message: 'failed', retryAction: retry })]}
            dismissToast={dismiss}
            dismissAllToasts={() => {}}
          />,
        ).getByRole('button', { name: 'Retry' }),
      ),
    ).not.toThrow();
  });

  it('swallows errors thrown by undoAction (does not propagate)', () => {
    const undo = vi.fn(() => { throw new Error('boom'); });
    expect(() =>
      fireEvent.click(
        render(
          <Toaster
            toastQueue={[makeToast({ id: 1, undoAction: undo, message: 'undo me' })]}
            dismissToast={() => {}}
            dismissAllToasts={() => {}}
          />,
        ).getByRole('button', { name: 'Undo' }),
      ),
    ).not.toThrow();
  });
});

describe('NarrowViewportWarning', () => {
  it('renders as an alertdialog with the title', () => {
    render(<NarrowViewportWarning />);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText('Narrow Screen Detected')).toBeInTheDocument();
  });

  it('mentions the 640px threshold in the description', () => {
    render(<NarrowViewportWarning />);
    expect(screen.getByText(/640px/)).toBeInTheDocument();
  });
});

describe('OfflineBanner', () => {
  it('renders as role=alert', () => {
    render(<OfflineBanner />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('shows the offline message', () => {
    render(<OfflineBanner />);
    expect(screen.getByText(/You're offline/)).toBeInTheDocument();
  });
});

describe('BackupPermissionBanner', () => {
  it('renders null when needsBackupPermission is false', () => {
    const { container } = render(
      <BackupPermissionBanner needsBackupPermission={false} backupDirHandle={null} onDismiss={() => {}} onShowToast={() => {}} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders the banner when needsBackupPermission is true', () => {
    render(
      <BackupPermissionBanner needsBackupPermission backupDirHandle={null} onDismiss={() => {}} onShowToast={() => {}} />,
    );
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText(/re-selected/)).toBeInTheDocument();
  });

  it('shows the Authorize button when a directory handle exists', () => {
    const handle = { requestPermission: vi.fn() };
    render(
      <BackupPermissionBanner needsBackupPermission backupDirHandle={handle as never} onDismiss={() => {}} onShowToast={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'Authorize' })).toBeInTheDocument();
    expect(screen.getByText(/re-authorization/)).toBeInTheDocument();
  });

  it('re-selection mode: the Re-select button invokes onSelectBackupDir', () => {
    const onSelectBackupDir = vi.fn();
    render(
      <BackupPermissionBanner needsBackupPermission backupDirHandle={null} onDismiss={() => {}} onShowToast={() => {}} onSelectBackupDir={onSelectBackupDir} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Re-select backup folder' }));
    expect(onSelectBackupDir).toHaveBeenCalledTimes(1);
  });

  it('re-selection mode without a picker: Go to Settings dismisses + informs', () => {
    const onDismiss = vi.fn();
    const onShowToast = vi.fn();
    render(
      <BackupPermissionBanner needsBackupPermission backupDirHandle={null} onDismiss={onDismiss} onShowToast={onShowToast} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go to Settings' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onShowToast).toHaveBeenCalledWith('Open Settings → Google Drive to re-select the backup folder.', 'info');
  });

  it('calls onDismiss + onShowToast when permission is granted', async () => {
    const onDismiss = vi.fn();
    const onShowToast = vi.fn();
    const handle = {
      requestPermission: vi.fn().mockResolvedValue('granted'),
    };
    render(
      <BackupPermissionBanner needsBackupPermission backupDirHandle={handle as never} onDismiss={onDismiss} onShowToast={onShowToast} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Authorize' }));
    await Promise.resolve();
    await Promise.resolve();
    expect(handle.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
    expect(onDismiss).toHaveBeenCalled();
    expect(onShowToast).toHaveBeenCalledWith('Backup authorized!');
  });

  it('does NOT call onDismiss when permission is denied (no callback fires)', async () => {
    const onDismiss = vi.fn();
    const onShowToast = vi.fn();
    const handle = {
      requestPermission: vi.fn().mockResolvedValue('denied'),
    };
    render(
      <BackupPermissionBanner needsBackupPermission backupDirHandle={handle as never} onDismiss={onDismiss} onShowToast={onShowToast} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Authorize' }));
    await Promise.resolve();
    await Promise.resolve();
    expect(onDismiss).not.toHaveBeenCalled();
    expect(onShowToast).not.toHaveBeenCalled();
  });

  it('shows an error toast when requestPermission throws', async () => {
    const onDismiss = vi.fn();
    const onShowToast = vi.fn();
    const handle = {
      requestPermission: vi.fn().mockRejectedValue(new Error('blocked')),
    };
    render(
      <BackupPermissionBanner needsBackupPermission backupDirHandle={handle as never} onDismiss={onDismiss} onShowToast={onShowToast} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Authorize' }));
    await Promise.resolve();
    await Promise.resolve();
    expect(onShowToast).toHaveBeenCalledWith('Authorization failed.', 'error');
  });
});

describe('AppLoadingSpinner', () => {
  it('renders as role=status with aria-live=polite', () => {
    render(<AppLoadingSpinner />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('shows the loading message', () => {
    render(<AppLoadingSpinner />);
    expect(screen.getByText(/Loading SmartBILL Database/)).toBeInTheDocument();
  });
});

describe('SidebarItem', () => {
  it('renders a button with the label when showFullSidebar=true', () => {
    render(
      <SidebarItem id="dashboard" icon={<span>D</span>} label="Dashboard" isActive={false} showFullSidebar onClick={() => {}} />,
    );
    expect(screen.getByRole('button', { name: /Dashboard/ })).toBeInTheDocument();
  });

  it('does NOT render the visible label when showFullSidebar=false', () => {
    render(
      <SidebarItem id="dashboard" icon={<span>D</span>} label="Dashboard" isActive={false} showFullSidebar={false} onClick={() => {}} />,
    );
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument();
  });

  it('uses the label as the aria-label when showFullSidebar=false', () => {
    render(
      <SidebarItem id="dashboard" icon={<span>D</span>} label="Dashboard" isActive={false} showFullSidebar={false} onClick={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('calls onClick with the id when clicked', () => {
    const onClick = vi.fn();
    render(
      <SidebarItem id="ledger" icon={<span>L</span>} label="Ledger" isActive={false} showFullSidebar onClick={onClick} />,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledWith('ledger');
  });

  it('sets aria-current=page when isActive=true', () => {
    render(
      <SidebarItem id="x" icon={<span>X</span>} label="X" isActive showFullSidebar onClick={() => {}} />,
    );
    expect(screen.getByRole('button').getAttribute('aria-current')).toBe('page');
  });

  it('omits aria-current when isActive=false', () => {
    render(
      <SidebarItem id="x" icon={<span>X</span>} label="X" isActive={false} showFullSidebar onClick={() => {}} />,
    );
    expect(screen.getByRole('button').getAttribute('aria-current')).toBeNull();
  });

  it('shows the badge count when badge > 0 and showFullSidebar=true', () => {
    render(
      <SidebarItem id="x" icon={<span>X</span>} label="X" badge={5} isActive={false} showFullSidebar onClick={() => {}} />,
    );
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('shows a dot indicator when badge > 0 and showFullSidebar=false', () => {
    const { container } = render(
      <SidebarItem id="x" icon={<span>X</span>} label="X" badge={5} isActive={false} showFullSidebar={false} onClick={() => {}} />,
    );
    const dot = container.querySelector('.absolute.top-1\\.5.right-1\\.5');
    expect(dot).not.toBeNull();
  });

  it('does not show a badge when badge=0', () => {
    render(
      <SidebarItem id="x" icon={<span>X</span>} label="X" badge={0} isActive={false} showFullSidebar onClick={() => {}} />,
    );
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('uses title attribute when showFullSidebar=false (tooltip)', () => {
    render(
      <SidebarItem id="x" icon={<span>X</span>} label="My Tab" isActive={false} showFullSidebar={false} onClick={() => {}} />,
    );
    expect(screen.getByRole('button').getAttribute('title')).toBe('My Tab');
  });

  it('does not use title attribute when showFullSidebar=true', () => {
    render(
      <SidebarItem id="x" icon={<span>X</span>} label="My Tab" isActive={false} showFullSidebar onClick={() => {}} />,
    );
    expect(screen.getByRole('button').getAttribute('title')).toBeNull();
  });
});
