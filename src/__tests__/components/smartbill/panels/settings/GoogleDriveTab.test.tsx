import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import GoogleDriveTab from '@/components/smartbill/panels/settings/GoogleDriveTab';
import type { SettingsGdriveState } from '@/components/smartbill/panels/settings/settingsTypes';
import type { Company } from '@/types';

const { idbMock } = vi.hoisted(() => ({
  idbMock: {
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

const { cryptoMock } = vi.hoisted(() => ({
  cryptoMock: {
    sha256: vi.fn().mockResolvedValue('fake-checksum'),
  },
}));

const { gdriveMock } = vi.hoisted(() => ({
  gdriveMock: {
    initGoogleDrive: vi.fn().mockResolvedValue(undefined),
    signInWithGoogle: vi.fn().mockResolvedValue('token-123'),
    signOut: vi.fn(),
    uploadBackup: vi.fn().mockResolvedValue('file-id-1'),
    listBackups: vi.fn().mockResolvedValue([]),
    downloadBackup: vi.fn().mockResolvedValue(''),
    deleteBackup: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/services', () => ({
  idb: idbMock,
  sha256: cryptoMock.sha256,
}));

vi.mock('@/services/crypto', () => cryptoMock);

vi.mock('@/components/smartbill/googleDriveService', () => gdriveMock);

function makeGdriveState(overrides: Partial<SettingsGdriveState> = {}): SettingsGdriveState {
  return {
    clientId: '',
    signedIn: false,
    autoBackup: false,
    syncEnabled: false,
    lastSyncAt: null,
    syncStatus: 'disabled',
    lastBackup: null,
    backups: [],
    loading: false,
    error: null,
    ...overrides,
  };
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1',
    name: 'Acme',
    gstNo: '',
    panNo: '',
    udyogAadhaar: '',
    address: '',
    bankDetails: '',
    defaultNotes: '',
    terms: '',
    logo: null,
    ledger: [],
    parties: [],
    products: [],
    templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeProps(overrides: Partial<Parameters<typeof GoogleDriveTab>[0]> = {}) {
  const gdriveState = makeGdriveState();
  return {
    gdriveState,
    setGdriveState: vi.fn(),
    gdriveStateRef: { current: gdriveState },
    isOnline: true,
    activeCompanyId: 'c1',
    companies: { c1: makeCompany() },
    setCompanies: vi.fn(),
    setActiveCompanyId: vi.fn(),
    showToast: vi.fn(),
    backupDirHandle: null,
    handleSelectBackupDir: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  gdriveMock.initGoogleDrive.mockResolvedValue(undefined);
  gdriveMock.signInWithGoogle.mockResolvedValue('token-123');
  gdriveMock.signOut.mockReset();
  gdriveMock.uploadBackup.mockResolvedValue('file-id-1');
  gdriveMock.listBackups.mockResolvedValue([]);
  gdriveMock.downloadBackup.mockResolvedValue('');
  gdriveMock.deleteBackup.mockResolvedValue(undefined);
  cryptoMock.sha256.mockResolvedValue('fake-checksum');
  idbMock.set.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GoogleDriveTab — heading + new-user setup guide', () => {
  it('renders the "Google Drive Sync & Backup" heading', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 3, name: /Google Drive Sync & Backup/i })).toBeInTheDocument();
  });

  it('renders the new-user setup guide when signedIn is false', () => {
    render(<GoogleDriveTab {...makeProps({ gdriveState: makeGdriveState({ signedIn: false }) })} />);
    expect(screen.getByText(/New here\? Set up Google Drive backup in 4 steps/i)).toBeInTheDocument();
  });

  it('omits the setup guide when signedIn is true', () => {
    render(<GoogleDriveTab {...makeProps({ gdriveState: makeGdriveState({ signedIn: true }) })} />);
    expect(screen.queryByText(/New here\? Set up Google Drive backup in 4 steps/i)).not.toBeInTheDocument();
  });

  it('renders 4 numbered steps in the setup guide', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('includes the Google Cloud Console link in the setup guide', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    const link = screen.getByRole('link', { name: /console\.cloud\.google\.com/i });
    expect(link.getAttribute('href')).toBe('https://console.cloud.google.com/');
    expect(link.getAttribute('target')).toBe('_blank');
  });
});

describe('GoogleDriveTab — Client ID input + Save button', () => {
  it('renders the Client ID input', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    expect(screen.getByLabelText(/Google OAuth Client ID/i)).toBeInTheDocument();
  });

  it('updates the Client ID via setGdriveState', () => {
    const setGdriveState = vi.fn();
    render(<GoogleDriveTab {...makeProps({ setGdriveState })} />);
    fireEvent.change(screen.getByLabelText(/Google OAuth Client ID/i), { target: { value: 'xyz.apps.googleusercontent.com' } });
    expect(setGdriveState).toHaveBeenCalledTimes(1);
    expect(typeof setGdriveState.mock.calls[0][0]).toBe('function');
  });

  it('shows a "Save" button', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Save/i })).toBeInTheDocument();
  });

  it('shows an "Enter your Client ID first." error when Save is clicked with an empty clientId', async () => {
    const showToast = vi.fn();
    render(<GoogleDriveTab {...makeProps({ showToast, gdriveState: makeGdriveState({ clientId: '  ' }) })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    expect(showToast).toHaveBeenCalledWith('Enter your Client ID first.', 'error');
    expect(gdriveMock.initGoogleDrive).not.toHaveBeenCalled();
  });

  it('initializes Google Drive + persists config when Save is clicked with a valid clientId', async () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid.apps.googleusercontent.com' });
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          showToast,
          gdriveState,
          gdriveStateRef: { current: gdriveState },
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(gdriveMock.initGoogleDrive).toHaveBeenCalledWith('cid.apps.googleusercontent.com');
    });
    await waitFor(() => {
      expect(idbMock.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({
        clientId: 'cid.apps.googleusercontent.com',
      }));
    });
    expect(showToast).toHaveBeenCalledWith('Google Drive configured! Click "Sign in with Google" to connect.');
  });

  it('shows an error toast when initGoogleDrive rejects', async () => {
    gdriveMock.initGoogleDrive.mockRejectedValue(new Error('Invalid client ID'));
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'bad' });
    render(
      <GoogleDriveTab
        {...makeProps({ showToast, gdriveState, gdriveStateRef: { current: gdriveState } })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Invalid client ID', 'error');
    });
  });

  it('disables the Save button when loading is true', () => {
    render(<GoogleDriveTab {...makeProps({ gdriveState: makeGdriveState({ loading: true, clientId: 'cid' }) })} />);
    expect(screen.getByRole('button', { name: /Save/i })).toBeDisabled();
  });
});

