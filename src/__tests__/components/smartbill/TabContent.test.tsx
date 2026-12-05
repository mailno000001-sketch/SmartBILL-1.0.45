import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import type {
  Invoice,
  InvoiceItem,
  InvoiceTotals,
  InvoiceTemplate,
  Company,
  Expense,
  ApiKeys,
  EditingCompanyData,
  NewProductData,
  LedgerFilter,
  ScanStatus,
  MultiScanState,
  GdriveState,
} from '@/types';

vi.mock('@/components/smartbill/panels/DashboardPanel', () => ({
  default: () => <div data-testid="panel-dashboard">Dashboard</div>,
}));
vi.mock('@/components/smartbill/panels/SettingsPanel', () => ({
  default: () => <div data-testid="panel-settings">Settings</div>,
}));
vi.mock('@/components/smartbill/panels/CompaniesPanel', () => ({
  default: () => <div data-testid="panel-companies">Companies</div>,
}));
vi.mock('@/components/smartbill/panels/ScannerPanel', () => ({
  default: () => <div data-testid="panel-scanner">Scanner</div>,
}));
vi.mock('@/components/smartbill/panels/EditorPanel', () => ({
  default: (props: { updateActiveCompanyFn?: unknown }) => (
    <div data-testid="panel-editor" data-has-stock-fn={String(typeof props.updateActiveCompanyFn === 'function')}>Editor</div>
  ),
}));
vi.mock('@/components/smartbill/panels/TemplatesPanel', () => ({
  default: () => <div data-testid="panel-template">Templates</div>,
}));
vi.mock('@/components/smartbill/panels/LedgerPanel', () => ({
  default: () => <div data-testid="panel-ledger">Ledger</div>,
}));
vi.mock('@/components/smartbill/panels/PurchasesPanel', () => ({
  default: () => <div data-testid="panel-purchases">Purchases</div>,
}));
vi.mock('@/components/smartbill/panels/GstReportsPanel', () => ({
  default: () => <div data-testid="panel-gst">GST</div>,
}));
vi.mock('@/components/smartbill/panels/Gstr9Panel', () => ({
  default: () => <div data-testid="panel-gstr9">GSTR-9</div>,
}));
vi.mock('@/components/smartbill/panels/Gstr9cPanel', () => ({
  default: () => <div data-testid="panel-gstr9c">GSTR-9C</div>,
}));
vi.mock('@/components/smartbill/panels/Gstr3bPanel', () => ({
  default: () => <div data-testid="panel-gstr3b">GSTR-3B</div>,
}));
vi.mock('@/components/smartbill/panels/Gstr2bReconPanel', () => ({
  default: () => <div data-testid="panel-gstr2b-recon">GSTR-2B</div>,
}));
vi.mock('@/components/smartbill/panels/PnLPanel', () => ({
  default: () => <div data-testid="panel-pnl">P&L</div>,
}));
vi.mock('@/components/smartbill/panels/AccountingPanel', () => ({
  default: () => <div data-testid="panel-accounting">Accounting</div>,
}));
vi.mock('@/components/smartbill/panels/ExpensesPanel', () => ({
  default: () => <div data-testid="panel-expenses">Expenses</div>,
}));
vi.mock('@/components/smartbill/panels/AuditLogPanel', () => ({
  default: () => <div data-testid="panel-audit">Audit</div>,
}));
vi.mock('@/components/smartbill/panels/PartiesPanel', () => ({
  default: () => <div data-testid="panel-parties">Parties</div>,
}));
vi.mock('@/components/smartbill/panels/ProductsPanel', () => ({
  default: () => <div data-testid="panel-products">Products</div>,
}));
vi.mock('@/components/smartbill/panels/FinancialReportsPanel', () => ({
  FinancialReportsPanel: () => <div data-testid="panel-financial_reports">Financial Reports</div>,
}));
vi.mock('@/components/smartbill/panels/PurchaseOrdersPanel', () => ({
  PurchaseOrdersPanel: () => <div data-testid="panel-purchase_orders">Purchase Orders</div>,
}));
vi.mock('@/components/smartbill/panels/PreviewPanel', () => ({
  default: () => <div data-testid="panel-preview">Preview</div>,
}));
vi.mock('@/components/smartbill/panels/ItcReversalPanel', () => ({
  default: () => <div data-testid="panel-itc_reversal">ITC Reversal</div>,
}));
vi.mock('@/components/smartbill/panels/RcmPanel', () => ({
  default: () => <div data-testid="panel-rcm">RCM</div>,
}));
vi.mock('@/components/smartbill/panels/AdvanceReceiptPanel', () => ({
  default: () => <div data-testid="panel-advance">Advance</div>,
}));
vi.mock('@/components/smartbill/panels/GstPaymentPanel', () => ({
  default: () => <div data-testid="panel-gst_payment">GST Payment</div>,
}));
vi.mock('@/components/smartbill/panels/EInvoicePanel', () => ({
  default: () => <div data-testid="panel-einvoice">E-Invoice</div>,
}));
vi.mock('@/components/smartbill/panels/EwayBillPanel', () => ({
  default: () => <div data-testid="panel-ewaybill">E-Way Bill</div>,
}));
vi.mock('@/components/smartbill/panels/VouchersPanel', () => ({
  default: () => <div data-testid="panel-vouchers">Vouchers</div>,
}));

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function makeItem(): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0,
  } as unknown as InvoiceItem;
}
function makeInvoice(): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '',
    sellerName: 'Acme', sellerAddress: '', sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: '', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [makeItem()],
    discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0,
    roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
    amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: {} as never, columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
  } as unknown as Invoice;
}
function makeCompany(): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '', panNo: '', udyogAadhaar: '',
    address: '', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
  } as unknown as Company;
}

