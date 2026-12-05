import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import DataManagementTab from '@/components/smartbill/panels/settings/DataManagementTab';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type { CustomResetState, CsvImportState, ExportModalState, SettingsFyArchive } from '@/components/smartbill/panels/settings/settingsTypes';
import type { Company } from '@/types';

vi.mock('@/services', () => ({
  MAX_BACKUP_SIZE_BYTES: 5 * 1024 * 1024, 
}));

const { savePreRestoreSnapshotMock, realSnapshotImplHolder } = vi.hoisted(() => ({
  savePreRestoreSnapshotMock: vi.fn(),
  realSnapshotImplHolder: { impl: null as null | (() => Promise<boolean>) },
}));
vi.mock('@/services/backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/backup')>();
  realSnapshotImplHolder.impl = actual.savePreRestoreSnapshot;
  savePreRestoreSnapshotMock.mockImplementation(actual.savePreRestoreSnapshot);
  return {
    ...actual,
    savePreRestoreSnapshot: savePreRestoreSnapshotMock,
  };
});

const { validateAndSanitizeBackupMock } = vi.hoisted(() => ({
  validateAndSanitizeBackupMock: vi.fn(),
}));
vi.mock('@/components/smartbill/panels/settings/backupValidation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/smartbill/panels/settings/backupValidation')>();
  validateAndSanitizeBackupMock.mockImplementation(actual.validateAndSanitizeBackup);
  return {
    ...actual,
    validateAndSanitizeBackup: validateAndSanitizeBackupMock,
  };
});

const { decryptStringMock } = vi.hoisted(() => ({ decryptStringMock: vi.fn() }));
vi.mock('@/services/crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/crypto')>();
  return {
    ...actual,
    decryptString: decryptStringMock,
  };
});

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1',
    name: 'Acme Corp',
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