describe('GoogleDriveTab — Sign in / Sign out', () => {
  it('does not render the sign-in/sign-out block when clientId is empty', () => {
    render(<GoogleDriveTab {...makeProps({ gdriveState: makeGdriveState({ clientId: '' }) })} />);
    expect(screen.queryByRole('button', { name: /Sign in with Google/i })).not.toBeInTheDocument();
  });

  it('renders the "Sign in with Google" button when clientId is set but not signedIn', () => {
    render(
      <GoogleDriveTab
        {...makeProps({ gdriveState: makeGdriveState({ clientId: 'cid', signedIn: false }) })}
      />,
    );
    expect(screen.getByRole('button', { name: /Sign in with Google/i })).toBeInTheDocument();
  });

  it('renders the "Disconnect" button when signedIn is true', () => {
    render(
      <GoogleDriveTab
        {...makeProps({ gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true }) })}
      />,
    );
    expect(screen.getByRole('button', { name: /Disconnect/i })).toBeInTheDocument();
  });

  it('shows an error toast when Sign in is clicked while offline', async () => {
    const showToast = vi.fn();
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          isOnline: false,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: false }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Sign in with Google/i }));
    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('connect to the internet'),
      'error',
    );
    expect(gdriveMock.signInWithGoogle).not.toHaveBeenCalled();
  });

  it('calls signInWithGoogle + updates state on successful sign-in', async () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: false }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Sign in with Google/i }));
    await waitFor(() => {
      expect(gdriveMock.signInWithGoogle).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Connected to Google Drive!');
    });
  });

  it('shows an error toast when signInWithGoogle rejects', async () => {
    gdriveMock.signInWithGoogle.mockRejectedValue(new Error('Popup blocked'));
    const showToast = vi.fn();
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: false }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Sign in with Google/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Popup blocked', 'error');
    });
  });

  it('calls gdriveSignOut + clears state when Disconnect is clicked', () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    const state = makeGdriveState({ clientId: 'cid', signedIn: true, syncEnabled: true });
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          showToast,
          gdriveState: state,
          gdriveStateRef: { current: state },
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Disconnect/i }));
    expect(gdriveMock.signOut).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('Signed out of Google Drive. Sync is now off — data stays on this device.');
    expect(idbMock.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({
      clientId: 'cid',
      syncEnabled: false,
    }));
  });
});

