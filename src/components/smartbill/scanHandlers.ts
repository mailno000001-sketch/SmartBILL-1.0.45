'use client';
 
import React, { useCallback, useEffect, useRef } from 'react';
import { z } from 'zod';
import {
  getNewInvoice, validateGSTIN, validatePAN, uuid,
  normalizeDate, normalizeForMatching, upsertPartyUnique, mergeById,
  getV, extractNum, sanitizeAIString, extractJSON,
  auditScannedInvoice, suggestGstinCorrection,
} from '@/utils';
import {
  getBase64WithSmartCompression,
  recordAiUsage, estimateAiCost, checkAiBudgetCap, estimateTokensFromText,
  validateFileUpload,
} from '@/services';
import { getAutoCascadeModels, resolveGeminiDefaultModel, resolveMistralChatModel, resolveOpenRouterModel, resolveGroqModel, OPENROUTER_SCAN_MODEL_ID, GROQ_SCAN_MODEL_ID } from '@/services/ai-models';
import {
  EXTRACTION_PROMPT,
} from '@/constants';
import { SCANNED_DRAFTS_CAP } from '@/constants/scannedDraftsCap';
import type { Product,
  ApiKeys,
  Company,
  Invoice,
  InvoiceTemplate,
  MultiScanState,
  ScanStatus,
} from '@/types';

const ExtractedInvoiceItemSchema = z.object({
  description: z.string().optional(),
  desc: z.string().optional(),
  name: z.string().optional(),
  particulars: z.string().optional(),
  hsn: z.string().optional(),
  sac: z.string().optional(),
  code: z.string().optional(),
  quantity: z.union([z.number(), z.string()]).optional(),
  qty: z.union([z.number(), z.string()]).optional(),
  unit: z.string().optional(),
  uom: z.string().optional(),
  measure: z.string().optional(),
  price: z.union([z.number(), z.string()]).optional(),
  rate: z.union([z.number(), z.string()]).optional(),
  amount: z.union([z.number(), z.string()]).optional(),
  cgst: z.union([z.number(), z.string()]).optional(),
  sgst: z.union([z.number(), z.string()]).optional(),
  igst: z.union([z.number(), z.string()]).optional(),
  tax: z.union([z.number(), z.string()]).optional(),
  cgstRate: z.union([z.number(), z.string()]).optional(),
  sgstRate: z.union([z.number(), z.string()]).optional(),
  igstRate: z.union([z.number(), z.string()]).optional(),
  cessRate: z.union([z.number(), z.string()]).optional(),
  discount: z.union([z.number(), z.string()]).optional(),
}).passthrough();

export const ExtractedInvoiceSchema = z.object({
  invoiceNumber: z.string().optional(),
  invoiceNo: z.string().optional(),
  billNo: z.string().optional(),
  invoiceDate: z.string().optional(),
  date: z.string().optional(),
  dueDate: z.string().optional(),
  sellerName: z.string().optional(),
  seller: z.string().optional(),
  vendor: z.string().optional(),
  sellerGst: z.string().optional(),
  vendorGst: z.string().optional(),
  gst: z.string().optional(),
  gstin: z.string().optional(),
  sellerAddress: z.string().optional(),
  vendorAddress: z.string().optional(),
  address: z.string().optional(),
  sellerPhone: z.string().optional(),
  sellerEmail: z.string().optional(),
  sellerPan: z.string().optional(),
  pan: z.string().optional(),
  sellerUdyam: z.string().optional(),
  udyam: z.string().optional(),
  udyogAadhaar: z.string().optional(),
  buyerName: z.string().optional(),
  buyer: z.string().optional(),
  client: z.string().optional(),
  billedTo: z.string().optional(),
  buyerGst: z.string().optional(),
  clientGst: z.string().optional(),
  buyerAddress: z.string().optional(),
  clientAddress: z.string().optional(),
  buyerPhone: z.string().optional(),
  buyerEmail: z.string().optional(),
  buyerPan: z.string().optional(),
  buyerUdyam: z.string().optional(),
  placeOfSupply: z.string().optional(),
  poNumber: z.string().optional(),
  modeOfTransport: z.string().optional(),
  transportMode: z.string().optional(),
  vehicleNo: z.string().optional(),
  ewayBillNo: z.string().optional(),
  reverseCharge: z.union([z.string(), z.boolean()]).optional(),
  tcs: z.union([z.number(), z.string()]).optional(),
  tcsRate: z.union([z.number(), z.string()]).optional(),
  tcsPercent: z.union([z.number(), z.string()]).optional(),
  tcsType: z.string().optional(),
  discount: z.union([z.number(), z.string()]).optional(),
  discountType: z.string().optional(),
  insurance: z.union([z.number(), z.string()]).optional(),
  freight: z.union([z.number(), z.string()]).optional(),
  roundOff: z.union([z.number(), z.string()]).optional(),
  rounding: z.union([z.number(), z.string()]).optional(),
  notes: z.string().optional(),
  bankDetails: z.string().optional(),
  bank: z.string().optional(),
  terms: z.string().optional(),
  termsAndConditions: z.string().optional(),
  items: z.array(ExtractedInvoiceItemSchema).default([]),
  lineItems: z.array(ExtractedInvoiceItemSchema).default([]),
  details: z.array(ExtractedInvoiceItemSchema).default([]),
  invoiceItems: z.array(ExtractedInvoiceItemSchema).default([]),
}).passthrough(); 

export async function getPdfPageCount(file: File): Promise<number> {
  if (file.type !== 'application/pdf') return 1;
  try {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const text = new TextDecoder('latin1').decode(bytes);
    const matches = text.match(/\/Type\s*\/Page(?![s])/g) || [];
    return Math.max(1, matches.length);
  } catch {
    return 1;
  }
}