function makeProps(overrides: Partial<Parameters<typeof DataManagementTab>[0]> = {}) {
  return {
    setExportModalState: vi.fn(),
    setCustomResetState: vi.fn(),
    setCsvImportState: vi.fn(),
    confirmAction: vi.fn(),
    askBackupBeforeReset: vi.fn((onConfirm: () => void) => onConfirm()),
    handleFactoryReset: vi.fn(),
    companies: { c1: makeCompany() },
    setCompanies: vi.fn(),
    setActiveCompanyId: vi.fn(),
    fyCloseYear: '',
    setFyCloseYear: vi.fn(),
    fyYearOptions: ['2024-25', '2025-26'],
    fyArchives: [] as SettingsFyArchive[],
    handleCloseFinancialYear: vi.fn(),
    handleRestoreFyArchive: vi.fn(),
    handleViewFyArchive: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const reloadMock = vi.fn();
let originalLocation: Location;
beforeEach(() => {
  reloadMock.mockClear();
  originalLocation = window.location;
  Object.defineProperty(window, 'location', {
    value: { ...window.location, reload: reloadMock },
    configurable: true,
    writable: true,
  });
});
afterEach(() => {
  Object.defineProperty(window, 'location', {
    value: originalLocation,
    configurable: true,
    writable: true,
  });
});

describe('DataManagementTab — Auto-Backup section moved to Google Drive (v1.0.23)', () => {
  it('does NOT render the "Auto-Backup System" heading (moved to the Google Drive tab)', () => {
    render(<DataManagementTab {...makeProps()} />);
    expect(screen.queryByRole('heading', { level: 3, name: /Auto-Backup System/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/No folder selected\. Auto-backup is disabled\./i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Select Folder/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Change Folder/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/The system keeps the 10 most recent backups/i)).not.toBeInTheDocument();
  });

  it('renders the updated unencrypted-backup warning pointing at the Google Drive tab', () => {
    render(<DataManagementTab {...makeProps()} />);
    expect(screen.getByText(/Backups are AES-GCM encrypted when a passphrase is set \(Settings → Google Drive → Auto-Backup System\)/i)).toBeInTheDocument();
  });
});

describe('DataManagementTab — Local Data Management section', () => {
  it('renders the "Local Data Management & Resets" heading', () => {
    render(<DataManagementTab {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 3, name: /Local Data Management & Resets/i })).toBeInTheDocument();
  });

  it('renders the "Export Entire Database" button', () => {
    render(<DataManagementTab {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Export Entire Database/i })).toBeInTheDocument();
  });

  it('opens the export modal with all 4 sections enabled when Export is clicked', () => {
    const setExportModalState = vi.fn();
    render(<DataManagementTab {...makeProps({ setExportModalState })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export Entire Database/i }));
    expect(setExportModalState).toHaveBeenCalledWith({
      open: true,
      ledger: true,
      parties: true,
      products: true,
      companySettings: true,
    } as ExportModalState);
  });

  it('renders the "Restore Database" file input', () => {
    render(<DataManagementTab {...makeProps()} />);
    expect(screen.getByLabelText(/Restore database from JSON or encrypted backup file/i)).toBeInTheDocument();
  });

  it('renders the "Custom Date Reset" button', () => {
    render(<DataManagementTab {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Custom Date Reset/i })).toBeInTheDocument();
  });

  it('opens the custom-reset modal via askBackupBeforeReset → setCustomResetState', () => {
    const askBackupBeforeReset = vi.fn((onConfirm: () => void) => onConfirm());
    const setCustomResetState = vi.fn();
    render(<DataManagementTab {...makeProps({ askBackupBeforeReset, setCustomResetState })} />);
    fireEvent.click(screen.getByRole('button', { name: /Custom Date Reset/i }));
    expect(askBackupBeforeReset).toHaveBeenCalledTimes(1);
    expect(setCustomResetState).toHaveBeenCalledWith({
      open: true,
      type: 'range',
      year: '',
      month: '',
      startDate: '',
      endDate: '',
    } as CustomResetState);
  });

  it('renders the "Import CSV" button', () => {
    render(<DataManagementTab {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Import CSV/i })).toBeInTheDocument();
  });

  it('opens the CSV import modal with kind="parties" when Import CSV is clicked', () => {
    const setCsvImportState = vi.fn();
    render(<DataManagementTab {...makeProps({ setCsvImportState })} />);
    fireEvent.click(screen.getByRole('button', { name: /Import CSV/i }));
    expect(setCsvImportState).toHaveBeenCalledWith({
      open: true,
      kind: 'parties',
      preview: null,
      error: null,
    } as CsvImportState);
  });

  it('renders the "Factory Reset" button', () => {
    render(<DataManagementTab {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Factory Reset/i })).toBeInTheDocument();
  });

  it('routes Factory Reset through askBackupBeforeReset → confirmAction with "RESET" required text', () => {
    const askBackupBeforeReset = vi.fn((onConfirm: () => void) => onConfirm());
    const confirmAction = vi.fn();
    render(<DataManagementTab {...makeProps({ askBackupBeforeReset, confirmAction })} />);
    fireEvent.click(screen.getByRole('button', { name: /Factory Reset/i }));
    expect(askBackupBeforeReset).toHaveBeenCalledTimes(1);
    expect(confirmAction).toHaveBeenCalledTimes(1);
    expect(confirmAction.mock.calls[0][0]).toContain("Type 'RESET' to confirm");
    expect(confirmAction.mock.calls[0][3]).toBe('RESET');
  });
});