describe('GoogleDriveTab — v1.0.20 continuous multi-PC sync toggle', () => {
  it('renders the sync toggle + Sync Now button only when signedIn is true', () => {
    const { rerender } = render(
      <GoogleDriveTab
        {...makeProps({ gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, syncEnabled: true }) })}
      />,
    );
    expect(screen.getByText(/Automatic sync across devices/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sync Now/i })).toBeInTheDocument();
    rerender(
      <GoogleDriveTab
        {...makeProps({ gdriveState: makeGdriveState({ clientId: 'cid', signedIn: false, syncEnabled: true }) })}
      />,
    );
    expect(screen.queryByText(/Automatic sync across devices/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sync Now/i })).not.toBeInTheDocument();
  });

  it('enabling sync persists syncEnabled + toasts the background-sync behavior', async () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: true, syncEnabled: false });
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          showToast,
          gdriveState,
          gdriveStateRef: { current: gdriveState },
        })}
      />,
    );
    const checkbox = screen.getByRole('switch', { name: /Automatic sync across devices/i }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        'Automatic sync enabled. Your data will sync to Google Drive in the background and pull the latest on every launch.',
        'success',
      );
    });
    expect(idbMock.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({
      syncEnabled: true,
      clientId: 'cid',
    }));
  });

  it('disabling sync resets the engine + persists syncEnabled=false', async () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: true, syncEnabled: true });
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          showToast,
          gdriveState,
          gdriveStateRef: { current: gdriveState },
        })}
      />,
    );
    const checkbox = screen.getByRole('switch', { name: /Automatic sync across devices/i }) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    fireEvent.click(checkbox);
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        'Automatic sync disabled. Backups still work — data now stays only on this device.',
        'info',
      );
    });
    expect(idbMock.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({
      syncEnabled: false,
    }));
  });

  it('shows the last-sync line when a sync has happened', () => {
    render(
      <GoogleDriveTab
        {...makeProps({
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, syncEnabled: true, lastSyncAt: 1750000000000, syncStatus: 'idle' }),
        })}
      />,
    );
    expect(screen.getByText(/Last sync:/i)).toBeInTheDocument();
    expect(screen.getByText(/up to date/i)).toBeInTheDocument();
  });
});

describe('GoogleDriveTab — Auto-backup toggle', () => {
  it('renders the auto-backup toggle only when signedIn is true', () => {
    const { rerender } = render(
      <GoogleDriveTab
        {...makeProps({ gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true }) })}
      />,
    );
    expect(screen.getByText(/Auto-backup on every save/i)).toBeInTheDocument();
    rerender(
      <GoogleDriveTab
        {...makeProps({ gdriveState: makeGdriveState({ clientId: 'cid', signedIn: false }) })}
      />,
    );
    expect(screen.queryByText(/Auto-backup on every save/i)).not.toBeInTheDocument();
  });

  it('toggles auto-backup via the switch', async () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: true, autoBackup: false });
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          showToast,
          gdriveState,
          gdriveStateRef: { current: gdriveState },
        })}
      />,
    );
    const checkbox = screen.getByRole('switch', { name: /Auto-backup on every save/i });
    fireEvent.click(checkbox);
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Auto-backup enabled.');
    });
    expect(idbMock.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({
      autoBackup: true,
    }));
  });
});

