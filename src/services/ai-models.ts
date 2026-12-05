
import { LOCAL_STORAGE_KEYS } from '@/constants';
import { listModelsViaProxy } from './ai-proxy-client';

type AiProvider = 'gemini' | 'mistral';

export interface ScanModelOption {
  id: string;
  provider: AiProvider;
  label: string;
  hint: string;
  emoji: string;
  source: 'builtin' | 'live';
}

export interface ModelCatalog {
  gemini: ScanModelOption[];
  mistralOcrModel: string;
  mistralOcrSource: 'builtin' | 'live';
  mistralChatModel: string;
  mistralChatSource: 'builtin' | 'live';
  fetchedAt: number;
}

interface RefreshModelCatalogInput {
  geminiKeys?: string[];
  mistralKeys?: string[];
}

const BUILTIN_MISTRAL_OCR_MODEL = 'mistral-ocr-4-1';
const BUILTIN_MISTRAL_CHAT_MODEL = 'mistral-small-2603';
const BUILTIN_GEMINI_DEFAULT_MODEL = 'gemini-3.6-flash';

const BUILTIN_GEMINI_OPTIONS: ScanModelOption[] = [
  { id: 'gemini-3.8-flash', provider: 'gemini', label: 'Gemini 3.8 Flash', hint: 'most accurate', emoji: '🥇', source: 'builtin' },
  { id: 'gemini-3.6-flash', provider: 'gemini', label: 'Gemini 3.6 Flash', hint: 'fast', emoji: '⚡', source: 'builtin' },
  { id: 'gemini-3.5-flash-lite', provider: 'gemini', label: 'Gemini 3.5 Flash-Lite', hint: 'fastest', emoji: '💨', source: 'builtin' },
];

const CATALOG_TTL_MS = 24 * 60 * 60 * 1000; 
const CATALOG_CACHE_VERSION = 3;

interface CachedModelCatalog {
  v: number;
  fetchedAt: number;
  gemini: string[];
  mistralOcr: string | null;
  mistralChat: string | null;
}

let memoCatalog: ModelCatalog | null = null;
let inflightRefresh: Promise<ModelCatalog> | null = null;

function isSafeModelId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9.\-_]+$/.test(id) && id.length <= 64;
}

const GEMINI_EXCLUDE_RE =
  /embedding|aqa|tts|audio|imagen|veo|gemma|learnlm|live|robotics|computer-use|banana|thinking|image-generation|image-und?ers?tanding/;

type GeminiTier = 'frontier' | 'flash' | 'flash-lite';

function geminiTier(id: string): GeminiTier {
  if (/pro|carbon|argon|ultra|frontier/.test(id)) return 'frontier';
  if (/flash-lite|lite/.test(id)) return 'flash-lite';
  return 'flash';
}

function isFreeTierGemini(id: string): boolean {
  return geminiTier(id) !== 'frontier';
}

function geminiDisplayName(id: string): string {
  const core = id.replace(/^gemini-/, '').replace(/-\d{3,}$/, '');
  const parts = core.split('-').filter(Boolean);
  if (parts.length === 0) return 'Gemini';
  const version = parts[0];
  const rest = parts
    .slice(1)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('-');
  return rest ? `Gemini ${version} ${rest}` : `Gemini ${version}`;
}

function geminiOptionFromId(id: string): ScanModelOption {
  const tier = geminiTier(id);
  return {
    id,
    provider: 'gemini',
    label: geminiDisplayName(id),
    hint: tier === 'flash-lite' ? 'fastest' : 'fast + accurate',
    emoji: tier === 'flash-lite' ? '💨' : '⚡',
    source: 'live',
  };
}

function geminiModelScore(id: string): number {
  const m = /^gemini-(\d+)(?:[.-](\d+))?/.exec(id);
  const major = m ? parseInt(m[1], 10) : 0;
  const minor = m && m[2] ? parseInt(m[2], 10) : 0;
  let score = major * 1000 + minor * 10;
  if (geminiTier(id) === 'flash-lite') score -= 3;
  if (/preview|exp/.test(id)) score -= 2;
  return score;
}

function mistralVersionKey(id: string): number[] {
  const tail = id.replace(/^mistral-(?:ocr|small|medium|large|magistral|ministral|dev)?-?/i, '');
  const nums = tail.match(/\d+/g);
  return nums ? nums.map((n) => parseInt(n, 10)) : [];
}

function compareVersionTuples(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}

function pickMistralOcr(ids: string[]): string | null {
  const candidates = ids.filter((id) => /^mistral-ocr[a-z0-9.\-]*$/.test(id));
  if (candidates.length === 0) return null;
  if (candidates.includes('mistral-ocr-latest')) return 'mistral-ocr-latest';
  const sorted = [...candidates].sort((a, b) => compareVersionTuples(mistralVersionKey(a), mistralVersionKey(b)));
  return sorted[sorted.length - 1] ?? null;
}