describe('DataManagementTab — Financial Year Closing', () => {
  it('renders the "Financial Year Closing" heading', () => {
    render(<DataManagementTab {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 3, name: /Financial Year Closing/i })).toBeInTheDocument();
  });

  it('renders the FY select with options from fyYearOptions', () => {
    render(<DataManagementTab {...makeProps({ fyYearOptions: ['2024-25', '2025-26'] })} />);
    const options = getSelectOptions(getSelect(/Financial Year/i));
    expect(options.length).toBe(3); 
    expect(options[0].label).toBe('— Select FY —');
    expect(options[1].label).toBe('2024-25');
    expect(options[2].label).toBe('2025-26');
  });

  it('updates the FY selection via setFyCloseYear', () => {
    const setFyCloseYear = vi.fn();
    render(<DataManagementTab {...makeProps({ fyYearOptions: ['2024-25'], setFyCloseYear })} />);
    selectOptionByValue(getSelect(/Financial Year/i), '2024-25');
    expect(setFyCloseYear).toHaveBeenCalledWith('2024-25');
  });

  it('disables the Close FY button when fyCloseYear is empty', () => {
    render(<DataManagementTab {...makeProps({ fyCloseYear: '' })} />);
    expect(screen.getByRole('button', { name: /Close Financial Year/i })).toBeDisabled();
  });

  it('enables the Close FY button when fyCloseYear is selected', () => {
    render(<DataManagementTab {...makeProps({ fyCloseYear: '2024-25' })} />);
    expect(screen.getByRole('button', { name: /Close Financial Year/i })).not.toBeDisabled();
  });

  it('calls handleCloseFinancialYear(fyCloseYear) when Close is clicked', () => {
    const handleCloseFinancialYear = vi.fn();
    render(<DataManagementTab {...makeProps({ fyCloseYear: '2024-25', handleCloseFinancialYear })} />);
    fireEvent.click(screen.getByRole('button', { name: /Close Financial Year/i }));
    expect(handleCloseFinancialYear).toHaveBeenCalledWith('2024-25');
  });

  it('renders the empty-state message when fyArchives is empty', () => {
    render(<DataManagementTab {...makeProps({ fyArchives: [] })} />);
    expect(screen.getByText(/No financial years archived yet/i)).toBeInTheDocument();
  });

  it('renders the archived year + counts when fyArchives has entries', () => {
    const archives: SettingsFyArchive[] = [
      {
        year: '2023-24',
        archivedAt: 1700000000000,
        counts: { invoices: 5, expenses: 1 },
      },
    ];
    render(<DataManagementTab {...makeProps({ fyArchives: archives })} />);
    expect(screen.getByText('2023-24')).toBeInTheDocument();
    expect(screen.getByText(/5 invoices?, 1 expense?/i)).toBeInTheDocument();
  });

  it('renders singular "invoice" when count is 1', () => {
    const archives: SettingsFyArchive[] = [
      { year: '2023-24', archivedAt: 1700000000000, counts: { invoices: 1, expenses: 1 } },
    ];
    render(<DataManagementTab {...makeProps({ fyArchives: archives })} />);
    expect(screen.getByText(/1 invoice, 1 expense/i)).toBeInTheDocument();
  });

  it('calls handleViewFyArchive when the View button is clicked', () => {
    const handleViewFyArchive = vi.fn();
    const archives: SettingsFyArchive[] = [
      { year: '2023-24', archivedAt: 1700000000000, counts: { invoices: 0, expenses: 0 } },
    ];
    render(<DataManagementTab {...makeProps({ fyArchives: archives, handleViewFyArchive })} />);
    fireEvent.click(screen.getByRole('button', { name: /View FY 2023-24 archive/i }));
    expect(handleViewFyArchive).toHaveBeenCalledWith('2023-24');
  });

  it('calls handleRestoreFyArchive when the Restore button is clicked', () => {
    const handleRestoreFyArchive = vi.fn();
    const archives: SettingsFyArchive[] = [
      { year: '2023-24', archivedAt: 1700000000000, counts: { invoices: 0, expenses: 0 } },
    ];
    render(<DataManagementTab {...makeProps({ fyArchives: archives, handleRestoreFyArchive })} />);
    fireEvent.click(screen.getByRole('button', { name: /Restore FY 2023-24 archive/i }));
    expect(handleRestoreFyArchive).toHaveBeenCalledWith('2023-24');
  });
});

describe('DataManagementTab — Restore from JSON file', () => {
  it('shows a "Reading backup file..." info toast when a file is selected', async () => {
    const showToast = vi.fn();
    const file = new File(['{}'], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Reading backup file...', 'info');
    });
  });

  it('shows an error toast when the file exceeds the size cap', async () => {
    const showToast = vi.fn();
    const file = new File(['x'], 'huge.json', { type: 'application/json' });
    Object.defineProperty(file, 'size', { value: 6 * 1024 * 1024 });
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringContaining('exceeds the 5 MB size cap'),
        'error',
      );
    });
  });

  it('shows an error toast when the file is not valid JSON', async () => {
    const showToast = vi.fn();
    const file = new File(['{not json'], 'bad.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringContaining('is not valid JSON'),
        'error',
      );
    });
  });
});

