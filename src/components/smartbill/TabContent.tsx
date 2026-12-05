'use client';
import React, { Suspense, lazy } from 'react';
import { Skeleton } from '@/components/Common';
import { PanelErrorBoundary } from './PanelErrorBoundary';
import type { DropdownPos } from './dropdowns';
import type { ThemedSelectChangeEvent } from '@/components/Common/ThemedSelect';
import type { Invoice, InvoiceItem, InvoiceTotals, InvoiceTemplate, Party, Product, Company, AuditLogEntry, Expense, ApiKeys, PaymentModalState, ReminderModalState, NewProductData, LedgerFilter, ScanStatus, MultiScanState, GdriveState, DispatchStatus, AuditAction } from '@/types';

const GstReportsPanel = lazy(() => import('./panels/GstReportsPanel'));
const SettingsPanel = lazy(() => import('./panels/SettingsPanel'));
const PnLPanel = lazy(() => import('./panels/PnLPanel'));
const AuditLogPanel = lazy(() => import('./panels/AuditLogPanel'));
const TemplatesPanel = lazy(() => import('./panels/TemplatesPanel'));
const CompaniesPanel = lazy(() => import('./panels/CompaniesPanel'));
const PartiesPanel = lazy(() => import('./panels/PartiesPanel'));
const ExpensesPanel = lazy(() => import('./panels/ExpensesPanel'));
const ProductsPanel = lazy(() => import('./panels/ProductsPanel'));
const PurchasesPanel = lazy(() => import('./panels/PurchasesPanel'));
const ScannerPanel = lazy(() => import('./panels/ScannerPanel'));
const LedgerPanel = lazy(() => import('./panels/LedgerPanel'));
const DiagnosticsPanel = lazy(() => import('./panels/DiagnosticsPanel'));
const DashboardPanel = lazy(() => import('./panels/DashboardPanel'));
const EditorPanel = lazy(() => import('./panels/EditorPanel'));
const PreviewPanel = lazy(() => import('./panels/PreviewPanel'));
const FinancialReportsPanelLazy = lazy(() => import('./panels/FinancialReportsPanel').then(m => ({ default: m.FinancialReportsPanel })));
const PurchaseOrdersPanelLazy = lazy(() => import('./panels/PurchaseOrdersPanel').then(m => ({ default: m.PurchaseOrdersPanel })));
const AccountingPanel = lazy(() => import('./panels/AccountingPanel'));
const ItcReversalPanel = lazy(() => import('./panels/ItcReversalPanel'));
const RcmPanel = lazy(() => import('./panels/RcmPanel'));
const AdvanceReceiptPanel = lazy(() => import('./panels/AdvanceReceiptPanel'));
const GstPaymentPanel = lazy(() => import('./panels/GstPaymentPanel'));
const VouchersPanel = lazy(() => import('./panels/VouchersPanel'));
const EInvoicePanel = lazy(() => import('./panels/EInvoicePanel'));
const EwayBillPanel = lazy(() => import('./panels/EwayBillPanel'));
// wrapper but webpack/Next.js deduplicates the underlying chunk, so no
const Gstr9Panel = lazy(() => import('./panels/Gstr9Panel'));
const Gstr9cPanel = lazy(() => import('./panels/Gstr9cPanel'));
const Gstr3bPanel = lazy(() => import('./panels/Gstr3bPanel'));
const Gstr2bReconPanel = lazy(() => import('./panels/Gstr2bReconPanel'));

export interface TabContentProps {
  activeTab: string;
  isAppLoading: boolean;
  isOnline: boolean;

  activeCompany: Company;
  activeCompanyId: string;
  companies: Record<string, Company>;
  companyTemplates: InvoiceTemplate[];
  currentTemplate: InvoiceTemplate;
  activeTemplateId: string | null;
  editingCompanyId: string | null;
  editingCompanyData: Partial<Company>;
  newCompanyName: string;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  updateCurrentTemplate: (_updates: Partial<InvoiceTemplate>) => void;

  invoice: Invoice;
  invoiceTotals: InvoiceTotals;
  isDirty: boolean;
  isSaving: boolean;
  isExporting: boolean;
  undoScanState: Invoice | null;
  paginatedItems: InvoiceItem[][];
  consolidatedInvoiceData: Partial<Invoice> | null;
  consolidatedTotals: InvoiceTotals | null;
  consolidatedPaginatedItems: InvoiceItem[][];

  filteredParties: Party[];
  filteredProducts: Product[];
  visiblePartyCount: number;
  visibleProductCount: number;
  selectedPartyIds: string[];
  selectedProductIds: string[];
  editingPartyId: string | null;
  editingPartyData: Partial<Party>;
  editingProductId: string | null;
  editingProductData: Partial<Product>;
  newProductData: NewProductData;
  partySearch: string;
  productSearch: string;
  showPartyDropdown: string | null;
  showProductDropdown: { index: number; query: string } | null;
  dropdownPos: DropdownPos | null;