function pickMistralChat(ids: string[]): string | null {
  const small = ids.filter((id) => /^mistral-small[a-z0-9.\-]*$/.test(id));
  if (small.includes('mistral-small-latest')) return 'mistral-small-latest';
  if (small.length === 0) return null;
  const sorted = [...small].sort((a, b) => compareVersionTuples(mistralVersionKey(a), mistralVersionKey(b)));
  return sorted[sorted.length - 1] ?? null;
}

interface GeminiListModelResponse {
  models?: Array<{
    name?: string;
    supportedGenerationMethods?: string[];
  }>;
}

interface MistralListModelResponse {
  data?: Array<{ id?: string }>;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  outerSignal?: AbortSignal
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  if (outerSignal) {
    if (outerSignal.aborted) ctrl.abort();
    else outerSignal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener('abort', onAbort);
  }
}

const LIST_TIMEOUT_MS = 10_000;
const GEMINI_LIST_URL = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000';
const MISTRAL_LIST_URL = 'https://api.mistral.ai/v1/models';

function curateGeminiIds(ids: string[]): string[] {
  const safe = ids.filter((id) => isSafeModelId(id) && !GEMINI_EXCLUDE_RE.test(id) && isFreeTierGemini(id));
  const ranked = [...new Set(safe)].sort((a, b) => geminiModelScore(b) - geminiModelScore(a));
  return ranked.slice(0, 6);
}

async function listGeminiModels(apiKey: string, signal?: AbortSignal): Promise<string[]> {
  const resp = await fetchWithTimeout(
    GEMINI_LIST_URL,
    { headers: { 'x-goog-api-key': apiKey } },
    LIST_TIMEOUT_MS,
    signal
  );
  if (!resp.ok) throw new Error(`Gemini model list failed: HTTP ${resp.status}`);
  const data = (await resp.json()) as GeminiListModelResponse;
  const models = Array.isArray(data?.models) ? data.models : [];
  const ids = models
    .filter((m) => {
      const name = typeof m?.name === 'string' ? m.name : '';
      const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      return name.startsWith('models/gemini-') && methods.includes('generateContent');
    })
    .map((m) => (m.name as string).slice('models/'.length));
  return curateGeminiIds(ids);
}

async function listMistralModels(apiKey: string, signal?: AbortSignal): Promise<string[]> {
  const resp = await fetchWithTimeout(
    MISTRAL_LIST_URL,
    { headers: { Authorization: `Bearer ${apiKey}` } },
    LIST_TIMEOUT_MS,
    signal
  );
  if (!resp.ok) throw new Error(`Mistral model list failed: HTTP ${resp.status}`);
  const data = (await resp.json()) as MistralListModelResponse;
  const rows = Array.isArray(data?.data) ? data.data : [];
  return rows
    .map((r) => (typeof r?.id === 'string' ? r.id : ''))
    .filter((id) => isSafeModelId(id));
}

function readCachedCatalog(): CachedModelCatalog | null {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LOCAL_STORAGE_KEYS.AI_MODELS);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedModelCatalog>;
    if (
      parsed.v !== CATALOG_CACHE_VERSION ||
      !Array.isArray(parsed.gemini) ||
      typeof parsed.fetchedAt !== 'number'
    ) {
      return null;
    }
    return {
      v: CATALOG_CACHE_VERSION,
      fetchedAt: parsed.fetchedAt,
      gemini: parsed.gemini.filter(isSafeModelId),
      mistralOcr: isSafeModelId(parsed.mistralOcr) ? parsed.mistralOcr : null,
      mistralChat: isSafeModelId(parsed.mistralChat) ? parsed.mistralChat : null,
    };
  } catch {
    return null;
  }
}

function writeCachedCatalog(cached: CachedModelCatalog): void {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_STORAGE_KEYS.AI_MODELS, JSON.stringify(cached));
  } catch {
  }
}

function buildCatalog(cached: CachedModelCatalog | null): ModelCatalog {
  const liveGemini = (cached?.gemini ?? [])
    .filter((id) => isSafeModelId(id) && isFreeTierGemini(id))
    .map(geminiOptionFromId)
    .slice(0, 6);
  const gemini = liveGemini.length > 0 ? liveGemini : BUILTIN_GEMINI_OPTIONS;
  const mistralOcrModel =
    cached?.mistralOcr && isSafeModelId(cached.mistralOcr)
      ? cached.mistralOcr
      : BUILTIN_MISTRAL_OCR_MODEL;
  const mistralChatModel =
    cached?.mistralChat && isSafeModelId(cached.mistralChat)
      ? cached.mistralChat
      : BUILTIN_MISTRAL_CHAT_MODEL;
  return {
    gemini,
    mistralOcrModel,
    mistralOcrSource: cached?.mistralOcr ? 'live' : 'builtin',
    mistralChatModel,
    mistralChatSource: cached?.mistralChat ? 'live' : 'builtin',
    fetchedAt: cached?.fetchedAt ?? 0,
  };
}