describe('DataManagementTab — Restore happy path (valid JSON)', () => {
  beforeEach(() => {
    validateAndSanitizeBackupMock.mockReset();
  });

  it('validates + merges companies on a successful restore', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      checksum: 'fake',
      activeCompanyId: 'c2',
      companies: {
        c2: { id: 'c2', name: 'Restored', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const setCompanies = vi.fn();
    const setActiveCompanyId = vi.fn();
    const backupJson = JSON.stringify({
      version: '2.0',
      checksum: 'fake',
      activeCompanyId: 'c2',
      companies: { c2: { id: 'c2', name: 'Restored' } },
    });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast, setCompanies, setActiveCompanyId })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Reading backup file...', 'info');
    });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Verifying backup integrity...', 'info');
    });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Backup integrity verified.', 'success');
    });
    await waitFor(() => {
      expect(setCompanies).toHaveBeenCalledTimes(1);
    });
    expect(setActiveCompanyId).toHaveBeenCalledWith('c2');
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Database restored successfully/),
        'success',
      );
    });
  });

  it('shows the overwrite count in the success toast when restoring over existing companies', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      checksum: 'fake',
      activeCompanyId: 'c1',
      companies: {
        c1: { id: 'c1', name: 'Overwritten', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const backupJson = JSON.stringify({
      version: '2.0',
      checksum: 'fake',
      activeCompanyId: 'c1',
      companies: { c1: { id: 'c1', name: 'Overwritten' } },
    });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(
      <DataManagementTab
        {...makeProps({
          showToast,
          companies: { c1: makeCompany({ name: 'Acme' }) },
        })}
      />,
    );
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/1 company overwritten/),
        'success',
      );
    });
  });

  it('filters out __proto__ / constructor / prototype keys from the backup', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      checksum: 'fake',
      activeCompanyId: 'c2',
      companies: {
        c2: { id: 'c2', name: 'Safe', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const setCompanies = vi.fn();
    const backupJson = JSON.stringify({
      version: '2.0',
      checksum: 'fake',
      activeCompanyId: 'c2',
      companies: {
        c2: { id: 'c2', name: 'Safe' },
        __proto__: { id: 'evil', name: 'Evil' },
        constructor: { id: 'evil2', name: 'Evil2' },
        prototype: { id: 'evil3', name: 'Evil3' },
      },
    });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast, setCompanies })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCompanies).toHaveBeenCalledTimes(1);
    });
    const updater = setCompanies.mock.calls[0][0] as (_prev: Record<string, Company>) => Record<string, Company>;
    const applied = updater({ c1: makeCompany() });
    expect(Object.keys(applied).sort()).toEqual(['c1', 'c2']);
    expect(applied.c2.name).toBe('Safe');
  });

  it('does NOT call setActiveCompanyId when the backup has no activeCompanyId', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      checksum: 'fake',
      companies: {
        c2: { id: 'c2', name: 'NoActive', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const setActiveCompanyId = vi.fn();
    const backupJson = JSON.stringify({
      version: '2.0',
      checksum: 'fake',
      companies: { c2: { id: 'c2', name: 'NoActive' } },
    });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast, setActiveCompanyId })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Database restored/i), 'success');
    });
    expect(setActiveCompanyId).not.toHaveBeenCalled();
  });

  it('toasts an error when validateAndSanitizeBackup throws (invalid shape)', async () => {
    validateAndSanitizeBackupMock.mockRejectedValue(new Error('Backup is missing companies field'));
    const showToast = vi.fn();
    const backupJson = JSON.stringify({ version: '2.0', checksum: 'fake' });
    const file = new File([backupJson], 'bad.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        'Backup is missing companies field',
        'error',
      );
    });
  });

  it('toasts an error when the file.text() read throws', async () => {
    const showToast = vi.fn();
    const file = new File(['data'], 'backup.json', { type: 'application/json' });
    vi.spyOn(file, 'text').mockRejectedValue(new Error('read error'));
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Failed to read backup file/),
        'error',
      );
    });
  });

  it('resets the file input value after a restore attempt (so the same file can be re-selected)', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.0',
      checksum: 'fake',
      companies: {
        c2: { id: 'c2', name: 'X', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const backupJson = JSON.stringify({
      version: '2.0',
      checksum: 'fake',
      companies: { c2: { id: 'c2', name: 'X' } },
    });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Database restored/i), 'success');
    });
    expect(input.value).toBe('');
  });
});

