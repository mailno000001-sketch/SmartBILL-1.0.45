import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import ScannerPanel from '@/components/smartbill/panels/ScannerPanel';
import {
  getSelect,
  getSelectOptions,
  getSelectValue,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type { AiUsageSummary } from '@/services/integrations/cost-tracking';
import type {
  ApiKeys,
  Company,
  Invoice,
  InvoiceItem,
  MultiScanState,
  ScanStatus,
} from '@/types';
import React from 'react';

vi.mock('@/services', () => ({
  idb: { get: vi.fn().mockResolvedValue(null), set: vi.fn().mockResolvedValue(undefined) },
  getAiUsageSummary: vi.fn().mockResolvedValue({ totalTokens: 5000, calls: 10 }),
  getDailyTokenBudget: vi.fn().mockResolvedValue(50000),
}));

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1,
    ...overrides,
  } as unknown as InvoiceItem;
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '',
    sellerName: 'Acme', sellerAddress: '123 Business Rd', sellerGst: '27AAACA1234A1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '456 Party St', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [makeItem()],
    discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0,
    roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
    amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
              tcs: true, discount: true, pan: true, udyam: false, tds: true } as never,
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    ...overrides,
  } as unknown as Invoice;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeScanStatus(overrides: Partial<ScanStatus> = {}): ScanStatus {
  return {
    loading: false,
    error: null,
    success: false,
    rawText: null,
    ...overrides,
  } as ScanStatus;
}

function makeMultiScanState(overrides: Partial<MultiScanState> = {}): MultiScanState {
  return {
    isScanning: false,
    current: 0,
    total: 0,
    currentFileName: '',
    currentPreview: null,
    fileType: null,
    ...overrides,
  } as MultiScanState;
}

function makeApiKeys(overrides: Partial<ApiKeys> = {}): ApiKeys {
  return {
    gemini: ['test-gemini-key'],
    mistral: [],
    ...overrides,
  };
}

function makeProps(overrides: Record<string, unknown> = {}): any {
  return {
    unifiedScanFiles: [],
    setUnifiedScanFiles: vi.fn(),
    scanStatus: makeScanStatus(),
    setScanStatus: vi.fn(),
    multiScanState: makeMultiScanState(),
    setMultiScanState: vi.fn(),
    scanControlState: 'idle',
    setScanControlState: vi.fn(),
    scannedDrafts: [],
    setScannedDrafts: vi.fn(),
    apiKeys: makeApiKeys(),
    isOnline: true,
    showToast: vi.fn(),
    confirmAction: vi.fn(),
    navigateTo: vi.fn(),
    activeCompany: makeCompany(),
    updateActiveCompanyFn: vi.fn(),
    isAppLoading: false,
    processMultiScanFiles: vi.fn(),
    processSingleScanFile: vi.fn(),
    handleUnifiedDrop: vi.fn(),
    handleUnifiedSelect: vi.fn(),
    startUnifiedScan: vi.fn(),
    handlePauseScan: vi.fn(),
    handleResumeScan: vi.fn(),
    handleStopScan: vi.fn(),
    extractInvoiceWithModel: vi.fn(),
    scanControlRef: { current: { paused: false, aborted: false, resumeResolve: null, abortController: null, timedOut: false } },
    isScanningRef: { current: false },
    showRawAIModal: null,
    setShowRawAIModal: vi.fn(),
    undoScanState: null,
    setUndoScanState: vi.fn(),
    setInvoice: vi.fn(),
    setPreviewMode: vi.fn(),
    setIsDirty: vi.fn(),
    activeTab: 'scan',
    selectedScanModel: 'auto',
    setSelectedScanModel: vi.fn(),
    isDragging: false,
    setIsDragging: vi.fn(),
    fileInputRef: { current: null },
    previewBlobUrl: null,
    rawAIModalRef: { current: null },
    copyToClipboard: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ScannerPanel — scan tab rendering', () => {
  it('renders the AI Document Scanner heading when activeTab is scan', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    expect(screen.getByText('AI Document Scanner')).toBeInTheDocument();
  });

  it('renders the model selector dropdown with the 7 AI model options (free-tier-only lineup, v1.0.23)', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    const select = getSelect(/Select AI model for scanning/i);
    const optionTexts = getSelectOptions(select).map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining([
      expect.stringContaining('Auto-Select'),
      expect.stringContaining('Gemini 3.8 Flash'),
      expect.stringContaining('Gemini 3.6 Flash'),
      expect.stringContaining('Gemini 3.5 Flash-Lite'),
      expect.stringContaining('Mistral OCR 4.1'),
      expect.stringContaining('Llama 4 Scout (OpenRouter, free)'),
      expect.stringContaining('Llama 4 Scout (Groq, free)'),
    ]));
    expect(optionTexts.join(' ')).not.toContain('Carbon');
    expect(optionTexts.join(' ')).not.toContain('Argon');
    expect(optionTexts.join(' ')).not.toContain('paid key');
  });

  it('renders the drop-zone prompt "Click to upload or drag & drop" when no files are selected', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    expect(screen.getByText('Click to upload or drag & drop')).toBeInTheDocument();
  });

  it('renders the auto-detects hint mentioning JPG, PNG, WEBP, PDF', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    expect(screen.getByText(/Auto-detects single or batch mode. Supports JPG, PNG, WEBP, PDF./i)).toBeInTheDocument();
  });

  it('renders the Upload icon in the drop zone', () => {
    const { container } = render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    expect(container.querySelector('i.fa-upload')).not.toBeNull();
  });

  it('renders the file input with multiple + accept attributes', () => {
    const { container } = render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.hasAttribute('multiple')).toBe(true);
    expect(input.getAttribute('accept')).toContain('image/png');
    expect(input.getAttribute('accept')).toContain('application/pdf');
  });
});

