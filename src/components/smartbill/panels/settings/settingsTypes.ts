import type React from 'react';
import type { ApiKeys, AuditAction, Company, Invoice } from '@/types';

export interface GdriveBackupEntry {
  id: string;
  name: string;
  modifiedTime: string;
  size: string;
}

export interface SettingsGdriveState {
  clientId: string;
  signedIn: boolean;
  autoBackup: boolean;
  syncEnabled: boolean;
  lastBackup: number | null;
  lastSyncAt: number | null;
  syncStatus: 'disabled' | 'idle' | 'syncing' | 'offline' | 'error';
  backups: GdriveBackupEntry[];
  loading: boolean;
  error: string | null;
}

export interface ExportModalState {
  open: boolean;
  ledger: boolean;
  parties: boolean;
  products: boolean;
  companySettings: boolean;
}

export interface CustomResetState {
  open: boolean;
  type: string;
  year: string;
  month: string;
  startDate: string;
  endDate: string;
}

export interface CsvImportState {
  open: boolean;
  kind: string;
  preview: unknown;
  error: unknown;
}

export interface SettingsFyArchive {
  year: string;
  archivedAt?: number;
  closedAt?: string;
  ledger?: Invoice[];
  counts?: {
    invoices: number;
    expenses: number;
  };
}

export interface SettingsPanelProps {
  darkMode: boolean;
  setDarkMode: (_v: boolean | ((_p: boolean) => boolean)) => void;
  apiKeys: ApiKeys;
  setApiKeys: React.Dispatch<React.SetStateAction<ApiKeys>>;
  tempApiKeys: ApiKeys;
  setTempApiKeys: React.Dispatch<React.SetStateAction<ApiKeys>>;
  gdriveState: SettingsGdriveState;
  setGdriveState: React.Dispatch<React.SetStateAction<SettingsGdriveState>>;
  gdriveStateRef: React.MutableRefObject<SettingsGdriveState>;
  isOnline: boolean;
  isAppLoading: boolean;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string) => void;
  companies: Record<string, Company>;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  activeCompanyId: string;
  setActiveCompanyId: React.Dispatch<React.SetStateAction<string>>;
  backupDirHandle: FileSystemDirectoryHandle | null;
  exportModalState: ExportModalState;
  setExportModalState: React.Dispatch<React.SetStateAction<ExportModalState>>;
  customResetState: CustomResetState;
  setCustomResetState: React.Dispatch<React.SetStateAction<CustomResetState>>;
  csvImportState: CsvImportState;
  setCsvImportState: React.Dispatch<React.SetStateAction<CsvImportState>>;
  handleSelectBackupDir: () => void;
  handleFactoryReset: () => void;
  handleExportDatabase: () => void;
  handleCloseFinancialYear: (_year: string) => void;
  handleRestoreFyArchive: (_year: string) => void;
  handleViewFyArchive: (_year: string) => void;
  fyCloseYear: string;
  setFyCloseYear: React.Dispatch<React.SetStateAction<string>>;
  fyArchives: SettingsFyArchive[];
  fyYearOptions: string[];
  animationsEnabled: boolean;
  setAnimationsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  settingsTab: string;
  setSettingsTab: React.Dispatch<React.SetStateAction<string>>;
  askBackupBeforeReset: (_onConfirm: () => void) => void;
  logAction: (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
}
