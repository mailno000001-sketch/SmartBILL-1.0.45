
import { createHash, timingSafeEqual } from 'node:crypto';

const PORT = 3001;
const HOST = '127.0.0.1'; 
const SERVICE_VERSION = '1.0.0';
const MAX_BODY_BYTES = 25 * 1024 * 1024; 
const UPSTREAM_TIMEOUT_MS = 60_000; 
const RATE_LIMIT_REQUESTS = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

const PROXY_SECRET = (process.env.SMARTBILL_PROXY_SECRET || '').trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const MISTRAL_API_KEY = (process.env.MISTRAL_API_KEY || '').trim();
const OPENROUTER_API_KEY = (process.env.OPENROUTER_API_KEY || '').trim();
const GROQ_API_KEY = (process.env.GROQ_API_KEY || '').trim();

const authConfigured = PROXY_SECRET.length > 0;

const secretSha = (s: string): Buffer => createHash('sha256').update(s, 'utf8').digest();

function secretMatches(presented: string | null): boolean {
  if (!authConfigured) return false; 
  if (!presented) return false;
  const a = secretSha(presented);
  const b = secretSha(PROXY_SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(ip: string): { limited: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { limited: false, retryAfterSec: 0 };
  }
  bucket.count += 1;
  if (bucket.count > RATE_LIMIT_REQUESTS) {
    return { limited: true, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  return { limited: false, retryAfterSec: 0 };
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, b] of rateBuckets) if (now >= b.resetAt) rateBuckets.delete(ip);
}, 30_000).unref?.();

function json(status: number, body: Record<string, unknown>, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}

interface ZaiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: unknown; 
}

interface ZaiInstance {
  chat: {
    completions: {
      create: (_args: { messages: ZaiChatMessage[] }) => Promise<unknown>;
      createVision: (_args: { messages: ZaiChatMessage[]; thinking?: { type: string } }) => Promise<unknown>;
    };
  };
}

let zaiInstance: ZaiInstance | null = null;
let zaiUnavailable = false;