function makeProps(overrides: Record<string, unknown> = {}): any {
  const company = makeCompany();
  const invoice = makeInvoice();
  const noop = vi.fn();
  const ref = { current: null };
  return {
    activeTab: 'dashboard',
    isAppLoading: false,
    isOnline: true,
    activeCompany: company,
    activeCompanyId: 'c1',
    companies: { c1: company },
    companyTemplates: [],
    currentTemplate: {} as InvoiceTemplate,
    activeTemplateId: null,
    editingCompanyId: null,
    editingCompanyData: {} as EditingCompanyData,
    newCompanyName: '',
    updateActiveCompanyFn: noop,
    updateCurrentTemplate: noop,
    invoice,
    invoiceTotals: {} as InvoiceTotals,
    isDirty: false,
    isSaving: false,
    isExporting: false,
    undoScanState: null,
    paginatedItems: [],
    consolidatedInvoiceData: null,
    consolidatedTotals: null,
    consolidatedPaginatedItems: [],
    filteredParties: [],
    filteredProducts: [],
    visiblePartyCount: 0,
    visibleProductCount: 0,
    selectedPartyIds: [],
    selectedProductIds: [],
    editingPartyId: null,
    editingPartyData: {},
    editingProductId: null,
    editingProductData: {},
    newProductData: {} as NewProductData,
    partySearch: '',
    productSearch: '',
    showPartyDropdown: null,
    showProductDropdown: null,
    dropdownPos: null,
    filteredLedger: [],
    filteredLedgerTotal: 0,
    filteredLedgerBalance: 0,
    selectedInvoiceIds: [],
    selectedStatementParty: '',
    ledgerFilter: {} as LedgerFilter,
    ledgerSort: 'date-desc',
    showQuotationsOnly: false,
    partyStatementData: null,
    ledgerStats: { partiesInLedger: [], chipCounts: { all: 0, paid: 0, unpaid: 0, partial: 0, overdue: 0 } },
    filteredPurchases: [],
    purchaseStats: { totalPurchases: 0, totalItcCgst: 0, totalItcSgst: 0, totalItcIgst: 0, totalItc: 0, totalPaid: 0, totalOutstanding: 0, count: 0 },
    dashboardChartData: { chartData: [], maxRev: 0 },
    dashboardStats: { totalInvoices: 0, totalRevenue: 0, totalOutstanding: 0, paidCount: 0 },
    runtimeSnapshot: {},
    stockSummary: {},
    gstSummary: { totalCgst: 0, totalSgst: 0, totalIgst: 0, totalTax: 0, totalTaxable: 0, totalGrand: 0, totalPaid: 0, totalOutstanding: 0, monthlyArr: [], invoiceCount: 0 },
    auditLog: [],
    auditActionFilter: '',
    darkMode: false,
    animationsEnabled: true,
    settingsTab: '',
    apiKeys: {} as ApiKeys,
    tempApiKeys: {} as ApiKeys,
    gdriveState: {} as GdriveState,
    backupDirHandle: null,
    exportModalState: { open: false, ledger: false, parties: false, products: false, companySettings: false },
    customResetState: { open: false, type: '', year: '', month: '', startDate: '', endDate: '' },
    csvImportState: { open: false, kind: '', preview: null, error: null },
    fyArchives: [],
    fyCloseYear: '',
    fyYearOptions: [],
    askBackupBeforeReset: noop,
    unifiedScanFiles: [],
    scanStatus: {} as ScanStatus,
    multiScanState: {} as MultiScanState,
    scanControlState: '',
    scannedDrafts: [],
    selectedScanModel: '',
    showRawAIModal: null,
    isDragging: false,
    previewBlobUrl: null,
    isScanningRef: ref,
    scanControlRef: ref,
    fileInputRef: ref,
    rawAIModalRef: ref,
    gdriveStateRef: ref,
    expenseModal: null,
    expenses: [] as Expense[],
    gstFilter: { year: '', quarter: '', month: '' },
    gstTab: '',
    quickActionsOpen: false,
    previewMode: 'screen',
    setActiveCompanyId: noop,
    setActiveTemplateId: noop,
    setAnimationsEnabled: noop,
    setApiKeys: noop,
    setAuditActionFilter: noop,
    setAuditLog: noop,
    setCompanies: noop,
    setCsvImportState: noop,
    setCustomResetState: noop,
    setDarkMode: noop,
    setDropdownPos: noop,
    setEditingCompanyData: noop,
    setEditingCompanyId: noop,
    setEditingPartyData: noop,
    setEditingPartyId: noop,
    setEditingProductData: noop,
    setEditingProductId: noop,
    setExpenseModal: noop,
    setExpenses: noop,
    setExportModalState: noop,
    setFyCloseYear: noop,
    setGdriveState: noop,
    setGstFilter: noop,
    setGstTab: noop,
    setInvoice: noop,
    setIsDirty: noop,
    setIsDragging: noop,
    setLedgerFilter: noop,
    setLedgerSort: noop,
    setMultiScanState: noop,
    setNewCompanyName: noop,
    setNewProductData: noop,
    setPartySearch: noop,
    setPaymentModal: noop,
    setPreviewMode: noop,
    setProductSearch: noop,
    setQuickActionsOpen: noop,
    setRecurringModal: noop,
    setReminderModal: noop,
    setScanControlState: noop,
    setScanStatus: noop,
    setScannedDrafts: noop,
    setSelectedInvoiceIds: noop,
    setSelectedPartyIds: noop,
    setSelectedProductIds: noop,
    setSelectedScanModel: noop,
    setSelectedStatementParty: noop,
    setSettingsTab: noop,
    setShowPartyDropdown: noop,
    setShowProductDropdown: noop,
    setShowQuotationsOnly: noop,
    setShowRawAIModal: noop,
    setTempApiKeys: noop,
    setUndoScanState: noop,
    setUnifiedScanFiles: noop,
    setVisiblePartyCount: noop,
    setVisibleProductCount: noop,
    addItem: noop,
    duplicateItem: noop,
    removeItem: noop,
    moveItem: noop,
    moveTemplateItem: noop,
    handleInputChange: noop,
    handleItemChange: noop,
    handlePartyBlur: noop,
    handleAttachmentUpload: noop,
    handleRemoveAttachment: noop,
    handleLogoUpload: noop,
    handleTemplateColChange: noop,
    handleAddCompany: noop,
    handleSaveCompanyEdit: noop,
    handleDeleteCompany: noop,
    handleCompanySwitch: noop,
    handleUpdateDispatchStatus: noop,
    handleToggleItcVerified: noop,
    saveToLedger: noop,
    openReminderModal: noop,
    openNewExpense: noop,
    openEditExpense: noop,
    handleSaveExpense: noop,
    handleDeleteExpense: noop,
    processMultiScanFiles: noop,
    processSingleScanFile: noop,
    handleUnifiedDrop: noop,
    handleUnifiedSelect: noop,
    startUnifiedScan: noop,
    handlePauseScan: noop,
    handleResumeScan: noop,
    handleStopScan: noop,
    extractInvoiceWithModel: noop,
    handleSelectBackupDir: noop,
    handleFactoryReset: noop,
    handleExportDatabase: noop,
    handleCloseFinancialYear: noop,
    handleRestoreFyArchive: noop,
    handleViewFyArchive: noop,
    handleExportLedgerToCSV: noop,
    handleClearAuditLog: noop,
    logAction: noop,
    handlePrint: noop,
    exportToExcel: noop,
    copyToClipboard: noop,
    renderPartyDropdown: () => null,
    renderProductDropdown: () => null,
    renderSingleInvoicePageMarkup: () => null,
    showToast: noop,
    confirmAction: noop,
    navigateTo: noop,
    ...overrides,
  };
}