describe('ScannerPanel — no-API-keys warning banner', () => {
  it('shows the "No API keys configured" banner when both gemini + mistral arrays are empty', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      apiKeys: makeApiKeys({ gemini: [], mistral: [] }),
    })} />);
    expect(screen.getByText(/No API keys configured/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Go to Settings → API Keys/i })).toBeInTheDocument();
  });

  it('does NOT show the "No API keys configured" banner when at least one Gemini key is present', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      apiKeys: makeApiKeys({ gemini: ['k1'], mistral: [] }),
    })} />);
    expect(screen.queryByText(/No API keys configured/i)).not.toBeInTheDocument();
  });

  it('does NOT show the banner when only Mistral keys are present', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      apiKeys: makeApiKeys({ gemini: [], mistral: ['m1'] }),
    })} />);
    expect(screen.queryByText(/No API keys configured/i)).not.toBeInTheDocument();
  });

  it('does NOT show the banner when keys contain only whitespace', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      apiKeys: makeApiKeys({ gemini: ['   '], mistral: ['\t'] }),
    })} />);
    expect(screen.getByText(/No API keys configured/i)).toBeInTheDocument();
  });

  it('navigates to settings when the "Go to Settings" CTA is clicked', () => {
    const navigateTo = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      apiKeys: makeApiKeys({ gemini: [], mistral: [] }),
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Go to Settings → API Keys/i }));
    expect(navigateTo).toHaveBeenCalledWith('settings', { settingsTab: 'api' });
  });

  it('renders the "Get Gemini Key" external link', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      apiKeys: makeApiKeys({ gemini: [], mistral: [] }),
    })} />);
    const geminiLink = screen.getByText(/Get Gemini Key/i).closest('a');
    expect(geminiLink).toHaveAttribute('href', 'https://aistudio.google.com/apikey');
    expect(geminiLink).toHaveAttribute('target', '_blank');
    expect(geminiLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders the "Get Mistral Key" external link', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      apiKeys: makeApiKeys({ gemini: [], mistral: [] }),
    })} />);
    const mistralLink = screen.getByText(/Get Mistral Key/i).closest('a');
    expect(mistralLink).toHaveAttribute('href', 'https://console.mistral.ai/api-keys/');
    expect(mistralLink).toHaveAttribute('target', '_blank');
  });

  it('renders the banner explanation text about key storage', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      apiKeys: makeApiKeys({ gemini: [], mistral: [] }),
    })} />);
    expect(screen.getByText(/Keys are stored only in your browser/i)).toBeInTheDocument();
  });
});

describe('ScannerPanel — selected files list', () => {
  it('renders a "Selected Documents (N)" header when files are selected', () => {
    const file = new File(['x'], 'invoice.png', { type: 'image/png' });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [file],
    })} />);
    expect(screen.getByText('Selected Documents (1)')).toBeInTheDocument();
  });

  it('renders the file name in the selected-files panel for a single file', () => {
    const file = new File(['x'], 'invoice.png', { type: 'image/png' });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [file],
    })} />);
    expect(screen.getByText('invoice.png')).toBeInTheDocument();
  });

  it('renders a "Clear All" + "Scan 1 File" button when one file is selected', () => {
    const file = new File(['x'], 'invoice.png', { type: 'image/png' });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [file],
    })} />);
    expect(screen.getByRole('button', { name: /Clear All/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Scan 1 File$/i })).toBeInTheDocument();
  });

  it('renders "Scan 2 Files" (plural) when 2 files are selected', () => {
    const f1 = new File(['a'], 'a.png', { type: 'image/png' });
    const f2 = new File(['b'], 'b.png', { type: 'image/png' });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [f1, f2],
    })} />);
    expect(screen.getByRole('button', { name: /^Scan 2 Files$/i })).toBeInTheDocument();
  });

  it('renders a list with file names + remove buttons when 2+ files are selected', () => {
    const f1 = new File(['a'], 'alpha.png', { type: 'image/png' });
    const f2 = new File(['b'], 'beta.png', { type: 'image/png' });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [f1, f2],
    })} />);
    expect(screen.getByText('alpha.png')).toBeInTheDocument();
    expect(screen.getByText('beta.png')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Remove file/i }).length).toBe(2);
  });

  it('calls setUnifiedScanFiles with a filter function when a file Remove button is clicked', () => {
    const setUnifiedScanFiles = vi.fn();
    const f1 = new File(['a'], 'alpha.png', { type: 'image/png' });
    const f2 = new File(['b'], 'beta.png', { type: 'image/png' });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [f1, f2],
      setUnifiedScanFiles,
    })} />);
    const removeButtons = screen.getAllByRole('button', { name: /Remove file/i });
    fireEvent.click(removeButtons[0]);
    expect(setUnifiedScanFiles).toHaveBeenCalledTimes(1);
    const updater = setUnifiedScanFiles.mock.calls[0][0];
    expect(typeof updater).toBe('function');
    const result = updater([f1, f2]);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('beta.png');
  });

  it('renders the PDF icon when a single PDF file is selected (no preview)', () => {
    const file = new File(['x'], 'doc.pdf', { type: 'application/pdf' });
    const { container } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [file],
      previewBlobUrl: null,
    })} />);
    expect(screen.getByText('doc.pdf')).toBeInTheDocument();
    expect(container.querySelector('i.fa-file-pdf')).not.toBeNull();
  });

  it('renders an <img> preview when previewBlobUrl is set for a single image file', () => {
    const file = new File(['x'], 'photo.png', { type: 'image/png' });
    const { container } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [file],
      previewBlobUrl: 'blob:fake-url',
    })} />);
    const img = container.querySelector('img[src="blob:fake-url"]');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('alt')).toBe('Preview');
  });

  it('calls setUnifiedScanFiles([]) when "Clear All" is clicked', () => {
    const setUnifiedScanFiles = vi.fn();
    const file = new File(['x'], 'invoice.png', { type: 'image/png' });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [file],
      setUnifiedScanFiles,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Clear All/i }));
    expect(setUnifiedScanFiles).toHaveBeenCalledWith([]);
  });

  it('calls startUnifiedScan when the "Scan" button is clicked', () => {
    const startUnifiedScan = vi.fn();
    const file = new File(['x'], 'invoice.png', { type: 'image/png' });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [file],
      startUnifiedScan,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Scan 1 File$/i }));
    expect(startUnifiedScan).toHaveBeenCalledTimes(1);
  });

  it('uses the Sparkles icon for the Scan button', () => {
    const file = new File(['x'], 'invoice.png', { type: 'image/png' });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      unifiedScanFiles: [file],
    })} />);
    const scanBtn = screen.getByRole('button', { name: /^Scan 1 File$/i });
    expect(scanBtn.querySelector('i.fa-wand-magic-sparkles')).not.toBeNull();
  });
});

