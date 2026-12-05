'use client';

// + Raw AI Modal + Review Drafts render code splits into a separate Webpack
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icons, EmptyState, EmptyTableState } from '@/components/Common';
import { GeminiLogo, MistralLogo } from '../BrandLogos';
import { getAiUsageSummary, getDailyTokenBudget } from '@/services';
import type {
  ApiKeys,
  Company,
  Invoice,
  MultiScanState,
  ScanStatus,
} from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';
import { isProxyAvailable } from '@/services/ai-proxy-client';
import {
  getScanModelCatalog, isCatalogStale, refreshScanModelCatalog,
  OPENROUTER_SCAN_MODEL_ID, GROQ_SCAN_MODEL_ID,
  type ModelCatalog,
} from '@/services/ai-models';
import { useScanStore } from '../useScanStore';

interface AuditWarning {
  field: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  message: string;
  suggestion?: string;
}

interface ScanControlState {
  paused: boolean;
  aborted: boolean;
  resumeResolve: (() => void) | null;
  abortController: AbortController | null;
  timedOut: boolean;
}

export interface ScannerPanelProps {
  unifiedScanFiles: File[];
  setUnifiedScanFiles: React.Dispatch<React.SetStateAction<File[]>>;
  scanStatus?: ScanStatus;
  setScanStatus?: React.Dispatch<React.SetStateAction<ScanStatus>>;
  multiScanState?: MultiScanState;
  setMultiScanState?: React.Dispatch<React.SetStateAction<MultiScanState>>;
  scanControlState?: string;
  setScanControlState?: React.Dispatch<React.SetStateAction<string>>;
  scannedDrafts: Invoice[];
  setScannedDrafts: React.Dispatch<React.SetStateAction<Invoice[]>>;
  apiKeys: ApiKeys;
  isOnline: boolean;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string, _opts?: { settingsTab?: string }) => void;
  activeCompany: Company;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  isAppLoading: boolean;
  processMultiScanFiles: (_files: File[]) => void;
  processSingleScanFile: (_file: File) => void;
  handleUnifiedDrop: (_e: React.DragEvent) => void;
  handleUnifiedSelect: (_e: React.ChangeEvent<HTMLInputElement>) => void;
  startUnifiedScan: () => void;
  handlePauseScan: () => void;
  handleResumeScan: () => void;
  handleStopScan: () => void;
  extractInvoiceWithModel: (_file: File, _modelId: string, _base64DataAI: string, _aiMime: string, _signal: AbortSignal) => Promise<string>;
  scanControlRef: React.MutableRefObject<ScanControlState>;
  isScanningRef: React.MutableRefObject<boolean>;
  showRawAIModal?: string | null;
  setShowRawAIModal?: React.Dispatch<React.SetStateAction<string | null>>;
  undoScanState: Invoice | null;
  setUndoScanState: React.Dispatch<React.SetStateAction<Invoice | null>>;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
  setIsDirty: React.Dispatch<React.SetStateAction<boolean>>;
  activeTab: string;
  selectedScanModel: string;
  setSelectedScanModel: React.Dispatch<React.SetStateAction<string>>;
  isDragging?: boolean;
  setIsDragging?: React.Dispatch<React.SetStateAction<boolean>>;
  fileInputRef: React.MutableRefObject<HTMLInputElement | null>;
  previewBlobUrl?: string | null;
  rawAIModalRef: React.MutableRefObject<HTMLElement | null>;
  copyToClipboard: (_text: string) => void;
}