async function getZai(): Promise<ZaiInstance | null> {
  if (zaiInstance) return zaiInstance;
  if (zaiUnavailable) return null;
  try {
    const mod = (await import('z-ai-web-dev-sdk')) as { default: { create: () => Promise<ZaiInstance> } };
    zaiInstance = await mod.default.create();
    console.log('[ai-proxy] local model backend ready (z-ai-web-dev-sdk)');
    return zaiInstance;
  } catch (err) {
    zaiUnavailable = true;
    console.warn('[ai-proxy] local model backend unavailable:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

interface OpenAiChoiceShape {
  message?: { role?: string; content?: unknown };
  finish_reason?: string;
}
interface OpenAiResponseShape {
  choices?: OpenAiChoiceShape[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

function readContentText(resp: unknown): { text: string; usage: OpenAiResponseShape['usage'] } {
  const r = resp as OpenAiResponseShape;
  const content = r?.choices?.[0]?.message?.content;
  const text = typeof content === 'string' ? content : '';
  return { text, usage: r?.usage };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Upstream timed out after ${ms}ms`)), ms);
    p.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

interface GeminiPart { text?: string; inlineData?: { mimeType?: string; data?: string } }
interface GeminiPayload {
  contents?: Array<{ role?: string; parts?: GeminiPart[] }>;
  systemInstruction?: { parts?: Array<{ text?: string }> };
  generationConfig?: { temperature?: number; maxOutputTokens?: number; responseMimeType?: string };
}

const MODEL_NAME_RE = /^[a-zA-Z0-9.\-_]+$/;

async function geminiViaLocalBackend(model: string, payload: GeminiPayload): Promise<Record<string, unknown>> {
  const zai = await getZai();
  if (!zai) throw new UpstreamUnavailableError();

  const messages: ZaiChatMessage[] = [];
  const sysParts = (payload.systemInstruction?.parts || [])
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean);
  if (payload.generationConfig?.responseMimeType === 'application/json') {
    sysParts.push('Respond ONLY with valid JSON — no prose, no markdown fences.');
  }
  if (sysParts.length > 0) messages.push({ role: 'system', content: sysParts.join('\n\n') });

  let hasImage = false;
  for (const turn of payload.contents || []) {
    const role = turn.role === 'model' ? 'assistant' : 'user';
    const parts: Array<Record<string, unknown>> = [];
    for (const part of turn.parts || []) {
      if (typeof part.text === 'string' && part.text.length > 0) {
        parts.push({ type: 'text', text: part.text });
      } else if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        parts.push({ type: 'image_url', image_url: { url: `data:${mime};base64,${part.inlineData.data}` } });
        hasImage = true;
      }
    }
    if (parts.length > 0) messages.push({ role, content: parts });
  }
  if (messages.length === 0 || messages.every((m) => m.role !== 'user')) {
    throw new BadRequestError('payload.contents must include at least one user turn');
  }

  const resp = hasImage
    ? await withTimeout(zai.chat.completions.createVision({ messages, thinking: { type: 'disabled' } }), UPSTREAM_TIMEOUT_MS)
    : await withTimeout(zai.chat.completions.create({ messages }), UPSTREAM_TIMEOUT_MS);

  const { text, usage } = readContentText(resp);
  if (!text) throw new Error('Local model backend returned an empty response');

  return {
    candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }],
    modelVersion: model,
    usageMetadata: {
      promptTokenCount: usage?.prompt_tokens ?? 0,
      candidatesTokenCount: usage?.completion_tokens ?? 0,
      totalTokenCount: usage?.total_tokens ?? 0,
    },
  };
}

async function geminiViaGoogle(model: string, payload: GeminiPayload): Promise<Record<string, unknown>> {
  if (!MODEL_NAME_RE.test(model)) throw new BadRequestError(`Invalid model name: "${model}"`);
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    },
  );
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`Gemini upstream error ${resp.status}${body ? ` — ${body.slice(0, 200)}` : ''}`);
  }
  return (await resp.json()) as Record<string, unknown>;
}

interface MistralChatPayload {
  model?: string;
  messages?: Array<{ role?: string; content?: unknown }>;
  temperature?: number;
  max_tokens?: number;
}

interface MistralOcrPayload {
  model?: string;
  document?: { type?: string; image_url?: string; document_url?: string };
}

const OCR_PROMPT =
  'Extract ALL text from this document image, top to bottom. Preserve the layout: headings, ' +
  'tables (as markdown tables), and line breaks. Include numbers, GSTINs, dates, invoice numbers, ' +
  'and totals exactly as printed. Output ONLY the extracted text — no commentary, no code fences.';

async function mistralChatViaLocalBackend(payload: MistralChatPayload): Promise<Record<string, unknown>> {
  const zai = await getZai();
  if (!zai) throw new UpstreamUnavailableError();
  const messages: ZaiChatMessage[] = (payload.messages || [])
    .filter((m) => typeof m.content === 'string' && m.content.length > 0)
    .map((m) => ({
      role: (m.role === 'assistant' || m.role === 'system' ? m.role : 'user') as ZaiChatMessage['role'],
      content: m.content as string,
    }));
  if (messages.length === 0) throw new BadRequestError('payload.messages must include at least one message');
  const resp = await withTimeout(zai.chat.completions.create({ messages }), UPSTREAM_TIMEOUT_MS);
  const { text, usage } = readContentText(resp);
  if (!text) throw new Error('Local model backend returned an empty response');
  return {
    choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
    model: payload.model || 'local',
    usage: {
      prompt_tokens: usage?.prompt_tokens ?? 0,
      completion_tokens: usage?.completion_tokens ?? 0,
      total_tokens: usage?.total_tokens ?? 0,
    },
  };
}

async function mistralChatViaMistral(payload: MistralChatPayload): Promise<Record<string, unknown>> {
  const resp = await fetch('https://api.mistral.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${MISTRAL_API_KEY}` },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`Mistral upstream error ${resp.status}${body ? ` — ${body.slice(0, 200)}` : ''}`);
  }
  return (await resp.json()) as Record<string, unknown>;
}

async function mistralOcrViaLocalBackend(payload: MistralOcrPayload): Promise<Record<string, unknown>> {
  const zai = await getZai();
  if (!zai) throw new UpstreamUnavailableError();
  const doc = payload.document || {};
  const dataUrl = typeof doc.image_url === 'string' ? doc.image_url
    : typeof doc.document_url === 'string' ? doc.document_url : '';
  if (!dataUrl.startsWith('data:')) throw new BadRequestError('payload.document must carry a data: URL');

  const isImage = doc.type === 'image_url' || /^data:image\//i.test(dataUrl);
  const content: Array<Record<string, unknown>> = [{ type: 'text', text: OCR_PROMPT }];
  if (isImage) {
    content.push({ type: 'image_url', image_url: { url: dataUrl } });
  } else {
    content.push({ type: 'file_url', file_url: { url: dataUrl } });
  }
  const resp = await withTimeout(
    zai.chat.completions.createVision({ messages: [{ role: 'user', content }], thinking: { type: 'disabled' } }),
    UPSTREAM_TIMEOUT_MS,
  );
  const { text } = readContentText(resp);
  if (!text) throw new Error('Local model backend returned an empty OCR response');
  return { model: payload.model || 'local-ocr', pages: [{ index: 0, markdown: text }] };
}

async function mistralOcrViaMistral(payload: MistralOcrPayload): Promise<Record<string, unknown>> {
  const resp = await fetch('https://api.mistral.ai/v1/ocr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${MISTRAL_API_KEY}` },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`Mistral upstream error ${resp.status}${body ? ` — ${body.slice(0, 200)}` : ''}`);
  }
  return (await resp.json()) as Record<string, unknown>;
}

async function listGeminiModelsViaGoogle(): Promise<string[]> {
  const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
    headers: { 'x-goog-api-key': GEMINI_API_KEY },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!resp.ok) {
    throw new Error(`Gemini model list failed: HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as { models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> };
  const models = Array.isArray(data?.models) ? data.models : [];
  return models
    .filter((m) => {
      const name = typeof m?.name === 'string' ? m.name : '';
      const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      return name.startsWith('models/gemini-') && methods.includes('generateContent');
    })
    .map((m) => (m.name as string).slice('models/'.length));
}

async function listMistralModelsViaMistral(): Promise<string[]> {
  const resp = await fetch('https://api.mistral.ai/v1/models', {
    headers: { Authorization: `Bearer ${MISTRAL_API_KEY}` },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!resp.ok) {
    throw new Error(`Mistral model list failed: HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as { data?: Array<{ id?: string }> };
  const rows = Array.isArray(data?.data) ? data.data : [];
  return rows.map((r) => (typeof r?.id === 'string' ? r.id : '')).filter(Boolean);
}

async function handleModels(bodyText: string): Promise<Response> {
  let body: { target?: unknown };
  try {
    body = JSON.parse(bodyText) as typeof body;
  } catch {
    return json(400, { error: 'Request body must be valid JSON' });
  }
  const target = body.target;
  if (target !== 'gemini' && target !== 'mistral') {
    return json(400, { error: 'target must be "gemini" or "mistral"' });
  }
  if (target === 'gemini' && !GEMINI_API_KEY) {
    return json(503, { error: 'No Gemini API key configured (the local model backend has no model list)' });
  }
  if (target === 'mistral' && !MISTRAL_API_KEY) {
    return json(503, { error: 'No Mistral API key configured (the local model backend has no model list)' });
  }
  try {
    const models = target === 'gemini'
      ? await listGeminiModelsViaGoogle()
      : await listMistralModelsViaMistral();
    return json(200, { target, models });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return json(502, { error: `Model list failed: ${msg.slice(0, 200)}` });
  }
}

const OPENAI_COMPATIBLE_MODEL_RE = /^[a-zA-Z0-9._\-/:]{1,128}$/;

interface OpenAiChatPayload {
  messages?: Array<{ role?: string; content?: unknown }>;
  temperature?: number;
  max_tokens?: number;
}

async function openAiChatViaLocalBackend(payload: OpenAiChatPayload): Promise<Record<string, unknown>> {
  const zai = await getZai();
  if (!zai) throw new UpstreamUnavailableError();
  const messages: ZaiChatMessage[] = [];
  let hasImage = false;
  for (const m of payload.messages || []) {
    const role = (m.role === 'assistant' || m.role === 'system' ? m.role : 'user') as ZaiChatMessage['role'];
    if (typeof m.content === 'string') {
      if (m.content.length > 0) messages.push({ role, content: m.content });
      continue;
    }
    if (Array.isArray(m.content)) {
      const parts: Array<Record<string, unknown>> = [];
      for (const part of m.content) {
        const p = part as { type?: string; text?: string; image_url?: { url?: string } };
        if (typeof p?.text === 'string' && p.text.length > 0) {
          parts.push({ type: 'text', text: p.text });
        } else if (p?.type === 'image_url' && typeof p.image_url?.url === 'string' && p.image_url.url.length > 0) {
          parts.push({ type: 'image_url', image_url: { url: p.image_url.url } });
          hasImage = true;
        }
      }
      if (parts.length > 0) messages.push({ role, content: parts });
    }
  }
  if (messages.length === 0) throw new BadRequestError('payload.messages must include at least one message');
  const resp = hasImage
    ? await withTimeout(zai.chat.completions.createVision({ messages, thinking: { type: 'disabled' } }), UPSTREAM_TIMEOUT_MS)
    : await withTimeout(zai.chat.completions.create({ messages }), UPSTREAM_TIMEOUT_MS);
  const { text, usage } = readContentText(resp);
  if (!text) throw new Error('Local model backend returned an empty response');
  return {
    choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
    model: 'local',
    usage: {
      prompt_tokens: usage?.prompt_tokens ?? 0,
      completion_tokens: usage?.completion_tokens ?? 0,
      total_tokens: usage?.total_tokens ?? 0,
    },
  };
}

async function handleOpenAiCompatible(target: 'openrouter' | 'groq', bodyText: string): Promise<Response> {
  let body: { target?: unknown; model?: unknown; payload?: unknown };
  try {
    body = JSON.parse(bodyText) as typeof body;
  } catch {
    return json(400, { error: 'Request body must be valid JSON' });
  }
  if (body.target !== target) {
    return json(400, { error: `target must be "${target}" for this endpoint` });
  }
  const model = typeof body.model === 'string' ? body.model : '';
  if (!OPENAI_COMPATIBLE_MODEL_RE.test(model)) {
    return json(400, { error: 'Invalid or missing model name' });
  }
  const payload = body.payload;
  if (!payload || typeof payload !== 'object') {
    return json(400, { error: 'Missing payload object' });
  }

  const apiKey = target === 'openrouter' ? OPENROUTER_API_KEY : GROQ_API_KEY;
  const upstreamUrl = target === 'openrouter'
    ? 'https://openrouter.ai/api/v1/chat/completions'
    : 'https://api.groq.com/openai/v1/chat/completions';

  try {
    const result = apiKey
      ? await (async () => {
          const resp = await fetch(upstreamUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          });
          if (!resp.ok) {
            const errBody = await resp.text().catch(() => '');
            throw new Error(`${target} upstream error ${resp.status}${errBody ? ` — ${errBody.slice(0, 200)}` : ''}`);
          }
          return (await resp.json()) as Record<string, unknown>;
        })()
      : await openAiChatViaLocalBackend(payload as OpenAiChatPayload);
    return json(200, result);
  } catch (err) {
    if (err instanceof BadRequestError) return json(400, { error: err.message });
    if (err instanceof UpstreamUnavailableError) {
      return json(503, { error: `No ${target} API key configured and the local model backend is unavailable` });
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (/\b429\b/i.test(msg) || /too many requests/i.test(msg)) {
      return json(429, { error: 'Upstream rate limited — retry shortly' }, { 'Retry-After': '30' });
    }
    return json(502, { error: `${target} call failed: ${msg.slice(0, 300)}` });
  }
}

class BadRequestError extends Error {}
class UpstreamUnavailableError extends Error {}

async function handleGemini(bodyText: string): Promise<Response> {
  let body: { target?: unknown; model?: unknown; payload?: unknown };
  try {
    body = JSON.parse(bodyText) as typeof body;
  } catch {
    return json(400, { error: 'Request body must be valid JSON' });
  }
  if (body.target !== 'gemini') {
    return json(400, { error: 'target must be "gemini" for this endpoint' });
  }
  const model = typeof body.model === 'string' ? body.model : '';
  if (!MODEL_NAME_RE.test(model)) {
    return json(400, { error: 'Invalid or missing model name' });
  }
  const payload = body.payload;
  if (!payload || typeof payload !== 'object') {
    return json(400, { error: 'Missing payload object' });
  }

  try {
    const result = GEMINI_API_KEY
      ? await geminiViaGoogle(model, payload as GeminiPayload)
      : await geminiViaLocalBackend(model, payload as GeminiPayload);
    return json(200, result);
  } catch (err) {
    if (err instanceof BadRequestError) return json(400, { error: err.message });
    if (err instanceof UpstreamUnavailableError) {
      return json(503, { error: 'No Gemini API key configured and the local model backend is unavailable' });
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (/\b429\b/i.test(msg) || /too many requests/i.test(msg)) {
      return json(429, { error: 'Upstream rate limited — retry shortly' }, { 'Retry-After': '30' });
    }
    return json(502, { error: `Gemini call failed: ${msg.slice(0, 300)}` });
  }
}

async function handleMistral(bodyText: string): Promise<Response> {
  let body: { target?: unknown; endpoint?: unknown; payload?: unknown };
  try {
    body = JSON.parse(bodyText) as typeof body;
  } catch {
    return json(400, { error: 'Request body must be valid JSON' });
  }
  if (body.target !== 'mistral') {
    return json(400, { error: 'target must be "mistral" for this endpoint' });
  }
  const endpoint = body.endpoint;
  if (endpoint !== 'ocr' && endpoint !== 'chat') {
    return json(400, { error: 'endpoint must be "ocr" or "chat"' });
  }
  const payload = body.payload;
  if (!payload || typeof payload !== 'object') {
    return json(400, { error: 'Missing payload object' });
  }

  try {
    if (endpoint === 'chat') {
      const p = payload as MistralChatPayload;
      const result = MISTRAL_API_KEY ? await mistralChatViaMistral(p) : await mistralChatViaLocalBackend(p);
      return json(200, result);
    }
    const p = payload as MistralOcrPayload;
    const result = MISTRAL_API_KEY ? await mistralOcrViaMistral(p) : await mistralOcrViaLocalBackend(p);
    return json(200, result);
  } catch (err) {
    if (err instanceof BadRequestError) return json(400, { error: err.message });
    if (err instanceof UpstreamUnavailableError) {
      return json(503, { error: 'No Mistral API key configured and the local model backend is unavailable' });
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (/\b429\b/i.test(msg) || /too many requests/i.test(msg)) {
      return json(429, { error: 'Upstream rate limited — retry shortly' }, { 'Retry-After': '30' });
    }
    return json(502, { error: `Mistral call failed: ${msg.slice(0, 300)}` });
  }
}

const server = Bun.serve({
  port: PORT,
  hostname: HOST,
  async fetch(req): Promise<Response> {
    const started = Date.now();
    const url = new URL(req.url);
    const path = url.pathname;
    const ip = server.requestIP(req)?.address ?? 'unknown';

    const finish = (resp: Response): Response => {
      console.log(`[ai-proxy] ${req.method} ${path} → ${resp.status} (${Date.now() - started}ms, ${ip})`);
      return resp;
    };

    if (path === '/api/ai-proxy/health') {
      if (req.method === 'GET' || req.method === 'HEAD') {
        return finish(json(200, {
          ok: true,
          authConfigured,
          service: 'smartbill-ai-proxy',
          version: SERVICE_VERSION,
          upstream: {
            gemini: GEMINI_API_KEY ? 'google' : 'local',
            mistral: MISTRAL_API_KEY ? 'mistral' : 'local',
            openrouter: OPENROUTER_API_KEY ? 'openrouter' : 'local',
            groq: GROQ_API_KEY ? 'groq' : 'local',
          },
        }));
      }
      return finish(new Response(null, { status: 405, headers: { Allow: 'GET' } }));
    }

    if (
      path === '/api/ai-proxy/gemini' ||
      path === '/api/ai-proxy/mistral' ||
      path === '/api/ai-proxy/openrouter' ||
      path === '/api/ai-proxy/groq' ||
      path === '/api/ai-proxy/models'
    ) {
      if (req.method === 'OPTIONS') {
        return finish(new Response(null, { status: 405, headers: { Allow: 'POST' } }));
      }
      if (req.method !== 'POST') {
        return finish(new Response(null, { status: 405, headers: { Allow: 'POST' } }));
      }

      const presented = req.headers.get('X-SmartBill-Proxy-Secret');
      if (!secretMatches(presented)) {
        return finish(json(401, { error: 'Unauthorized — missing or mismatched X-SmartBill-Proxy-Secret' }));
      }

      const rl = rateLimit(ip);
      if (rl.limited) {
        return finish(json(429, { error: 'Rate limit exceeded (30 requests/minute)' }, { 'Retry-After': String(rl.retryAfterSec) }));
      }

      const contentLength = Number(req.headers.get('content-length') || '0');
      if (contentLength > MAX_BODY_BYTES) {
        return finish(json(413, { error: `Request body exceeds the ${MAX_BODY_BYTES / (1024 * 1024)} MB cap` }));
      }
      const raw = await req.arrayBuffer();
      if (raw.byteLength > MAX_BODY_BYTES) {
        return finish(json(413, { error: `Request body exceeds the ${MAX_BODY_BYTES / (1024 * 1024)} MB cap` }));
      }
      const bodyText = new TextDecoder().decode(raw);

      const resp = path === '/api/ai-proxy/gemini'
        ? await handleGemini(bodyText)
        : path === '/api/ai-proxy/mistral'
          ? await handleMistral(bodyText)
          : path === '/api/ai-proxy/openrouter'
            ? await handleOpenAiCompatible('openrouter', bodyText)
            : path === '/api/ai-proxy/groq'
              ? await handleOpenAiCompatible('groq', bodyText)
              : await handleModels(bodyText);
      return finish(resp);
    }

    return finish(json(404, { error: 'Not found' }));
  },
});

console.log(`[ai-proxy] SmartBILL AI proxy v${SERVICE_VERSION} listening on http://${HOST}:${PORT}`);
console.log(`[ai-proxy] auth: ${authConfigured ? 'shared secret armed' : 'UNARMED (no SMARTBILL_PROXY_SECRET — POSTs will get 401)'}`);
console.log(`[ai-proxy] upstream: gemini=${GEMINI_API_KEY ? 'google' : 'local backend'}, mistral=${MISTRAL_API_KEY ? 'mistral' : 'local backend'}, openrouter=${OPENROUTER_API_KEY ? 'openrouter' : 'local backend'}, groq=${GROQ_API_KEY ? 'groq' : 'local backend'}`);
