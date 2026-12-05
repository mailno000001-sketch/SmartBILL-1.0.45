import { describe, it, expect } from 'vitest';
import type {
  GdriveBackupEntry,
  SettingsGdriveState,
  ExportModalState,
  CustomResetState,
  CsvImportState,
  SettingsFyArchive,
  SettingsPanelProps,
} from '@/components/smartbill/panels/settings/settingsTypes';
import type { ApiKeys, Company } from '@/types';
import type React from 'react';

describe('settingsTypes', () => {
  it('GdriveBackupEntry has id/name/modifiedTime/size as strings', () => {
    const entry: GdriveBackupEntry = {
      id: 'file-1',
      name: 'backup-2025-04-15.json',
      modifiedTime: '2025-04-15T10:00:00Z',
      size: '1024',
    };
    expect(entry.id).toBe('file-1');
    expect(entry.name).toContain('backup');
    expect(entry.size).toBe('1024');
  });

  it('SettingsGdriveState has the full UI shape (clientId, signedIn, etc.)', () => {
    const state: SettingsGdriveState = {
      clientId: 'abc.apps.googleusercontent.com',
      signedIn: false,
      autoBackup: false,
      lastBackup: null,
      backups: [],
      loading: false,
      error: null,
    };
    expect(state.clientId).toContain('apps.googleusercontent.com');
    expect(state.signedIn).toBe(false);
    expect(state.backups).toEqual([]);
    expect(state.lastBackup).toBeNull();
  });

  it('SettingsGdriveState.lastBackup can be a number (epoch ms)', () => {
    const state: SettingsGdriveState = {
      clientId: '',
      signedIn: true,
      autoBackup: true,
      lastBackup: 1700000000000,
      backups: [{ id: '1', name: 'b.json', modifiedTime: '2025-01-01', size: '100' }],
      loading: false,
      error: null,
    };
    expect(typeof state.lastBackup).toBe('number');
    expect(state.backups).toHaveLength(1);
  });

  it('SettingsGdriveState.error can be a string', () => {
    const state: SettingsGdriveState = {
      clientId: '',
      signedIn: false,
      autoBackup: false,
      lastBackup: null,
      backups: [],
      loading: true,
      error: 'Network failed',
    };
    expect(state.error).toBe('Network failed');
    expect(state.loading).toBe(true);
  });

  it('ExportModalState has 5 boolean fields (open + 4 sections)', () => {
    const state: ExportModalState = {
      open: true,
      ledger: true,
      parties: true,
      products: true,
      companySettings: true,
    };
    expect(Object.keys(state)).toHaveLength(5);
    expect(state.open).toBe(true);
    expect(state.ledger).toBe(true);
    expect(state.parties).toBe(true);
    expect(state.products).toBe(true);
    expect(state.companySettings).toBe(true);
  });

  it('CustomResetState has open + type + year + month + startDate + endDate', () => {
    const state: CustomResetState = {
      open: true,
      type: 'range',
      year: '2025-26',
      month: '04',
      startDate: '2025-04-01',
      endDate: '2025-04-30',
    };
    expect(state.type).toBe('range');
    expect(state.startDate).toBe('2025-04-01');
    expect(state.endDate).toBe('2025-04-30');
  });

  it('CsvImportState has open + kind + preview + error', () => {
    const state: CsvImportState = {
      open: true,
      kind: 'parties',
      preview: null,
      error: null,
    };
    expect(state.kind).toBe('parties');
    expect(state.preview).toBeNull();
    expect(state.error).toBeNull();
  });

  it('CsvImportState.preview can carry arbitrary data', () => {
    const state: CsvImportState = {
      open: true,
      kind: 'products',
      preview: [{ name: 'Widget' }],
      error: null,
    };
    expect(Array.isArray(state.preview)).toBe(true);
  });

  it('SettingsFyArchive has the year + optional archivedAt/counts/closedAt/ledger fields', () => {
    const archive: SettingsFyArchive = {
      year: '2024-25',
      archivedAt: 1700000000000,
      closedAt: '2025-03-31',
      ledger: [],
      counts: { invoices: 50, expenses: 10 },
    };
    expect(archive.year).toBe('2024-25');
    expect(archive.archivedAt).toBe(1700000000000);
    expect(archive.counts?.invoices).toBe(50);
  });

  it('SettingsFyArchive.year is the only required field', () => {
    const archive: SettingsFyArchive = { year: '2025-26' };
    expect(archive.year).toBe('2025-26');
    expect(archive.archivedAt).toBeUndefined();
    expect(archive.counts).toBeUndefined();
  });

  it('SettingsPanelProps accepts the full prop surface', () => {
    const props: SettingsPanelProps = {
      darkMode: false,
      setDarkMode: (() => undefined) as (_v: boolean | ((_p: boolean) => boolean)) => void,
      apiKeys: { gemini: [], mistral: [] } as ApiKeys,
      setApiKeys: (() => undefined) as React.Dispatch<React.SetStateAction<ApiKeys>>,
      tempApiKeys: { gemini: [], mistral: [] } as ApiKeys,
      setTempApiKeys: (() => undefined) as React.Dispatch<React.SetStateAction<ApiKeys>>,
      gdriveState: {
        clientId: '',
        signedIn: false,
        autoBackup: false,
        lastBackup: null,
        backups: [],
        loading: false,
        error: null,
      },
      setGdriveState: (() => undefined) as React.Dispatch<React.SetStateAction<SettingsGdriveState>>,
      gdriveStateRef: { current: null } as unknown as React.MutableRefObject<SettingsGdriveState>,
      isOnline: true,
      isAppLoading: false,
      showToast: (() => undefined) as (_msg: string, _type?: string) => void,
      confirmAction: (() => undefined) as (_msg: string, _onConfirm: () => void) => void,
      navigateTo: (() => undefined) as (_tab: string) => void,
      companies: { c1: { id: 'c1', name: 'Acme' } as Company },
      setCompanies: (() => undefined) as React.Dispatch<React.SetStateAction<Record<string, Company>>>,
      activeCompanyId: 'c1',
      setActiveCompanyId: (() => undefined) as React.Dispatch<React.SetStateAction<string>>,
      backupDirHandle: null,
      exportModalState: { open: false, ledger: false, parties: false, products: false, companySettings: false },
      setExportModalState: (() => undefined) as React.Dispatch<React.SetStateAction<ExportModalState>>,
      customResetState: { open: false, type: '', year: '', month: '', startDate: '', endDate: '' },
      setCustomResetState: (() => undefined) as React.Dispatch<React.SetStateAction<CustomResetState>>,
      csvImportState: { open: false, kind: '', preview: null, error: null },
      setCsvImportState: (() => undefined) as React.Dispatch<React.SetStateAction<CsvImportState>>,
      handleSelectBackupDir: () => undefined,
      handleFactoryReset: () => undefined,
      handleExportDatabase: () => undefined,
      handleCloseFinancialYear: (() => undefined) as (_year: string) => void,
      handleRestoreFyArchive: (() => undefined) as (_year: string) => void,
      handleViewFyArchive: (() => undefined) as (_year: string) => void,
      fyCloseYear: '',
      setFyCloseYear: (() => undefined) as React.Dispatch<React.SetStateAction<string>>,
      fyArchives: [],
      fyYearOptions: [],
      animationsEnabled: true,
      setAnimationsEnabled: (() => undefined) as React.Dispatch<React.SetStateAction<boolean>>,
      settingsTab: 'preferences',
      setSettingsTab: (() => undefined) as React.Dispatch<React.SetStateAction<string>>,
      askBackupBeforeReset: (() => undefined) as (_onConfirm: () => void) => void,
      logAction: (() => undefined) as (_action: string, _entity: string, _entityId: string, _entityName: string, _details?: string) => void,
    };
    expect(props.darkMode).toBe(false);
    expect(props.gdriveState.backups).toEqual([]);
    expect(props.activeCompanyId).toBe('c1');
  });

});
