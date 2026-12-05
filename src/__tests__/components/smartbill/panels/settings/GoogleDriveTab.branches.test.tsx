import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import GoogleDriveTab, { type GoogleDriveTabProps } from '@/components/smartbill/panels/settings/GoogleDriveTab';
import type { SettingsGdriveState } from '@/components/smartbill/panels/settings/settingsTypes';
import type { Company } from '@/types';

const { idbMock } = vi.hoisted(() => ({
  idbMock: { set: vi.fn().mockResolvedValue(undefined) },
}));
const { cryptoMock } = vi.hoisted(() => ({
  cryptoMock: { sha256: vi.fn().mockResolvedValue('fake-checksum') },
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
const { validateAndSanitizeBackupMock } = vi.hoisted(() => ({
  validateAndSanitizeBackupMock: vi.fn(),
}));

vi.mock('@/services', () => ({ idb: idbMock, sha256: cryptoMock.sha256 }));

vi.mock('@/services/crypto', () => cryptoMock);
vi.mock('@/components/smartbill/googleDriveService', () => gdriveMock);
vi.mock('@/components/smartbill/panels/settings/backupValidation', () => ({
  validateAndSanitizeBackup: validateAndSanitizeBackupMock,
  __esModule: true,
}));

function makeGdriveState(overrides: Partial<SettingsGdriveState> = {}): SettingsGdriveState {
  return {
    clientId: '', signedIn: false, autoBackup: false, lastBackup: null,
    syncEnabled: false, lastSyncAt: null, syncStatus: 'disabled',
    backups: [], loading: false, error: null, ...overrides,
  };
}
function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '', panNo: '', udyogAadhaar: '',
    address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null,
    ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}
function makeProps(overrides: Partial<GoogleDriveTabProps> = {}) {
  const gdriveState = makeGdriveState();
  return {
    gdriveState, setGdriveState: vi.fn(), gdriveStateRef: { current: gdriveState },
    isOnline: true, activeCompanyId: 'c1',
    companies: { c1: makeCompany() }, setCompanies: vi.fn(),
    setActiveCompanyId: vi.fn(), showToast: vi.fn(), ...overrides,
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
  validateAndSanitizeBackupMock.mockReset();
});
afterEach(() => { vi.restoreAllMocks(); });

describe('GoogleDriveTab — TEST-B: OAuth non-Error throw fallbacks', () => {
  it('falls back to String(e) when initGoogleDrive rejects with a non-Error string', async () => {
    gdriveMock.initGoogleDrive.mockRejectedValue('boom-string');
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid.apps.googleusercontent.com' });
    render(<GoogleDriveTab {...makeProps({
      showToast, gdriveState, gdriveStateRef: { current: gdriveState },
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('boom-string', 'error');
    });
  });

  it('falls back to String(e) when signInWithGoogle rejects with a number', async () => {
    gdriveMock.signInWithGoogle.mockRejectedValue(42);
    const showToast = vi.fn();
    render(<GoogleDriveTab {...makeProps({
      showToast, gdriveState: makeGdriveState({ clientId: 'cid', signedIn: false }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Sign in with Google/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('42', 'error');
    });
  });

  it('falls back to String(e) when uploadBackup rejects with a plain object', async () => {
    gdriveMock.uploadBackup.mockRejectedValue({ status: 500 });
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: true });
    render(<GoogleDriveTab {...makeProps({
      showToast, gdriveState, gdriveStateRef: { current: gdriveState },
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Backup Now/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/^Backup failed: /), 'error',
      );
    });
    const msg = showToast.mock.calls[0][0] as string;
    expect(msg).toContain('[object Object]');
  });
});

describe('GoogleDriveTab — TEST-B: Browse Backups offline + error fallback', () => {
  it('shows an error toast when Browse Backups is clicked while offline', async () => {
    const showToast = vi.fn();
    render(<GoogleDriveTab {...makeProps({
      showToast, isOnline: false,
      gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Browse Backups/i }));
    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('connect to the internet'), 'error',
    );
    expect(gdriveMock.listBackups).not.toHaveBeenCalled();
  });

  it('falls back to String(e) when listBackups rejects with a non-Error', async () => {
    gdriveMock.listBackups.mockRejectedValue('network-failure');
    const showToast = vi.fn();
    render(<GoogleDriveTab {...makeProps({
      showToast, gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Browse Backups/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Failed to list backups: network-failure', 'error');
    });
  });
});

describe('GoogleDriveTab — TEST-B: Restore flow activeCompanyId falsy branch', () => {
  it('does not call setActiveCompanyId when parsed.activeCompanyId is falsy', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      activeCompanyId: '',
      companies: { c1: { id: 'c1', name: 'Co', ledger: [], parties: [], products: [], templates: [] } },
    });
    const setActiveCompanyId = vi.fn();
    const showToast = vi.fn();
    const backups = [{ id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' }];
    gdriveMock.downloadBackup.mockResolvedValue('{}');
    render(<GoogleDriveTab {...makeProps({
      setActiveCompanyId, showToast,
      gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Backup restored from Google Drive/), 'success',
      );
    });
    expect(setActiveCompanyId).not.toHaveBeenCalled();
  });

  it('does not call setActiveCompanyId when parsed.activeCompanyId is undefined', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      companies: { c1: { id: 'c1', name: 'Co', ledger: [], parties: [], products: [], templates: [] } },
    });
    const setActiveCompanyId = vi.fn();
    const showToast = vi.fn();
    const backups = [{ id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' }];
    gdriveMock.downloadBackup.mockResolvedValue('{}');
    render(<GoogleDriveTab {...makeProps({
      setActiveCompanyId, showToast,
      gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(setActiveCompanyId).not.toHaveBeenCalled();
    });
  });
});

describe('GoogleDriveTab — TEST-B: Restore prototype-pollution key sanitization', () => {
  it('filters out __proto__ / constructor / prototype keys from parsed.companies', async () => {
    const poisonCompanies = Object.create(null);
    poisonCompanies.__proto__ = { id: '__proto__', name: 'Poison', ledger: [], parties: [], products: [], templates: [] };
    poisonCompanies.constructor = { id: 'constructor', name: 'Poison2', ledger: [], parties: [], products: [], templates: [] };
    poisonCompanies.prototype = { id: 'prototype', name: 'Poison3', ledger: [], parties: [], products: [], templates: [] };
    poisonCompanies.c1 = { id: 'c1', name: 'Legit', ledger: [], parties: [], products: [], templates: [] };
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      activeCompanyId: 'c1',
      companies: poisonCompanies as unknown as Record<string, unknown>,
    });
    const setCompanies = vi.fn();
    const showToast = vi.fn();
    const backups = [{ id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' }];
    gdriveMock.downloadBackup.mockResolvedValue('{}');
    render(<GoogleDriveTab {...makeProps({
      setCompanies, showToast,
      gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(setCompanies).toHaveBeenCalledTimes(1);
    });
    const updater = setCompanies.mock.calls[0][0] as (_prev: Record<string, unknown>) => Record<string, unknown>;
    const merged = updater({});
    expect(Object.keys(merged)).toEqual(['c1']);
    expect((merged as Record<string, unknown>).c1).toBeDefined();
  });
});

describe('GoogleDriveTab — TEST-B: Delete failure catch branch', () => {
  it('shows a "Delete failed." toast when deleteBackup rejects', async () => {
    gdriveMock.deleteBackup.mockRejectedValue(new Error('Drive API 500'));
    const showToast = vi.fn();
    const backups = [{ id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' }];
    render(<GoogleDriveTab {...makeProps({
      showToast, gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Delete failed.', 'error');
    });
  });
});

describe('GoogleDriveTab — TEST-B: loading state disables interactive buttons', () => {
  it('disables the Sign-in button when loading=true', () => {
    render(<GoogleDriveTab {...makeProps({
      gdriveState: makeGdriveState({ clientId: 'cid', signedIn: false, loading: true }),
    })} />);
    expect(screen.getByRole('button', { name: /Sign in with Google/i })).toBeDisabled();
  });

  it('disables the Backup Now button when loading=true', () => {
    render(<GoogleDriveTab {...makeProps({
      gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, loading: true }),
    })} />);
    expect(screen.getByRole('button', { name: /Backup Now/i })).toBeDisabled();
  });
});

describe('GoogleDriveTab — TEST-B: backup list rendering edge cases', () => {
  it('does not render the backup-list container when backups is empty', () => {
    render(<GoogleDriveTab {...makeProps({
      gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups: [] }),
    })} />);
    expect(screen.queryAllByRole('button', { name: /Restore/i })).toHaveLength(0);
    expect(screen.queryAllByRole('button', { name: /Delete/i })).toHaveLength(0);
  });

  it('renders N rows with distinct Restore + Delete buttons for N backups', () => {
    const backups = [
      { id: 'f1', name: 'b1.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' },
      { id: 'f2', name: 'b2.json', modifiedTime: '2025-04-14T10:00:00Z', size: '2048' },
      { id: 'f3', name: 'b3.json', modifiedTime: '2025-04-13T10:00:00Z', size: '4096' },
    ];
    render(<GoogleDriveTab {...makeProps({
      gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
    })} />);
    expect(screen.getAllByRole('button', { name: /Restore/i })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: /Delete/i })).toHaveLength(3);
    expect(screen.getByText('b1.json')).toBeInTheDocument();
    expect(screen.getByText('b2.json')).toBeInTheDocument();
    expect(screen.getByText('b3.json')).toBeInTheDocument();
  });

  it('renders backup size in KB without scientific notation for large sizes (>1MB)', () => {
    const backups = [{ id: 'f1', name: 'big.json', modifiedTime: '2025-04-15T10:00:00Z', size: String(5 * 1024 * 1024) }];
    render(<GoogleDriveTab {...makeProps({
      gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
    })} />);
    expect(screen.getByText(/5120 KB/)).toBeInTheDocument();
  });
});

describe('GoogleDriveTab — TEST-B: clientId Save flow edge cases', () => {
  it('uses gdriveStateRef.current (not the closure value) when persisting config after Save', async () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid.apps.googleusercontent.com', autoBackup: true, lastBackup: 12345 });
    render(<GoogleDriveTab {...makeProps({
      setGdriveState, showToast, gdriveState,
      gdriveStateRef: { current: gdriveState },
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(idbMock.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({
        clientId: 'cid.apps.googleusercontent.com',
        autoBackup: true,
        lastBackup: 12345,
      }));
    });
  });

  it('clears the error field (sets error=null) when starting a Save', async () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid.apps.googleusercontent.com', error: 'prior error' });
    render(<GoogleDriveTab {...makeProps({
      setGdriveState, showToast, gdriveState,
      gdriveStateRef: { current: gdriveState },
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    const firstUpdater = setGdriveState.mock.calls[0][0] as (_prev: SettingsGdriveState) => SettingsGdriveState;
    const result = firstUpdater(gdriveState);
    expect(result.loading).toBe(true);
    expect(result.error).toBe(null);
  });
});

describe('GoogleDriveTab — TEST-B: Backup Now payload + idb persistence', () => {
  it('passes a JSON-stringified payload with checksum + activeCompanyId + companies to uploadBackup', async () => {
    const showToast = vi.fn();
    const companies = { c1: makeCompany({ name: 'Acme' }) };
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: true });
    render(<GoogleDriveTab {...makeProps({
      showToast, gdriveState, gdriveStateRef: { current: gdriveState },
      activeCompanyId: 'c1', companies,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Backup Now/i }));
    await waitFor(() => {
      expect(gdriveMock.uploadBackup).toHaveBeenCalledTimes(1);
    });
    const jsonArg = gdriveMock.uploadBackup.mock.calls[0][0] as string;
    const parsed = JSON.parse(jsonArg);
    expect(parsed.checksum).toBe('fake-checksum');
    expect(parsed.activeCompanyId).toBe('c1');
    expect(parsed.version).toBe('2.1');
    expect(parsed.companies).toEqual(companies);
  });

  it('persists lastBackup + autoBackup + clientId to idb after a successful Backup Now', async () => {
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: true, autoBackup: true });
    render(<GoogleDriveTab {...makeProps({
      showToast, gdriveState, gdriveStateRef: { current: gdriveState },
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Backup Now/i }));
    await waitFor(() => {
      expect(idbMock.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({
        clientId: 'cid',
        autoBackup: true,
        lastBackup: expect.any(Number),
      }));
    });
  });
});

describe('GoogleDriveTab — TEST-B: Auto-backup toggle persistence with null lastBackup', () => {
  it('persists lastBackup=null when toggling auto-backup with no prior backup', async () => {
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: true, autoBackup: false, lastBackup: null });
    render(<GoogleDriveTab {...makeProps({
      showToast, gdriveState, gdriveStateRef: { current: gdriveState },
    })} />);
    const checkbox = screen.getByRole('switch', { name: /Auto-backup on every save/i });
    fireEvent.click(checkbox);
    await waitFor(() => {
      expect(idbMock.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({
        autoBackup: true, lastBackup: null, clientId: 'cid',
      }));
    });
  });
});

describe('GoogleDriveTab — TEST-B: Sign-in state transitions', () => {
  it('clears error field (sets error=null) when starting a sign-in', async () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    const gdriveState = makeGdriveState({ clientId: 'cid', signedIn: false, error: 'prior' });
    render(<GoogleDriveTab {...makeProps({
      setGdriveState, showToast, gdriveState,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Sign in with Google/i }));
    const firstUpdater = setGdriveState.mock.calls[0][0] as (_prev: SettingsGdriveState) => SettingsGdriveState;
    const result = firstUpdater(gdriveState);
    expect(result.loading).toBe(true);
    expect(result.error).toBe(null);
  });

  it('sets signedIn=true + loading=false on successful sign-in', async () => {
    const setGdriveState = vi.fn();
    const showToast = vi.fn();
    render(<GoogleDriveTab {...makeProps({
      setGdriveState, showToast,
      gdriveState: makeGdriveState({ clientId: 'cid', signedIn: false }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Sign in with Google/i }));
    await waitFor(() => {
      expect(setGdriveState).toHaveBeenCalledTimes(2);
    });
    const successUpdater = setGdriveState.mock.calls[1][0] as (_prev: SettingsGdriveState) => SettingsGdriveState;
    const result = successUpdater(makeGdriveState({ signedIn: false, loading: true }));
    expect(result.signedIn).toBe(true);
    expect(result.loading).toBe(false);
  });
});

describe('GoogleDriveTab — TEST-B: Restore download error fallback (non-Error)', () => {
  it('shows "Restore failed: unknown error" when downloadBackup rejects with non-Error', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({});
    const showToast = vi.fn();
    const backups = [{ id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' }];
    gdriveMock.downloadBackup.mockRejectedValue('network down');
    render(<GoogleDriveTab {...makeProps({
      showToast, gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Restore failed: unknown error', 'error');
    });
  });

  it('shows "Restore failed: unknown error" when validateAndSanitizeBackup rejects with non-Error', async () => {
    validateAndSanitizeBackupMock.mockRejectedValue('invalid payload');
    const showToast = vi.fn();
    const backups = [{ id: 'f1', name: 'b.json', modifiedTime: '2025-04-15T10:00:00Z', size: '1024' }];
    gdriveMock.downloadBackup.mockResolvedValue('{}');
    render(<GoogleDriveTab {...makeProps({
      showToast, gdriveState: makeGdriveState({ clientId: 'cid', signedIn: true, backups }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Restore failed: unknown error', 'error');
    });
  });
});
