'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback, useDeferredValue, lazy, Suspense } from 'react';

import type { ApiKeys, Expense, Invoice, InvoiceItem, Party, Product, Company, InvoiceTemplate, GdriveState, GdriveBackupEntry, LedgerFilter, NewProductData } from '@/types';
import { useAppShellStore } from './useAppShellStore';
import { usePersistence } from './usePersistence';
import { useLedgerAggregations } from './useLedgerAggregations';
import Sidebar from './Sidebar';
import { useTitleBar } from './WindowChrome';
import { renderPartyDropdown as renderPartyDropdownImpl, renderProductDropdown as renderProductDropdownImpl, type DropdownPos } from './dropdowns';
import { useExportHandlers } from './exportHandlers';
import { useScanHandlers } from './scanHandlers';
import { useMiscHandlers } from './miscHandlers';
import { useCompanyHandlers } from './companyHandlers';
import { useEditorHandlers } from './editorHandlers';
import { useKeyboardShortcuts, type AppStateRef } from './useKeyboardShortcuts';
import TabContent from './TabContent';

import {
  uuid,
  formatDate,
  safeNum,
  formatCurrency,
  getCachedTotals,
  getInvoiceTotals,
  getPaginatedItems,
  getCompanyTemplates,
  getNewInvoice,
  createTrigramIndex,
  todayISO,
  isInterState,
  coerceItemTaxHeads,
} from '@/utils';
import { factoryReset, pluginRegistry, flushPendingToIdb } from '@/services';
import { LOCAL_STORAGE_KEYS } from '@/constants';
import { useDebounce, useFocusTrap, useStableHandlers } from '@/hooks';

const ModalsPanel = lazy(() => import('./panels/ModalsPanel'));

import { renderSingleInvoicePageMarkup } from './panels/PrintEnginePanel';
import { useToasts } from './useToasts';
import { useAuditLog } from './useAuditLog';
import { usePrintEngine } from './usePrintEngine';
import { useAiExtractors } from './useAiExtractors';
import { useUrlHashSync } from './useUrlHashSync';
import { useIdleTimeout } from './useIdleTimeout';
import { useSidebarHover } from './useSidebarHover';
import { useGdriveSync } from './useGdriveSync';
import { useRuntimeSnapshot } from './useRuntimeSnapshot';
import { useGlobalErrorToasts } from './useGlobalErrorToasts';
import { usePanelFocusAnnouncement } from './usePanelFocusAnnouncement';
import { useExpenseHandlers } from './useExpenseHandlers';
import { useSwUpdatePrompt } from './useSwUpdatePrompt';
import { useAppLockStore } from './useAppLockStore';
import { useModalStore } from './useModalStore';
import { useScanStore } from './useScanStore';
import LockScreen from './applock/LockScreen';
import { useAutoLockIdle } from './applock/useAutoLockIdle';
import Toaster from './Toaster';
import { NarrowViewportWarning, OfflineBanner, BackupPermissionBanner, AppLoadingSpinner } from './AppBanners';
import DiagnosticsProvider from './DiagnosticsProvider';
import { setEditorDirtyInvoiceId } from '@/engines/diagnostics';

let backupPassphraseWarningShown = false;