  filteredLedger: Invoice[];
  filteredLedgerTotal: number;
  filteredLedgerBalance: number;
  selectedInvoiceIds: string[];
  selectedStatementParty: string;
  ledgerFilter: LedgerFilter;
  ledgerSort: string;
  showQuotationsOnly: boolean;
  partyStatementData: unknown;
  ledgerStats: {
    partiesInLedger: string[];
    chipCounts: { all: number; paid: number; unpaid: number; partial: number; overdue: number };
  };

  filteredPurchases: Invoice[];
  purchaseStats: { totalPurchases: number; totalItcCgst: number; totalItcSgst: number; totalItcIgst: number; totalItc: number; totalPaid: number; totalOutstanding: number; count: number };

  dashboardChartData: { chartData: Array<{ month: string; total: number }>; maxRev: number };
  dashboardStats: { totalInvoices: number; totalRevenue: number; totalOutstanding: number; paidCount: number };
  runtimeSnapshot: unknown;
  stockSummary: unknown;
  gstSummary: { totalCgst: number; totalSgst: number; totalIgst: number; totalTax: number; totalTaxable: number; totalGrand: number; totalPaid: number; totalOutstanding: number; monthlyArr: Array<{ ym: string; cgst: number; sgst: number; igst: number; taxable: number; grand: number; count: number; totalTax: number }>; invoiceCount: number };

  auditLog: AuditLogEntry[];
  auditActionFilter: string;

  darkMode: boolean;
  animationsEnabled: boolean;
  settingsTab: string;
  apiKeys: ApiKeys;
  tempApiKeys: ApiKeys;
  gdriveState: GdriveState;
  backupDirHandle: FileSystemDirectoryHandle | null;
  exportModalState: {
    open: boolean;
    ledger: boolean;
    parties: boolean;
    products: boolean;
    companySettings: boolean;
  };
  customResetState: {
    open: boolean;
    type: string;
    year: string;
    month: string;
    startDate: string;
    endDate: string;
  };
  csvImportState: {
    open: boolean;
    kind: string;
    preview: unknown;
    error: unknown;
  };
  fyArchives: Array<{ year: string; ledger?: Invoice[]; closedAt?: string; archivedAt?: number; counts?: { invoices: number; expenses: number } }>;
  fyCloseYear: string;
  fyYearOptions: string[];
  askBackupBeforeReset: (_onConfirm: () => void) => void;

  unifiedScanFiles: File[];
  scanStatus?: ScanStatus;
  multiScanState?: MultiScanState;
  scanControlState?: string;
  scannedDrafts: Invoice[];
  selectedScanModel: string;
  showRawAIModal?: string | null;
  isDragging?: boolean;
  previewBlobUrl?: string | null;
  isScanningRef: React.MutableRefObject<boolean>;
  scanControlRef: React.MutableRefObject<{
    paused: boolean;
    aborted: boolean;
    resumeResolve: (() => void) | null;
    abortController: AbortController | null;
    timedOut: boolean;
  }>;
  fileInputRef: React.MutableRefObject<HTMLInputElement | null>;
  rawAIModalRef: React.MutableRefObject<HTMLElement | null>;
  gdriveStateRef: React.MutableRefObject<GdriveState>;

  expenseModal: { id: string | null; date: string; category: string; description: string; amount: number | string; paymentMode: string; notes: string; } | null;
  expenses: Expense[];

  gstFilter: { year: string; quarter: string; month: string };
  gstTab: string;

  quickActionsOpen: boolean;

  previewMode: string;