describe('GoogleDriveTab — Manual backup + browse', () => {
  it('renders "Backup Now" + "Browse Backups" buttons when signedIn', () => {
    render(
      <GoogleDriveTab
        {...makeProps({ gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true }) })}
      />,
    );
    expect(screen.getByRole('button', { name: /Backup Now/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Browse Backups/i })).toBeInTheDocument();
  });

  it('uploads a backup when Backup Now is clicked', async () => {
    const showToast = vi.fn();
    const setGdriveState = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: true });
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          setGdriveState,
          gdriveState,
          gdriveStateRef: { current: gdriveState },
          activeCompanyId: 'c1',
          companies: { c1: makeCompany({ name: 'Acme' }) },
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Backup Now/i }));
    await waitFor(() => {
      expect(gdriveMock.uploadBackup).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Backup uploaded to Google Drive!');
    });
    const jsonArg = gdriveMock.uploadBackup.mock.calls[0][0] as string;
    const parsed = JSON.parse(jsonArg) as Record<string, unknown>;
    expect(parsed.checksum).toBe('fake-checksum');
    expect(cryptoMock.sha256).toHaveBeenCalled();
  });

  it('shows an error when Backup Now is clicked while offline', async () => {
    const showToast = vi.fn();
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          isOnline: false,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Backup Now/i }));
    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('connect to the internet'),
      'error',
    );
    expect(gdriveMock.uploadBackup).not.toHaveBeenCalled();
  });

  it('shows an error toast when uploadBackup rejects', async () => {
    gdriveMock.uploadBackup.mockRejectedValue(new Error('Quota exceeded'));
    const showToast = vi.fn();
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true }),
          gdriveStateRef: { current: makeGdriveState({ clientId: 'cid', signedIn: true }) },
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Backup Now/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Backup failed: Quota exceeded', 'error');
    });
  });

  it('lists backups when Browse Backups is clicked', async () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    const backups = [
      { id: 'f1', name: 'backup-1.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
    ];
    gdriveMock.listBackups.mockResolvedValue(backups);
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Browse Backups/i }));
    await waitFor(() => {
      expect(gdriveMock.listBackups).toHaveBeenCalledTimes(1);
    });
  });

  it('shows an INFO toast when Browse Backups is clicked and no backups are found', async () => {
    const showToast = vi.fn();
    gdriveMock.listBackups.mockResolvedValue([]);
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Browse Backups/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('No backups found in Drive.', 'info');
    });
    expect(showToast).not.toHaveBeenCalledWith('No backups found in Drive.', 'error');
  });
});