function App() {
const [isAppLoading, setIsAppLoading] = useState(true);
const [isOnline, setIsOnline] = useState(true);
const appLockStatus = useAppLockStore((s) => s.status);
const appLockIntegrityBlocked = useAppLockStore((s) => s.integrityBlocked);
const appLockVault = useAppLockStore((s) => s.vault);
const appLockAutoLockMinutes = useAppLockStore((s) => (s.config ? s.config.autoLockMinutes : 0));
useAutoLockIdle(appLockStatus, appLockAutoLockMinutes);
const [activeTab, setActiveTab] = useState('dashboard');
const setConfirmDialog = useModalStore((s) => s.setConfirmDialog);
const setPaymentModal = useModalStore((s) => s.setPaymentModal);
const setReminderModal = useModalStore((s) => s.setReminderModal);
const setExportModalState = useModalStore((s) => s.setExportModalState);
const setCustomResetState = useModalStore((s) => s.setCustomResetState);
const setFyViewArchive = useModalStore((s) => s.setFyViewArchive);
const setCsvImportState = useModalStore((s) => s.setCsvImportState);
const setRecurringModal = useModalStore((s) => s.setRecurringModal);
const setBackupPromptState = useModalStore((s) => s.setBackupPromptState);
const setExpenseModal = useModalStore((s) => s.setExpenseModal);
const setSelectedScanModel = useScanStore((s) => s.setSelectedScanModel);
const setScanStatus = useScanStore((s) => s.setScanStatus);
const setScannedDrafts = useScanStore((s) => s.setScannedDrafts);
const setMultiScanState = useScanStore((s) => s.setMultiScanState);
const setScanControlState = useScanStore((s) => s.setScanControlState);
const setUnifiedScanFiles = useScanStore((s) => s.setUnifiedScanFiles);
const setIsDragging = useScanStore((s) => s.setIsDragging);
const setShowRawAIModal = useScanStore((s) => s.setShowRawAIModal);
const reminderModal = useModalStore((s) => s.reminderModal);
const exportModalState = useModalStore((s) => s.exportModalState);
const customResetState = useModalStore((s) => s.customResetState);
const csvImportState = useModalStore((s) => s.csvImportState);
const expenseModal = useModalStore((s) => s.expenseModal);
const scannedDrafts = useScanStore((s) => s.scannedDrafts);
const selectedScanModel = useScanStore((s) => s.selectedScanModel);
const unifiedScanFiles = useScanStore((s) => s.unifiedScanFiles);
const showRawAIModal = useScanStore((s) => s.showRawAIModal);
const panelAnnouncement = usePanelFocusAnnouncement(activeTab);
const { toastQueue, showToast, dismissToast, dismissAllToasts, pauseToast, resumeToast } = useToasts();
useSwUpdatePrompt(showToast);
const { isSidebarHovered, setIsSidebarHovered, scheduleSidebarCollapse, expandSidebar } = useSidebarHover();
const titleBar = useTitleBar();
const [isSidebarPinned, setIsSidebarPinned] = useState(true);
const [animationsEnabled, setAnimationsEnabled] = useState(() => {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
});
const [darkMode, setDarkMode] = useState(false);
const [quickActionsOpen, setQuickActionsOpen] = useState(false);
const [isDirty, setIsDirty] = useState(false);
const [previewMode, setPreviewMode] = useState('single');
const [gstFilter, setGstFilter] = useState({ year: '', quarter: '', month: '' });
const [gstTab, setGstTab] = useState('summary');
const [settingsTab, setSettingsTab] = useState('preferences');
const [gdriveState, setGdriveState] = useState<GdriveState>({ clientId: '', signedIn: false, autoBackup: false, syncEnabled: false, lastBackup: null as number | null, lastSyncAt: null as number | null, syncStatus: 'disabled' as GdriveState['syncStatus'], backups: [] as GdriveBackupEntry[], loading: false, error: null as string | null });
const gdriveStateRef = useRef(gdriveState);
useEffect(() => { gdriveStateRef.current = gdriveState; }, [gdriveState]);
const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
const [selectedStatementParty, setSelectedStatementParty] = useState('');
const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>({ query: '', year: '', month: '', status: '' });
const [ledgerSort, setLedgerSort] = useState('date_desc');
const [partySearch, setPartySearch] = useState('');
const [productSearch, setProductSearch] = useState('');
const [visiblePartyCount, setVisiblePartyCount] = useState(50);
const [visibleProductCount, setVisibleProductCount] = useState(50);
const [isExporting, setIsExporting] = useState(false);
const [isSaving, setIsSaving] = useState(false);
const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
const [selectedPartyIds, setSelectedPartyIds] = useState<string[]>([]);
const [companies, setCompanies] = useState<Record<string, Company>>({ 'default': { id: 'default', name: 'My Business', gstNo: '', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null, ledger: [], parties: [], products: [], templates: [] } });
const [activeCompanyId, setActiveCompanyId] = useState('default');
const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
const [editingCompanyData, setEditingCompanyData] = useState<Partial<Company>>({ name: '', gstNo: '', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null, isCompositionDealer: false, compositionRate: 1 });
const [newCompanyName, setNewCompanyName] = useState('');
const [editingPartyId, setEditingPartyId] = useState<string | null>(null);
const [editingPartyData, setEditingPartyData] = useState<Partial<Party>>({ name: '', address: '', gstNo: '', bankDetails: '', panNo: '', udyogAadhaar: '' });
const [editingProductId, setEditingProductId] = useState<string | null>(null);
const [editingProductData, setEditingProductData] = useState<Partial<Product>>({ description: '', hsn: '', price: 0, cgst: 0, sgst: 0, igst: 0, openingStock: 0, category: 'finished', wastagePercent: 0, conversionFactor: 1, baseUnit: 'Nos' });
const [newProductData, setNewProductData] = useState<NewProductData>({ description: '', hsn: '', price: '', cgst: 0, sgst: 0, igst: 0, openingStock: 0, category: 'finished', wastagePercent: 0, conversionFactor: 1, baseUnit: 'Nos' });
const [showQuotationsOnly, setShowQuotationsOnly] = useState(false);
const [invoice, setInvoice] = useState(() => getNewInvoice(null));
const [undoScanState, setUndoScanState] = useState<Invoice | null>(null);
const [showPartyDropdown, setShowPartyDropdown] = useState<string | null>(null);
const [showProductDropdown, setShowProductDropdown] = useState<{ index: number; query: string } | null>(null);
const [dropdownPos, setDropdownPos] = useState<DropdownPos | null>(null);
const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
const [apiKeys, setApiKeys] = useState<ApiKeys>({ gemini: [], mistral: [], openrouter: [], groq: [] });
const [tempApiKeys, setTempApiKeys] = useState<ApiKeys>({ gemini: [], mistral: [], openrouter: [], groq: [] });
const [backupDirHandle, setBackupDirHandle] = useState<FileSystemDirectoryHandle | null>(null);
const [needsBackupPermission, setNeedsBackupPermission] = useState(false);
const [expenses, setExpenses] = useState<Expense[]>([]);
type FyArchiveEntry = { year: string; ledger?: Invoice[]; closedAt?: string; archivedAt?: number; counts?: { invoices: number; expenses: number } };
const [fyArchives, setFyArchives] = useState<FyArchiveEntry[]>([]);
const [fyCloseYear, setFyCloseYear] = useState('');
const [auditActionFilter, setAuditActionFilter] = useState('');

const fileInputRef = useRef<HTMLInputElement | null>(null);
const scanControlRef = useRef({ paused: false, aborted: false, resumeResolve: null as (() => void) | null, abortController: null as AbortController | null, timedOut: false });
const isScanningRef = useRef(false);
const scanNavTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
const partyBlurToastRef = useRef(null);
const saveAndNewTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
const appStateRef = useRef<AppStateRef>({} as AppStateRef);
useEffect(() => {
  setEditorDirtyInvoiceId(isDirty && invoice?.id ? invoice.id : null);
}, [isDirty, invoice]);

const syncChannelRef = useRef<BroadcastChannel | null>(null);
useEffect(() => {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
  const channel = new BroadcastChannel('smartbill_sync');
  syncChannelRef.current = channel;
  return () => {
    try { channel.close(); } catch {  }
    syncChannelRef.current = null;
  };
}, []);

useEffect(() => {
  const syncOnline = () => setIsOnline(navigator.onLine);
  requestAnimationFrame(syncOnline);
  const goOnline = () => { setIsOnline(true); showToast('Back online! All features available.', 'success'); };
  const goOffline = () => { setIsOnline(false); showToast('You are offline. AI Scanner and Google Drive backup need internet. All other features work normally.', 'info'); };
  window.addEventListener('online', goOnline);

  window.addEventListener('offline', goOffline);
  const handleIdbWriteFailed = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    showToast(`Save failed — ${detail?.error || 'IndexedDB write error'}. Click Retry or export a backup.`, 'error', { persistent: true, retryAction: () => { showToast('Retrying save…', 'info'); void flushPendingToIdb(); } });
  };
  window.addEventListener('smartbill-idb-write-failed', handleIdbWriteFailed as EventListener);
  return () => {
    window.removeEventListener('online', goOnline);
    window.removeEventListener('offline', goOffline);
    window.removeEventListener('smartbill-idb-write-failed', handleIdbWriteFailed as EventListener);
  };

}, [showToast]);