const recordScanUsage = async (
  provider: 'gemini' | 'mistral' | 'openrouter' | 'groq',
  model: string,
  rawText: string
): Promise<void> => {
  try {
    const { inputTokens, outputTokens } = estimateTokensFromText(rawText, EXTRACTION_PROMPT);
    await recordAiUsage({
      timestamp: Date.now(),
      provider,
      model,
      inputTokens,
      outputTokens,
      estimatedCostUsd: estimateAiCost(provider, model, inputTokens, outputTokens),
    });
  } catch {  }
};

const LEGACY_SCAN_MODEL_REPLACEMENTS: Record<string, string> = {
  'gemini-2.0-flash': 'gemini-3.6-flash',        
  'gemini-2.0-flash-direct': 'gemini-3.6-flash', 
  'gemini-2.0-flash-lite': 'gemini-3.1-flash-lite', 
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',   
  'gemini-2.5-pro': 'gemini-3.8-flash',          
};

const normalizeScanModelId = (modelId: string): string =>
  LEGACY_SCAN_MODEL_REPLACEMENTS[modelId] ?? modelId;

const modelIdToProvider = (modelId: string): { provider: 'gemini' | 'mistral' | 'openrouter' | 'groq'; model: string } => {
  const mid = normalizeScanModelId(modelId);
  if (mid === 'mistral-ocr') return { provider: 'mistral', model: resolveMistralChatModel() };
  if (mid === OPENROUTER_SCAN_MODEL_ID) return { provider: 'openrouter', model: resolveOpenRouterModel() };
  if (mid === GROQ_SCAN_MODEL_ID) return { provider: 'groq', model: resolveGroqModel() };
  if (mid.startsWith('mistral')) return { provider: 'mistral', model: mid };
  if (/^gemini-[a-zA-Z0-9.\-]+$/.test(mid)) return { provider: 'gemini', model: mid };
  return { provider: 'gemini', model: resolveGeminiDefaultModel() };
};

export interface ScanHandlerContext {
  apiKeys: ApiKeys;
  isOnline: boolean;
  activeCompany: Company;
  invoice: Invoice;
  scannedDrafts: Invoice[];
  selectedScanModel: string;
  unifiedScanFiles: File[];
  currentTemplate: InvoiceTemplate;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; persistent?: boolean }) => void;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
  setIsDirty: React.Dispatch<React.SetStateAction<boolean>>;
  navigateTo: (_tab: string, _opts?: { settingsTab?: string; force?: boolean }) => void;
  setScanStatus: React.Dispatch<React.SetStateAction<ScanStatus>>;
  setMultiScanState: React.Dispatch<React.SetStateAction<MultiScanState>>;
  setScanControlState: React.Dispatch<React.SetStateAction<string>>;
  setUnifiedScanFiles: React.Dispatch<React.SetStateAction<File[]>>;
  setScannedDrafts: React.Dispatch<React.SetStateAction<Invoice[]>>;
  setUndoScanState: React.Dispatch<React.SetStateAction<Invoice | null>>;
  setShowRawAIModal: React.Dispatch<React.SetStateAction<string | null>>;
  setIsDragging: React.Dispatch<React.SetStateAction<boolean>>;
  scanControlRef: React.MutableRefObject<{ paused: boolean; aborted: boolean; resumeResolve: (() => void) | null; abortController: AbortController | null; timedOut: boolean }>;
  isScanningRef: React.MutableRefObject<boolean>;
  scanNavTimeoutRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  extractWithGeminiDirect: (_base64DataAI: string, _aiMime: string, _signal: AbortSignal, _modelName?: string) => Promise<string>;
  extractWithMistralOCR: (_file: File, _base64DataAI: string, _aiMime: string, _signal: AbortSignal) => Promise<string>;
  extractWithOpenAiVision: (_provider: 'openrouter' | 'groq', _base64DataAI: string, _aiMime: string, _signal: AbortSignal) => Promise<string>;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
}