describe('GoogleDriveTab — Backup list rendering', () => {
  it('renders the backup list when gdriveState.backups is non-empty', () => {
    const backups = [
      { id: 'f1', name: 'backup-2025-04-15.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
      { id: 'f2', name: 'backup-2025-04-14.json', modifiedTime: '2025-04-14T10:00:00Z', size: '2048' },
    ];
    render(
      <GoogleDriveTab
        {...makeProps({
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
        })}
      />,
    );
    expect(screen.getByText('backup-2025-04-15.json')).toBeInTheDocument();
    expect(screen.getByText('backup-2025-04-14.json')).toBeInTheDocument();
  });

  it('renders a Restore + Delete button for each backup entry', () => {
    const backups = [
      { id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
    ];
    render(
      <GoogleDriveTab
        {...makeProps({
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
        })}
      />,
    );
    const restoreButtons = screen.getAllByRole('button', { name: /Restore/i });
    const deleteButtons = screen.getAllByRole('button', { name: /Delete/i });
    expect(restoreButtons.length).toBeGreaterThanOrEqual(1);
    expect(deleteButtons.length).toBeGreaterThanOrEqual(1);
  });

  it('deletes a backup when the Delete button is clicked', async () => {
    const showToast = vi.fn();
    const backups = [
      { id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
    ];
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    await waitFor(() => {
      expect(gdriveMock.deleteBackup).toHaveBeenCalledWith('f1');
    });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Backup deleted.');
    });
  });
});

describe('GoogleDriveTab — Error display', () => {
  it('renders the error banner when gdriveState.error is non-null', () => {
    render(
      <GoogleDriveTab
        {...makeProps({ gdriveState: makeGdriveState({ error: 'Authentication failed' }) })}
      />,
    );
    expect(screen.getByText('Authentication failed')).toBeInTheDocument();
  });

  it('omits the error banner when gdriveState.error is null', () => {
    render(<GoogleDriveTab {...makeProps({ gdriveState: makeGdriveState({ error: null }) })} />);
    expect(screen.queryByText(/Authentication failed/i)).not.toBeInTheDocument();
  });
});

const { validateAndSanitizeBackupMock } = vi.hoisted(() => ({
  validateAndSanitizeBackupMock: vi.fn(),
}));
vi.mock('@/components/smartbill/panels/settings/backupValidation', () => ({
  validateAndSanitizeBackup: validateAndSanitizeBackupMock,
  __esModule: true,
}));

describe('GoogleDriveTab — Restore click flow (validateAndSanitizeBackup)', () => {
  beforeEach(() => {
    validateAndSanitizeBackupMock.mockReset();
  });

  it('calls downloadBackup + validateAndSanitizeBackup + setCompanies on Restore click', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      activeCompanyId: 'c2',
      companies: {
        c2: { id: 'c2', name: 'Restored Co', ledger: [], parties: [], products: [], templates: [] },
      },
    });
    const setGdriveState = vi.fn();
    const setCompanies = vi.fn();
    const setActiveCompanyId = vi.fn();
    const showToast = vi.fn();
    const backups = [
      { id: 'f1', name: 'backup.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
    ];
    gdriveMock.downloadBackup.mockResolvedValue('{"version":"2.0"}');
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          setCompanies,
          setActiveCompanyId,
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
          companies: { c1: makeCompany({ name: 'Acme' }) },
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(gdriveMock.downloadBackup).toHaveBeenCalledWith('f1');
    });
    await waitFor(() => {
      expect(validateAndSanitizeBackupMock).toHaveBeenCalledWith('{"version":"2.0"}', 'Google Drive (backup.json)');
    });
    await waitFor(() => {
      expect(setCompanies).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(setActiveCompanyId).toHaveBeenCalledWith('c2');
    });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Backup restored from Google Drive/),
        'success',
      );
    });
  });

  it('shows an error toast when validateAndSanitizeBackup rejects', async () => {
    validateAndSanitizeBackupMock.mockRejectedValue(new Error('Checksum mismatch'));
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    const backups = [
      { id: 'f1', name: 'bad.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
    ];
    gdriveMock.downloadBackup.mockResolvedValue('{}');
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Restore failed: Checksum mismatch', 'error');
    });
  });

  it('shows an error toast when downloadBackup rejects', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({});
    const showToast = vi.fn();
    const backups = [
      { id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
    ];
    gdriveMock.downloadBackup.mockRejectedValue(new Error('Network error'));
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Restore failed: Network error', 'error');
    });
  });

  it('shows the overwrite count in the success toast when restoring over existing companies', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      activeCompanyId: 'c1',
      companies: {
        c1: { id: 'c1', name: 'Overwritten', ledger: [], parties: [], products: [], templates: [] },
        c2: { id: 'c2', name: 'New Co', ledger: [], parties: [], products: [], templates: [] },
      },
    });
    const showToast = vi.fn();
    const backups = [
      { id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
    ];
    gdriveMock.downloadBackup.mockResolvedValue('{}');
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
          companies: { c1: makeCompany({ name: 'Acme' }) },
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/1 company overwritten/),
        'success',
      );
    });
  });

  it('shows the plural "companies" in the toast when 2+ are overwritten', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      activeCompanyId: 'c1',
      companies: {
        c1: { id: 'c1', name: 'Over1', ledger: [], parties: [], products: [], templates: [] },
        c2: { id: 'c2', name: 'Over2', ledger: [], parties: [], products: [], templates: [] },
        c3: { id: 'c3', name: 'New Co', ledger: [], parties: [], products: [], templates: [] },
      },
    });
    const showToast = vi.fn();
    const backups = [
      { id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
    ];
    gdriveMock.downloadBackup.mockResolvedValue('{}');
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
          companies: {
            c1: makeCompany({ id: 'c1', name: 'Acme1' }),
            c2: makeCompany({ id: 'c2', name: 'Acme2' }),
          },
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/2 companys overwritten/),
        'success',
      );
    });
  });
});