function formatModelSyncAge(fetchedAt: number): string {
  const mins = Math.max(0, Math.floor((Date.now() - fetchedAt) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

function ScannerPanel(props: ScannerPanelProps) {
  const {
    unifiedScanFiles, setUnifiedScanFiles,
    scannedDrafts, setScannedDrafts,
    apiKeys,
    showToast, confirmAction, navigateTo,
    handleUnifiedDrop, handleUnifiedSelect,
    startUnifiedScan,
    handlePauseScan, handleResumeScan, handleStopScan,
    isScanningRef,
    setInvoice,
    activeTab,
    selectedScanModel, setSelectedScanModel,
    fileInputRef,
    rawAIModalRef, copyToClipboard,
  } = props;

  const storeScanStatus = useScanStore((s) => s.scanStatus);
  const scanStatus = props.scanStatus !== undefined ? props.scanStatus : storeScanStatus;
  const storeMultiScanState = useScanStore((s) => s.multiScanState);
  const multiScanState = props.multiScanState !== undefined ? props.multiScanState : storeMultiScanState;
  const storeScanControlState = useScanStore((s) => s.scanControlState);
  const scanControlState = props.scanControlState !== undefined ? props.scanControlState : storeScanControlState;
  const storeShowRawAIModal = useScanStore((s) => s.showRawAIModal);
  const showRawAIModal = props.showRawAIModal !== undefined ? props.showRawAIModal : storeShowRawAIModal;
  const storeSetShowRawAIModal = useScanStore((s) => s.setShowRawAIModal);
  const setShowRawAIModal = props.setShowRawAIModal ?? storeSetShowRawAIModal;
  const storeIsDragging = useScanStore((s) => s.isDragging);
  const isDragging = props.isDragging !== undefined ? props.isDragging : storeIsDragging;
  const storeSetIsDragging = useScanStore((s) => s.setIsDragging);
  const setIsDragging = props.setIsDragging ?? storeSetIsDragging;
  const storePreviewBlobUrl = useScanStore((s) => s.previewBlobUrl);
  const previewBlobUrl = props.previewBlobUrl !== undefined ? props.previewBlobUrl : storePreviewBlobUrl;

  const [aiUsage, setAiUsage] = useState<{ used: number; budget: number; calls: number } | null>(null);

  const [proxyAvailable, setProxyAvailable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    isProxyAvailable()
      .then((ok) => { if (!cancelled) setProxyAvailable(ok); })
      .catch(() => {  });
    return () => { cancelled = true; };
  }, []);

  const [modelCatalog, setModelCatalog] = useState<ModelCatalog>(() => getScanModelCatalog());
  const [syncingModels, setSyncingModels] = useState(false);
  const syncingModelsRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    if (isCatalogStale()) {
      refreshScanModelCatalog({ geminiKeys: apiKeys.gemini || [], mistralKeys: apiKeys.mistral || [] })
        .then((cat) => { if (!cancelled) setModelCatalog(cat); })
        .catch(() => {  });
    }
    return () => { cancelled = true; };
  }, [apiKeys]);

  const syncModelCatalog = useCallback(async () => {
    if (syncingModelsRef.current) return;
    syncingModelsRef.current = true;
    setSyncingModels(true);
    try {
      const catalog = await refreshScanModelCatalog(
        { geminiKeys: apiKeys.gemini || [], mistralKeys: apiKeys.mistral || [] },
        { force: true }
      );
      setModelCatalog(catalog);
      const liveCount = catalog.gemini.filter((m) => m.source === 'live').length;
      if (catalog.fetchedAt > 0 && liveCount > 0) {
        const mistralVer = catalog.mistralOcrModel.replace(/^mistral-ocr-?/, '').replace(/-/g, '.') || 'latest';
        showToast(`Latest AI models synced — ${liveCount} Gemini model${liveCount === 1 ? '' : 's'} + Mistral ${mistralVer} detected.`, 'success');
      } else {
        showToast('Model sync needs an API key (or the running AI proxy). Add a key in Settings, then retry.', 'error');
      }
    } catch {
      showToast('Could not sync the latest AI models — the built-in lineup stays active.', 'error');
    } finally {
      syncingModelsRef.current = false;
      setSyncingModels(false);
    }
  }, [apiKeys, showToast]);

  useEffect(() => {
    if (selectedScanModel === 'auto' || selectedScanModel === 'mistral-ocr') return;
    if (!modelCatalog.gemini.some((m) => m.id === selectedScanModel)) {
      setSelectedScanModel('auto');
    }
  }, [modelCatalog, selectedScanModel, setSelectedScanModel]);

  const dragLeaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelDragLeaveTimer = useCallback(() => {
    if (dragLeaveTimerRef.current != null) {
      clearTimeout(dragLeaveTimerRef.current);
      dragLeaveTimerRef.current = null;
    }
  }, []);
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    cancelDragLeaveTimer();
    setIsDragging(true);
  }, [cancelDragLeaveTimer, setIsDragging]);
  const handleDragLeaveDebounced = useCallback(() => {
    cancelDragLeaveTimer();
    dragLeaveTimerRef.current = setTimeout(() => setIsDragging(false), 50);
  }, [cancelDragLeaveTimer, setIsDragging]);
  const handleDropOnZone = useCallback((e: React.DragEvent) => {
    cancelDragLeaveTimer();
    handleUnifiedDrop(e);
  }, [cancelDragLeaveTimer, handleUnifiedDrop]);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [summary, budget] = await Promise.all([getAiUsageSummary(), getDailyTokenBudget()]);
        if (!cancelled) setAiUsage({ used: summary.totalTokens, budget, calls: summary.calls });
      } catch {  }
    };
    load();
    return () => { cancelled = true; };
  }, [activeTab, scanStatus.success, multiScanState.isScanning]);

  const pageHidingRef = useRef(false);
  useEffect(() => {
    const onPageHide = () => {
      pageHidingRef.current = true;
      if (isScanningRef?.current) {
        try { handleStopScan?.(); } catch {  }
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isScanningRef?.current) {
        pageHidingRef.current = true;
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (pageHidingRef.current && isScanningRef?.current) {
        try { handleStopScan?.(); } catch {  }
      }
    };
  }, [handleStopScan, isScanningRef]);

  useEffect(() => {
    if (!previewBlobUrl) return;
    return () => {
      try { URL.revokeObjectURL(previewBlobUrl); } catch {  }
    };
  }, [previewBlobUrl]);

  const isQuotaExhausted = (() => {
    const e = String(scanStatus?.error || '').toLowerCase();
    return e.includes('quota') || e.includes('budget') || e.includes('rate limit') || e.includes('429');
  })();

  const renderUnifiedScanner = () => {
const isLoading = scanStatus.loading || multiScanState.isScanning;
const hasGeminiKeys = (apiKeys.gemini || []).filter(k => k.trim()).length > 0;
const hasMistralKeys = (apiKeys.mistral || []).filter(k => k.trim()).length > 0;
const hasOpenRouterKeys = (apiKeys.openrouter || []).filter(k => k.trim()).length > 0;
const hasGroqKeys = (apiKeys.groq || []).filter(k => k.trim()).length > 0;
const hasAnyKey = hasGeminiKeys || hasMistralKeys || hasOpenRouterKeys || hasGroqKeys;
return (
<div className="max-w-3xl xl:max-w-5xl 2xl:max-w-6xl min-[2560px]:max-w-7xl mx-auto animate-fade-in space-y-4">
{!hasAnyKey && proxyAvailable && (
<div className="rounded-xl border border-[color-mix(in_oklch,var(--sb-success)_30%,transparent)] bg-[var(--sb-success-soft)] p-5">
<div className="flex items-start gap-3">
<span className="inline-flex items-center justify-center w-10 h-10 rounded-lg btn-secondary shrink-0 mt-0.5"><i className="fa-solid fa-tower-broadcast text-base" aria-hidden="true"></i></span>
<div className="min-w-0 flex-1">
<h4 className="text-sm font-bold text-foreground mb-1.5">AI proxy detected — the Smart Scanner is ready without keys</h4>
<p className="text-xs text-muted-foreground font-medium mb-3 leading-5">Model calls are routed through the local AI proxy service, so scanning works out of the box. Keys added in Settings are still used as a direct-mode fallback (and on devices without the proxy).</p>
</div>
</div>
</div>
)}
{!hasAnyKey && !proxyAvailable && (
<div className="rounded-xl border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] bg-[var(--sb-warning-soft)] p-5">
<div className="flex items-start gap-3">
<span className="inline-flex items-center justify-center w-10 h-10 rounded-lg btn-secondary shrink-0 mt-0.5"><i className="fa-solid fa-key text-base" aria-hidden="true"></i></span>
<div className="min-w-0 flex-1">
<h4 className="text-sm font-bold text-foreground mb-1.5">No API keys configured — AI Scanner needs a key to work</h4>
<p className="text-xs text-muted-foreground font-medium mb-3 leading-5">The AI Scanner reads invoice photos and PDFs using a FREE API key from at least one of the four supported providers — Google Gemini, Mistral, OpenRouter, or Groq. All four offer free tiers (no credit card). Keys are stored only in your browser — never sent to any server except the AI provider.</p>
<div className="flex flex-wrap gap-2">
<button type="button" onClick={() => navigateTo('settings', { settingsTab: 'api' })} className="inline-flex items-center gap-1.5 text-xs font-bold btn-primary rounded-lg px-3 py-2 transition-colors">
<i className="fa-solid fa-gear text-xs" aria-hidden="true"></i> Go to Settings → API Keys
</button>
<a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--sb-success-ink)] hover:text-[var(--sb-success-ink)] bg-[var(--sb-success-soft)] hover:bg-[var(--sb-success-soft)] border border-[var(--sb-success)] rounded-lg px-3 py-2 transition-colors">
<GeminiLogo size={13} /> Get Gemini Key (free)
</a>
<a href="https://console.mistral.ai/api-keys/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--sb-warning-ink)] hover:text-[var(--sb-warning-ink)] bg-[var(--sb-warning-soft)] hover:bg-[var(--sb-warning-soft)] border border-[var(--sb-warning)] rounded-lg px-3 py-2 transition-colors">
<MistralLogo size={13} /> Get Mistral Key (free)
</a>
<a href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--sb-success-ink)] hover:text-[var(--sb-success-ink)] bg-[var(--sb-success-soft)] hover:bg-[var(--sb-success-soft)] border border-[var(--sb-success)] rounded-lg px-3 py-2 transition-colors">
<i className="fa-solid fa-globe text-sm" aria-hidden="true"></i> Get OpenRouter Key (free)
</a>
<a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--sb-warning-ink)] hover:text-[var(--sb-warning-ink)] bg-[var(--sb-warning-soft)] hover:bg-[var(--sb-warning-soft)] border border-[var(--sb-warning)] rounded-lg px-3 py-2 transition-colors">
<i className="fa-solid fa-bolt text-sm" aria-hidden="true"></i> Get Groq Key (free)
</a>
</div>
</div>
</div>
</div>
)}
<div className="card">
<div className="flex flex-row items-center justify-between mb-4 gap-4 border-b border-border pb-2">
<div className="flex items-center space-x-3"><h2 className="section-title"><Icons.Upload className="mr-3 text-[var(--sb-success)]" /> AI Document Scanner</h2></div>
<div className="flex items-center gap-2 w-auto">
<ThemedSelect value={selectedScanModel} aria-label="Select AI model for scanning" onChange={(e) => setSelectedScanModel(e.target.value)} className="input-field w-72 cursor-pointer text-sm font-semibold py-2">
<option value="auto">⚡ Auto-Select (recommended)</option>
{modelCatalog.gemini.map((m) => (
<option key={m.id} value={m.id}>{m.emoji} {m.label}{m.hint ? ` (${m.hint})` : ''}{m.source === 'live' ? ' · latest' : ''}</option>
))}
<option value="mistral-ocr">📄 Mistral OCR {modelCatalog.mistralOcrSource === 'live' ? (modelCatalog.mistralOcrModel.replace(/^mistral-ocr-?/, '').replace(/-/g, '.') || 'latest') : '4.1'}{modelCatalog.mistralOcrSource === 'live' ? ' · latest' : ''}</option>