export function useScanHandlers(ctx: ScanHandlerContext) {
  const {
    apiKeys: _apiKeys, showToast, activeCompany, updateActiveCompanyFn,
    setInvoice, navigateTo, setIsDirty,
    setScanStatus, setMultiScanState, setScanControlState,
    setUnifiedScanFiles, setScannedDrafts, setUndoScanState,
    scanControlRef, isScanningRef,
    scannedDrafts, selectedScanModel, invoice, unifiedScanFiles,
    currentTemplate, scanNavTimeoutRef, setIsDragging,
    extractWithGeminiDirect, extractWithMistralOCR, extractWithOpenAiVision,
  } = ctx;

  const retryScanRef = useRef<(() => void) | null>(null);

const dispatchScanModel = useCallback(async (file: File, mid: string, base64DataAI: string, aiMime: string, signal: AbortSignal): Promise<string> => {
if (mid === OPENROUTER_SCAN_MODEL_ID) return await extractWithOpenAiVision('openrouter', base64DataAI, aiMime, signal);
if (mid === GROQ_SCAN_MODEL_ID) return await extractWithOpenAiVision('groq', base64DataAI, aiMime, signal);
if (mid.startsWith('mistral')) return await extractWithMistralOCR(file, base64DataAI, aiMime, signal);
if (/^gemini-[a-zA-Z0-9.\-]+$/.test(mid)) return await extractWithGeminiDirect(base64DataAI, aiMime, signal, mid);
return await extractWithGeminiDirect(base64DataAI, aiMime, signal, resolveGeminiDefaultModel());
}, [extractWithGeminiDirect, extractWithMistralOCR, extractWithOpenAiVision]);

const extractInvoiceWithModel = useCallback(async (file: File, modelId: string, base64DataAI: string, aiMime: string, signal: AbortSignal): Promise<string> => {
const mid = normalizeScanModelId(modelId);
if (mid !== 'auto') return await dispatchScanModel(file, mid, base64DataAI, aiMime, signal);
const providersToTry: string[] = getAutoCascadeModels();
let lastError: Error | null = null;
for (const pId of providersToTry) {
if (scanControlRef.current.aborted) throw new DOMException('Scan aborted by user.', 'AbortError');
try {
  showToast(`Trying model: ${pId}...`);
  const result = await dispatchScanModel(file, normalizeScanModelId(pId), base64DataAI, aiMime, signal);
  return result;
}
catch (err) {
  if (err instanceof Error && err.name === 'AbortError') throw err;
  if (scanControlRef.current.aborted) throw new DOMException('Scan aborted by user.', 'AbortError');
  lastError = err instanceof Error ? err : new Error(String(err));
  const msg = (err instanceof Error && err.message) ? err.message : String(err);
  showToast(`Scan failed: ${msg}. Check your API key and try again.`, 'error');
  await new Promise(r => setTimeout(r, 1000));
  if (scanControlRef.current.aborted) throw new DOMException('Scan aborted by user.', 'AbortError');
}
} throw lastError || new Error("All models failed in auto mode.");
}, [dispatchScanModel, showToast, scanControlRef]);

const handlePauseScan = useCallback(() => { scanControlRef.current.paused = true; setScanControlState('paused'); }, [scanControlRef, setScanControlState]);
const handleResumeScan = useCallback(() => { scanControlRef.current.paused = false; if (scanControlRef.current.resumeResolve) { scanControlRef.current.resumeResolve(); scanControlRef.current.resumeResolve = null; } setScanControlState('running'); }, [scanControlRef, setScanControlState]);
const handleStopScan = useCallback(() => { scanControlRef.current.aborted = true; scanControlRef.current.paused = false; if (scanControlRef.current.resumeResolve) { scanControlRef.current.resumeResolve(); scanControlRef.current.resumeResolve = null; } if (scanControlRef.current.abortController) scanControlRef.current.abortController.abort(); setScanControlState('stopping'); }, [scanControlRef, setScanControlState]);

const processMultiScanFiles = useCallback(async (files: File[]) => {
if (isScanningRef.current) return showToast("A scan is already running.", "error"); if (!files.length) return;
try {
const cap = await checkAiBudgetCap();
if (!cap.ok) {
return showToast(`Daily AI token budget reached (${cap.used.toLocaleString()} / ${cap.budget.toLocaleString()} tokens). Open Settings to raise the budget or wait until tomorrow.`, "error", { retryAction: () => navigateTo('settings'), persistent: true });
}
} catch {  }
isScanningRef.current = true; scanControlRef.current = { paused: false, aborted: false, resumeResolve: null, abortController: null, timedOut: false };
setScanControlState('running'); setMultiScanState({ isScanning: true, current: 0, total: files.length, currentFileName: files[0].name, currentPreview: null, fileType: null });
const currentParties = [...(activeCompany.parties || [])]; const currentProducts = [...(activeCompany.products || [])];
let shouldUpdateDB = false, processedCount = 0, skippedCount = 0;
const existingDraftSignatures = new Set(scannedDrafts.map(d => `${d._draftFlags?.fileName}_${d._draftFlags?.fileSize}`));
try {
for (let i = 0; i < files.length; i++) {
if (scanControlRef.current.aborted) break;
while (scanControlRef.current.paused) { await new Promise<void>(resolve => { scanControlRef.current.resumeResolve = resolve as () => void; }); }
if (scanControlRef.current.aborted) break;
const file = files[i];
const fileSignature = `${file.name}_${file.size}`;
const scanValidation = await validateFileUpload(file, ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'], 10 * 1024 * 1024);
if (!scanValidation.valid) { showToast(`File ${file.name} skipped: ${scanValidation.error}`, "error"); skippedCount++; continue; }
if (existingDraftSignatures.has(fileSignature)) { skippedCount++; continue; }
const draftInvoice = getNewInvoice(activeCompany); draftInvoice._draftId = 'draft_' + uuid();
draftInvoice._draftFlags = { isFailed: false, needsReview: false, reasons: [], fileName: file.name, fileSize: file.size, fileLastMod: file.lastModified, thumbnail: null, rawText: null };
if (file.type === 'application/pdf') {
try {
const pageCount = await getPdfPageCount(file);
if (pageCount > 1) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.reasons.push(`PDF has ${pageCount} pages — only the first page will be processed by the AI. Split the PDF and scan each page separately for full extraction.`); showToast(`Note: ${file.name} has ${pageCount} pages — only the first will be scanned.`, 'info'); }
} catch {  }
}
scanControlRef.current.abortController = new AbortController(); const signal = scanControlRef.current.abortController.signal;
try {
const { base64: base64DataAI, mime: aiMime } = await getBase64WithSmartCompression(file, false);
let previewThumbnail: string | null = null;
if (file.type.startsWith('image/')) { const { base64: thumbBase64, mime: thumbMime } = await getBase64WithSmartCompression(file, true); previewThumbnail = `data:${thumbMime};base64,${thumbBase64}`; draftInvoice._draftFlags.thumbnail = previewThumbnail; }
setMultiScanState((prev: MultiScanState) => ({ ...prev, current: i + 1, currentFileName: file.name, currentPreview: previewThumbnail, fileType: file.type }));
const rawText = await extractInvoiceWithModel(file, selectedScanModel, base64DataAI, aiMime, signal);
{ const { provider, model } = modelIdToProvider(normalizeScanModelId(selectedScanModel)); void recordScanUsage(provider, model, rawText); }
let cleanText = rawText; if (!cleanText) throw new Error("AI returned an empty response.");
cleanText = extractJSON(cleanText);
let extractedData = {}; try { extractedData = JSON.parse(cleanText); } catch { draftInvoice._draftFlags.rawText = rawText; throw new Error("AI returned unreadable format."); }
if (Array.isArray(extractedData) && extractedData.length > 0) extractedData = extractedData[0];
{ const schemaResult = ExtractedInvoiceSchema.safeParse(extractedData); if (!schemaResult.success) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.reasons.push("AI output failed schema validation — please review the extracted fields carefully."); } }
let aiItems: unknown[] = (getV(extractedData, ['items', 'lineItems', 'details', 'invoiceItems']) || []) as unknown[];
if (!Array.isArray(aiItems)) aiItems = typeof aiItems === 'object' && aiItems !== null ? Object.values(aiItems) : [];
const sanitizedAiItems = aiItems.map((aiItemRaw) => {
const aiItem = (aiItemRaw ?? {}) as Record<string, unknown>;
const cgstVal = extractNum(getV(aiItem, ['cgst', 'tax'])); const sgstVal = extractNum(getV(aiItem, ['sgst'])); const igstVal = extractNum(getV(aiItem, ['igst'])); const baseAmount = extractNum(getV(aiItem, ['price', 'rate', 'amount']));
return { id: uuid(), description: sanitizeAIString(String(getV(aiItem, ['description', 'desc', 'name', 'particulars']) || '').trim()), hsn: sanitizeAIString(String(getV(aiItem, ['hsn', 'sac', 'code']) || currentTemplate?.defaultHsn || '')), quantity: extractNum(getV(aiItem, ['quantity', 'qty']), 1), unit: sanitizeAIString(String(getV(aiItem, ['unit', 'uom', 'measure']) || currentTemplate?.defaultUnit || 'Nos')), price: baseAmount, cgst: cgstVal, sgst: sgstVal, igst: igstVal, manualTotal: '' };
}).filter(item => item.description !== '' || item.price > 0);
const addPartyIfUnique = (name: string, address: string, gst: string, pan: string, udyam: string) => {
  if (upsertPartyUnique(currentParties, name, address, gst, pan, udyam)) shouldUpdateDB = true;
};
const sName = getV(extractedData, ['sellerName', 'seller', 'vendor']), sAddr = getV(extractedData, ['sellerAddress', 'vendorAddress', 'address']);
let sGst = getV(extractedData, ['sellerGst', 'vendorGst', 'gst', 'gstin']);
const sUdyam = getV(extractedData, ['sellerUdyam', 'udyam', 'udyogAadhaar']);
let sPan = getV(extractedData, ['sellerPan', 'pan']);
const bName = getV(extractedData, ['buyerName', 'buyer', 'client', 'billedTo']), bAddr = getV(extractedData, ['buyerAddress', 'clientAddress']);
let bGst = getV(extractedData, ['buyerGst', 'clientGst']);
const bUdyam = getV(extractedData, ['buyerUdyam']);
let bPan = getV(extractedData, ['buyerPan']);
if (sGst && !validateGSTIN(sGst).valid) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.invalidGstinWarning = `Seller GSTIN "${sGst}" failed validation — dropped.`; draftInvoice._draftFlags.reasons.push(`Seller GSTIN "${sGst}" failed validation — dropped.`); sGst = ''; }
if (bGst && !validateGSTIN(bGst).valid) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.invalidGstinWarning = `Buyer GSTIN "${bGst}" failed validation — dropped.`; draftInvoice._draftFlags.reasons.push(`Buyer GSTIN "${bGst}" failed validation — dropped.`); bGst = ''; }
if (sPan && !validatePAN(sPan)) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.invalidPanWarning = `Seller PAN "${sPan}" failed validation — dropped.`; draftInvoice._draftFlags.reasons.push(`Seller PAN "${sPan}" failed validation — dropped.`); sPan = ''; }
if (bPan && !validatePAN(bPan)) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.invalidPanWarning = `Buyer PAN "${bPan}" failed validation — dropped.`; draftInvoice._draftFlags.reasons.push(`Buyer PAN "${bPan}" failed validation — dropped.`); bPan = ''; }
addPartyIfUnique(sName, sAddr, sGst, sPan, sUdyam); addPartyIfUnique(bName, bAddr, bGst, bPan, bUdyam);
sanitizedAiItems.forEach(item => { const normDesc = normalizeForMatching(item.description); if (normDesc) { const existingIndex = currentProducts.findIndex(p => normalizeForMatching(p.description) === normDesc); if (existingIndex === -1) { currentProducts.push({ ...item, id: uuid() } as unknown as Product); shouldUpdateDB = true; } else { const existing = { ...currentProducts[existingIndex] }; if (!existing.hsn && item.hsn) existing.hsn = item.hsn; if (!existing.price && item.price) existing.price = item.price; if (!existing.cgst && item.cgst) existing.cgst = item.cgst; if (!existing.sgst && item.sgst) existing.sgst = item.sgst; if (!existing.igst && item.igst) existing.igst = item.igst; if (existing.description !== item.description) existing.description = item.description; currentProducts[existingIndex] = existing; shouldUpdateDB = true; } } });
const extractedDiscount = extractNum(getV(extractedData, ['discount'])); const extractedTcs = extractNum(getV(extractedData, ['tcs', 'tcsRate', 'tcsPercent']));
Object.assign(draftInvoice, { invoiceNumber: sanitizeAIString(getV(extractedData, ['invoiceNumber', 'invoiceNo', 'billNo'])) || draftInvoice.invoiceNumber, date: normalizeDate(getV(extractedData, ['date', 'invoiceDate'])) || draftInvoice.date, dueDate: normalizeDate(getV(extractedData, ['dueDate'])) || draftInvoice.dueDate, placeOfSupply: sanitizeAIString(getV(extractedData, ['placeOfSupply'])) || draftInvoice.placeOfSupply, modeOfTransport: sanitizeAIString(getV(extractedData, ['modeOfTransport', 'transportMode'])) || draftInvoice.modeOfTransport, vehicleNo: sanitizeAIString(getV(extractedData, ['vehicleNo'])) || draftInvoice.vehicleNo, ewayBillNo: sanitizeAIString(getV(extractedData, ['ewayBillNo'])) || draftInvoice.ewayBillNo, reverseCharge: getV(extractedData, ['reverseCharge']) || draftInvoice.reverseCharge, tcsRate: extractedTcs || draftInvoice.tcsRate, tcsType: getV(extractedData, ['tcsType']) || 'percentage', sellerName: sanitizeAIString(sName) || draftInvoice.sellerName, buyerName: sanitizeAIString(bName) || draftInvoice.buyerName, sellerAddress: sanitizeAIString(sAddr) || draftInvoice.sellerAddress, buyerAddress: sanitizeAIString(bAddr) || draftInvoice.buyerAddress, sellerGst: sGst || draftInvoice.sellerGst, buyerGst: bGst || draftInvoice.buyerGst, sellerPan: sPan || draftInvoice.sellerPan, buyerPan: bPan || draftInvoice.buyerPan, sellerUdyam: sUdyam || draftInvoice.sellerUdyam, buyerUdyam: bUdyam || draftInvoice.buyerUdyam, poNumber: sanitizeAIString(getV(extractedData, ['poNumber'])) || draftInvoice.poNumber, items: sanitizedAiItems.length > 0 ? sanitizedAiItems : draftInvoice.items, discount: extractedDiscount || draftInvoice.discount, discountType: getV(extractedData, ['discountType']) || 'percentage', insurance: extractNum(getV(extractedData, ['insurance', 'freight'])) || draftInvoice.insurance, packingCharges: extractNum(getV(extractedData, ['packingCharges'])) || draftInvoice.packingCharges, roundOff: extractNum(getV(extractedData, ['roundOff']), 0, Number.NEGATIVE_INFINITY) || draftInvoice.roundOff, notes: sanitizeAIString(getV(extractedData, ['notes'])) || draftInvoice.notes, bankDetails: sanitizeAIString(getV(extractedData, ['bankDetails', 'bank'])) || draftInvoice.bankDetails, terms: sanitizeAIString(getV(extractedData, ['terms', 'termsAndConditions'])) || draftInvoice.terms });
const allParties = [...(activeCompany?.parties || []), ...currentParties];
if (draftInvoice.sellerGst) { const sellerFix = suggestGstinCorrection(draftInvoice.sellerName, draftInvoice.sellerGst, allParties); if (sellerFix) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.reasons.push(`Seller GSTIN may be OCR error — suggested correction: ${sellerFix.correctedGst} (matched: ${sellerFix.matchName}, confidence: ${sellerFix.confidence}).`); } }
if (draftInvoice.buyerGst) { const buyerFix = suggestGstinCorrection(draftInvoice.buyerName, draftInvoice.buyerGst, allParties); if (buyerFix) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.reasons.push(`Buyer GSTIN may be OCR error — suggested correction: ${buyerFix.correctedGst} (matched: ${buyerFix.matchName}, confidence: ${buyerFix.confidence}).`); } }
const auditWarnings = auditScannedInvoice(draftInvoice);
if (auditWarnings.length > 0) { draftInvoice._auditWarnings = auditWarnings; const criticalCount = auditWarnings.filter(w => w.severity === 'critical').length; if (criticalCount > 0) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.reasons.push(`${criticalCount} critical audit warning(s) detected.`); } }
if (!draftInvoice.sellerName && !draftInvoice.buyerName && sanitizedAiItems.length === 0) { draftInvoice._draftFlags.isFailed = true; draftInvoice._draftFlags.reasons.push("AI failed to extract core invoice data."); }
else { if (!draftInvoice.invoiceNumber) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.reasons.push("Missing Invoice Number."); } if (sanitizedAiItems.length === 0) { draftInvoice._draftFlags.needsReview = true; draftInvoice._draftFlags.reasons.push("No line items found."); } }
} catch (err) {
const errMsg = (err instanceof Error && err.message) ? err.message : String(err);
if (err instanceof Error && err.name === 'AbortError') { draftInvoice._draftFlags.isFailed = true; draftInvoice._draftFlags.reasons.push("Scan aborted by user."); setScannedDrafts(prev => [draftInvoice, ...prev].slice(0, SCANNED_DRAFTS_CAP)); break; }
else if (errMsg.includes("timed out")) { draftInvoice._draftFlags.isFailed = true; draftInvoice._draftFlags.reasons.push("Image processing timed out."); showToast(`File ${file.name} timed out during compression.`, "error"); }
else {
  draftInvoice._draftFlags.isFailed = true;
  draftInvoice._draftFlags.reasons.push(`Extraction error: ${errMsg}`);
  const isProxyUnavailable = errMsg.includes('proxy unavailable') || errMsg.includes('circuit breaker open') || errMsg.includes('AI proxy') || errMsg.includes('No API key and proxy unavailable');
  const isNoKey = errMsg.includes('No API keys configured') || errMsg.includes('No API key');
  const isQuotaError = /\b429\b|quota|resource[_ ]?exhausted|rate[\s_-]?limit|too many requests/i.test(errMsg);
  if (isQuotaError) {
    showToast('Daily quota limit reached for the AI provider (429). Free-tier allowances reset daily (per-minute and per-day limits apply) — wait for the reset window, switch the scan model, or add another provider\'s API key in Settings → APIs.', 'error', { persistent: true, retryAction: () => navigateTo('settings', { settingsTab: 'api' }) });
    draftInvoice._draftFlags.reasons.push('Provider quota reached (429) — switch the scan model / provider or wait for the daily reset.');
  } else if (isProxyUnavailable || isNoKey) {
    showToast('AI scanning is unavailable — the proxy is down and no API key is configured. Add a Gemini or Mistral API key in Settings → APIs, or enter the invoice manually. The partial draft has been saved in Review Drafts for manual entry.', 'error', { persistent: true, retryAction: () => navigateTo('settings') });
    draftInvoice._draftFlags.reasons.push('AI unavailable — add an API key in Settings, or fill this draft manually.');
  } else if (errMsg.includes("Invalid API Key") || errMsg.includes("All configured API keys failed")) {
    showToast("Fatal error: Invalid API Key or Network issue. Stopping scan.", "error");
    scanControlRef.current.aborted = true;
  }
}
}
setScannedDrafts(prev => [draftInvoice, ...prev].slice(0, SCANNED_DRAFTS_CAP));
existingDraftSignatures.add(fileSignature); if (!scanControlRef.current.aborted) processedCount++;
}
if (shouldUpdateDB) {
updateActiveCompanyFn(cur => {
const mergedParties = mergeById(cur.parties, currentParties);
const mergedProducts = mergeById(cur.products, currentProducts);
return { parties: mergedParties, products: mergedProducts };
});
}
if (scanControlRef.current.aborted) showToast(`Scan stopped. ${processedCount} documents processed before abort.`);
else if (skippedCount > 0) showToast(`Batch scan complete! ${processedCount} added, ${skippedCount} skipped.`);
else showToast(`Batch scan complete! ${processedCount} documents added to drafts.`);
setUnifiedScanFiles([]); if (!scanControlRef.current.aborted) navigateTo('scanned_drafts');
} finally { setMultiScanState({ isScanning: false, current: 0, total: 0, currentFileName: '', currentPreview: null, fileType: null }); setScanControlState('idle'); isScanningRef.current = false; }
}, [showToast, activeCompany, scannedDrafts, selectedScanModel, currentTemplate, extractInvoiceWithModel, updateActiveCompanyFn, navigateTo, isScanningRef, scanControlRef, setMultiScanState, setScanControlState, setScannedDrafts, setUnifiedScanFiles]);