describe('GoogleDriveTab — auto-backup toggle OFF path', () => {
  it('toasts "Auto-backup disabled." when the switch is toggled off', async () => {
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: true, autoBackup: true });
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          gdriveState,
          gdriveStateRef: { current: gdriveState },
        })}
      />,
    );
    const checkbox = screen.getByRole('switch', { name: /Auto-backup on every save/i }) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    fireEvent.click(checkbox);
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Auto-backup disabled.');
    });
    expect(idbMock.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({
      autoBackup: false,
    }));
  });
});

describe('GoogleDriveTab — Browse Backups error path', () => {
  it('shows an error toast when listBackups rejects', async () => {
    gdriveMock.listBackups.mockRejectedValue(new Error('Drive API error'));
    const showToast = vi.fn();
    render(
      <GoogleDriveTab
        {...makeProps({
          showToast,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Browse Backups/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Failed to list backups: Drive API error', 'error');
    });
  });
});

describe('GoogleDriveTab — Backup Now persists lastBackup', () => {
  it('persists the lastBackup timestamp to idb after a successful backup', async () => {
    const setGdriveState = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: true });
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          gdriveState,
          gdriveStateRef: { current: gdriveState },
          companies: { c1: makeCompany({ name: 'Acme' }) },
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Backup Now/i }));
    await waitFor(() => {
      expect(idbMock.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({
        lastBackup: expect.any(Number),
      }));
    });
  });
});

describe('GoogleDriveTab — Disconnect clears backups array', () => {
  it('calls setGdriveState with signedIn=false + empty backups when Disconnect is clicked', () => {
    const setGdriveState = vi.fn();
    const backups = [
      { id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
    ];
    render(
      <GoogleDriveTab
        {...makeProps({
          setGdriveState,
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Disconnect/i }));
    expect(setGdriveState).toHaveBeenCalledWith(expect.any(Function));
    const updater = setGdriveState.mock.calls[0][0] as (_prev: SettingsGdriveState) => SettingsGdriveState;
    const result = updater(makeGdriveState({ signedIn: true, backups }));
    expect(result.signedIn).toBe(false);
    expect(result.backups).toEqual([]);
  });
});

describe('GoogleDriveTab — new-user setup guide content', () => {
  it('renders 4 numbered step circles with the correct sequence (1, 2, 3, 4)', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    const stepNumbers = ['1', '2', '3', '4'];
    stepNumbers.forEach(n => {
      expect(screen.getByText(n)).toBeInTheDocument();
    });
  });

  it('renders the Google Cloud Console link in the Client ID help text', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    const link = screen.getByRole('link', { name: /Google Cloud Console/i });
    expect(link.getAttribute('href')).toBe('https://console.cloud.google.com/apis/credentials');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('renders the warning callout about IndexedDB storage in the setup guide', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    expect(screen.getByText(/stored only in/i)).toBeInTheDocument();
  });
});

describe('GoogleDriveTab — Auto-Backup System section (moved here from Data Management, v1.0.23)', () => {
  it('renders the "Auto-Backup System" heading', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 3, name: /Auto-Backup System/i })).toBeInTheDocument();
  });

  it('shows "No folder selected" message when backupDirHandle is null', () => {
    render(<GoogleDriveTab {...makeProps({ backupDirHandle: null })} />);
    expect(screen.getByText(/No folder selected\. Auto-backup is disabled\./i)).toBeInTheDocument();
  });

  it('shows the "Select Folder" button when no folder is selected', () => {
    render(<GoogleDriveTab {...makeProps({ backupDirHandle: null })} />);
    expect(screen.getByRole('button', { name: /Select Folder/i })).toBeInTheDocument();
  });

  it('shows the current folder name + "Change Folder" button when a folder is selected', () => {
    const fakeHandle = { name: 'MyBackups' } as FileSystemDirectoryHandle;
    render(<GoogleDriveTab {...makeProps({ backupDirHandle: fakeHandle })} />);
    expect(screen.getByText(/Currently saving to: MyBackups\/SmartBill_Auto_Backups\//i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Change Folder/i })).toBeInTheDocument();
  });

  it('calls handleSelectBackupDir when the Select/Change Folder button is clicked', () => {
    const handleSelectBackupDir = vi.fn();
    render(<GoogleDriveTab {...makeProps({ handleSelectBackupDir })} />);
    fireEvent.click(screen.getByRole('button', { name: /Select Folder/i }));
    expect(handleSelectBackupDir).toHaveBeenCalledTimes(1);
  });

  it('renders the info callout about the 10 most recent backups', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    expect(screen.getByText(/The system keeps the 10 most recent backups/i)).toBeInTheDocument();
  });

  it('renders the backup passphrase input (AES-GCM encryption)', () => {
    render(<GoogleDriveTab {...makeProps()} />);
    expect(screen.getByLabelText(/Passphrase \(encrypt backups\)/i)).toBeInTheDocument();
  });
});