beforeEach(() => {
  if (realSnapshotImplHolder.impl) {
    savePreRestoreSnapshotMock.mockImplementation(realSnapshotImplHolder.impl);
  }
});

describe('DataManagementTab — Restore pipeline (Task 7-c corrected behavior)', () => {
  beforeEach(() => {
    validateAndSanitizeBackupMock.mockReset();
    decryptStringMock.mockReset();
  });

  it('BAK-4d/BAK-6a: restores the kv section to IDB, saves a pre-restore snapshot, and reports both', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      companies: {
        c2: { id: 'c2', name: 'KvCo', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
      kv: {
        smartbill_expenses: [{ id: 'e1' }],
        smartbill_audit_log: [{ id: 'a1' }],
      },
    });
    const showToast = vi.fn();
    const backupJson = JSON.stringify({ version: '2.1', checksum: 'fake', companies: {}, kv: {} });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Restored 2 auxiliary data keys/),
        'info',
      );
    });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/A pre-restore snapshot was saved/),
        'success',
      );
    });
    const { idb } = await import('@/services/idb');
    await expect(idb.get('smartbill_expenses')).resolves.toEqual([{ id: 'e1' }]);
    await expect(idb.get('smartbill_audit_log')).resolves.toEqual([{ id: 'a1' }]);
    const snapshot = await idb.get('smartbill_prerestore_snapshot') as { json: string } | null;
    expect(snapshot).not.toBeNull();
    const parsedSnapshot = JSON.parse(snapshot!.json) as Record<string, unknown>;
    expect(typeof parsedSnapshot.checksum).toBe('string');
  });

  it('BAK-6b: defers a destructive restore (empty payload ledger vs live invoices) behind confirmAction', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      companies: {
        c1: { id: 'c1', name: 'Acme Corp', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const setCompanies = vi.fn();
    const confirmAction = vi.fn();
    const liveCompanies = { c1: makeCompany({ ledger: [{ id: 'inv-1' } as unknown as Company['ledger'][number]] }) };
    const backupJson = JSON.stringify({ version: '2.1', checksum: 'fake', companies: {} });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast, setCompanies, confirmAction, companies: liveCompanies })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(confirmAction).toHaveBeenCalledTimes(1);
    });
    expect(confirmAction.mock.calls[0][0]).toMatch(/DELETE the 1 live invoice/);
    expect(setCompanies).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalledWith(expect.stringMatching(/Database restored successfully/), 'success');
    act(() => {
      (confirmAction.mock.calls[0][1] as () => void)();
    });
    await waitFor(() => {
      expect(setCompanies).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Database restored successfully/), 'success');
    });
  });

  it('BAK-4g(i): a company with NO ledger array in the payload preserves the live invoices', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      companies: {
        c1: { id: 'c1', name: 'Acme Renamed', parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const setCompanies = vi.fn();
    const confirmAction = vi.fn((_msg: string, onConfirm: () => void) => onConfirm());
    const liveInvoice = { id: 'inv-1' };
    const liveCompanies = { c1: makeCompany({ ledger: [liveInvoice] as unknown as Company['ledger'] }) };
    const backupJson = JSON.stringify({ version: '2.1', checksum: 'fake', companies: {} });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast, setCompanies, confirmAction, companies: liveCompanies })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCompanies).toHaveBeenCalledTimes(1);
    });
    expect(confirmAction.mock.calls[0][0]).toMatch(/KEEP the existing 1 live invoice/);
    const updater = setCompanies.mock.calls[0][0] as (_prev: Record<string, Company>) => Record<string, Company>;
    const applied = updater(liveCompanies);
    expect(applied.c1.name).toBe('Acme Renamed');
    expect(applied.c1.ledger).toEqual([liveInvoice]);
  });

  it('BAK-5b: an .enc backup opens the passphrase form; a too-short passphrase is rejected before any decrypt', async () => {
    const showToast = vi.fn();
    const file = new File(['AAAAAAAAAAAAAAAA'], 'backup.enc');
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Encrypted backup detected — enter its passphrase below to decrypt and restore.', 'info');
    });
    const passInput = await screen.findByLabelText(/Passphrase for .backup\.enc./i);
    expect(passInput).toBeInTheDocument();
    fireEvent.change(passInput, { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: /Decrypt & Restore/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Passphrase must be at least 8 characters.', 'error');
    });
    expect(decryptStringMock).not.toHaveBeenCalled();
    expect(validateAndSanitizeBackupMock).not.toHaveBeenCalled();
  });

  it('BAK-5b: a wrong passphrase (decryptString → null) toasts a decryption error and leaves data untouched', async () => {
    decryptStringMock.mockResolvedValue(null);
    const showToast = vi.fn();
    const setCompanies = vi.fn();
    const file = new File(['AAAAAAAAAAAAAAAA'], 'backup.enc');
    render(<DataManagementTab {...makeProps({ showToast, setCompanies })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    const passInput = await screen.findByLabelText(/Passphrase for .backup\.enc./i);
    fireEvent.change(passInput, { target: { value: 'wrong passphrase' } });
    fireEvent.click(screen.getByRole('button', { name: /Decrypt & Restore/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Decryption failed — wrong passphrase or corrupted backup file.', 'error');
    });
    expect(setCompanies).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Passphrase for .backup\.enc./i)).toBeInTheDocument();
  });

  it('BAK-5b: a successful decrypt funnels the plaintext through the validated restore pipeline', async () => {
    decryptStringMock.mockResolvedValue(JSON.stringify({ version: '2.1', checksum: 'x', companies: {} }));
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      companies: {
        c2: { id: 'c2', name: 'DecryptedCo', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const setCompanies = vi.fn();
    const file = new File(['AAAAAAAAAAAAAAAA'], 'backup.enc');
    render(<DataManagementTab {...makeProps({ showToast, setCompanies })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    const passInput = await screen.findByLabelText(/Passphrase for .backup\.enc./i);
    fireEvent.change(passInput, { target: { value: 'correct horse battery' } });
    fireEvent.click(screen.getByRole('button', { name: /Decrypt & Restore/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Backup integrity verified.', 'success');
    });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Database restored successfully/), 'success');
    });
    await waitFor(() => {
      expect(screen.queryByLabelText(/Passphrase for .backup\.enc./i)).not.toBeInTheDocument();
    });
  });
});