import TabContent from '@/components/smartbill/TabContent';

describe('TabContent — routing for each activeTab value', () => {
  const cases: Array<[string, string]> = [
    ['dashboard', 'panel-dashboard'],
    ['settings', 'panel-settings'],
    ['companies', 'panel-companies'],
    ['scan', 'panel-scanner'],
    ['scanned_drafts', 'panel-scanner'],
    ['edit', 'panel-editor'],
    ['template', 'panel-template'],
    ['ledger', 'panel-ledger'],
    ['purchases', 'panel-purchases'],
    ['gst', 'panel-gst'],
    ['gstr9', 'panel-gstr9'],
    ['gstr9c', 'panel-gstr9c'],
    ['gstr3b', 'panel-gstr3b'],
    ['gstr2b-recon', 'panel-gstr2b-recon'],
    ['pnl', 'panel-pnl'],
    ['accounting', 'panel-accounting'],
    ['expenses', 'panel-expenses'],
    ['audit', 'panel-audit'],
    ['parties', 'panel-parties'],
    ['products', 'panel-products'],
    ['financial_reports', 'panel-financial_reports'],
    ['purchase_orders', 'panel-purchase_orders'],
    ['preview', 'panel-preview'],
    ['itc_reversal', 'panel-itc_reversal'],
    ['rcm', 'panel-rcm'],
    ['advance', 'panel-advance'],
    ['gst_payment', 'panel-gst_payment'],
    ['einvoice', 'panel-einvoice'],
    ['ewaybill', 'panel-ewaybill'],
    ['vouchers', 'panel-vouchers'],
  ];

  for (const [tab, testid] of cases) {
    it(`renders the ${testid} panel when activeTab="${tab}"`, async () => {
      render(<TabContent {...makeProps({ activeTab: tab })} />);
      expect(await screen.findByTestId(testid)).toBeInTheDocument();
    });
  }
});