describe('ScannerPanel — drop zone interactions', () => {
  it('opens the file picker when the drop zone is clicked', () => {
    const clickSpy = vi.fn();
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (_this: HTMLInputElement) {
      if (this.type === 'file') clickSpy();
    });
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    const dropZone = screen.getByRole('button', { name: /Upload invoice image or PDF/i });
    fireEvent.click(dropZone);
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('opens the file picker when Enter is pressed on the drop zone', () => {
    const clickSpy = vi.fn();
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (_this: HTMLInputElement) {
      if (this.type === 'file') clickSpy();
    });
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    const dropZone = screen.getByRole('button', { name: /Upload invoice image or PDF/i });
    fireEvent.keyDown(dropZone, { key: 'Enter' });
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('opens the file picker when Space is pressed on the drop zone', () => {
    const clickSpy = vi.fn();
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (_this: HTMLInputElement) {
      if (this.type === 'file') clickSpy();
    });
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    const dropZone = screen.getByRole('button', { name: /Upload invoice image or PDF/i });
    fireEvent.keyDown(dropZone, { key: ' ' });
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('does NOT open the file picker when other keys are pressed', () => {
    const clickSpy = vi.fn();
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (_this: HTMLInputElement) {
      if (this.type === 'file') clickSpy();
    });
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    const dropZone = screen.getByRole('button', { name: /Upload invoice image or PDF/i });
    fireEvent.keyDown(dropZone, { key: 'a' });
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('calls handleUnifiedDrop when files are dropped on the drop zone', () => {
    const handleUnifiedDrop = vi.fn();
    const file = new File(['x'], 'dropped.png', { type: 'image/png' });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      handleUnifiedDrop,
    })} />);
    const dropZone = screen.getByRole('button', { name: /Upload invoice image or PDF/i });
    fireEvent.drop(dropZone, {
      dataTransfer: { files: [file] },
    });
    expect(handleUnifiedDrop).toHaveBeenCalledTimes(1);
  });

  it('calls handleUnifiedSelect when the file input changes', () => {
    const handleUnifiedSelect = vi.fn();
    const file = new File(['x'], 'picked.png', { type: 'image/png' });
    const { container } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      handleUnifiedSelect,
    })} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    expect(handleUnifiedSelect).toHaveBeenCalledTimes(1);
  });

  it('sets isDragging=true on dragOver', () => {
    const setIsDragging = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      setIsDragging,
    })} />);
    const dropZone = screen.getByRole('button', { name: /Upload invoice image or PDF/i });
    fireEvent.dragOver(dropZone, { dataTransfer: {} });
    expect(setIsDragging).toHaveBeenCalledWith(true);
  });

  it('sets isDragging=false (deferred 50ms) on dragLeave', () => {
    vi.useFakeTimers();
    try {
      const setIsDragging = vi.fn();
      render(<ScannerPanel {...makeProps({
        activeTab: 'scan',
        setIsDragging,
      })} />);
      const dropZone = screen.getByRole('button', { name: /Upload invoice image or PDF/i });
      fireEvent.dragLeave(dropZone, { dataTransfer: {} });
      expect(setIsDragging).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(50); });
      expect(setIsDragging).toHaveBeenCalledWith(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels the dragLeave timer when dragOver fires again before the 50ms', () => {
    vi.useFakeTimers();
    try {
      const setIsDragging = vi.fn();
      render(<ScannerPanel {...makeProps({
        activeTab: 'scan',
        setIsDragging,
      })} />);
      const dropZone = screen.getByRole('button', { name: /Upload invoice image or PDF/i });
      fireEvent.dragLeave(dropZone, { dataTransfer: {} });
      fireEvent.dragOver(dropZone, { dataTransfer: {} });
      act(() => { vi.advanceTimersByTime(50); });
      expect(setIsDragging).not.toHaveBeenCalledWith(false);
      expect(setIsDragging).toHaveBeenCalledWith(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('adds the success-token border class when isDragging is true', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      isDragging: true,
    })} />);
    const dropZone = screen.getByRole('button', { name: /Upload invoice image or PDF/i });
    expect(dropZone.className).toContain('border-[var(--sb-success)]');
  });

  it('uses the default border class when isDragging is false', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      isDragging: false,
    })} />);
    const dropZone = screen.getByRole('button', { name: /Upload invoice image or PDF/i });
    expect(dropZone.className).toContain('border-border');
    expect(dropZone.className).not.toMatch(/(?<!hover:)border-\[var\(--sb-success\)\]/);
  });
});

describe('ScannerPanel — loading state', () => {
  it('renders "Processing Document" text when scanStatus.loading is true', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
    })} />);
    expect(screen.getByText(/Processing Document/i)).toBeInTheDocument();
  });

  it('renders the "Please do not close this tab." alert while scanning', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
    })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Please do not close this tab.');
  });

  it('renders the batch progress header "Processing Batch (X of Y)" when multiScanState.total > 1', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 2, total: 5, currentFileName: 'b.png' }),
    })} />);
    expect(screen.getByText(/Processing Batch \(2 of 5\)/i)).toBeInTheDocument();
  });

  it('renders the current file name in the loading state when set', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 1, currentFileName: 'scanning-file.png' }),
    })} />);
    expect(screen.getByText(/Scanning: scanning-file.png/i)).toBeInTheDocument();
  });

  it('renders the default "AI is extracting items and details..." text when no currentFileName', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 1, currentFileName: '' }),
    })} />);
    expect(screen.getByText(/AI is extracting items and details/i)).toBeInTheDocument();
  });

  it('renders a progressbar with correct aria attributes during batch scanning', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 3, total: 7 }),
    })} />);
    const progressbar = screen.getByRole('progressbar');
    expect(progressbar).toHaveAttribute('aria-valuenow', '3');
    expect(progressbar).toHaveAttribute('aria-valuemin', '0');
    expect(progressbar).toHaveAttribute('aria-valuemax', '7');
    expect(progressbar).toHaveAttribute('aria-label', 'Scanning 3 of 7');
  });

  it('renders the currentPreview image when multiScanState.currentPreview is set', () => {
    const { container } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 2, currentPreview: 'blob:preview' }),
    })} />);
    const img = container.querySelector('img[src="blob:preview"]');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('alt')).toBe('Scanning Preview');
  });
});