describe('DataManagementTab — Restore pipeline (Task 5-a fixes)', () => {
  beforeEach(() => {
    validateAndSanitizeBackupMock.mockReset();
    decryptStringMock.mockReset();
    savePreRestoreSnapshotMock.mockReset();
    if (realSnapshotImplHolder.impl) {
      savePreRestoreSnapshotMock.mockImplementation(realSnapshotImplHolder.impl);
    }
  });

  it('MEDIUM-1: reloads the app after a successful restore (kv state refresh)', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      companies: {
        c2: { id: 'c2', name: 'ReloadCo', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const backupJson = JSON.stringify({ version: '2.1', checksum: 'fake', companies: {} });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    const reloadCallsAtStart = reloadMock.mock.calls.length;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Database restored successfully/), 'success');
    });
    await waitFor(() => {
      expect(reloadMock.mock.calls.length).toBeGreaterThan(reloadCallsAtStart);
    }, { timeout: 2500 });
  });

  it('MEDIUM-1: a restore aborted for a missing rollback point does NOT reload', async () => {
    savePreRestoreSnapshotMock.mockResolvedValue(false);
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      companies: {
        c1: { id: 'c1', name: 'Overwrite', ledger: [{ id: 'inv-r' }], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const setCompanies = vi.fn();
    const backupJson = JSON.stringify({ version: '2.1', checksum: 'fake', companies: {} });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast, setCompanies, confirmAction: undefined })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    await new Promise(r => setTimeout(r, 700));
    const reloadCallsAtStart = reloadMock.mock.calls.length;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Restore aborted/i), 'error');
    });
    expect(setCompanies).not.toHaveBeenCalled();
    await new Promise(r => setTimeout(r, 50));
    expect(reloadMock.mock.calls.length).toBe(reloadCallsAtStart);
  });

  it('LOW-1: restore kv skips denylisted keys (snapshot recursion, secrets, session keys)', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      companies: {
        c2: { id: 'c2', name: 'DenyCo', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
      kv: {
        smartbill_expenses: [{ id: 'allowed-expense' }],
        smartbill_prerestore_snapshot: { evil: 'kv-injected snapshot' },
        smartbill_api_keys_v2: { openai: 'leaked-key' },
        smartbill_backup_passphrase: 'leaked-passphrase',
        smartbill_gdrive_token: 'ya29.leaked',
        smartbill_companies: { evil: 'stale companies blob' },
      },
    });
    const showToast = vi.fn();
    const backupJson = JSON.stringify({ version: '2.1', checksum: 'fake', companies: {}, kv: {} });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Restored 1 auxiliary data key/), 'info');
    });
    const { idb } = await import('@/services/idb');
    await expect(idb.get('smartbill_expenses')).resolves.toEqual([{ id: 'allowed-expense' }]);
    await expect(idb.get('smartbill_api_keys_v2')).resolves.toBeNull();
    await expect(idb.get('smartbill_backup_passphrase')).resolves.toBeNull();
    await expect(idb.get('smartbill_gdrive_token')).resolves.toBeNull();
    await expect(idb.get('smartbill_companies')).resolves.not.toEqual({ evil: 'stale companies blob' });
    const snapshot = await idb.get('smartbill_prerestore_snapshot') as { json: string; savedAt: number } | null;
    expect(snapshot).not.toBeNull();
    expect(typeof snapshot!.json).toBe('string');
    await idb.delete('smartbill_expenses');
  });

  it('LOW-2: activeCompanyId referencing a company NOT in the merged result is not applied', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      activeCompanyId: 'ghost-company',
      companies: {
        c2: { id: 'c2', name: 'RealCo', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const setActiveCompanyId = vi.fn();
    const backupJson = JSON.stringify({ version: '2.1', checksum: 'fake', activeCompanyId: 'ghost-company', companies: {} });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast, setActiveCompanyId })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Database restored successfully/), 'success');
    });
    expect(setActiveCompanyId).not.toHaveBeenCalled();
  });

  it('MEDIUM-2: restored FY-archive index entries without archive data are dropped', async () => {
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      companies: {
        c2: { id: 'c2', name: 'FyCo', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
      kv: {
        smartbill_fy_archive_index: [
          { year: '2023-24', archivedAt: 1700000000000, counts: { invoices: 1, expenses: 0 } },
          { year: '2024-25', archivedAt: 1710000000000, counts: { invoices: 2, expenses: 1 } },
        ],
        'smartbill_fy_archive_2024-25_meta': { year: '2024-25', archivedAt: 1710000000000 },
      },
    });
    const showToast = vi.fn();
    const backupJson = JSON.stringify({ version: '2.1', checksum: 'fake', companies: {}, kv: {} });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Dropped 1 financial-year archive index entr/), 'info');
    });
    const { idb } = await import('@/services/idb');
    const index = await idb.get('smartbill_fy_archive_index') as Array<{ year: string }> | null;
    expect(Array.isArray(index)).toBe(true);
    expect(index!.map(e => e.year)).toEqual(['2024-25']);
    await idb.delete('smartbill_fy_archive_index');
    await idb.delete('smartbill_fy_archive_2024-25_meta');
  });

  it('MEDIUM-3: destructive restore with a FAILED snapshot demands a hard confirm, then applies after confirmation', async () => {
    savePreRestoreSnapshotMock.mockResolvedValue(false);
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      companies: {
        c1: { id: 'c1', name: 'Overwritten', ledger: [{ id: 'inv-new' }], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const setCompanies = vi.fn();
    const confirmAction = vi.fn(); 
    const liveCompanies = { c1: makeCompany({ ledger: [{ id: 'inv-live' } as unknown as Company['ledger'][number]] }) };
    const backupJson = JSON.stringify({ version: '2.1', checksum: 'fake', companies: {} });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast, setCompanies, confirmAction, companies: liveCompanies })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(confirmAction).toHaveBeenCalledTimes(1);
    });
    expect(confirmAction.mock.calls[0][0]).toMatch(/No rollback point/i);
    expect(setCompanies).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalledWith(expect.stringMatching(/Database restored successfully/), 'success');
    act(() => {
      (confirmAction.mock.calls[0][1] as () => void)();
    });
    await waitFor(() => {
      expect(setCompanies).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Database restored successfully/), 'success');
    });
  });

  it('MEDIUM-3: a purely ADDITIVE restore proceeds without the hard confirm even when the snapshot fails', async () => {
    savePreRestoreSnapshotMock.mockResolvedValue(false);
    validateAndSanitizeBackupMock.mockResolvedValue({
      version: '2.1',
      checksum: 'fake',
      companies: {
        c9: { id: 'c9', name: 'BrandNew', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
      },
    });
    const showToast = vi.fn();
    const setCompanies = vi.fn();
    const confirmAction = vi.fn();
    const backupJson = JSON.stringify({ version: '2.1', checksum: 'fake', companies: {} });
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    render(<DataManagementTab {...makeProps({ showToast, setCompanies, confirmAction })} />);
    const input = screen.getByLabelText(/Restore database from JSON or encrypted backup file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setCompanies).toHaveBeenCalledTimes(1);
    });
    expect(confirmAction).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Database restored successfully/), 'success');
    });
  });
});