<option value={OPENROUTER_SCAN_MODEL_ID}>🌐 Llama 4 Scout (OpenRouter, free)</option>
<option value={GROQ_SCAN_MODEL_ID}>🚀 Llama 4 Scout (Groq, free)</option>
</ThemedSelect>
<button type="button" onClick={syncModelCatalog} disabled={syncingModels} className="btn-secondary px-3 py-2" aria-label="Sync the latest AI models from Google and Mistral" title={modelCatalog.fetchedAt > 0 ? `Latest AI models synced ${formatModelSyncAge(modelCatalog.fetchedAt)} — click to re-check` : 'Check Google and Mistral for newer AI models'}>
<i className={`fa-solid fa-arrows-rotate text-sm${syncingModels ? ' fa-spin' : ''}`} aria-hidden="true"></i>
</button>
</div>
</div>
{aiUsage && (
<div className="mb-4 p-3 bg-muted border border-border rounded-lg text-xs text-muted-foreground flex items-center justify-between gap-3">
<div className="flex items-center gap-2 font-medium">
<i className="fa-solid fa-gauge-high text-[var(--sb-success)]" aria-hidden="true"></i>
<span>AI usage today:</span>
<span className="font-mono font-bold text-foreground">{aiUsage.used.toLocaleString()}</span>
<span>/</span>
<span className="font-mono">{aiUsage.budget.toLocaleString()}</span>
<span>tokens</span>
<span className="text-muted-foreground">({aiUsage.calls} calls)</span>
</div>
{aiUsage.budget > 0 && (
<div className="w-40 h-2 bg-accent rounded-full overflow-hidden" aria-hidden="true">
<div className={`h-full rounded-full ${aiUsage.used / aiUsage.budget > 0.9 ? 'bg-[var(--sb-danger)]' : aiUsage.used / aiUsage.budget > 0.7 ? 'bg-[var(--sb-warning)]' : 'bg-[var(--sb-success)]'}`} style={{ width: `${Math.min(100, (aiUsage.used / aiUsage.budget) * 100)}%` }}></div>
</div>
)}
</div>
)}
{!isLoading ? (
!unifiedScanFiles.length ? (
<div className={`border-2 border-dashed rounded-2xl p-12 text-center hover:bg-muted/50 transition-colors cursor-pointer group ${isDragging ? 'border-[var(--sb-success)] bg-[var(--sb-success-soft)]' : 'border-border hover:border-[var(--sb-success)]'}`}
onClick={() => fileInputRef.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click(); } }} tabIndex={0} role="button" aria-label="Upload invoice image or PDF — activate to browse files" onDragOver={handleDragOver} onDragLeave={handleDragLeaveDebounced} onDrop={handleDropOnZone}>
<input type="file" ref={fileInputRef} onChange={handleUnifiedSelect} multiple accept="image/png, image/jpeg, image/webp, image/heic, image/heif, application/pdf" className="hidden" />
<div className="bg-card shadow-sm border border-border p-5 rounded-full inline-block mb-6 group-hover:scale-110 transition-transform"><Icons.Upload className="text-[var(--sb-success)]" size={32} /></div>
<p className="text-foreground font-bold text-xl">Click to upload or drag & drop</p>
<p className="text-muted-foreground text-sm mt-2 font-medium">Auto-detects single or batch mode. Supports JPG, PNG, WEBP, PDF.</p>
</div>
) : (
<div className="border border-border rounded-2xl p-6 bg-muted animate-fade-in shadow-inner">
<h3 className="text-xs font-bold text-muted-foreground mb-6 uppercase tracking-widest text-left">Selected Documents ({unifiedScanFiles.length})</h3>
{unifiedScanFiles.length === 1 ? (
<div className="text-center mb-6">

{previewBlobUrl ? <img src={previewBlobUrl} alt="Preview" className="max-h-64 object-contain mx-auto rounded shadow-sm border border-border" /> /* eslint-disable-line @next/next/no-img-element */ : (
<div className="py-10 flex flex-col items-center justify-center text-muted-foreground">
{unifiedScanFiles[0].type === 'application/pdf' && <Icons.FilePdf size={48} className="text-[var(--sb-danger)] mb-4" />}
<p className="font-semibold">{unifiedScanFiles[0].name}</p>
</div>
)}
</div>
) : (
<div className="max-h-60 overflow-y-auto mb-6 bg-card rounded-lg border border-border">
{unifiedScanFiles.map((f, i) => (
<div key={i} className="flex items-center justify-between p-3 border-b border-border last:border-0">
<div className="flex items-center text-sm text-muted-foreground font-medium truncate"><Icons.FileText size={16} className="mr-3 text-muted-foreground shrink-0" /> <span className="truncate">{f.name}</span></div>
<button type="button" onClick={() => setUnifiedScanFiles(prev => prev.filter((_, idx) => idx !== i))} className="text-[var(--sb-danger)] hover:text-[var(--sb-danger)] ml-2 shrink-0" aria-label="Remove file"><Icons.Times size={16} /></button>
</div>
))}
</div>
)}
<div className="flex items-center justify-center gap-4">
<button type="button" onClick={() => setUnifiedScanFiles([])} className="btn-secondary">Clear All</button>
<button type="button" onClick={startUnifiedScan} className="btn-primary"><Icons.Sparkles size={16} className="mr-2" /> Scan {unifiedScanFiles.length} File{unifiedScanFiles.length > 1 ? 's' : ''}</button>
</div>
</div>
)
) : (
<div className="text-center p-12 border border-border rounded-2xl bg-muted shadow-inner">
<Icons.Loader size={48} className="text-[var(--sb-success)] mx-auto mb-6" />
<h3 className="text-xl font-bold text-foreground mb-2">Processing {multiScanState.total > 1 ? `Batch (${multiScanState.current} of ${multiScanState.total})` : 'Document'}</h3>
<p className="text-muted-foreground font-medium mb-6 text-sm">{multiScanState.currentFileName ? `Scanning: ${multiScanState.currentFileName}` : 'AI is extracting items and details...'}</p>

{multiScanState.currentPreview && <div className="mb-6 mx-auto border border-border rounded-lg p-2 bg-card shadow-sm inline-block max-w-[252px]"><img src={multiScanState.currentPreview} alt="Scanning Preview" className="max-h-40 w-auto object-contain mx-auto" /> {/* eslint-disable-line @next/next/no-img-element */}</div>}
{multiScanState.total > 1 && <div role="progressbar" aria-valuenow={multiScanState.current} aria-valuemin={0} aria-valuemax={multiScanState.total} aria-label={`Scanning ${multiScanState.current} of ${multiScanState.total}`} className="w-full bg-accent rounded-full h-2.5 mb-6 overflow-hidden max-w-md mx-auto"><div className="bg-[var(--sb-success)] h-2.5 rounded-full transition-all duration-[var(--transition-fast)]" style={{ width: `${(multiScanState.current / multiScanState.total) * 100}%` }}></div></div>}
{multiScanState.total > 1 && (
<div className="flex items-center justify-center gap-2 mt-4">
{scanControlState === 'running' && ( <button type="button" onClick={handlePauseScan} className="btn-secondary px-4 py-2 rounded-lg font-semibold text-sm flex items-center transition-colors shadow-sm"><Icons.Pause size={16} className="mr-2" /> Pause</button> )}
{scanControlState === 'paused' && ( <button type="button" onClick={handleResumeScan} className="btn-primary px-4 py-2 rounded-lg font-semibold text-sm flex items-center transition-colors shadow-sm"><Icons.Play size={16} className="mr-2" /> Resume</button> )}
{(scanControlState === 'running' || scanControlState === 'paused' || scanControlState === 'stopping') && ( <button type="button" onClick={handleStopScan} disabled={scanControlState === 'stopping'} className="btn-danger px-4 py-2 rounded-lg font-semibold text-sm flex items-center transition-colors shadow-sm disabled:opacity-70 disabled:cursor-not-allowed"><Icons.Stop size={16} className="mr-2" /> {scanControlState === 'stopping' ? 'Stopping...' : 'Stop'}</button> )}
</div>
)}
{scanStatus.loading && multiScanState.total <= 1 && (
<div className="flex items-center justify-center gap-2 mt-4">
<button type="button" onClick={handleStopScan} className="btn-danger px-4 py-2 rounded-lg font-semibold text-sm flex items-center transition-colors shadow-sm"><Icons.Stop size={16} className="mr-2" /> Stop Scan</button>
</div>
)}
<p role="alert" className="text-xs text-muted-foreground uppercase tracking-widest font-bold mt-6">Please do not close this tab.</p>
</div>
)}
{scanStatus.error && (
<div className="mt-6 p-4 bg-[var(--sb-danger-soft)] text-[var(--sb-danger-ink)] rounded-xl flex flex-col gap-4 border border-[var(--sb-danger)] animate-fade-in">
<div className="flex flex-row items-center justify-between gap-4">
<div className="flex items-center space-x-3">
<Icons.AlertCircle size={20} />
<span className="font-medium">{scanStatus.error}</span>
</div>
<div className="flex items-center gap-2">
{scanStatus.rawText && (
<button type="button" onClick={() => setShowRawAIModal(scanStatus.rawText)} className="bg-[var(--sb-danger)] hover:bg-[var(--sb-danger)] text-[var(--sb-danger-foreground)] px-4 py-2 rounded-lg text-sm font-semibold transition-colors shadow-sm flex items-center">
<Icons.FileCode size={14} className="mr-2" /> View Raw AI Response
</button>
)}
</div>
</div>
{isQuotaExhausted && (
<div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--sb-danger)]">
<p className="text-xs text-[var(--sb-danger-ink)] font-medium">Your AI quota or daily budget has been exhausted. You can still create the invoice manually — the editor works without an AI key.</p>
<button type="button" onClick={() => navigateTo('edit')} className="inline-flex items-center gap-1.5 text-xs font-bold btn-primary rounded-lg px-3 py-2 transition-colors shrink-0">
<i className="fa-solid fa-pen-to-square" aria-hidden="true"></i> Enter invoice manually
</button>
</div>
)}
</div>
)}
{scanStatus.success && <div className="mt-6 p-4 badge-success-strong rounded-xl flex items-center space-x-3 border border-[var(--sb-success)] animate-fade-in"><i className="fa-solid fa-circle-check text-xl" aria-hidden="true"></i><span className="font-medium">Extraction Successful! Populating editor...</span></div>}
</div>
</div>
);
  };

  const renderRawAIModal = () => {
if (!showRawAIModal) return null;
return (
<div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-overlay)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="scanner-raw-ai-modal-title" onClick={() => setShowRawAIModal(null)}>
<div ref={rawAIModalRef as React.RefObject<HTMLDivElement>} className="bg-card rounded-2xl shadow-xl w-full max-w-3xl min-[1920px]:max-w-4xl min-[2560px]:max-w-5xl max-h-[80vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
<div className="p-5 border-b border-border flex justify-between items-center bg-muted/50 shrink-0">
<h3 id="scanner-raw-ai-modal-title" className="font-bold text-foreground text-lg flex items-center"><Icons.FileCode className="mr-2 text-[var(--sb-danger)]" /> Raw AI Response (Debug)</h3>
<button type="button" onClick={() => setShowRawAIModal(null)} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
</div>
<div className="p-6 overflow-y-auto flex-1">
<p className="text-sm text-muted-foreground mb-4 font-medium">The AI returned the following text. The app failed to parse this as valid JSON. You can copy this to debug the prompt or check if the AI is hallucinating.</p>
<pre className="bg-secondary text-foreground p-4 rounded-xl text-xs font-mono whitespace-pre-wrap break-words overflow-x-auto">{showRawAIModal}</pre>
</div>
<div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-end shrink-0">
<button type="button" onClick={() => { copyToClipboard(showRawAIModal); }} className="btn-secondary"><Icons.Copy size={16} className="mr-2" /> Copy to Clipboard</button>
<button type="button" onClick={() => setShowRawAIModal(null)} className="btn-primary">Close</button>
</div>
</div>
</div>
);
  };

  const renderScannedDrafts = () => (
<div className="space-y-4 animate-fade-in">
<div className="flex items-center justify-between pb-2 border-b border-border">
<h2 className="section-title"><Icons.ListCheck className="mr-3 text-[var(--sb-success)]" /> Review Drafts</h2>
{scannedDrafts.length > 0 && <button type="button" onClick={() => confirmAction("Clear all drafts?", () => setScannedDrafts([]))} className="btn-danger text-sm py-2 px-4 text-sm font-semibold">Clear All</button>}
</div>
<div className="card p-0 overflow-hidden border border-border rounded-2xl shadow-sm">
<div className="overflow-x-auto scrollbar-thin">
<table className="sb-col-rules w-full text-left" aria-label="Scanned drafts">
<thead className="bg-muted/50">
<tr>
<th scope="col" className="table-header w-72 border-r border-border">File & Status</th>
<th scope="col" className="table-header border-r border-border">Extracted Party & Details</th>
<th scope="col" className="table-header w-64 border-r border-border">System Flags</th>
<th scope="col" className="table-header text-center w-32">Actions</th>
</tr>
</thead>
<tbody>
{scannedDrafts.length === 0 ? (<EmptyTableState cols={4}><EmptyState icon={<Icons.ListCheck size={32} />} title="No drafts pending review" description="Use the AI Smart Scanner to extract invoices from photos or PDFs — extracted drafts land here for review." /></EmptyTableState>) : (
scannedDrafts.map((draft, idx) => (
<tr key={draft._draftId || idx} className="border-b border-border hover:bg-muted align-top transition-colors">
<td className="table-cell border-r border-border">
<div className="flex items-start space-x-3 mb-2">
{draft._draftFlags?.thumbnail ? (
<div className="shrink-0 relative group">
<img src={draft._draftFlags.thumbnail} alt="Thumbnail" className="w-12 h-12 object-cover rounded border border-border cursor-pointer shadow-sm" /> {/* eslint-disable-line @next/next/no-img-element -- data: URL thumbnail */}
<div className="hidden group-hover:block absolute z-[var(--z-dropdown)] top-0 left-14 bg-card p-2 border border-border rounded-xl shadow-2xl w-64">
<img src={draft._draftFlags.thumbnail} alt="Thumbnail Full" className="w-full h-auto object-contain rounded" /> {/* eslint-disable-line @next/next/no-img-element -- data: URL thumbnail */}
<p className="text-xs text-center text-muted-foreground mt-1 font-bold tracking-widest uppercase">Preview</p>
</div>
</div>
) : ( <div className="w-12 h-12 shrink-0 bg-secondary rounded border border-border flex items-center justify-center text-muted-foreground"><Icons.FileText size={20} /></div> )}
<div className="min-w-0">
<div className="font-semibold text-foreground text-sm truncate w-48" title={draft._draftFlags?.fileName}>{draft._draftFlags?.fileName || 'Scanned Document'}</div>
<div className="mt-1">
{draft._draftFlags?.isFailed ? <span className="inline-flex bg-[var(--sb-danger-soft)] text-[var(--sb-danger-ink)] px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider border border-[var(--sb-danger)]">Failed</span> : draft._draftFlags?.needsReview ? <span className="inline-flex badge-warning-strong px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider border border-[var(--sb-warning)]">Needs Review</span> : <span className="inline-flex badge-success-strong px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider border border-[var(--sb-success)]">Ready</span>}
</div>
</div>
</div>
</td>
<td className="table-cell border-r border-border">
<div className="font-semibold text-foreground text-base">{draft.buyerName || <span className="text-muted-foreground italic font-medium">No Party Found</span>}</div>
<div className="text-muted-foreground font-medium text-xs mt-1.5 flex items-center gap-4">
<span>Inv No: <span className="font-semibold text-muted-foreground font-mono ml-1">{draft.invoiceNumber || 'N/A'}</span></span>
<span>Items: <span className="font-semibold text-muted-foreground font-mono ml-1">{(draft.items || []).length}</span></span>
</div>
</td>
<td className="table-cell border-r border-border text-xs">
{(draft._draftFlags?.reasons || []).length > 0 ? <ul className="list-disc pl-4 text-[var(--sb-warning-ink)] font-medium space-y-1.5">{draft._draftFlags!.reasons.map((r, i) => <li key={`${r}-${i}`}>{r}</li>)}</ul> : <span className="text-muted-foreground italic font-medium">Looks good! No issues flagged.</span>}
{(draft._auditWarnings || []).length > 0 && (
<div className="mt-3 pt-3 border-t border-border">
<div className="font-bold text-xs uppercase tracking-wider text-muted-foreground mb-2">GST Audit Warnings ({draft._auditWarnings!.length})</div>
<div className="space-y-2">
{draft._auditWarnings!.map((w: AuditWarning, i: number) => (
<div key={`${w.field}-${i}`} className={`p-2 rounded border text-xs ${w.severity === 'critical' ? 'bg-[var(--sb-danger-soft)] border-[var(--sb-danger)] text-[var(--sb-danger-ink)]' : w.severity === 'high' ? 'bg-[var(--sb-warning-soft)] border-[var(--sb-warning)] text-[var(--sb-warning-ink)]' : 'bg-muted border-border text-muted-foreground'}`}>
<div className="flex items-center gap-1.5 mb-1">
<span className={`font-bold uppercase text-xs px-1.5 py-0.5 rounded ${w.severity === 'critical' ? 'bg-[var(--sb-danger)] text-[var(--sb-danger-foreground)]' : w.severity === 'high' ? 'bg-[var(--sb-warning)] text-[var(--sb-warning-foreground)]' : 'bg-accent text-muted-foreground'}`}>{w.severity}</span>
<span className="font-semibold">{w.field}</span>
</div>
<div>{w.message}</div>
{w.suggestion && <div className="mt-1 text-muted-foreground italic">→ {w.suggestion}</div>}
</div>
))}
</div>
</div>
)}
</td>
<td className="table-cell text-center">
<div className="flex flex-col space-y-2">
<button type="button" onClick={() => { setInvoice(draft); navigateTo('edit'); showToast('Draft loaded for review & save.'); }} className="text-xs uppercase tracking-wider bg-card border border-border text-muted-foreground px-3 py-2 rounded-lg hover:bg-muted hover:text-[var(--sb-success)] font-semibold shadow-sm transition-colors">Review</button>
<button type="button" onClick={() => setScannedDrafts(prev => prev.filter(d => d._draftId !== draft._draftId))} className="text-xs uppercase tracking-wider bg-transparent text-[var(--sb-danger)] hover:text-[var(--sb-danger)] font-semibold px-3 py-2 min-h-[40px] font-semibold transition-colors">Discard</button>
</div>
</td>
</tr>
))
)}
</tbody>
</table>
</div>
</div>
</div>
  );

  return (
    <>
      {activeTab === 'scan' && renderUnifiedScanner()}
      {activeTab === 'scanned_drafts' && renderScannedDrafts()}
      {showRawAIModal && renderRawAIModal()}
    </>
  );
}

export default React.memo(ScannerPanel);