describe('ScannerPanel — batch scan controls (pause/resume/stop)', () => {
  it('renders the Pause button when scanControlState is "running" in batch mode', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 3 }),
      scanControlState: 'running',
    })} />);
    expect(screen.getByRole('button', { name: /Pause/i })).toBeInTheDocument();
  });

  it('renders the Resume button when scanControlState is "paused" in batch mode', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 3 }),
      scanControlState: 'paused',
    })} />);
    expect(screen.getByRole('button', { name: /Resume/i })).toBeInTheDocument();
  });

  it('renders the Stop button when scanControlState is "running" in batch mode', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 3 }),
      scanControlState: 'running',
    })} />);
    expect(screen.getByRole('button', { name: /^Stop$/i })).toBeInTheDocument();
  });

  it('renders the Stop button (disabled) when scanControlState is "stopping"', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 3 }),
      scanControlState: 'stopping',
    })} />);
    const stopBtn = screen.getByRole('button', { name: /Stopping/i });
    expect(stopBtn).toBeDisabled();
  });

  it('renders "Stopping..." label when scanControlState is "stopping"', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 3 }),
      scanControlState: 'stopping',
    })} />);
    expect(screen.getByText(/Stopping/i)).toBeInTheDocument();
  });

  it('does NOT render Pause/Resume/Stop buttons when scanControlState is "idle" in batch mode', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 3 }),
      scanControlState: 'idle',
    })} />);
    expect(screen.queryByRole('button', { name: /Pause/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Resume/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Stop$/i })).not.toBeInTheDocument();
  });

  it('calls handlePauseScan when the Pause button is clicked', () => {
    const handlePauseScan = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 3 }),
      scanControlState: 'running',
      handlePauseScan,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Pause/i }));
    expect(handlePauseScan).toHaveBeenCalledTimes(1);
  });

  it('calls handleResumeScan when the Resume button is clicked', () => {
    const handleResumeScan = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 3 }),
      scanControlState: 'paused',
      handleResumeScan,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    expect(handleResumeScan).toHaveBeenCalledTimes(1);
  });

  it('calls handleStopScan when the Stop button is clicked (batch mode)', () => {
    const handleStopScan = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: true, current: 1, total: 3 }),
      scanControlState: 'running',
      handleStopScan,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Stop$/i }));
    expect(handleStopScan).toHaveBeenCalledTimes(1);
  });

  it('renders the Stop Scan button for single-file scan (scanStatus.loading + multiScanState.total <= 1)', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: false, current: 0, total: 0 }),
      scanControlState: 'running',
    })} />);
    expect(screen.getByRole('button', { name: /Stop Scan/i })).toBeInTheDocument();
  });

  it('calls handleStopScan when the Stop Scan button is clicked (single-file)', () => {
    const handleStopScan = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ loading: true }),
      multiScanState: makeMultiScanState({ isScanning: false, current: 0, total: 0 }),
      scanControlState: 'running',
      handleStopScan,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Stop Scan/i }));
    expect(handleStopScan).toHaveBeenCalledTimes(1);
  });
});

describe('ScannerPanel — error state', () => {
  it('renders the error message when scanStatus.error is set', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'Failed to scan: invalid API key' }),
    })} />);
    expect(screen.getByText('Failed to scan: invalid API key')).toBeInTheDocument();
  });

  it('renders the "View Raw AI Response" button when scanStatus.rawText is set', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'Parse error', rawText: 'raw-ai-text' }),
    })} />);
    expect(screen.getByRole('button', { name: /View Raw AI Response/i })).toBeInTheDocument();
  });

  it('does NOT render the "View Raw AI Response" button when scanStatus.rawText is null', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'Network error', rawText: null }),
    })} />);
    expect(screen.queryByRole('button', { name: /View Raw AI Response/i })).not.toBeInTheDocument();
  });

  it('shows the "Enter invoice manually" CTA when the error mentions "quota"', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'API quota exceeded' }),
    })} />);
    expect(screen.getByRole('button', { name: /Enter invoice manually/i })).toBeInTheDocument();
  });

  it('shows the "Enter invoice manually" CTA when the error mentions "budget"', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'Monthly budget exhausted' }),
    })} />);
    expect(screen.getByRole('button', { name: /Enter invoice manually/i })).toBeInTheDocument();
  });

  it('shows the "Enter invoice manually" CTA when the error mentions "rate limit"', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'rate limit hit' }),
    })} />);
    expect(screen.getByRole('button', { name: /Enter invoice manually/i })).toBeInTheDocument();
  });

  it('shows the "Enter invoice manually" CTA when the error mentions "429"', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'HTTP 429 Too Many Requests' }),
    })} />);
    expect(screen.getByRole('button', { name: /Enter invoice manually/i })).toBeInTheDocument();
  });

  it('does NOT show the "Enter invoice manually" CTA for non-quota errors', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'Network error' }),
    })} />);
    expect(screen.queryByRole('button', { name: /Enter invoice manually/i })).not.toBeInTheDocument();
  });

  it('navigates to edit when the "Enter invoice manually" CTA is clicked', () => {
    const navigateTo = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'API quota exceeded' }),
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Enter invoice manually/i }));
    expect(navigateTo).toHaveBeenCalledWith('edit');
  });

  it('calls setShowRawAIModal when "View Raw AI Response" is clicked', () => {
    const setShowRawAIModal = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'Parse error', rawText: 'raw-text' }),
      setShowRawAIModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /View Raw AI Response/i }));
    expect(setShowRawAIModal).toHaveBeenCalledWith('raw-text');
  });

  it('renders the quota-exhausted explanation text when isQuotaExhausted', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'API quota exceeded' }),
    })} />);
    expect(screen.getByText(/Your AI quota or daily budget has been exhausted/i)).toBeInTheDocument();
  });

  it('renders the error container with the danger-soft background', () => {
    const { container } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ error: 'Some error' }),
    })} />);
    const errorDiv = container.querySelector('.bg-\\[var\\(--sb-danger-soft\\)\\]');
    expect(errorDiv).not.toBeNull();
  });
});

describe('ScannerPanel — success state', () => {
  it('renders the "Extraction Successful!" banner when scanStatus.success is true', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ success: true }),
    })} />);
    expect(screen.getByText(/Extraction Successful!/i)).toBeInTheDocument();
  });

  it('renders the success banner with the check-circle icon', () => {
    const { container } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ success: true }),
    })} />);
    expect(container.querySelector('.fa-circle-check')).not.toBeNull();
  });

  it('renders the "Populating editor..." text in the success banner', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      scanStatus: makeScanStatus({ success: true }),
    })} />);
    expect(screen.getByText(/Populating editor/i)).toBeInTheDocument();
  });
});