describe('DataManagementTab — FY archive counts pluralization', () => {
  it('renders "1 expense" (singular) when count is 1', () => {
    const archives: SettingsFyArchive[] = [
      { year: '2023-24', archivedAt: 1700000000000, counts: { invoices: 5, expenses: 1 } },
    ];
    render(<DataManagementTab {...makeProps({ fyArchives: archives })} />);
    expect(screen.getByText(/5 invoices, 1 expense/i)).toBeInTheDocument();
  });

  it('renders "2 expenses" (plural) when count is 2', () => {
    const archives: SettingsFyArchive[] = [
      { year: '2023-24', archivedAt: 1700000000000, counts: { invoices: 5, expenses: 2 } },
    ];
    render(<DataManagementTab {...makeProps({ fyArchives: archives })} />);
    expect(screen.getByText(/5 invoices, 2 expenses/i)).toBeInTheDocument();
  });

  it('renders "0 invoices, 0 expenses" when both counts are 0', () => {
    const archives: SettingsFyArchive[] = [
      { year: '2023-24', archivedAt: 1700000000000, counts: { invoices: 0, expenses: 0 } },
    ];
    render(<DataManagementTab {...makeProps({ fyArchives: archives })} />);
    expect(screen.getByText(/0 invoices, 0 expenses/i)).toBeInTheDocument();
  });

  it('renders multiple archive entries', () => {
    const archives: SettingsFyArchive[] = [
      { year: '2022-23', archivedAt: 1700000000000, counts: { invoices: 3, expenses: 1 } },
      { year: '2023-24', archivedAt: 1700000000000, counts: { invoices: 7, expenses: 2 } },
    ];
    render(<DataManagementTab {...makeProps({ fyArchives: archives })} />);
    expect(screen.getByText('2022-23')).toBeInTheDocument();
    expect(screen.getByText('2023-24')).toBeInTheDocument();
    expect(screen.getByText(/3 invoices, 1 expense/i)).toBeInTheDocument();
    expect(screen.getByText(/7 invoices, 2 expenses/i)).toBeInTheDocument();
  });
});

describe('DataManagementTab — Close Financial Year button states', () => {
  it('calls handleCloseFinancialYear with the selected FY when clicked', () => {
    const handleCloseFinancialYear = vi.fn();
    render(<DataManagementTab {...makeProps({ fyCloseYear: '2025-26', handleCloseFinancialYear })} />);
    fireEvent.click(screen.getByRole('button', { name: /Close Financial Year/i }));
    expect(handleCloseFinancialYear).toHaveBeenCalledWith('2025-26');
  });

  it('renders the Close FY button as disabled when fyCloseYear is empty', () => {
    render(<DataManagementTab {...makeProps({ fyCloseYear: '' })} />);
    expect(screen.getByRole('button', { name: /Close Financial Year/i })).toBeDisabled();
  });

  it('renders the info banner about closing NOT deleting data', () => {
    render(<DataManagementTab {...makeProps()} />);
    expect(screen.getByText(/Closing does NOT delete data/i)).toBeInTheDocument();
  });
});