  setActiveCompanyId: React.Dispatch<React.SetStateAction<string>>;
  setActiveTemplateId: React.Dispatch<React.SetStateAction<string | null>>;
  setAnimationsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setApiKeys: React.Dispatch<React.SetStateAction<ApiKeys>>;
  setAuditActionFilter: React.Dispatch<React.SetStateAction<string>>;
  setAuditLog: React.Dispatch<React.SetStateAction<AuditLogEntry[]>>;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  setCsvImportState: React.Dispatch<
    React.SetStateAction<{ open: boolean; kind: string; preview: unknown; error: unknown }>
  >;
  setCustomResetState: React.Dispatch<
    React.SetStateAction<{
      open: boolean;
      type: string;
      year: string;
      month: string;
      startDate: string;
      endDate: string;
    }>
  >;
  setDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  setDropdownPos: React.Dispatch<React.SetStateAction<DropdownPos | null>>;
  setEditingCompanyData: React.Dispatch<React.SetStateAction<Partial<Company>>>;
  setEditingCompanyId: React.Dispatch<React.SetStateAction<string | null>>;
  setEditingPartyData: React.Dispatch<React.SetStateAction<Partial<Party>>>;
  setEditingPartyId: React.Dispatch<React.SetStateAction<string | null>>;
  setEditingProductData: React.Dispatch<React.SetStateAction<Partial<Product>>>;
  setEditingProductId: React.Dispatch<React.SetStateAction<string | null>>;
  setExpenseModal: React.Dispatch<
    React.SetStateAction<{
      id: string | null;
      date: string;
      category: string;
      description: string;
      amount: number | string;
      paymentMode: string;
      notes: string;
    } | null>
  >;
  setExpenses: React.Dispatch<React.SetStateAction<Expense[]>>;
  setExportModalState: React.Dispatch<
    React.SetStateAction<{
      open: boolean;
      ledger: boolean;
      parties: boolean;
      products: boolean;
      companySettings: boolean;
    }>
  >;
  setFyCloseYear: React.Dispatch<React.SetStateAction<string>>;
  setGdriveState: React.Dispatch<React.SetStateAction<GdriveState>>;
  setGstFilter: React.Dispatch<React.SetStateAction<{ year: string; quarter: string; month: string }>>;
  setGstTab: React.Dispatch<React.SetStateAction<string>>;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  setIsDirty: React.Dispatch<React.SetStateAction<boolean>>;
  setIsDragging?: React.Dispatch<React.SetStateAction<boolean>>;
  setLedgerFilter: React.Dispatch<React.SetStateAction<LedgerFilter>>;
  setLedgerSort: React.Dispatch<React.SetStateAction<string>>;
  setMultiScanState?: React.Dispatch<React.SetStateAction<MultiScanState>>;
  setNewCompanyName: React.Dispatch<React.SetStateAction<string>>;
  setNewProductData: React.Dispatch<React.SetStateAction<NewProductData>>;
  setPartySearch: React.Dispatch<React.SetStateAction<string>>;
  setPaymentModal: React.Dispatch<React.SetStateAction<PaymentModalState | null>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
  setProductSearch: React.Dispatch<React.SetStateAction<string>>;
  setQuickActionsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setRecurringModal: React.Dispatch<
    React.SetStateAction<{
      open: boolean;
      invoice: Invoice | null;
      frequency: string;
      count: number;
      startDate: string;
    }>
  >;
  setReminderModal: React.Dispatch<React.SetStateAction<ReminderModalState | null>>;
  setScanControlState?: React.Dispatch<React.SetStateAction<string>>;
  setScanStatus?: React.Dispatch<React.SetStateAction<ScanStatus>>;
  setScannedDrafts: React.Dispatch<React.SetStateAction<Invoice[]>>;
  setSelectedInvoiceIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedPartyIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedProductIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedScanModel: React.Dispatch<React.SetStateAction<string>>;
  setSelectedStatementParty: React.Dispatch<React.SetStateAction<string>>;
  setSettingsTab: React.Dispatch<React.SetStateAction<string>>;
  setShowPartyDropdown: React.Dispatch<React.SetStateAction<string | null>>;
  setShowProductDropdown: React.Dispatch<React.SetStateAction<{ index: number; query: string } | null>>;
  setShowQuotationsOnly: React.Dispatch<React.SetStateAction<boolean>>;
  setShowRawAIModal?: React.Dispatch<React.SetStateAction<string | null>>;
  setTempApiKeys: React.Dispatch<React.SetStateAction<ApiKeys>>;
  setUndoScanState: React.Dispatch<React.SetStateAction<Invoice | null>>;
  setUnifiedScanFiles: React.Dispatch<React.SetStateAction<File[]>>;
  setVisiblePartyCount: React.Dispatch<React.SetStateAction<number>>;
  setVisibleProductCount: React.Dispatch<React.SetStateAction<number>>;

  addItem: () => void;
  duplicateItem: (_index: number) => void;
  removeItem: (_index: number) => void;
  moveItem: (_index: number, _direction: 'up' | 'down') => void;
  moveTemplateItem: (_index: number, _direction: 'up' | 'down') => void;
  handleInputChange: (_e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> | ThemedSelectChangeEvent) => void;
  handleItemChange: (_index: number, _field: string, _value: string | number) => void;
  handlePartyBlur: (_e: React.FocusEvent<HTMLInputElement>) => void;
  handleAttachmentUpload: (_e: React.ChangeEvent<HTMLInputElement>) => void;
  handleRemoveAttachment: (_attId: string) => void;
  handleLogoUpload: (_e: React.ChangeEvent<HTMLInputElement>) => void;
  handleTemplateColChange: (_col: string, _checked: boolean) => void;

  handleAddCompany: () => void;
  handleSaveCompanyEdit: (_cId: string) => void;
  handleDeleteCompany: (_id: string, _name: string) => void;
  handleCompanySwitch: (_id: string) => void;
  handleUpdateDispatchStatus: (_id: string, _status: DispatchStatus) => void;
  handleToggleItcVerified: (_invId: string, _current: boolean) => void;
  saveToLedger: (_saveAsNew?: boolean, _forceSave?: boolean) => void;
  openReminderModal: (_inv: Invoice) => void;

  openNewExpense: () => void;
  openEditExpense: (_exp: Expense) => void;
  handleSaveExpense: () => void;
  handleDeleteExpense: (_exp: Expense) => void;