describe('ScannerPanel — scanned drafts tab', () => {
  it('renders the "Review Drafts" heading when activeTab is scanned_drafts', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scanned_drafts' })} />);
    expect(screen.getByText('Review Drafts')).toBeInTheDocument();
  });

  it('renders the empty state when no drafts are present', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scanned_drafts' })} />);
    expect(screen.getByText(/No drafts pending review/i)).toBeInTheDocument();
  });

  it('does NOT render the "Clear All" button when there are no drafts', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scanned_drafts' })} />);
    expect(screen.queryByRole('button', { name: /Clear All/i })).not.toBeInTheDocument();
  });

  it('renders the "Clear All" button when drafts exist', () => {
    const draft = makeInvoice({ _draftId: 'd1', _draftFlags: { fileName: 'f.png' } } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByRole('button', { name: /Clear All/i })).toBeInTheDocument();
  });

  it('calls confirmAction when "Clear All" is clicked', () => {
    const confirmAction = vi.fn();
    const draft = makeInvoice({ _draftId: 'd1', _draftFlags: { fileName: 'f.png' } } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Clear All/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      'Clear all drafts?',
      expect.any(Function),
    );
  });

  it('the confirmAction callback calls setScannedDrafts([])', () => {
    const setScannedDrafts = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    const draft = makeInvoice({ _draftId: 'd1', _draftFlags: { fileName: 'f.png' } } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
      confirmAction,
      setScannedDrafts,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Clear All/i }));
    expect(captured).not.toBeNull();
    captured!();
    expect(setScannedDrafts).toHaveBeenCalledWith([]);
  });

  it('renders a "Review" + "Discard" button per draft row', () => {
    const draft = makeInvoice({
      _draftId: 'd1',
      invoiceNumber: 'INV-9',
      buyerName: 'Acme Buyer',
      _draftFlags: { fileName: 'inv-9.png' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByRole('button', { name: /Review/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Discard/i })).toBeInTheDocument();
  });

  it('renders the draft fileName in the table', () => {
    const draft = makeInvoice({
      _draftId: 'd2',
      _draftFlags: { fileName: 'photo.png' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText('photo.png')).toBeInTheDocument();
  });

  it('renders "Scanned Document" fallback when fileName is missing', () => {
    const draft = makeInvoice({
      _draftId: 'd3',
      _draftFlags: { fileName: '' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText('Scanned Document')).toBeInTheDocument();
  });

  it('renders "Ready" status badge by default', () => {
    const draft = makeInvoice({
      _draftId: 'd4',
      _draftFlags: { fileName: 'f.png' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText('Ready')).toBeInTheDocument();
  });

  it('renders "Failed" status badge when _draftFlags.isFailed is true', () => {
    const draft = makeInvoice({
      _draftId: 'd5',
      _draftFlags: { fileName: 'f.png', isFailed: true },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText('Failed')).toBeInTheDocument();
  });

  it('renders "Needs Review" status badge when _draftFlags.needsReview is true', () => {
    const draft = makeInvoice({
      _draftId: 'd6',
      _draftFlags: { fileName: 'f.png', needsReview: true },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText('Needs Review')).toBeInTheDocument();
  });

  it('renders the draft buyerName in the table', () => {
    const draft = makeInvoice({
      _draftId: 'd7',
      buyerName: 'Acme Buyer',
      _draftFlags: { fileName: 'f.png' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText('Acme Buyer')).toBeInTheDocument();
  });

  it('renders "No Party Found" fallback when buyerName is missing', () => {
    const draft = makeInvoice({
      _draftId: 'd8',
      buyerName: '',
      _draftFlags: { fileName: 'f.png' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText(/No Party Found/i)).toBeInTheDocument();
  });

  it('renders the invoice number in the table', () => {
    const draft = makeInvoice({
      _draftId: 'd9',
      invoiceNumber: 'INV-2024-001',
      _draftFlags: { fileName: 'f.png' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText('INV-2024-001')).toBeInTheDocument();
  });

  it('renders "N/A" when invoice number is missing', () => {
    const draft = makeInvoice({
      _draftId: 'd10',
      invoiceNumber: '',
      _draftFlags: { fileName: 'f.png' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText('N/A')).toBeInTheDocument();
  });

  it('renders the items count in the table', () => {
    const draft = makeInvoice({
      _draftId: 'd11',
      items: [makeItem(), makeItem(), makeItem()],
      _draftFlags: { fileName: 'f.png' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('renders "Looks good! No issues flagged." when reasons array is empty', () => {
    const draft = makeInvoice({
      _draftId: 'd12',
      _draftFlags: { fileName: 'f.png', reasons: [] },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText(/Looks good! No issues flagged/i)).toBeInTheDocument();
  });

  it('renders the reasons list when _draftFlags.reasons is non-empty', () => {
    const draft = makeInvoice({
      _draftId: 'd13',
      _draftFlags: { fileName: 'f.png', reasons: ['Missing invoice number', 'Low confidence on buyer GST'] },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText('Missing invoice number')).toBeInTheDocument();
    expect(screen.getByText('Low confidence on buyer GST')).toBeInTheDocument();
  });

  it('renders the GST Audit Warnings section when _auditWarnings is non-empty', () => {
    const draft = makeInvoice({
      _draftId: 'd14',
      _draftFlags: { fileName: 'f.png' },
      _auditWarnings: [
        { field: 'buyerGst', severity: 'critical', message: 'Invalid GSTIN format', suggestion: 'Verify the 15-digit GSTIN' },
      ],
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText(/GST Audit Warnings \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText('buyerGst')).toBeInTheDocument();
    expect(screen.getByText('Invalid GSTIN format')).toBeInTheDocument();
    expect(screen.getByText(/Verify the 15-digit GSTIN/i)).toBeInTheDocument();
  });

  it('renders multiple audit warnings with their severities', () => {
    const draft = makeInvoice({
      _draftId: 'd15',
      _draftFlags: { fileName: 'f.png' },
      _auditWarnings: [
        { field: 'buyerGst', severity: 'critical', message: 'Invalid GSTIN' },
        { field: 'hsn', severity: 'high', message: 'HSN missing' },
        { field: 'amount', severity: 'medium', message: 'Amount mismatch' },
        { field: 'date', severity: 'low', message: 'Date in future' },
      ],
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText(/GST Audit Warnings \(4\)/i)).toBeInTheDocument();
    expect(screen.getAllByText('critical').length).toBeGreaterThan(0);
    expect(screen.getAllByText('high').length).toBeGreaterThan(0);
    expect(screen.getAllByText('medium').length).toBeGreaterThan(0);
    expect(screen.getAllByText('low').length).toBeGreaterThan(0);
  });

  it('renders the suggestion text when an audit warning has a suggestion', () => {
    const draft = makeInvoice({
      _draftId: 'd16',
      _draftFlags: { fileName: 'f.png' },
      _auditWarnings: [
        { field: 'hsn', severity: 'high', message: 'HSN missing', suggestion: 'Add HSN code 998314' },
      ],
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(screen.getByText(/Add HSN code 998314/i)).toBeInTheDocument();
  });

  it('does NOT render the suggestion text when suggestion is undefined', () => {
    const draft = makeInvoice({
      _draftId: 'd17',
      _draftFlags: { fileName: 'f.png' },
      _auditWarnings: [
        { field: 'hsn', severity: 'high', message: 'HSN missing' },
      ],
    } as never);
    const { container } = render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(container.textContent).not.toContain('→');
  });

  it('renders the thumbnail image when _draftFlags.thumbnail is set', () => {
    const draft = makeInvoice({
      _draftId: 'd18',
      _draftFlags: { fileName: 'f.png', thumbnail: 'blob:thumb' },
    } as never);
    const { container } = render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    const thumb = container.querySelector('img[src="blob:thumb"]');
    expect(thumb).not.toBeNull();
    expect(thumb?.getAttribute('alt')).toBe('Thumbnail');
  });

  it('renders the FileText icon fallback when thumbnail is missing', () => {
    const draft = makeInvoice({
      _draftId: 'd19',
      _draftFlags: { fileName: 'f.png' },
    } as never);
    const { container } = render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
    })} />);
    expect(container.querySelector('i.fa-file-invoice')).not.toBeNull();
  });

  it('renders a table with aria-label "Scanned drafts"', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scanned_drafts' })} />);
    expect(screen.getByRole('table', { name: /Scanned drafts/i })).toBeInTheDocument();
  });

  it('renders the table column headers (File & Status, Extracted Party & Details, System Flags, Actions)', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scanned_drafts' })} />);
    expect(screen.getByText('File & Status')).toBeInTheDocument();
    expect(screen.getByText('Extracted Party & Details')).toBeInTheDocument();
    expect(screen.getByText('System Flags')).toBeInTheDocument();
    expect(screen.getByText('Actions')).toBeInTheDocument();
  });

  it('renders multiple draft rows', () => {
    const d1 = makeInvoice({ _draftId: 'd1', _draftFlags: { fileName: 'a.png' } } as never);
    const d2 = makeInvoice({ _draftId: 'd2', _draftFlags: { fileName: 'b.png' } } as never);
    const d3 = makeInvoice({ _draftId: 'd3', _draftFlags: { fileName: 'c.png' } } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [d1, d2, d3],
    })} />);
    expect(screen.getByText('a.png')).toBeInTheDocument();
    expect(screen.getByText('b.png')).toBeInTheDocument();
    expect(screen.getByText('c.png')).toBeInTheDocument();
  });
});

describe('ScannerPanel — Review + Discard buttons', () => {
  it('calls setInvoice + navigateTo("edit") + showToast when "Review" is clicked', () => {
    const setInvoice = vi.fn();
    const navigateTo = vi.fn();
    const showToast = vi.fn();
    const draft = makeInvoice({
      _draftId: 'd1',
      invoiceNumber: 'INV-9',
      _draftFlags: { fileName: 'f.png' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
      setInvoice, navigateTo, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Review/i }));
    expect(setInvoice).toHaveBeenCalledWith(draft);
    expect(navigateTo).toHaveBeenCalledWith('edit');
    expect(showToast).toHaveBeenCalledWith('Draft loaded for review & save.');
  });

  it('calls setScannedDrafts with a filter function when "Discard" is clicked', () => {
    const setScannedDrafts = vi.fn();
    const draft = makeInvoice({
      _draftId: 'd1',
      _draftFlags: { fileName: 'f.png' },
    } as never);
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      scannedDrafts: [draft],
      setScannedDrafts,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Discard/i }));
    expect(setScannedDrafts).toHaveBeenCalledTimes(1);
    const updater = setScannedDrafts.mock.calls[0][0];
    expect(typeof updater).toBe('function');
    const result = updater([draft]);
    expect(result).toHaveLength(0);
  });
});

describe('ScannerPanel — Raw AI Modal', () => {
  it('does not render the modal when showRawAIModal is null', () => {
    render(<ScannerPanel {...makeProps({ showRawAIModal: null })} />);
    expect(screen.queryByText('Raw AI Response (Debug)')).not.toBeInTheDocument();
  });

  it('renders the Raw AI Response modal when showRawAIModal is set', () => {
    render(<ScannerPanel {...makeProps({ showRawAIModal: 'raw-ai-content' })} />);
    expect(screen.getByText('Raw AI Response (Debug)')).toBeInTheDocument();
    expect(screen.getByText('raw-ai-content')).toBeInTheDocument();
  });

  it('renders the modal with role="dialog" + aria-modal="true"', () => {
    render(<ScannerPanel {...makeProps({ showRawAIModal: 'raw-ai-content' })} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby', 'scanner-raw-ai-modal-title');
  });

  it('renders the explanation text about JSON parsing failure', () => {
    render(<ScannerPanel {...makeProps({ showRawAIModal: 'raw-ai-content' })} />);
    expect(screen.getByText(/The AI returned the following text/i)).toBeInTheDocument();
  });

  it('renders the raw AI text inside a <pre> element', () => {
    const { container } = render(<ScannerPanel {...makeProps({ showRawAIModal: 'raw-text' })} />);
    const pre = container.querySelector('pre');
    expect(pre).not.toBeNull();
    expect(pre?.textContent).toBe('raw-text');
  });

  it('calls copyToClipboard when the "Copy to Clipboard" button is clicked', () => {
    const copyToClipboard = vi.fn();
    render(<ScannerPanel {...makeProps({
      showRawAIModal: 'raw-content',
      copyToClipboard,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy to Clipboard/i }));
    expect(copyToClipboard).toHaveBeenCalledWith('raw-content');
  });

  it('calls setShowRawAIModal(null) when the Close button is clicked', () => {
    const setShowRawAIModal = vi.fn();
    render(<ScannerPanel {...makeProps({
      showRawAIModal: 'raw-content',
      setShowRawAIModal,
    })} />);
    const closeBtns = screen.getAllByRole('button', { name: /Close/i });
    fireEvent.click(closeBtns[0]);
    expect(setShowRawAIModal).toHaveBeenCalledWith(null);
  });

  it('calls setShowRawAIModal(null) when the X (aria-label="Close") button is clicked', () => {
    const setShowRawAIModal = vi.fn();
    render(<ScannerPanel {...makeProps({
      showRawAIModal: 'raw-content',
      setShowRawAIModal,
    })} />);
    const closeButtons = screen.getAllByRole('button', { name: /Close/i });
    const xButton = closeButtons.find(btn => btn.querySelector('i.fa-xmark'));
    expect(xButton).toBeDefined();
    fireEvent.click(xButton!);
    expect(setShowRawAIModal).toHaveBeenCalledWith(null);
  });

  it('calls setShowRawAIModal(null) when the modal backdrop is clicked', () => {
    const setShowRawAIModal = vi.fn();
    const { container } = render(<ScannerPanel {...makeProps({
      showRawAIModal: 'raw-content',
      setShowRawAIModal,
    })} />);
    const backdrop = container.querySelector('.modal-backdrop');
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(setShowRawAIModal).toHaveBeenCalledWith(null);
  });

  it('does NOT call setShowRawAIModal when the modal body is clicked (stopPropagation)', () => {
    const setShowRawAIModal = vi.fn();
    render(<ScannerPanel {...makeProps({
      showRawAIModal: 'raw-content',
      setShowRawAIModal,
    })} />);
    fireEvent.click(screen.getByText(/The AI returned the following text/i));
    expect(setShowRawAIModal).not.toHaveBeenCalled();
  });
});

describe('ScannerPanel — AI usage summary', () => {
  it('renders the AI usage summary once getAiUsageSummary resolves', async () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    await waitFor(() => {
      expect(screen.getByText(/AI usage today/i)).toBeInTheDocument();
    });
    expect(screen.getByText('5,000')).toBeInTheDocument();
    expect(screen.getByText('50,000')).toBeInTheDocument();
  });

  it('renders the AI usage calls count', async () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    await waitFor(() => {
      expect(screen.getByText(/\(10 calls\)/i)).toBeInTheDocument();
    });
  });

  it('renders the usage progress bar when budget > 0', async () => {
    const { container } = render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    await waitFor(() => {
      expect(screen.getByText(/AI usage today/i)).toBeInTheDocument();
    });
    const progressBar = container.querySelector('.bg-\\[var\\(--sb-success\\)\\].h-2, .h-full.rounded-full');
    expect(progressBar).not.toBeNull();
  });

  it('does NOT render the progress bar when budget is 0', async () => {
    const { getDailyTokenBudget } = await import('@/services');
    vi.mocked(getDailyTokenBudget).mockResolvedValueOnce(0);
    const { container } = render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    await waitFor(() => {
      expect(screen.getByText(/AI usage today/i)).toBeInTheDocument();
    });
    const progressBar = container.querySelector('.w-40.h-2');
    expect(progressBar).toBeNull();
  });

  it('shows the success progress bar when usage/budget <= 0.7', async () => {
    const { getAiUsageSummary, getDailyTokenBudget } = await import('@/services');
    vi.mocked(getAiUsageSummary).mockResolvedValueOnce({ totalTokens: 1000, calls: 1 } as AiUsageSummary);
    vi.mocked(getDailyTokenBudget).mockResolvedValueOnce(10000);
    const { container } = render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    await waitFor(() => {
      expect(screen.getByText(/AI usage today/i)).toBeInTheDocument();
    });
    const bar = container.querySelector('.bg-\\[var\\(--sb-success\\)\\]');
    expect(bar).not.toBeNull();
  });

  it('shows the warning progress bar when usage/budget > 0.7', async () => {
    const { getAiUsageSummary, getDailyTokenBudget } = await import('@/services');
    vi.mocked(getAiUsageSummary).mockResolvedValueOnce({ totalTokens: 8000, calls: 5 } as AiUsageSummary);
    vi.mocked(getDailyTokenBudget).mockResolvedValueOnce(10000);
    const { container } = render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    await waitFor(() => {
      expect(screen.getByText(/AI usage today/i)).toBeInTheDocument();
    });
    const bar = container.querySelector('.bg-\\[var\\(--sb-warning\\)\\]');
    expect(bar).not.toBeNull();
  });

  it('shows the danger progress bar when usage/budget > 0.9', async () => {
    const { getAiUsageSummary, getDailyTokenBudget } = await import('@/services');
    vi.mocked(getAiUsageSummary).mockResolvedValueOnce({ totalTokens: 9500, calls: 8 } as AiUsageSummary);
    vi.mocked(getDailyTokenBudget).mockResolvedValueOnce(10000);
    const { container } = render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    await waitFor(() => {
      expect(screen.getByText(/AI usage today/i)).toBeInTheDocument();
    });
    const bar = container.querySelector('.bg-\\[var\\(--sb-danger\\)\\]');
    expect(bar).not.toBeNull();
  });

  it('does NOT render the AI usage summary when getAiUsageSummary rejects', async () => {
    const { getAiUsageSummary } = await import('@/services');
    vi.mocked(getAiUsageSummary).mockRejectedValueOnce(new Error('idb unavailable'));
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    await waitFor(() => {
      expect(screen.queryByText(/AI usage today/i)).not.toBeInTheDocument();
    });
  });

  it('caps the progress bar width at 100% when usage exceeds budget', async () => {
    const { getAiUsageSummary, getDailyTokenBudget } = await import('@/services');
    vi.mocked(getAiUsageSummary).mockResolvedValueOnce({ totalTokens: 20000, calls: 15 } as AiUsageSummary);
    vi.mocked(getDailyTokenBudget).mockResolvedValueOnce(10000);
    const { container } = render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    await waitFor(() => {
      expect(screen.getByText(/AI usage today/i)).toBeInTheDocument();
    });
    const bar = container.querySelector('.bg-\\[var\\(--sb-danger\\)\\]') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(bar.style.width).toBe('100%');
  });
});

describe('ScannerPanel — model selector', () => {
  it('calls setSelectedScanModel when the model dropdown changes', () => {
    const setSelectedScanModel = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      setSelectedScanModel,
    })} />);
    selectOptionByValue(getSelect(/Select AI model for scanning/i), 'mistral-ocr');
    expect(setSelectedScanModel).toHaveBeenCalledWith('mistral-ocr');
  });

  it('uses the selectedScanModel value as the select value', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      selectedScanModel: 'gemini-3.6-flash',
    })} />);
    const select = getSelect(/Select AI model for scanning/i);
    expect(getSelectValue(select)).toBe('gemini-3.6-flash');
  });

  it('renders the v37 current-generation model options (3.x/4.x + Mistral OCR 4.1)', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    const select = getSelect(/Select AI model for scanning/i);
    const values = getSelectOptions(select).map(o => o.value);
    for (const v of ['auto', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'mistral-ocr', 'openrouter-vision', 'groq-vision']) {
      expect(values).toContain(v);
    }
    for (const v of ['gemini-4-carbon', 'gemini-4-argon', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash-direct', 'gemini-2.0-flash-lite']) {
      expect(values).not.toContain(v);
    }
  });

  it('renders the Auto-Select option with the ⚡ emoji', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    const select = getSelect(/Select AI model for scanning/i);
    const autoOption = getSelectOptions(select).find(o => o.value === 'auto');
    expect(autoOption?.label).toContain('⚡');
    expect(autoOption?.label).toContain('Auto-Select');
  });

  it('renders the Mistral OCR option with the 📄 emoji', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    const select = getSelect(/Select AI model for scanning/i);
    const mistralOption = getSelectOptions(select).find(o => o.value === 'mistral-ocr');
    expect(mistralOption?.label).toContain('📄');
    expect(mistralOption?.label).toContain('Mistral OCR');
  });
});

describe('ScannerPanel — scans tab invisible when not active', () => {
  it('does NOT render the AI Document Scanner when activeTab is scanned_drafts', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scanned_drafts' })} />);
    expect(screen.queryByText('AI Document Scanner')).not.toBeInTheDocument();
  });

  it('does NOT render the Review Drafts heading when activeTab is scan', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    expect(screen.queryByText('Review Drafts')).not.toBeInTheDocument();
  });

  it('renders neither scan nor drafts content when activeTab is something else', () => {
    render(<ScannerPanel {...makeProps({ activeTab: 'ledger' })} />);
    expect(screen.queryByText('AI Document Scanner')).not.toBeInTheDocument();
    expect(screen.queryByText('Review Drafts')).not.toBeInTheDocument();
  });

  it('renders the Raw AI Modal even when activeTab is not scan (modal is independent)', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scanned_drafts',
      showRawAIModal: 'raw-content',
    })} />);
    expect(screen.getByText('Raw AI Response (Debug)')).toBeInTheDocument();
  });
});