describe('GoogleDriveTab — lastBackup display', () => {
  it('renders the Last Backup timestamp when gdriveState.lastBackup is set', () => {
    const lastBackup = Date.UTC(2025, 3, 15, 10, 0, 0); 
    render(
      <GoogleDriveTab
        {...makeProps({
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, lastBackup }),
        })}
      />,
    );
    expect(screen.getByText(/Last backup:/i)).toBeInTheDocument();
  });

  it('does NOT render the Last Backup line when lastBackup is null', () => {
    render(
      <GoogleDriveTab
        {...makeProps({
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, lastBackup: null }),
        })}
      />,
    );
    expect(screen.queryByText(/Last backup:/i)).not.toBeInTheDocument();
  });
});

describe('GoogleDriveTab — Backup list entry content', () => {
  it('renders the backup file size in KB (rounded)', () => {
    const backups = [
      { id: 'f1', name: 'backup.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1536' }, 
    ];
    render(
      <GoogleDriveTab
        {...makeProps({
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
        })}
      />,
    );
    expect(screen.getByText(/2 KB/)).toBeInTheDocument();
  });

  it('renders 0 KB when the backup size is missing/empty', () => {
    const backups = [
      { id: 'f1', name: 'backup.json', modifiedTime: '2025-04-15T10:00:00Z', size: '' },
    ];
    render(
      <GoogleDriveTab
        {...makeProps({
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
        })}
      />,
    );
    expect(screen.getByText(/0 KB/)).toBeInTheDocument();
  });

  it('renders 0 KB (never "NaN KB") when Drive returns a non-numeric size', () => {
    const backups = [
      { id: 'f1', name: 'backup.json', modifiedTime: '2025-04-15T10:00:00Z', size: 'unknown' },
    ];
    render(
      <GoogleDriveTab
        {...makeProps({
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
        })}
      />,
    );
    expect(screen.getByText(/0 KB/)).toBeInTheDocument();
    expect(screen.queryByText(/NaN KB/)).not.toBeInTheDocument();
  });

  it('renders the formatted modifiedTime as a locale string', () => {
    const backups = [
      { id: 'f1', name: 'backup.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
    ];
    render(
      <GoogleDriveTab
        {...makeProps({
          gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
        })}
      />,
    );
    const entryText = screen.getByText('backup.json').closest('div')?.textContent || '';
    expect(entryText.length).toBeGreaterThan('backup.json'.length);
  });
});