const processSingleScanFile = useCallback(async (file: File) => {
if (isScanningRef.current) return showToast("A scan is already running.", "error"); if (!file) return;
const scanValidation = await validateFileUpload(file, ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'], 10 * 1024 * 1024);
if (!scanValidation.valid) return showToast(`File rejected: ${scanValidation.error}`, "error");
try {
const cap = await checkAiBudgetCap();
if (!cap.ok) {
setScanStatus({ loading: false, error: `Daily AI token budget reached (${cap.used.toLocaleString()} / ${cap.budget.toLocaleString()} tokens). Open Settings to raise the budget or wait until tomorrow.`, success: false, rawText: null });
showToast(`Daily AI token budget reached. Switch to manual entry or raise the budget in Settings.`, "error", { retryAction: () => navigateTo('edit'), persistent: true });
return;
}
} catch {  }
if (file.type === 'application/pdf') {
try {
const pageCount = await getPdfPageCount(file);
if (pageCount > 1) showToast(`Note: ${file.name} has ${pageCount} pages — only the first will be scanned.`, 'info');
} catch {  }
}
isScanningRef.current = true; scanControlRef.current = { paused: false, aborted: false, resumeResolve: null, abortController: null, timedOut: false };
setScanControlState('running'); setScanStatus({ loading: true, error: null, success: false, rawText: null }); setUndoScanState(invoice);
const globalTimeoutId = setTimeout(() => { if (isScanningRef.current) { scanControlRef.current.aborted = true; scanControlRef.current.timedOut = true; if (scanControlRef.current.abortController) scanControlRef.current.abortController.abort(); setScanStatus({ loading: false, error: "Scan timed out after 90 seconds. The API may be slow or unresponsive. Try again or use a different model.", success: false, rawText: null }); setScanControlState('idle'); isScanningRef.current = false; } }, 90000);
try {
scanControlRef.current.abortController = new AbortController(); const signal = scanControlRef.current.abortController.signal;
const { base64: base64DataAI, mime: aiMime } = await getBase64WithSmartCompression(file, false);
const rawText = await extractInvoiceWithModel(file, selectedScanModel, base64DataAI, aiMime, signal);
{ const { provider, model } = modelIdToProvider(normalizeScanModelId(selectedScanModel)); void recordScanUsage(provider, model, rawText); }
let cleanText = rawText; if (!cleanText) throw new Error("AI returned an empty response.");
cleanText = extractJSON(cleanText);
let extractedData = {}; try { extractedData = JSON.parse(cleanText); } catch { setScanStatus({ loading: false, error: "AI returned unreadable format. Click 'View Raw AI Response' to debug.", success: false, rawText: rawText }); return; }
if (Array.isArray(extractedData) && extractedData.length > 0) extractedData = extractedData[0];
{ const schemaResult = ExtractedInvoiceSchema.safeParse(extractedData); if (!schemaResult.success) { showToast('AI output failed schema validation — please review the extracted fields carefully.', 'warning'); } }
const sName = getV(extractedData, ['sellerName', 'seller', 'vendor']), sAddr = getV(extractedData, ['sellerAddress', 'vendorAddress', 'address']);
let sGst = getV(extractedData, ['sellerGst', 'vendorGst', 'gst', 'gstin']);
const sUdyam = getV(extractedData, ['sellerUdyam', 'udyam', 'udyogAadhaar']);
let sPan = getV(extractedData, ['sellerPan', 'pan']);
const bName = getV(extractedData, ['buyerName', 'buyer', 'client', 'billedTo']), bAddr = getV(extractedData, ['buyerAddress', 'clientAddress']);
let bGst = getV(extractedData, ['buyerGst', 'clientGst']);
const bUdyam = getV(extractedData, ['buyerUdyam']);
let bPan = getV(extractedData, ['buyerPan']);
if (sGst && !validateGSTIN(sGst).valid) { showToast(`Seller GSTIN "${sGst}" failed validation — dropped.`, 'warning'); sGst = ''; }
if (bGst && !validateGSTIN(bGst).valid) { showToast(`Buyer GSTIN "${bGst}" failed validation — dropped.`, 'warning'); bGst = ''; }
if (sPan && !validatePAN(sPan)) { showToast(`Seller PAN "${sPan}" failed validation — dropped.`, 'warning'); sPan = ''; }
if (bPan && !validatePAN(bPan)) { showToast(`Buyer PAN "${bPan}" failed validation — dropped.`, 'warning'); bPan = ''; }
const newParties = [...(activeCompany.parties || [])], currentProducts = [...(activeCompany.products || [])]; let shouldUpdateDB = false;
const addPartyIfUnique = (name: string, address: string, gst: string, pan: string, udyam: string) => {
  if (upsertPartyUnique(newParties, name, address, gst, pan, udyam)) shouldUpdateDB = true;
};
addPartyIfUnique(sName, sAddr, sGst, sPan, sUdyam); addPartyIfUnique(bName, bAddr, bGst, bPan, bUdyam);
let aiItems: unknown[] = (getV(extractedData, ['items', 'lineItems', 'details', 'invoiceItems']) || []) as unknown[];
if (!Array.isArray(aiItems)) aiItems = typeof aiItems === 'object' && aiItems !== null ? Object.values(aiItems) : [];
const sanitizedAiItems = aiItems.map((aiItemRaw) => {
const aiItem = (aiItemRaw ?? {}) as Record<string, unknown>;
const cgstVal = extractNum(getV(aiItem, ['cgst', 'tax'])); const sgstVal = extractNum(getV(aiItem, ['sgst'])); const igstVal = extractNum(getV(aiItem, ['igst'])); const baseAmount = extractNum(getV(aiItem, ['price', 'rate', 'amount']));
return { id: uuid(), description: sanitizeAIString(String(getV(aiItem, ['description', 'desc', 'name', 'particulars']) || '').trim()), hsn: sanitizeAIString(String(getV(aiItem, ['hsn', 'sac', 'code']) || currentTemplate?.defaultHsn || '')), quantity: extractNum(getV(aiItem, ['quantity', 'qty']), 1), unit: sanitizeAIString(String(getV(aiItem, ['unit', 'uom', 'measure']) || currentTemplate?.defaultUnit || 'Nos')), price: baseAmount, cgst: cgstVal, sgst: sgstVal, igst: igstVal, manualTotal: '' };
}).filter(item => item.description !== '' || item.price > 0);
sanitizedAiItems.forEach(item => { const normDesc = normalizeForMatching(item.description); if (normDesc) { const existingIndex = currentProducts.findIndex(p => normalizeForMatching(p.description) === normDesc); if (existingIndex === -1) { currentProducts.push({ ...item, id: uuid() } as unknown as Product); shouldUpdateDB = true; } else { const existing = { ...currentProducts[existingIndex] }; if (!existing.hsn && item.hsn) existing.hsn = item.hsn; if (!existing.price && item.price) existing.price = item.price; if (!existing.cgst && item.cgst) existing.cgst = item.cgst; if (!existing.sgst && item.sgst) existing.sgst = item.sgst; if (!existing.igst && item.igst) existing.igst = item.igst; if (existing.description !== item.description) existing.description = item.description; currentProducts[existingIndex] = existing; shouldUpdateDB = true; } } });
if (shouldUpdateDB) {
updateActiveCompanyFn(cur => {
const mergedParties = mergeById(cur.parties, newParties);
const mergedProducts = mergeById(cur.products, currentProducts);
return { parties: mergedParties, products: mergedProducts };
});
}
const extractedDiscount = extractNum(getV(extractedData, ['discount'])); const extractedTcs = extractNum(getV(extractedData, ['tcs', 'tcsRate', 'tcsPercent']));
setInvoice((prev: Invoice) => ({ ...prev, currency: 'INR', invoiceNumber: sanitizeAIString(getV(extractedData, ['invoiceNumber', 'invoiceNo', 'billNo'])) || prev.invoiceNumber, date: normalizeDate(getV(extractedData, ['date', 'invoiceDate'])) || prev.date, dueDate: normalizeDate(getV(extractedData, ['dueDate'])) || prev.dueDate, sellerName: sanitizeAIString(sName) || prev.sellerName, sellerAddress: sanitizeAIString(sAddr) || prev.sellerAddress, sellerGst: sGst || prev.sellerGst, sellerPan: sPan || prev.sellerPan, sellerUdyam: sUdyam || prev.sellerUdyam, buyerName: sanitizeAIString(bName) || prev.buyerName, buyerAddress: sanitizeAIString(bAddr) || prev.buyerAddress, buyerGst: bGst || prev.buyerGst, buyerPan: bPan || prev.buyerPan, buyerUdyam: bUdyam || prev.buyerUdyam, poNumber: sanitizeAIString(getV(extractedData, ['poNumber'])) || prev.poNumber, placeOfSupply: sanitizeAIString(getV(extractedData, ['placeOfSupply'])) || prev.placeOfSupply, modeOfTransport: sanitizeAIString(getV(extractedData, ['modeOfTransport', 'transportMode'])) || prev.modeOfTransport, vehicleNo: sanitizeAIString(getV(extractedData, ['vehicleNo'])) || prev.vehicleNo, ewayBillNo: sanitizeAIString(getV(extractedData, ['ewayBillNo'])) || prev.ewayBillNo, reverseCharge: getV(extractedData, ['reverseCharge']) || prev.reverseCharge, notes: sanitizeAIString(getV(extractedData, ['notes'])) || prev.notes, bankDetails: sanitizeAIString(getV(extractedData, ['bankDetails', 'bank'])) || prev.bankDetails, terms: sanitizeAIString(getV(extractedData, ['terms', 'termsAndConditions'])) || prev.terms, discount: extractedDiscount || prev.discount, discountType: getV(extractedData, ['discountType']) || 'percentage', insurance: extractNum(getV(extractedData, ['insurance', 'freight'])) || prev.insurance, packingCharges: extractNum(getV(extractedData, ['packingCharges'])) || prev.packingCharges, tcsRate: extractedTcs || prev.tcsRate, tcsType: getV(extractedData, ['tcsType']) || 'percentage', roundOff: extractNum(getV(extractedData, ['roundOff', 'rounding']), 0, Number.NEGATIVE_INFINITY) || prev.roundOff, items: sanitizedAiItems.length > 0 ? sanitizedAiItems : prev.items }));
setScanStatus({ loading: false, error: null, success: true, rawText: null }); showToast(`Scan successful! Undo available.`); setUnifiedScanFiles([]);
setIsDirty(true);
scanNavTimeoutRef.current = setTimeout(() => navigateTo('edit', { force: true }), 1500);
} catch (err) {
const errMsg = (err instanceof Error && err.message) ? err.message : String(err);
if (err instanceof Error && err.name === 'AbortError') setScanStatus({ loading: false, error: scanControlRef.current.timedOut ? 'Scan timed out after 90 seconds.' : 'Scan stopped by user.', success: false, rawText: null });
else if (errMsg.includes("timed out")) setScanStatus({ loading: false, error: "Image processing timed out. Please try again.", success: false, rawText: null });
else setScanStatus({ loading: false, error: errMsg, success: false, rawText: null });
const isProxyUnavailable = errMsg.includes('proxy unavailable') || errMsg.includes('circuit breaker open') || errMsg.includes('AI proxy') || errMsg.includes('No API key and proxy unavailable');
const isNoKey = errMsg.includes('No API keys configured') || errMsg.includes('No API key');
const friendly = isProxyUnavailable || isNoKey
  ? 'AI scanning is unavailable — the proxy is down and no API key is configured. Add a key in Settings → APIs, or enter the invoice manually.'
  : `Scan failed: ${errMsg}. Check your API key and try again.`;
showToast(friendly, 'error', { retryAction: () => {
  if (isProxyUnavailable || isNoKey) navigateTo('settings');
  else retryScanRef.current?.();
} });
setUndoScanState(null);
} finally { clearTimeout(globalTimeoutId); setScanControlState('idle'); isScanningRef.current = false; }
}, [showToast, invoice, selectedScanModel, extractInvoiceWithModel, activeCompany, updateActiveCompanyFn, navigateTo, setIsDirty, currentTemplate?.defaultHsn, currentTemplate?.defaultUnit, isScanningRef, scanControlRef, scanNavTimeoutRef, setInvoice, setScanControlState, setScanStatus, setUndoScanState, setUnifiedScanFiles]);

const handleUnifiedDrop = useCallback((e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/') || f.type === 'application/pdf'); if (files.length) setUnifiedScanFiles(files); }, [setIsDragging, setUnifiedScanFiles]);
const handleUnifiedSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => { const files = Array.from(e.target.files || []); if (files.length) setUnifiedScanFiles(files); e.target.value = ''; }, [setUnifiedScanFiles]);
const startUnifiedScan = useCallback(() => {
if (isScanningRef.current) return showToast("A scan is already in progress. Please wait.", "error");
if (unifiedScanFiles.length === 1) { processSingleScanFile(unifiedScanFiles[0]); }
else if (unifiedScanFiles.length > 1) { processMultiScanFiles(unifiedScanFiles); }
}, [showToast, unifiedScanFiles, processSingleScanFile, processMultiScanFiles, isScanningRef]);

useEffect(() => { retryScanRef.current = startUnifiedScan; }, [startUnifiedScan]);

  return {
    extractInvoiceWithModel,
    handlePauseScan, handleResumeScan, handleStopScan,
    processMultiScanFiles, processSingleScanFile,
    handleUnifiedDrop, handleUnifiedSelect, startUnifiedScan,
  };
}