const latestCompaniesRef = useRef(companies);
useEffect(() => { latestCompaniesRef.current = companies; }, [companies]);
const latestActiveCompanyIdRef = useRef(activeCompanyId);
useEffect(() => { latestActiveCompanyIdRef.current = activeCompanyId; }, [activeCompanyId]);

const rawAIModalRef = useRef(null);

useFocusTrap(rawAIModalRef, !!showRawAIModal);

const { auditLog, setAuditLog, auditLogRef, logAction } = useAuditLog();

const debouncedPartySearch = useDebounce(partySearch, 300);
const debouncedProductSearch = useDebounce(productSearch, 300);
const debouncedLedgerQuery = useDebounce(ledgerFilter.query, 300);
const activeCompany = useMemo(() => companies[activeCompanyId] || Object.values(companies)[0] || {}, [companies, activeCompanyId]);
const companyTemplates = useMemo(() => getCompanyTemplates(activeCompany), [activeCompany]);
const currentTemplate = useMemo(() => companyTemplates.find(t => t.id === activeTemplateId) || companyTemplates.find(t => t.isDefault) || companyTemplates[0] || {}, [companyTemplates, activeTemplateId]);
const showFullSidebar = isSidebarPinned || isSidebarHovered;
useEffect(() => {
  useAppShellStore.getState().setSidebarCollapsed(!showFullSidebar);
}, [showFullSidebar]);
useEffect(() => {
  useAppShellStore.getState().registerRevealSidebar(() => {
    setIsSidebarHovered(true);
    setIsSidebarPinned(true);
  });
}, [setIsSidebarHovered, setIsSidebarPinned]);
useEffect(() => {
  useAppShellStore.getState().registerLedgerFilterStatus((status) => {
    setLedgerFilter(prev => (prev.status === status ? prev : { ...prev, status }));
  });
  return () => { useAppShellStore.getState().registerLedgerFilterStatus(null); };
}, [setLedgerFilter]);
const shouldDefer = (invoice.items || []).length >= 8;
const deferredInvoice = useDeferredValue(invoice);
const invoiceForTotals = shouldDefer ? deferredInvoice : invoice;
const invoiceTotals = useMemo(
  () => getInvoiceTotals({ ...invoiceForTotals, sellerIsComposition: !!(activeCompany?.isCompositionDealer) }),
  [invoiceForTotals, activeCompany],
);

const {
  dashboardStats,
  dashboardChartData,
  ledgerStats,
  gstSummary,
  filteredLedger,
  filteredLedgerTotal,
  filteredLedgerBalance,
  filteredPurchases,
  purchaseStats,
  stockSummary,
  ledgerSig,
} = useLedgerAggregations({
  activeCompany,
  debouncedLedgerQuery,
  ledgerFilter,
  ledgerSort,
  selectedStatementParty,
  showQuotationsOnly,
  gstFilter,
});

const _itemsOrderSig = (invoice.items || []).map(i => i.id).join(',');
const _itemsPaginationSig = (invoice.items || []).map(i => i.description || '').join('\u0000');
// eslint-disable-next-line react-hooks/exhaustive-deps
const paginatedItems = useMemo(() => getPaginatedItems(invoice.items), [invoice.items?.length, _itemsOrderSig, _itemsPaginationSig]);