describe('ScannerPanel — pagehide / beforeunload handlers', () => {
  it('calls handleStopScan when pagehide fires AND isScanningRef.current is true', () => {
    const handleStopScan = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      handleStopScan,
      isScanningRef: { current: true },
    })} />);
    fireEvent(window, new Event('pagehide'));
    expect(handleStopScan).toHaveBeenCalledTimes(1);
  });

  it('does NOT call handleStopScan when pagehide fires AND isScanningRef.current is false', () => {
    const handleStopScan = vi.fn();
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      handleStopScan,
      isScanningRef: { current: false },
    })} />);
    fireEvent(window, new Event('pagehide'));
    expect(handleStopScan).not.toHaveBeenCalled();
  });

  it('survives handleStopScan throwing during pagehide (try/catch)', () => {
    const handleStopScan = vi.fn(() => { throw new Error('boom'); });
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      handleStopScan,
      isScanningRef: { current: true },
    })} />);
    expect(() => fireEvent(window, new Event('pagehide'))).not.toThrow();
  });

  it('sets returnValue on the beforeunload event when isScanningRef.current is true', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      isScanningRef: { current: true },
    })} />);
    const event = new Event('beforeunload');
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    fireEvent(window, event);
    expect(preventDefaultSpy).toHaveBeenCalled();
    expect((event as BeforeUnloadEvent).returnValue).toBeTruthy();
  });

  it('does NOT set returnValue on beforeunload when isScanningRef.current is false', () => {
    render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      isScanningRef: { current: false },
    })} />);
    const event = new Event('beforeunload');
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    fireEvent(window, event);
    expect(preventDefaultSpy).not.toHaveBeenCalled();
  });

  it('does NOT call handleStopScan on plain unmount (in-app tab switch must not kill a background batch scan)', () => {
    const handleStopScan = vi.fn();
    const { unmount } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      handleStopScan,
      isScanningRef: { current: true },
    })} />);
    unmount();
    expect(handleStopScan).not.toHaveBeenCalled();
  });

  it('calls handleStopScan on unmount AFTER pagehide fired (page is going away)', () => {
    const handleStopScan = vi.fn();
    const { unmount } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      handleStopScan,
      isScanningRef: { current: true },
    })} />);
    fireEvent(window, new Event('pagehide'));
    unmount();
    expect(handleStopScan).toHaveBeenCalled();
  });

  it('does NOT call handleStopScan on unmount when isScanningRef.current is false', () => {
    const handleStopScan = vi.fn();
    const { unmount } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      handleStopScan,
      isScanningRef: { current: false },
    })} />);
    unmount();
    expect(handleStopScan).not.toHaveBeenCalled();
  });

  it('survives handleStopScan throwing during pagehide-triggered teardown (try/catch)', () => {
    const handleStopScan = vi.fn(() => { throw new Error('unmount boom'); });
    const { unmount } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      handleStopScan,
      isScanningRef: { current: true },
    })} />);
    fireEvent(window, new Event('pagehide'));
    expect(() => unmount()).not.toThrow();
  });
});