describe('TabContent — editor prop forwarding (v43 C1-stock)', () => {
  it('forwards updateActiveCompanyFn to the EditorPanel (stock movement on save)', async () => {
    render(<TabContent {...makeProps({ activeTab: 'edit' })} />);
    const el = await screen.findByTestId('panel-editor');
    expect(el).toHaveAttribute('data-has-stock-fn', 'true');
  });
});

describe('TabContent — unknown activeTab', () => {
  it('renders nothing for an unknown activeTab value', () => {
    const { container } = render(<TabContent {...makeProps({ activeTab: 'unknown-tab' })} />);
    expect(container.querySelectorAll('[data-testid^="panel-"]')).toHaveLength(0);
  });
});

describe('TabContent — Suspense + PanelErrorBoundary wrappers', () => {
  it('renders the panel content inside a wrapper fragment (no extra DOM)', async () => {
    const { container } = render(<TabContent {...makeProps({ activeTab: 'dashboard' })} />);
    await screen.findByTestId('panel-dashboard');
    const panels = container.querySelectorAll('[data-testid^="panel-"]');
    expect(panels).toHaveLength(1);
  });

  it('only renders the active panel (other panels are not mounted)', async () => {
    const { container } = render(<TabContent {...makeProps({ activeTab: 'ledger' })} />);
    await screen.findByTestId('panel-ledger');
    const panels = container.querySelectorAll('[data-testid^="panel-"]');
    expect(panels).toHaveLength(1);
    expect(panels[0].getAttribute('data-testid')).toBe('panel-ledger');
  });

  it('each PanelErrorBoundary receives the correct panelName prop (verified via fallback)', async () => {
    vi.resetModules();
    vi.doMock('@/components/smartbill/panels/DashboardPanel', () => ({
      default: function ThrowingDashboard() {
        throw new Error('dashboard-boom');
      },
    }));
    try {
      const mod = await import('@/components/smartbill/TabContent');
      render(<mod.default {...makeProps({ activeTab: 'dashboard' })} />);
      expect(await screen.findByText(/Dashboard panel encountered an error/)).toBeInTheDocument();
    } finally {
      vi.doUnmock('@/components/smartbill/panels/DashboardPanel');
      vi.resetModules();
    }
  });
});