const consolidatedInvoiceData = useMemo(() => {
if (selectedInvoiceIds.length === 0) return null;
const selectedInvoices = (activeCompany.ledger || []).filter(inv => selectedInvoiceIds.includes(inv.id));
if (selectedInvoices.length === 0) return null;
const combinedItems: InvoiceItem[] = [];
selectedInvoices.forEach(inv => { const invTotals = inv._totals || getCachedTotals(inv); combinedItems.push({ id: uuid(), description: `Invoice #${inv.invoiceNumber || 'Draft'} (${inv.buyerName || 'Party'})`, quantity: 1, price: invTotals.grandTotal } as InvoiceItem); });
const totalPaid = selectedInvoices.reduce((sum, inv) => sum + safeNum(inv.amountPaid), 0);
const listStr = selectedInvoices.map(inv => `• Inv #${inv.invoiceNumber || 'Draft'} (${formatDate(inv.date)}): ${formatCurrency((inv._totals || getCachedTotals(inv)).grandTotal)}`).join('\n');
return { id: 'consolidated', invoiceNumber: `STMT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`, currency: 'INR', date: todayISO(), dueDate: '', sellerName: activeCompany?.name || 'My Company', sellerAddress: activeCompany?.address || '', sellerGst: activeCompany?.gstNo || '', sellerPan: activeCompany?.panNo || '', sellerUdyam: activeCompany?.udyogAadhaar || '', buyerName: 'Multiple Parties Summary', buyerAddress: `Consolidated statement tracking ${selectedInvoices.length} selected documents.`, buyerGst: '', buyerPan: '', buyerUdyam: '', items: combinedItems, discountType: 'flat', discount: 0, amountPaid: totalPaid, notes: `Consolidated Ledger Statement:\nIncluded Documents:\n${listStr}\nGenerated automatically via SmartBILL.`, bankDetails: activeCompany?.bankDetails || '', terms: activeCompany?.terms || '', logo: activeCompany?.logo || null, columns: { hsn: false, cgst: false, sgst: false, igst: false, unit: false }, fields: { placeOfSupply: false, modeOfTransport: false, insurance: false, tcs: false, discount: false, pan: false, udyam: false } } as Invoice;
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [selectedInvoiceIds, ledgerSig, activeCompany.name, activeCompany.address, activeCompany.gstNo, activeCompany.panNo, activeCompany.udyogAadhaar, activeCompany.bankDetails, activeCompany.terms, activeCompany.logo]);

const consolidatedTotals = useMemo(() => consolidatedInvoiceData ? getInvoiceTotals(consolidatedInvoiceData) : null, [consolidatedInvoiceData]);
const consolidatedPaginatedItems = useMemo(() => consolidatedInvoiceData ? getPaginatedItems(consolidatedInvoiceData.items) : [[]], [consolidatedInvoiceData]);

const _partySearchIndex = useMemo(() => createTrigramIndex(activeCompany.parties || [], (p: Party) => [p.name || '', p.gstNo || '', p.panNo || '']), [activeCompany.parties]);
const filteredParties = useMemo(() => {
const q = debouncedPartySearch;
if (!q) return activeCompany.parties || [];
return _partySearchIndex.search(q);
}, [activeCompany.parties, debouncedPartySearch, _partySearchIndex]);

const _productSearchIndex = useMemo(() => createTrigramIndex(activeCompany.products || [], (p: Product) => [p.description || '', p.hsn || '']), [activeCompany.products]);
const filteredProducts = useMemo(() => {
const q = debouncedProductSearch;
if (!q) return activeCompany.products || [];
return _productSearchIndex.search(q);
}, [activeCompany.products, debouncedProductSearch, _productSearchIndex]);

const partyStatementData = useMemo(() => {
if (!selectedStatementParty) return null;
const partyProfile = (activeCompany.parties || []).find(p => p.name.toLowerCase() === selectedStatementParty.toLowerCase()) || { name: selectedStatementParty, address: '' };
const partyInvoices = (activeCompany.ledger || []).filter(inv => (inv.buyerName || '').toLowerCase() === selectedStatementParty.toLowerCase());
const mappedTransactions = partyInvoices.map(inv => { const totals = inv._totals || getCachedTotals(inv); return { id: inv.id, date: inv.date, invoiceNumber: inv.invoiceNumber || 'Draft', grandTotal: totals.grandTotal, amountPaid: totals.amountPaid, balance: totals.balance, status: totals.status, currency: 'INR' }; }).sort((a,b) => (a.date||"").localeCompare(b.date||""));
const summaryTotals = mappedTransactions.reduce((acc, curr) => { acc.grandTotal += curr.grandTotal; acc.amountPaid += curr.amountPaid; acc.balance += curr.balance; return acc; }, { grandTotal: 0, amountPaid: 0, balance: 0 });
return { party: partyProfile, transactions: mappedTransactions, totals: summaryTotals, currency: 'INR' };
}, [selectedStatementParty, activeCompany.ledger, activeCompany.parties]);

const isDirtyRef = useRef(isDirty);
useEffect(() => { isDirtyRef.current = isDirty; }, [isDirty]);
const navigateTo = useCallback((tab: string, opts?: { settingsTab?: string; force?: boolean }) => {
if (isDirtyRef.current && !opts?.force) return setConfirmDialog({ message: "Leave this page? Unsaved changes will be lost.", onConfirm: () => { setIsDirty(false); setActiveTab(tab); if (opts?.settingsTab) setSettingsTab(opts.settingsTab); setQuickActionsOpen(false); window.scrollTo(0, 0); } });
setActiveTab(tab); if (opts?.settingsTab) setSettingsTab(opts.settingsTab); setQuickActionsOpen(false); window.scrollTo(0, 0);
}, [setConfirmDialog]);

const confirmAction = useCallback((message: string, onConfirm: () => void, extraData?: unknown, requireText?: string | null) => { setConfirmDialog({ message, onConfirm, extraData, requireText, inputText: '' }); }, [setConfirmDialog]);
const updateActiveCompanyFn = useCallback((fn: (_cur: Company) => Partial<Company> | null) => { setCompanies(prev => { const cur = prev[activeCompanyId]; if (!cur) return prev; const patch = fn(cur); return patch ? { ...prev, [activeCompanyId]: { ...cur, ...patch } } : prev; }); }, [activeCompanyId]);

useEffect(() => {
  pluginRegistry.configureSandboxBridge({
    readInvoices: async () => JSON.parse(JSON.stringify(activeCompany?.ledger || [])) as Invoice[],
    writeInvoice: async (inv) => {
      updateActiveCompanyFn(cur => {
        const ledger = cur.ledger || [];
        const idx = ledger.findIndex(i => i.id === inv.id);
        const stamped = { ...inv, _rev: (safeNum((inv as Invoice & { _rev?: number })._rev) || 0) + 1, updatedAt: Date.now() } as Invoice;
        if (idx === -1) return { ledger: [...ledger, stamped] };
        const next = [...ledger];
        next[idx] = stamped;
        return { ledger: next };
      });
    },
  });
}, [activeCompany, updateActiveCompanyFn]);

const updateCurrentTemplate = useCallback((updates: Partial<InvoiceTemplate>) => { if (!currentTemplate.id) return; setCompanies(prev => { const activeComp = prev[activeCompanyId]; const newTemplates = [...getCompanyTemplates(activeComp)]; const idx = newTemplates.findIndex(t => t.id === currentTemplate.id); if (idx >= 0) { newTemplates[idx] = { ...newTemplates[idx], ...updates }; } return { ...prev, [activeCompanyId]: { ...activeComp, templates: newTemplates } }; }); }, [activeCompanyId, currentTemplate.id]);
const {
  handleInputChange, handleItemChange, handlePartyBlur,
  moveItem, duplicateItem, moveTemplateItem,
  handleLogoUpload, handleAttachmentUpload, handleRemoveAttachment,
  handleTemplateColChange, copyToClipboard, handleSelectBackupDir,
} = useStableHandlers(useEditorHandlers({
  invoice, setInvoice, setIsDirty,
  activeCompany, showToast,
  currentTemplate, updateCurrentTemplate,
  partyBlurToastRef,
  setBackupDirHandle, setNeedsBackupPermission,
}));

const addItem = useCallback(() => { setIsDirty(true); setInvoice(prev => {
  const inter = isInterState(prev.sellerGst || '', prev.placeOfSupply || '');
  const tCg = currentTemplate?.defaultCgst || 0, tSg = currentTemplate?.defaultSgst || 0, tIg = currentTemplate?.defaultIgst || 0;
  const rates = inter === null ? { cgst: tCg, sgst: tSg, igst: tIg } : coerceItemTaxHeads(inter, tCg, tSg, tIg);
  return { ...prev, items: [...(prev.items || []), { id: uuid(), description: '', hsn: currentTemplate?.defaultHsn || '', quantity: 1, unit: currentTemplate?.defaultUnit || 'Nos', price: 0, cgst: rates.cgst, sgst: rates.sgst, igst: rates.igst, manualTotal: '' }] };
}); }, [currentTemplate]);
const removeItem = useCallback((index: number) => { setIsDirty(true); setInvoice(prev => ({ ...prev, items: (prev.items || []).filter((_, i) => i !== index) })); }, []);

const {
  handleToggleItcVerified, saveToLedger,
  handleCompanySwitch, handleAddCompany, handleSaveCompanyEdit,
  handleDeleteCompany, handleUpdateDispatchStatus,
  openReminderModal, handleSendReminder,
} = useStableHandlers(useCompanyHandlers({
  activeCompanyId, setActiveCompanyId,
  companies, setCompanies,
  activeCompany, updateActiveCompanyFn,
  invoice, setInvoice, invoiceTotals,
  isDirty, setIsDirty, isSaving, setIsSaving,
  newCompanyName, setNewCompanyName,
  editingCompanyData, setEditingCompanyId,
  setScannedDrafts,
  reminderModal, setReminderModal,
  backupDirHandle,
  gdriveState, setGdriveState,
  syncChannelRef,
  setPaymentModal, setConfirmDialog,
  setSelectedInvoiceIds, setSelectedStatementParty, setActiveTemplateId,
  setLedgerFilter, setPartySearch, setProductSearch,
  setEditingPartyId, setEditingProductId,
  setPreviewMode, setScanStatus, setMultiScanState,
  setActiveTab,
  setShowPartyDropdown, setShowProductDropdown,
  showToast, confirmAction, logAction,
}));

const { openNewExpense, openEditExpense, handleSaveExpense, handleDeleteExpense } = useExpenseHandlers({
  expenseModal, setExpenseModal, setExpenses,
  showToast, confirmAction,
});

const fyYearOptions = useMemo(() => {
const now = new Date(); const y = now.getFullYear();
const opts: string[] = [];
for (let i = 2; i >= -2; i--) {
const start = y + i; const end = (start + 1).toString().slice(-2);
opts.push(`${start}-${end}`);
}
return opts;
}, []);
const {
  handleCloseFinancialYear,
  handleRestoreFyArchive,
  handleViewFyArchive,
  handleClearAuditLog,
  executeCustomReset,
  askBackupBeforeReset,
} = useStableHandlers(useMiscHandlers({
  activeCompanyId, companies, setCompanies, setActiveCompanyId,
  activeCompany, updateActiveCompanyFn,
  expenses, setExpenses,
  fyArchives, setFyArchives, setFyViewArchive,
  setAuditLog, auditLogRef,
  customResetState, setCustomResetState,
  setBackupPromptState,
  showToast, confirmAction, logAction,
}));

const { handleExportLedgerToCSV, exportToExcel, handleExportDatabase, exportBulkToExcel } = useStableHandlers(useExportHandlers({
  activeCompany, companies, activeCompanyId,
  showToast, setIsExporting,
  exportModalState, setExportModalState,
  invoice, invoiceTotals,
}));

const { extractWithGeminiDirect, extractWithMistralOCR, extractWithOpenAiVision } = useAiExtractors(apiKeys, isOnline, showToast);

const {
  extractInvoiceWithModel,
  handlePauseScan, handleResumeScan, handleStopScan,
  processMultiScanFiles, processSingleScanFile,
  handleUnifiedDrop, handleUnifiedSelect, startUnifiedScan,
} = useStableHandlers(useScanHandlers({
  apiKeys, isOnline, showToast, activeCompany, updateActiveCompanyFn,
  setInvoice, setPreviewMode, setIsDirty, navigateTo,
  setScanStatus, setMultiScanState, setScanControlState,
  setUnifiedScanFiles, setScannedDrafts, setUndoScanState, setShowRawAIModal,
  scanControlRef, isScanningRef, confirmAction,
  scannedDrafts, selectedScanModel, invoice, unifiedScanFiles,
  currentTemplate, scanNavTimeoutRef, setIsDragging,
  extractWithGeminiDirect, extractWithMistralOCR, extractWithOpenAiVision,
}));

const handleFactoryReset = useCallback(() => {
  factoryReset();
}, []);

useEffect(() => {
  if (typeof window !== 'undefined') {
    window.__SMARTBILL_ACTIVE_TAB = activeTab;
  }
}, [activeTab]);

useEffect(() => {
  if (typeof window === 'undefined' || !window.matchMedia) return undefined;
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const handler = (e: MediaQueryListEvent) => setAnimationsEnabled(!e.matches);
  mq.addEventListener('change', handler);
  return () => mq.removeEventListener('change', handler);
}, []);

useEffect(() => { if (isAppLoading) return undefined; if (appLockStatus === 'locked') return undefined; if (typeof window === 'undefined') return undefined; try { if (window.localStorage.getItem(LOCAL_STORAGE_KEYS.TOUR_DISMISSED) !== '1') { const t = setTimeout(() => useAppShellStore.getState().startTour(), 800); return () => clearTimeout(t); } } catch(_e) {  } return undefined; }, [isAppLoading, appLockStatus]);

useKeyboardShortcuts(appStateRef, { setIsSidebarPinned, setIsSidebarHovered, setDarkMode, showToast });

useEffect(() => {
  const handleEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (e.defaultPrevented) return;
    if (showRawAIModal) setShowRawAIModal(null);
  };
  window.addEventListener('keydown', handleEscape);
  return () => window.removeEventListener('keydown', handleEscape);
}, [showRawAIModal, setShowRawAIModal]);