  processMultiScanFiles: (_files: File[]) => void;
  processSingleScanFile: (_file: File) => void;
  handleUnifiedDrop: (_e: React.DragEvent) => void;
  handleUnifiedSelect: (_e: React.ChangeEvent<HTMLInputElement>) => void;
  startUnifiedScan: () => void;
  handlePauseScan: () => void;
  handleResumeScan: () => void;
  handleStopScan: () => void;
  extractInvoiceWithModel: (_file: File, _modelId: string, _base64DataAI: string, _aiMime: string, _signal: AbortSignal) => Promise<string>;

  handleSelectBackupDir: () => void;
  handleFactoryReset: () => void;
  handleExportDatabase: () => void;
  handleCloseFinancialYear: (_year: string) => void;
  handleRestoreFyArchive: (_year: string) => void;
  handleViewFyArchive: (_year: string) => void;
  handleClearAuditLog: () => void;

  logAction: (
    _action: AuditAction,
    _entity: string,
    _entityId: string,
    _entityName: string,
    _details?: string,
    _opts?: { before?: Record<string, unknown>; after?: Record<string, unknown> }
  ) => void | Promise<void>;

  handlePrint: () => void | Promise<void>;
  exportToExcel: () => void;
  handleExportLedgerToCSV: () => void;
  exportBulkToExcel: (_invoices: Invoice[]) => Promise<void>;
  copyToClipboard: (_text: string) => void;

  renderPartyDropdown: (_type: string) => React.ReactNode;
  renderProductDropdown: (_index: number) => React.ReactNode;
  renderSingleInvoicePageMarkup: (
    _activeInvoice: Invoice,
    _totalsData: InvoiceTotals,
    _pageItemsArray: InvoiceItem[],
    _pageIndex: number,
    _totalPagesCount: number,
    _ctx: { companies: Record<string, Company>; activeCompany: Company; previewMode: string }
  ) => React.ReactNode;

  showToast: (
    _msg: string,
    _type?: string,
    _opts?: { retryAction?: () => void; retryLabel?: string; undoAction?: () => void; undoLabel?: string; persistent?: boolean }
  ) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string, _opts?: { settingsTab?: string; force?: boolean }) => void;
}

type PanelFallback = 'card' | 'cardShort' | 'skeleton56' | 'skeleton64';

const PANEL_FALLBACKS: Record<PanelFallback, React.ReactNode> = {
  card: (
    <div className="space-y-4" role="status" aria-label="Loading panel" aria-busy="true">
      <div className="card p-6 animate-pulse">
        <div className="h-8 bg-accent rounded w-1/3 mb-4" />
        <div className="h-4 bg-accent rounded w-1/2" />
      </div>
    </div>
  ),
  cardShort: (
    <div className="space-y-4" role="status" aria-label="Loading panel" aria-busy="true">
      <div className="card p-6 animate-pulse">
        <div className="h-8 bg-accent rounded w-1/3 mb-4" />
      </div>
    </div>
  ),
  skeleton56: (
    <div role="status" aria-label="Loading panel" aria-busy="true">
      <Skeleton rows={5} cols={6} />
    </div>
  ),
  skeleton64: (
    <div role="status" aria-label="Loading panel" aria-busy="true">
      <Skeleton rows={6} cols={4} />
    </div>
  ),
};

interface PanelEntry {
  tabs: string[];
  name: string;
  Component: React.LazyExoticComponent<React.ComponentType<Record<string, unknown>>>;
  fallback: PanelFallback;
  getProps: (_p: TabContentProps, _activeTab: string) => Record<string, unknown>;
}

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- type-only widening; see the comment above
function definePanel<C extends React.LazyExoticComponent<React.ComponentType<any>>>(
  panel: {
    tabs: string[];
    name: string;
    Component: C;
    fallback: PanelFallback;
    getProps: (_p: TabContentProps, _activeTab: string) => React.ComponentProps<C>;
  },
): PanelEntry {
  return {
    tabs: panel.tabs,
    name: panel.name,
    Component: panel.Component as unknown as PanelEntry['Component'],
    fallback: panel.fallback,
    getProps: panel.getProps as PanelEntry['getProps'],
  };
}