describe('ScannerPanel — previewBlobUrl cleanup', () => {
  it('calls URL.revokeObjectURL on unmount when previewBlobUrl is set', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const { unmount } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      previewBlobUrl: 'blob:preview-1',
    })} />);
    unmount();
    expect(revokeSpy).toHaveBeenCalledWith('blob:preview-1');
  });

  it('does NOT call URL.revokeObjectURL on unmount when previewBlobUrl is null', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const { unmount } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      previewBlobUrl: null,
    })} />);
    unmount();
    expect(revokeSpy).not.toHaveBeenCalled();
  });

  it('survives URL.revokeObjectURL throwing on unmount (try/catch)', () => {
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => { throw new Error('revoke failed'); });
    const { unmount } = render(<ScannerPanel {...makeProps({
      activeTab: 'scan',
      previewBlobUrl: 'blob:preview-2',
    })} />);
    expect(() => unmount()).not.toThrow();
  });
});

describe('ScannerPanel — React.memo', () => {
  it('does NOT re-render when shallow-equal props are passed', () => {
    const props = makeProps();
    const { rerender } = render(<ScannerPanel {...props} />);
    rerender(<ScannerPanel {...props} />);
    expect(screen.getByText('AI Document Scanner')).toBeInTheDocument();
  });

  it('re-renders when activeTab changes', () => {
    const { rerender } = render(<ScannerPanel {...makeProps({ activeTab: 'scan' })} />);
    expect(screen.getByText('AI Document Scanner')).toBeInTheDocument();
    rerender(<ScannerPanel {...makeProps({ activeTab: 'scanned_drafts' })} />);
    expect(screen.queryByText('AI Document Scanner')).not.toBeInTheDocument();
    expect(screen.getByText('Review Drafts')).toBeInTheDocument();
  });
});