useEffect(() => () => { if (scanNavTimeoutRef.current) clearTimeout(scanNavTimeoutRef.current); if (partyBlurToastRef.current) clearTimeout(partyBlurToastRef.current); if (saveAndNewTimeoutRef.current) clearTimeout(saveAndNewTimeoutRef.current); }, []);

useGlobalErrorToasts(showToast);

const handleIdleTimeout = useCallback(() => {
  try {
    import('./googleDriveService').then(({ signOut, isSignedIn }) => {
      if (isSignedIn()) signOut();
    }).catch(() => {  });
  } catch {  }
}, []);
useIdleTimeout(isAppLoading, showToast, handleIdleTimeout);

useEffect(() => {
useAppShellStore.getState().registerNavigator(
(tab, opts) => navigateTo(tab, opts),
() => {
  if (isDirtyRef.current) {
    setConfirmDialog({ message: "Start a new invoice? Unsaved changes will be lost.", onConfirm: () => { setInvoice(getNewInvoice(activeCompany)); setIsDirty(false); setPreviewMode('single'); navigateTo('edit', { force: true }); } });
    return;
  }
  setInvoice(getNewInvoice(activeCompany)); setIsDirty(false); setPreviewMode('single'); navigateTo('edit');
},
(inv) => {
const t = inv._totals || getCachedTotals(inv);
useAppShellStore.getState().recordOpened({ id: inv.id, invoiceNumber: inv.invoiceNumber || 'Draft', buyerName: inv.buyerName || '—', date: inv.date || '', grandTotal: t.grandTotal || 0, status: t.status || 'Unpaid', openedAt: Date.now(), openCount: 1 });
const doOpen = () => { setInvoice(inv); setIsDirty(false); setPreviewMode('single'); navigateTo('preview', { force: true }); };
if (isDirtyRef.current) {
  setConfirmDialog({ message: "Open this invoice? Unsaved changes will be lost.", onConfirm: doOpen });
  return;
}
doOpen();
},
(partyName) => { setSelectedStatementParty(partyName); setPreviewMode('statement'); navigateTo('preview', { force: true }); },
);
}, [navigateTo, activeCompany, setConfirmDialog]);