export function getScanModelCatalog(): ModelCatalog {
  if (memoCatalog) return memoCatalog;
  memoCatalog = buildCatalog(readCachedCatalog());
  return memoCatalog;
}

export function isCatalogStale(): boolean {
  const fetchedAt = getScanModelCatalog().fetchedAt;
  return fetchedAt === 0 || Date.now() - fetchedAt > CATALOG_TTL_MS;
}

export async function refreshScanModelCatalog(
  input: RefreshModelCatalogInput,
  opts: { force?: boolean; signal?: AbortSignal } = {}
): Promise<ModelCatalog> {
  if (!opts.force && !isCatalogStale()) return getScanModelCatalog();
  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    const geminiKeys = (input.geminiKeys ?? []).map((k) => k.trim()).filter(Boolean);
    const mistralKeys = (input.mistralKeys ?? []).map((k) => k.trim()).filter(Boolean);
    const prev = readCachedCatalog();

    const [geminiIds, mistralIds] = await Promise.all([
      geminiKeys.length > 0
        ? listGeminiModels(geminiKeys[0] as string, opts.signal).catch(() => null)
        : listModelsViaProxy('gemini', opts.signal).then((ids) => (ids === null ? null : curateGeminiIds(ids))),
      mistralKeys.length > 0
        ? listMistralModels(mistralKeys[0] as string, opts.signal).catch(() => null)
        : listModelsViaProxy('mistral', opts.signal),
    ]);

    const nextGemini =
      geminiIds && geminiIds.length > 0 ? geminiIds : (prev?.gemini ?? []);
    const nextOcr = mistralIds ? pickMistralOcr(mistralIds) : (prev?.mistralOcr ?? null);
    const nextChat = mistralIds ? pickMistralChat(mistralIds) : (prev?.mistralChat ?? null);

    const anySuccess =
      (geminiIds !== null && geminiIds.length > 0) || nextOcr !== null || nextChat !== null;
    const fetchedAt = anySuccess ? Date.now() : (prev?.fetchedAt ?? 0);

    const cached: CachedModelCatalog = {
      v: CATALOG_CACHE_VERSION,
      fetchedAt,
      gemini: nextGemini,
      mistralOcr: nextOcr,
      mistralChat: nextChat,
    };
    writeCachedCatalog(cached);
    memoCatalog = buildCatalog(cached);
    return memoCatalog;
  })();

  try {
    return await inflightRefresh;
  } finally {
    inflightRefresh = null;
  }
}

export const OPENROUTER_SCAN_MODEL_ID = 'openrouter-vision';
export const GROQ_SCAN_MODEL_ID = 'groq-vision';

const BUILTIN_OPENROUTER_MODEL = 'meta-llama/llama-4-scout:free';

const BUILTIN_GROQ_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';

export function resolveOpenRouterModel(): string {
  return BUILTIN_OPENROUTER_MODEL;
}

export function resolveGroqModel(): string {
  return BUILTIN_GROQ_MODEL;
}

export function getAutoCascadeModels(): string[] {
  const cat = getScanModelCatalog();
  if (cat.gemini[0]?.source === 'live') {
    const best = cat.gemini[0].id;
    const flash = cat.gemini.find((o) => geminiTier(o.id) === 'flash')?.id ?? cat.gemini[1]?.id ?? best;
    return [best, flash, 'mistral-ocr', OPENROUTER_SCAN_MODEL_ID, GROQ_SCAN_MODEL_ID];
  }
  return ['gemini-3.8-flash', 'gemini-3.6-flash', 'mistral-ocr', OPENROUTER_SCAN_MODEL_ID, GROQ_SCAN_MODEL_ID];
}

export function resolveGeminiDefaultModel(): string {
  const cat = getScanModelCatalog();
  if (cat.gemini[0]?.source === 'live') {
    return cat.gemini.find((o) => geminiTier(o.id) === 'flash')?.id ?? cat.gemini[0].id;
  }
  return BUILTIN_GEMINI_DEFAULT_MODEL;
}

export function resolveMistralOcrModel(): string {
  return getScanModelCatalog().mistralOcrModel;
}

export function resolveMistralChatModel(): string {
  return getScanModelCatalog().mistralChatModel;
}