const PANEL_REGISTRY: readonly PanelEntry[] = [
  definePanel({
    tabs: ['dashboard'], name: 'Dashboard', Component: DashboardPanel, fallback: 'card',
    getProps: (p) => ({
      activeCompany: p.activeCompany, runtimeSnapshot: p.runtimeSnapshot,
      dashboardChartData: p.dashboardChartData, ledgerStats: p.ledgerStats,
      gstSummary: p.gstSummary, stockSummary: p.stockSummary,
      showToast: p.showToast, confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      setInvoice: p.setInvoice, setPreviewMode: p.setPreviewMode,
      isDirty: p.isDirty, setIsDirty: p.setIsDirty,
      setSelectedStatementParty: p.setSelectedStatementParty,
      setSelectedInvoiceIds: p.setSelectedInvoiceIds, isAppLoading: p.isAppLoading,
      quickActionsOpen: p.quickActionsOpen, setQuickActionsOpen: p.setQuickActionsOpen,
      dashboardStats: p.dashboardStats, purchaseStats: p.purchaseStats, auditLog: p.auditLog,
    }),
  }),
  definePanel({
    tabs: ['settings'], name: 'Settings', Component: SettingsPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      darkMode: p.darkMode, setDarkMode: p.setDarkMode,
      apiKeys: p.apiKeys, setApiKeys: p.setApiKeys,
      tempApiKeys: p.tempApiKeys, setTempApiKeys: p.setTempApiKeys,
      gdriveState: p.gdriveState, setGdriveState: p.setGdriveState,
      gdriveStateRef: p.gdriveStateRef, isOnline: p.isOnline, isAppLoading: p.isAppLoading,
      showToast: p.showToast, confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      companies: p.companies, setCompanies: p.setCompanies,
      activeCompanyId: p.activeCompanyId, setActiveCompanyId: p.setActiveCompanyId,
      backupDirHandle: p.backupDirHandle,
      exportModalState: p.exportModalState, setExportModalState: p.setExportModalState,
      customResetState: p.customResetState, setCustomResetState: p.setCustomResetState,
      csvImportState: p.csvImportState, setCsvImportState: p.setCsvImportState,
      handleSelectBackupDir: p.handleSelectBackupDir, handleFactoryReset: p.handleFactoryReset,
      handleExportDatabase: p.handleExportDatabase,
      handleCloseFinancialYear: p.handleCloseFinancialYear,
      handleRestoreFyArchive: p.handleRestoreFyArchive, handleViewFyArchive: p.handleViewFyArchive,
      fyCloseYear: p.fyCloseYear, setFyCloseYear: p.setFyCloseYear,
      fyArchives: p.fyArchives, fyYearOptions: p.fyYearOptions,
      animationsEnabled: p.animationsEnabled, setAnimationsEnabled: p.setAnimationsEnabled,
      settingsTab: p.settingsTab, setSettingsTab: p.setSettingsTab,
      askBackupBeforeReset: p.askBackupBeforeReset, logAction: p.logAction,
    }),
  }),
  definePanel({
    tabs: ['companies'], name: 'Companies', Component: CompaniesPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      companies: p.companies, setCompanies: p.setCompanies,
      activeCompanyId: p.activeCompanyId, setActiveCompanyId: p.setActiveCompanyId,
      editingCompanyId: p.editingCompanyId, setEditingCompanyId: p.setEditingCompanyId,
      editingCompanyData: p.editingCompanyData, setEditingCompanyData: p.setEditingCompanyData,
      newCompanyName: p.newCompanyName, setNewCompanyName: p.setNewCompanyName,
      handleSaveCompanyEdit: p.handleSaveCompanyEdit, handleAddCompany: p.handleAddCompany,
      handleDeleteCompany: p.handleDeleteCompany, handleLogoUpload: p.handleLogoUpload,
      showToast: p.showToast, confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      logAction: p.logAction, activeCompany: p.activeCompany,
      handleCompanySwitch: p.handleCompanySwitch,
    }),
  }),
  definePanel({
    tabs: ['scan', 'scanned_drafts'], name: 'Scanner', Component: ScannerPanel, fallback: 'skeleton56',
    getProps: (p, activeTab) => ({
      unifiedScanFiles: p.unifiedScanFiles, setUnifiedScanFiles: p.setUnifiedScanFiles,
      scanStatus: p.scanStatus, setScanStatus: p.setScanStatus,
      multiScanState: p.multiScanState, setMultiScanState: p.setMultiScanState,
      scanControlState: p.scanControlState, setScanControlState: p.setScanControlState,
      scannedDrafts: p.scannedDrafts, setScannedDrafts: p.setScannedDrafts,
      apiKeys: p.apiKeys, isOnline: p.isOnline,
      showToast: p.showToast, confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      activeCompany: p.activeCompany, updateActiveCompanyFn: p.updateActiveCompanyFn,
      isAppLoading: p.isAppLoading, processMultiScanFiles: p.processMultiScanFiles,
      processSingleScanFile: p.processSingleScanFile, handleUnifiedDrop: p.handleUnifiedDrop,
      handleUnifiedSelect: p.handleUnifiedSelect, startUnifiedScan: p.startUnifiedScan,
      handlePauseScan: p.handlePauseScan, handleResumeScan: p.handleResumeScan,
      handleStopScan: p.handleStopScan, extractInvoiceWithModel: p.extractInvoiceWithModel,
      scanControlRef: p.scanControlRef, isScanningRef: p.isScanningRef,
      showRawAIModal: p.showRawAIModal, setShowRawAIModal: p.setShowRawAIModal,
      undoScanState: p.undoScanState, setUndoScanState: p.setUndoScanState,
      setInvoice: p.setInvoice, setPreviewMode: p.setPreviewMode, setIsDirty: p.setIsDirty,
      activeTab,
      selectedScanModel: p.selectedScanModel, setSelectedScanModel: p.setSelectedScanModel,
      isDragging: p.isDragging, setIsDragging: p.setIsDragging,
      fileInputRef: p.fileInputRef, previewBlobUrl: p.previewBlobUrl,
      rawAIModalRef: p.rawAIModalRef, copyToClipboard: p.copyToClipboard,
    }),
  }),
  definePanel({
    tabs: ['edit'], name: 'Editor', Component: EditorPanel, fallback: 'card',
    getProps: (p) => ({
      invoice: p.invoice, setInvoice: p.setInvoice, invoiceTotals: p.invoiceTotals,
      handleInputChange: p.handleInputChange, handleItemChange: p.handleItemChange,
      addItem: p.addItem, duplicateItem: p.duplicateItem, activeCompany: p.activeCompany,
      updateActiveCompanyFn: p.updateActiveCompanyFn,
      showToast: p.showToast, confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      saveToLedger: p.saveToLedger, isSaving: p.isSaving,
      isDirty: p.isDirty, setIsDirty: p.setIsDirty, setPreviewMode: p.setPreviewMode,
      undoScanState: p.undoScanState,
      setUndoScanState: p.setUndoScanState, showPartyDropdown: p.showPartyDropdown,
      setShowPartyDropdown: p.setShowPartyDropdown, showProductDropdown: p.showProductDropdown,
      setShowProductDropdown: p.setShowProductDropdown, dropdownPos: p.dropdownPos,
      setDropdownPos: p.setDropdownPos, renderPartyDropdown: p.renderPartyDropdown,
      renderProductDropdown: p.renderProductDropdown, handleLogoUpload: p.handleLogoUpload,
      handleAttachmentUpload: p.handleAttachmentUpload, companyTemplates: p.companyTemplates,
      currentTemplate: p.currentTemplate, activeTemplateId: p.activeTemplateId,
      moveItem: p.moveItem, removeItem: p.removeItem,
      handlePartyBlur: p.handlePartyBlur, handleRemoveAttachment: p.handleRemoveAttachment,
    }),
  }),
  definePanel({
    tabs: ['template'], name: 'Templates', Component: TemplatesPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      currentTemplate: p.currentTemplate, companyTemplates: p.companyTemplates,
      activeTemplateId: p.activeTemplateId, setActiveTemplateId: p.setActiveTemplateId,
      updateCurrentTemplate: p.updateCurrentTemplate, moveTemplateItem: p.moveTemplateItem,
      handleTemplateColChange: p.handleTemplateColChange, activeCompany: p.activeCompany,
      showToast: p.showToast, confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      isDirty: p.isDirty, setIsDirty: p.setIsDirty,
      setInvoice: p.setInvoice, updateActiveCompanyFn: p.updateActiveCompanyFn,
      companies: p.companies, setCompanies: p.setCompanies,
      activeCompanyId: p.activeCompanyId,
    }),
  }),
  definePanel({
    tabs: ['ledger'], name: 'Sales Register', Component: LedgerPanel, fallback: 'skeleton64',
    getProps: (p) => ({
      filteredLedger: p.filteredLedger, filteredLedgerTotal: p.filteredLedgerTotal,
      filteredLedgerBalance: p.filteredLedgerBalance,
      selectedInvoiceIds: p.selectedInvoiceIds, setSelectedInvoiceIds: p.setSelectedInvoiceIds,
      ledgerFilter: p.ledgerFilter, setLedgerFilter: p.setLedgerFilter,
      ledgerSort: p.ledgerSort, setLedgerSort: p.setLedgerSort,
      selectedStatementParty: p.selectedStatementParty,
      setSelectedStatementParty: p.setSelectedStatementParty, ledgerStats: p.ledgerStats,
      showQuotationsOnly: p.showQuotationsOnly, setShowQuotationsOnly: p.setShowQuotationsOnly,
      activeCompany: p.activeCompany, showToast: p.showToast,
      confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      handleExportLedgerToCSV: p.handleExportLedgerToCSV, isExporting: p.isExporting,
      exportBulkToExcel: p.exportBulkToExcel,
      setInvoice: p.setInvoice, setPreviewMode: p.setPreviewMode,
      isDirty: p.isDirty, setIsDirty: p.setIsDirty,
      handleUpdateDispatchStatus: p.handleUpdateDispatchStatus,
      setPaymentModal: p.setPaymentModal, setRecurringModal: p.setRecurringModal,
      updateActiveCompanyFn: p.updateActiveCompanyFn, logAction: p.logAction,
      openReminderModal: p.openReminderModal,
      renderSingleInvoicePageMarkup: p.renderSingleInvoicePageMarkup,
      companies: p.companies, previewMode: p.previewMode,
    }),
  }),
  definePanel({
    tabs: ['purchases'], name: 'Purchases', Component: PurchasesPanel, fallback: 'skeleton64',
    getProps: (p) => ({
      filteredPurchases: p.filteredPurchases, purchaseStats: p.purchaseStats,
      ledgerFilter: p.ledgerFilter, setLedgerFilter: p.setLedgerFilter,
      activeCompany: p.activeCompany, showToast: p.showToast,
      confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      isDirty: p.isDirty, setIsDirty: p.setIsDirty,
      setInvoice: p.setInvoice, setPreviewMode: p.setPreviewMode,
      setPaymentModal: p.setPaymentModal, updateActiveCompanyFn: p.updateActiveCompanyFn,
      logAction: p.logAction,
    }),
  }),
  definePanel({
    tabs: ['gst'], name: 'GST Reports', Component: GstReportsPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      gstSummary: p.gstSummary, gstFilter: p.gstFilter, setGstFilter: p.setGstFilter,
      gstTab: p.gstTab, setGstTab: p.setGstTab, purchaseStats: p.purchaseStats,
      handleToggleItcVerified: p.handleToggleItcVerified, activeCompany: p.activeCompany,
      showToast: p.showToast, navigateTo: p.navigateTo,
    }),
  }),
  definePanel({
    tabs: ['gstr9'], name: 'GSTR-9', Component: Gstr9Panel, fallback: 'skeleton56',
    getProps: (p) => ({
      salesLedger: p.filteredLedger, purchaseLedger: p.filteredPurchases,
      activeCompany: p.activeCompany, showToast: p.showToast,
    }),
  }),
  definePanel({
    tabs: ['gstr9c'], name: 'GSTR-9C', Component: Gstr9cPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      salesLedger: p.filteredLedger, purchaseLedger: p.filteredPurchases,
      activeCompany: p.activeCompany, showToast: p.showToast,
    }),
  }),
  definePanel({
    tabs: ['gstr3b'], name: 'GSTR-3B', Component: Gstr3bPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      salesLedger: p.filteredLedger, purchaseLedger: p.filteredPurchases,
      activeCompany: p.activeCompany, showToast: p.showToast,
    }),
  }),
  definePanel({
    tabs: ['gstr2b-recon'], name: 'GSTR-2B Reconciliation', Component: Gstr2bReconPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      purchaseLedger: p.filteredPurchases, companyId: p.activeCompany?.id, showToast: p.showToast,
    }),
  }),
  definePanel({
    tabs: ['pnl'], name: 'P&L', Component: PnLPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      activeCompany: p.activeCompany, gstFilter: p.gstFilter, setGstFilter: p.setGstFilter,
      expenses: p.expenses, showToast: p.showToast, navigateTo: p.navigateTo,
    }),
  }),
  definePanel({
    tabs: ['accounting'], name: 'Accounting', Component: AccountingPanel, fallback: 'skeleton56',
    getProps: (p) => ({ activeCompany: p.activeCompany, showToast: p.showToast }),
  }),
  definePanel({
    tabs: ['expenses'], name: 'Expenses', Component: ExpensesPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      expenses: p.expenses, setExpenses: p.setExpenses,
      expenseModal: p.expenseModal, setExpenseModal: p.setExpenseModal,
      openNewExpense: p.openNewExpense, handleSaveExpense: p.handleSaveExpense,
      handleDeleteExpense: p.handleDeleteExpense, openEditExpense: p.openEditExpense,
    }),
  }),
  definePanel({
    tabs: ['audit'], name: 'Audit Log', Component: AuditLogPanel, fallback: 'skeleton64',
    getProps: (p) => ({
      auditLog: p.auditLog, setAuditLog: p.setAuditLog,
      auditActionFilter: p.auditActionFilter, setAuditActionFilter: p.setAuditActionFilter,
      showToast: p.showToast, confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      handleClearAuditLog: p.handleClearAuditLog,
    }),
  }),
  definePanel({
    tabs: ['diagnostics'], name: 'Diagnostics & Repair', Component: DiagnosticsPanel, fallback: 'skeleton64',
    getProps: (p) => ({ showToast: p.showToast }),
  }),
  definePanel({
    tabs: ['parties'], name: 'Parties', Component: PartiesPanel, fallback: 'skeleton64',
    getProps: (p) => ({
      filteredParties: p.filteredParties, visiblePartyCount: p.visiblePartyCount,
      setVisiblePartyCount: p.setVisiblePartyCount, selectedPartyIds: p.selectedPartyIds,
      setSelectedPartyIds: p.setSelectedPartyIds, editingPartyId: p.editingPartyId,
      setEditingPartyId: p.setEditingPartyId, editingPartyData: p.editingPartyData,
      setEditingPartyData: p.setEditingPartyData, partySearch: p.partySearch,
      setPartySearch: p.setPartySearch, activeCompany: p.activeCompany,
      updateActiveCompanyFn: p.updateActiveCompanyFn, showToast: p.showToast,
      confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      selectedStatementParty: p.selectedStatementParty,
      setSelectedStatementParty: p.setSelectedStatementParty,
      setInvoice: p.setInvoice, setPreviewMode: p.setPreviewMode,
      isDirty: p.isDirty, setIsDirty: p.setIsDirty,
    }),
  }),
  definePanel({
    tabs: ['products'], name: 'Products', Component: ProductsPanel, fallback: 'skeleton64',
    getProps: (p) => ({
      filteredProducts: p.filteredProducts, visibleProductCount: p.visibleProductCount,
      setVisibleProductCount: p.setVisibleProductCount, selectedProductIds: p.selectedProductIds,
      setSelectedProductIds: p.setSelectedProductIds, editingProductId: p.editingProductId,
      setEditingProductId: p.setEditingProductId, editingProductData: p.editingProductData,
      setEditingProductData: p.setEditingProductData, productSearch: p.productSearch,
      setProductSearch: p.setProductSearch, activeCompany: p.activeCompany,
      updateActiveCompanyFn: p.updateActiveCompanyFn, showToast: p.showToast,
      confirmAction: p.confirmAction, navigateTo: p.navigateTo,
      setInvoice: p.setInvoice,
      setPreviewMode: p.setPreviewMode, newProductData: p.newProductData,
      setNewProductData: p.setNewProductData, logAction: p.logAction,
      stockSummary: p.stockSummary,
    }),
  }),
  definePanel({
    tabs: ['financial_reports'], name: 'Financial Reports', Component: FinancialReportsPanelLazy, fallback: 'skeleton56',
    getProps: (p) => ({ activeCompany: p.activeCompany, showToast: p.showToast }),
  }),
  definePanel({
    tabs: ['purchase_orders', 'user_management'], name: 'Purchase Orders', Component: PurchaseOrdersPanelLazy, fallback: 'skeleton64',
    getProps: (p) => ({
      activeCompany: p.activeCompany, updateActiveCompanyFn: p.updateActiveCompanyFn,
      showToast: p.showToast, confirmAction: p.confirmAction,
    }),
  }),
  definePanel({
    tabs: ['preview'], name: 'Preview', Component: PreviewPanel, fallback: 'cardShort',
    getProps: (p) => ({
      previewMode: p.previewMode, invoice: p.invoice, invoiceTotals: p.invoiceTotals,
      paginatedItems: p.paginatedItems, consolidatedInvoiceData: p.consolidatedInvoiceData,
      consolidatedTotals: p.consolidatedTotals,
      consolidatedPaginatedItems: p.consolidatedPaginatedItems,
      partyStatementData: p.partyStatementData, activeCompany: p.activeCompany,
      companies: p.companies, handlePrint: p.handlePrint, exportToExcel: p.exportToExcel,
      isExporting: p.isExporting, saveToLedger: p.saveToLedger, isSaving: p.isSaving,
      navigateTo: p.navigateTo, setInvoice: p.setInvoice, showToast: p.showToast,
      confirmAction: p.confirmAction, isDirty: p.isDirty, setIsDirty: p.setIsDirty,
    }),
  }),
  definePanel({
    tabs: ['itc_reversal'], name: 'ITC Reversal', Component: ItcReversalPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      purchaseLedger: p.filteredPurchases, activeCompany: p.activeCompany,
      showToast: p.showToast,
      logAction: p.logAction,
    }),
  }),
  definePanel({
    tabs: ['rcm'], name: 'RCM Liability', Component: RcmPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      purchaseLedger: p.filteredPurchases, activeCompany: p.activeCompany,
      showToast: p.showToast,
      logAction: p.logAction,
    }),
  }),
  definePanel({
    tabs: ['advance'], name: 'Advance Receipts', Component: AdvanceReceiptPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      salesLedger: p.filteredLedger, activeCompany: p.activeCompany,
      showToast: p.showToast,
      updateActiveCompanyFn: p.updateActiveCompanyFn,
      logAction: p.logAction,
    }),
  }),
  definePanel({
    tabs: ['gst_payment'], name: 'GST Payments', Component: GstPaymentPanel, fallback: 'skeleton56',
    getProps: (p) => ({
      salesLedger: p.filteredLedger, purchaseLedger: p.filteredPurchases,
      activeCompany: p.activeCompany, showToast: p.showToast,
      logAction: p.logAction,
    }),
  }),
  definePanel({
    tabs: ['einvoice'], name: 'E-Invoice', Component: EInvoicePanel, fallback: 'skeleton56',
    getProps: (p) => ({ activeCompany: p.activeCompany, showToast: p.showToast, logAction: p.logAction }),
  }),
  definePanel({
    tabs: ['ewaybill'], name: 'E-Way Bill', Component: EwayBillPanel, fallback: 'skeleton56',
    getProps: (p) => ({ activeCompany: p.activeCompany, showToast: p.showToast, logAction: p.logAction }),
  }),
  definePanel({
    tabs: ['vouchers'], name: 'Vouchers', Component: VouchersPanel, fallback: 'skeleton64',
    getProps: (p) => ({ activeCompany: p.activeCompany, showToast: p.showToast, logAction: p.logAction }),
  }),
];

function TabContent(props: TabContentProps) {
  const { activeTab } = props;
  const entry = PANEL_REGISTRY.find((e) => e.tabs.includes(activeTab));
  if (!entry) return null;
  return (
    <>

      <PanelErrorBoundary panelName={entry.name} resetKey={activeTab}>
        <Suspense fallback={PANEL_FALLBACKS[entry.fallback]}>
          <entry.Component {...entry.getProps(props, activeTab)} />
        </Suspense>
      </PanelErrorBoundary>
    </>
  );
}

export default TabContent;