useEffect(() => {
useAppShellStore.getState().registerSaveAndNew(async () => {
const ok = await saveToLedger(false);
if (!ok) {
  showToast('Save failed — your edits are preserved. Please fix any errors and retry.', 'error');
  return;
}
const companyAtClickTime = activeCompany;
saveAndNewTimeoutRef.current = setTimeout(() => {
setInvoice(getNewInvoice(companyAtClickTime));
setIsDirty(false);
setPreviewMode('single');
navigateTo('edit', { force: true });
showToast('Saved. New invoice started.');
saveAndNewTimeoutRef.current = null;
}, 100);
});
}, [saveToLedger, activeCompany, navigateTo, showToast]);

useUrlHashSync(activeTab, setActiveTab, isAppLoading);

const runtimeSnapshot = useRuntimeSnapshot(activeCompany, { dashboardStats, dashboardChartData });

usePersistence({
isAppLoading, setIsAppLoading,
companies, setCompanies, activeCompanyId, setActiveCompanyId,
apiKeys, setApiKeys, scannedDrafts, setScannedDrafts, invoice, setInvoice,
animationsEnabled, setAnimationsEnabled, darkMode, setDarkMode,
isSidebarPinned, setIsSidebarPinned, activeTab, setActiveTab,
gdriveState, setGdriveState, backupDirHandle, setBackupDirHandle,
needsBackupPermission, setNeedsBackupPermission,
expenses, setExpenses,
auditLog, setAuditLog,
fyArchives, setFyArchives, isDirty, activeCompany, runtimeSnapshot, syncChannelRef,
auditLogRef, latestCompaniesRef, latestActiveCompanyIdRef, showToast,
});

useGdriveSync({
  isAppLoading,
  gdriveState, setGdriveState,
  companies, setCompanies,
  setExpenses, setAuditLog, setFyArchives,
  syncChannelRef, showToast,
});
useEffect(() => {
  if (isAppLoading) return;
  if (backupPassphraseWarningShown) return;
  backupPassphraseWarningShown = true;
  let cancelled = false;
  void (async () => {
    try {
      const { isDataEncryptionActive, getBackupPassphrase } = await import('@/services');
      if (cancelled || !isDataEncryptionActive()) return;
      const passphrase = await getBackupPassphrase();
      if (passphrase) return;
      showToast(
        'App Lock is on, but no backup passphrase is set — your backups and the Drive sync file are stored UNENCRYPTED. Set a passphrase so backups are AES-GCM encrypted.',
        'warning',
        { persistent: true, retryLabel: 'Set passphrase', retryAction: () => navigateTo('settings', { settingsTab: 'gdrive' }) },
      );
    } catch {
    }
  })();
  return () => { cancelled = true; };
}, [isAppLoading, showToast, navigateTo]);
useEffect(() => {
  if (!showPartyDropdown && !showProductDropdown) return;
  const handleClickOutside = (event: MouseEvent) => { if (!(event.target as HTMLElement).closest('.dropdown-container')) { setShowPartyDropdown(null); setShowProductDropdown(null); setDropdownPos(null); } };
  document.addEventListener('mousedown', handleClickOutside);
  return () => document.removeEventListener('mousedown', handleClickOutside);
}, [showPartyDropdown, showProductDropdown]);

const renderPartyDropdown = (type: string) => renderPartyDropdownImpl(type, { showPartyDropdown, dropdownPos, invoice, activeCompany, setInvoice, setShowPartyDropdown, setDropdownPos, markDirty: () => setIsDirty(true) });
const renderProductDropdown = (index: number) => renderProductDropdownImpl(index, { showProductDropdown, dropdownPos, activeCompany, setInvoice, setShowProductDropdown, setDropdownPos, markDirty: () => setIsDirty(true) });

const handleSidebarItemClick = useCallback((id: string) => {
  if (id === 'edit') {
    const startFresh = () => { setInvoice(getNewInvoice(activeCompany)); setPreviewMode('single'); setIsDirty(false); };
    if (isDirtyRef.current) {
      setConfirmDialog({ message: "Start a new invoice? Unsaved changes will be lost.", onConfirm: () => { startFresh(); setActiveTab('edit'); setQuickActionsOpen(false); window.scrollTo(0, 0); } });
      return;
    }
    startFresh();
  }
  navigateTo(id);
}, [navigateTo, activeCompany, setInvoice, setPreviewMode, setIsDirty, setConfirmDialog]);

const { handlePrint } = usePrintEngine({
  previewMode, consolidatedInvoiceData, consolidatedTotals, consolidatedPaginatedItems,
  partyStatementData, showToast, activeCompany, invoice, invoiceTotals, paginatedItems, companies,
});

useEffect(() => { appStateRef.current = { activeTab, previewMode, saveToLedger, handlePrint, activeCompany, confirmDialog: useModalStore.getState().confirmDialog, paymentModal: useModalStore.getState().paymentModal, showPartyDropdown, showProductDropdown, setConfirmDialog, setPaymentModal, setShowPartyDropdown, setShowProductDropdown, setInvoice, setPreviewMode, setIsDirty, navigateTo, showToast, addItem, isDirty, isSidebarPinned }; }, [activeTab, previewMode, saveToLedger, handlePrint, activeCompany, showPartyDropdown, showProductDropdown, isDirty, setIsDirty, navigateTo, showToast, addItem, isSidebarPinned, setConfirmDialog, setPaymentModal]);