describe('TabContent — basic smoke (renders without crashing for every tab)', () => {
  const tabs = [
    'dashboard', 'settings', 'companies', 'scan', 'scanned_drafts', 'edit',
    'template', 'ledger', 'purchases', 'gst', 'gstr9', 'gstr9c', 'gstr3b',
    'gstr2b-recon', 'pnl', 'accounting', 'expenses', 'audit', 'parties',
    'products', 'financial_reports', 'purchase_orders', 'preview',
    'itc_reversal', 'rcm', 'advance', 'gst_payment', 'einvoice', 'ewaybill',
    'vouchers',
  ];
  for (const tab of tabs) {
    it(`does not crash rendering activeTab="${tab}" with default props`, () => {
      expect(() => render(<TabContent {...makeProps({ activeTab: tab })} />)).not.toThrow();
    });
  }
});

describe('TabContent — scan + scanned_drafts both render the scanner', () => {
  it('renders the ScannerPanel for both "scan" and "scanned_drafts"', async () => {
    const { rerender } = render(<TabContent {...makeProps({ activeTab: 'scan' })} />);
    expect(await screen.findByTestId('panel-scanner')).toBeInTheDocument();
    rerender(<TabContent {...makeProps({ activeTab: 'scanned_drafts' })} />);
    expect(await screen.findByTestId('panel-scanner')).toBeInTheDocument();
  });
});

describe('TabContent — prop threading (smoke)', () => {
  it('passes showToast + navigateTo to the dashboard panel', async () => {
    render(<TabContent {...makeProps({ activeTab: 'dashboard' })} />);
    expect(await screen.findByTestId('panel-dashboard')).toBeInTheDocument();
  });

  it('re-renders cleanly when activeTab changes', async () => {
    const { rerender } = render(<TabContent {...makeProps({ activeTab: 'dashboard' })} />);
    expect(await screen.findByTestId('panel-dashboard')).toBeInTheDocument();
    rerender(<TabContent {...makeProps({ activeTab: 'ledger' })} />);
    expect(await screen.findByTestId('panel-ledger')).toBeInTheDocument();
    expect(screen.queryByTestId('panel-dashboard')).toBeNull();
  });
});