if (appLockIntegrityBlocked) {
  return <LockScreen integrityBlocked />;
}

if (appLockStatus === 'locked') {
  return <LockScreen />;
}

if (isAppLoading || (appLockStatus !== 'disabled' && appLockVault !== 'open')) {
  return <AppLoadingSpinner />;
}

return (
<div className={`h-full w-full flex flex-row font-sans relative ${animationsEnabled ? '' : 'no-animations'}`}>

<NarrowViewportWarning />
<DiagnosticsProvider />

{!isOnline && <OfflineBanner />}

{!showFullSidebar && (
  <div
    className="block fixed inset-y-0 left-0 z-[var(--z-chrome)] w-6 group/strip cursor-pointer"
    onMouseEnter={expandSidebar}
    onMouseLeave={scheduleSidebarCollapse}
    onClick={() => { expandSidebar(); setIsSidebarPinned(true); }}
    role="button"
    tabIndex={-1}
    aria-label="Expand sidebar (hover or click; press Ctrl+B to pin open)"
    title="Click or hover to expand sidebar"
  >

    <div className="absolute inset-y-0 left-0 w-1 bg-primary shadow-[0_0_10px_var(--win-accent-glow)] animate-pulse" />

    <div className="absolute inset-y-0 left-1 w-5 bg-primary/0 group-hover/strip:bg-primary/10 transition-colors duration-150" />

    <div className="absolute top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2 w-7 h-14 flex items-center justify-center opacity-60 group-hover/strip:opacity-100 transition-opacity duration-150 pointer-events-none">
      <div className="bg-card border border-primary/50 rounded-md px-2 py-2 shadow-lg flex items-center gap-1">
        <i className="fa-solid fa-angles-right text-xs text-primary" aria-hidden="true"></i>
      </div>
    </div>
  </div>
)}
<Sidebar
  activeTab={activeTab}
  showFullSidebar={showFullSidebar}
  handleSidebarItemClick={handleSidebarItemClick}
  isSidebarPinned={isSidebarPinned}
  setIsSidebarPinned={setIsSidebarPinned}
  activeCompanyId={activeCompanyId}
  activeCompany={activeCompany}
  companies={companies}
  handleCompanySwitch={handleCompanySwitch}
  scannedDraftsCount={scannedDrafts.length}
  setIsSidebarHovered={setIsSidebarHovered}
  expandSidebar={expandSidebar}
  scheduleSidebarCollapse={scheduleSidebarCollapse}
/>

<div className="flex-1 min-w-0 min-h-0 bg-background flex flex-col relative outline-none" id="app-content" tabIndex={-1} aria-live="off">
{titleBar}

<span className="sr-only" role="status" aria-live="polite">{panelAnnouncement}</span>

<div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 lg:p-8 2xl:p-10 min-[2560px]:p-12 mx-auto w-full">
<TabContent
  activeTab={activeTab}
  activeCompany={activeCompany}
  activeCompanyId={activeCompanyId}
  activeTemplateId={activeTemplateId}
  addItem={addItem}
  animationsEnabled={animationsEnabled}
  apiKeys={apiKeys}
  askBackupBeforeReset={askBackupBeforeReset}
  auditActionFilter={auditActionFilter}
  auditLog={auditLog}
  backupDirHandle={backupDirHandle}
  companies={companies}
  companyTemplates={companyTemplates}
  confirmAction={confirmAction}
  consolidatedInvoiceData={consolidatedInvoiceData}
  consolidatedPaginatedItems={consolidatedPaginatedItems}
  consolidatedTotals={consolidatedTotals}
  copyToClipboard={copyToClipboard}
  csvImportState={csvImportState}
  currentTemplate={currentTemplate}
  customResetState={customResetState}
  darkMode={darkMode}
  dashboardChartData={dashboardChartData}
  dashboardStats={dashboardStats}
  dropdownPos={dropdownPos}
  duplicateItem={duplicateItem}
  editingCompanyData={editingCompanyData}
  editingCompanyId={editingCompanyId}
  editingPartyData={editingPartyData}
  editingPartyId={editingPartyId}
  editingProductData={editingProductData}
  editingProductId={editingProductId}
  expenseModal={expenseModal}
  expenses={expenses}
  exportModalState={exportModalState}
  exportToExcel={exportToExcel}
  extractInvoiceWithModel={extractInvoiceWithModel}
  fileInputRef={fileInputRef}
  filteredLedger={filteredLedger}
  filteredLedgerBalance={filteredLedgerBalance}
  filteredLedgerTotal={filteredLedgerTotal}
  filteredParties={filteredParties}
  filteredProducts={filteredProducts}
  filteredPurchases={filteredPurchases}
  fyArchives={fyArchives}
  fyCloseYear={fyCloseYear}
  fyYearOptions={fyYearOptions}
  gdriveState={gdriveState}
  gdriveStateRef={gdriveStateRef}
  gstFilter={gstFilter}
  gstSummary={gstSummary}
  gstTab={gstTab}
  handleAddCompany={handleAddCompany}
  handleAttachmentUpload={handleAttachmentUpload}
  handleClearAuditLog={handleClearAuditLog}
  handleCloseFinancialYear={handleCloseFinancialYear}
  handleCompanySwitch={handleCompanySwitch}
  handleDeleteCompany={handleDeleteCompany}
  handleDeleteExpense={handleDeleteExpense}
  handleExportDatabase={handleExportDatabase}
  handleExportLedgerToCSV={handleExportLedgerToCSV}
  exportBulkToExcel={exportBulkToExcel}
  handleFactoryReset={handleFactoryReset}
  handleInputChange={handleInputChange}
  handleItemChange={handleItemChange}
  handleLogoUpload={handleLogoUpload}
  handlePartyBlur={handlePartyBlur}
  handlePauseScan={handlePauseScan}
  handlePrint={handlePrint}
  handleRemoveAttachment={handleRemoveAttachment}
  handleRestoreFyArchive={handleRestoreFyArchive}
  handleResumeScan={handleResumeScan}
  handleSaveCompanyEdit={handleSaveCompanyEdit}
  handleSaveExpense={handleSaveExpense}
  handleSelectBackupDir={handleSelectBackupDir}
  handleStopScan={handleStopScan}
  handleTemplateColChange={handleTemplateColChange}
  handleToggleItcVerified={handleToggleItcVerified}
  handleUnifiedDrop={handleUnifiedDrop}
  handleUnifiedSelect={handleUnifiedSelect}
  handleUpdateDispatchStatus={handleUpdateDispatchStatus}
  handleViewFyArchive={handleViewFyArchive}
  invoice={invoice}
  invoiceTotals={invoiceTotals}
  isAppLoading={isAppLoading}
  isDirty={isDirty}
  isExporting={isExporting}
  isOnline={isOnline}
  isSaving={isSaving}
  isScanningRef={isScanningRef}
  ledgerFilter={ledgerFilter}
  ledgerSort={ledgerSort}
  ledgerStats={ledgerStats}
  logAction={logAction}
  moveItem={moveItem}
  moveTemplateItem={moveTemplateItem}
  navigateTo={navigateTo}
  newCompanyName={newCompanyName}
  newProductData={newProductData}
  openEditExpense={openEditExpense}
  openNewExpense={openNewExpense}
  openReminderModal={openReminderModal}
  paginatedItems={paginatedItems}
  partySearch={partySearch}
  partyStatementData={partyStatementData}
  previewMode={previewMode}
  processMultiScanFiles={processMultiScanFiles}
  processSingleScanFile={processSingleScanFile}
  productSearch={productSearch}
  purchaseStats={purchaseStats}
  quickActionsOpen={quickActionsOpen}
  rawAIModalRef={rawAIModalRef}
  removeItem={removeItem}
  renderPartyDropdown={renderPartyDropdown}
  renderProductDropdown={renderProductDropdown}
  renderSingleInvoicePageMarkup={renderSingleInvoicePageMarkup}
  runtimeSnapshot={runtimeSnapshot}
  saveToLedger={saveToLedger}
  scanControlRef={scanControlRef}
  scannedDrafts={scannedDrafts}
  selectedInvoiceIds={selectedInvoiceIds}
  selectedPartyIds={selectedPartyIds}
  selectedProductIds={selectedProductIds}
  selectedScanModel={selectedScanModel}
  selectedStatementParty={selectedStatementParty}
  setActiveCompanyId={setActiveCompanyId}
  setActiveTemplateId={setActiveTemplateId}
  setAnimationsEnabled={setAnimationsEnabled}
  setApiKeys={setApiKeys}
  setAuditActionFilter={setAuditActionFilter}
  setAuditLog={setAuditLog}
  setCompanies={setCompanies}
  setCsvImportState={setCsvImportState}
  setCustomResetState={setCustomResetState}
  setDarkMode={setDarkMode}
  setDropdownPos={setDropdownPos}
  setEditingCompanyData={setEditingCompanyData}
  setEditingCompanyId={setEditingCompanyId}
  setEditingPartyData={setEditingPartyData}
  setEditingPartyId={setEditingPartyId}
  setEditingProductData={setEditingProductData}
  setEditingProductId={setEditingProductId}
  setExpenseModal={setExpenseModal}
  setExpenses={setExpenses}
  setExportModalState={setExportModalState}
  setFyCloseYear={setFyCloseYear}
  setGdriveState={setGdriveState}
  setGstFilter={setGstFilter}
  setGstTab={setGstTab}
  setInvoice={setInvoice}
  setIsDirty={setIsDirty}
  setIsDragging={setIsDragging}
  setLedgerFilter={setLedgerFilter}
  setLedgerSort={setLedgerSort}
  setNewCompanyName={setNewCompanyName}
  setNewProductData={setNewProductData}
  setPartySearch={setPartySearch}
  setPaymentModal={setPaymentModal}
  setPreviewMode={setPreviewMode}
  setProductSearch={setProductSearch}
  setQuickActionsOpen={setQuickActionsOpen}
  setRecurringModal={setRecurringModal}
  setReminderModal={setReminderModal}
  setScannedDrafts={setScannedDrafts}
  setSelectedInvoiceIds={setSelectedInvoiceIds}
  setSelectedPartyIds={setSelectedPartyIds}
  setSelectedProductIds={setSelectedProductIds}
  setSelectedScanModel={setSelectedScanModel}
  setSelectedStatementParty={setSelectedStatementParty}
  setSettingsTab={setSettingsTab}
  setShowPartyDropdown={setShowPartyDropdown}
  setShowProductDropdown={setShowProductDropdown}
  setShowQuotationsOnly={setShowQuotationsOnly}
  setTempApiKeys={setTempApiKeys}
  setUndoScanState={setUndoScanState}
  setUnifiedScanFiles={setUnifiedScanFiles}
  setVisiblePartyCount={setVisiblePartyCount}
  setVisibleProductCount={setVisibleProductCount}
  settingsTab={settingsTab}
  showPartyDropdown={showPartyDropdown}
  showProductDropdown={showProductDropdown}
  showQuotationsOnly={showQuotationsOnly}
  showToast={showToast}
  startUnifiedScan={startUnifiedScan}
  stockSummary={stockSummary}
  tempApiKeys={tempApiKeys}
  undoScanState={undoScanState}
  unifiedScanFiles={unifiedScanFiles}
  updateActiveCompanyFn={updateActiveCompanyFn}
  updateCurrentTemplate={updateCurrentTemplate}
  visiblePartyCount={visiblePartyCount}
  visibleProductCount={visibleProductCount}
/>
</div>
</div>

<Suspense fallback={null}>

  <ModalsPanel
    showToast={showToast}
    confirmAction={confirmAction}
    handleExportDatabase={handleExportDatabase}
    handleRestoreFyArchive={handleRestoreFyArchive}
    handleSendReminder={handleSendReminder}
    executeCustomReset={executeCustomReset}
    logAction={logAction}
    updateActiveCompanyFn={updateActiveCompanyFn}
    activeCompany={activeCompany}
  />
</Suspense>
{needsBackupPermission && (
  <BackupPermissionBanner
    needsBackupPermission={needsBackupPermission}
    backupDirHandle={backupDirHandle}
    onDismiss={() => setNeedsBackupPermission(false)}
    onShowToast={showToast}
    onSelectBackupDir={handleSelectBackupDir}
  />
)}

<Toaster toastQueue={toastQueue} dismissToast={dismissToast} dismissAllToasts={dismissAllToasts} pauseToast={pauseToast} resumeToast={resumeToast} />

</div>
);
}

export default App;
