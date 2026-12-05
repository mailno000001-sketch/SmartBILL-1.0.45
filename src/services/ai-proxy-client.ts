
const PROXY_SECRET: string | undefined =
  typeof process !== 'undefined' && process.env && process.env.NEXT_PUBLIC_AI_PROXY_SECRET
    ? process.env.NEXT_PUBLIC_AI_PROXY_SECRET
    : undefined;

function buildProxyHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (PROXY_SECRET) headers['X-SmartBill-Proxy-Secret'] = PROXY_SECRET;
  return headers;
}

const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_COOLDOWN_MS = 60_000;
let circuitFailures = 0;
let circuitOpenUntil = 0;
let proxyRouteMissing = false;
let halfOpenInProgress = false;

const noteProxySuccess = (): void => {
  circuitFailures = 0;
  circuitOpenUntil = 0;
  halfOpenInProgress = false;
};

const noteProxyFailure = (): void => {
  if (halfOpenInProgress) {
    halfOpenInProgress = false;
    circuitFailures = CIRCUIT_FAILURE_THRESHOLD;
    circuitOpenUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
    console.warn(`[ai-proxy] Half-open trial failed — circuit re-opened for ${CIRCUIT_COOLDOWN_MS}ms`);
    return;
  }
  circuitFailures++;
  if (circuitFailures >= CIRCUIT_FAILURE_THRESHOLD) {
    circuitOpenUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
    console.warn(`[ai-proxy] Circuit breaker opened for ${CIRCUIT_COOLDOWN_MS}ms after ${circuitFailures} consecutive failures`);
  }
};

const isCircuitOpen = (): boolean => {
  if (circuitOpenUntil === 0) return false;
  if (Date.now() >= circuitOpenUntil) {
    circuitOpenUntil = 0;
    circuitFailures = 0;
    halfOpenInProgress = true;
    return false;
  }
  return true;
};

export async function isProxyAvailable(): Promise<boolean> {
  if (proxyRouteMissing) return false;
  if (isCircuitOpen()) return false;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    let resp: Response;
    try {
      resp = await fetch('/api/ai-proxy/health?XTransformPort=3001', {
        method: 'GET',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
    if (resp.status === 404) {
      proxyRouteMissing = true;
      noteProxyFailure();
      console.info('[ai-proxy] /api/ai-proxy/health returned 404 — no proxy route in this build; marking unavailable for the session.');
      return false;
    }
    if (!resp.ok) { noteProxyFailure(); return false; }
    const data = await resp.json();
    if (data.ok !== true) { noteProxyFailure(); return false; }
    noteProxySuccess();
    return true;
  } catch {
    noteProxyFailure();
    return false;
  }
}

export async function listModelsViaProxy(
  target: 'gemini' | 'mistral',
  signal?: AbortSignal
): Promise<string[] | null> {
  if (isCircuitOpen()) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    const resp = await fetch('/api/ai-proxy/models?XTransformPort=3001', {
      method: 'POST',
      headers: buildProxyHeaders(),
      body: JSON.stringify({ target }),
      signal: controller.signal,
    });
    if (resp.ok) {
      const data = (await resp.json()) as { models?: unknown };
      noteProxySuccess();
      if (!Array.isArray(data?.models)) return null;
      return data.models.filter((m): m is string => typeof m === 'string');
    }
    if (resp.status === 503 || resp.status === 401) {
      noteProxySuccess();
      return null;
    }
    noteProxyFailure();
    return null;
  } catch {
    if (!signal?.aborted) noteProxyFailure();
    return null;
  } finally {
    clearTimeout(timeout);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

export async function callGeminiViaProxy(
  model: string,
  payload: Record<string, unknown>,
  directKey?: string,
  signal?: AbortSignal
): Promise<unknown> {
  if (!isCircuitOpen()) {
    try {
      const resp = await fetch('/api/ai-proxy/gemini?XTransformPort=3001', {
        method: 'POST',
        headers: buildProxyHeaders(),
        body: JSON.stringify({ target: 'gemini', model, payload }),
        signal,
      });
      if (resp.ok) {
        noteProxySuccess();
        return await resp.json();
      }
      if (resp.status === 503) {
        console.warn('[ai-proxy] Proxy has no Gemini keys, falling back to direct mode');
        noteProxySuccess();
      } else if (resp.status === 401) {
        console.warn('[ai-proxy] Proxy rejected request (401 — shared secret mismatch). Falling back to direct mode.');
        noteProxySuccess();
      } else if (resp.status === 429) {
        noteProxyFailure();
        throw new Error(`Proxy rate limited: ${resp.status}`);
      } else {
        noteProxyFailure();
        throw new Error(`Proxy error: ${resp.status}`);
      }
    } catch (err) {
      const isAbort = err instanceof Error && (err.name === 'AbortError' || signal?.aborted === true);
      if (isAbort) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.startsWith('Proxy ')) {
        noteProxyFailure();
      }
      if (!directKey) throw err;
      console.warn('[ai-proxy] Proxy unavailable, using direct mode');
    }
  } else {
    console.warn('[ai-proxy] Circuit open — using direct mode');
  }

  if (!directKey) throw new Error('No API key and proxy unavailable');
  if (!/^[a-zA-Z0-9.\-_]+$/.test(model)) {
    throw new Error(`Invalid model name (path-traversal suspect): "${model}"`);
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': directKey },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!resp.ok) {
      let bodyText = '';
      try { bodyText = (await resp.text()).slice(0, 300); } catch {  }
      throw new Error(`Direct-mode error: ${resp.status}${bodyText ? ` — ${bodyText}` : ''}`);
    }
    return await resp.json();
  } catch (err: unknown) {
    const errName = err instanceof Error ? err.name : '';
    if (errName === 'AbortError') {
      if (signal?.aborted === true) throw err; 
      throw new Error('Direct-mode request timed out after 60s.');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

export async function callOpenAiCompatibleViaProxy(
  target: 'openrouter' | 'groq',
  model: string,
  payload: Record<string, unknown>,
  directKey?: string,
  signal?: AbortSignal
): Promise<unknown> {
  if (!isCircuitOpen()) {
    try {
      const resp = await fetch(`/api/ai-proxy/${target}?XTransformPort=3001`, {
        method: 'POST',
        headers: buildProxyHeaders(),
        body: JSON.stringify({ target, model, payload }),
        signal,
      });
      if (resp.ok) {
        noteProxySuccess();
        return await resp.json();
      }
      if (resp.status === 503) {
        console.warn(`[ai-proxy] Proxy has no ${target} keys, falling back to direct mode`);
        noteProxySuccess();
      } else if (resp.status === 401) {
        console.warn('[ai-proxy] Proxy rejected request (401 — shared secret mismatch). Falling back to direct mode.');
        noteProxySuccess();
      } else if (resp.status === 429) {
        noteProxyFailure();
        throw new Error(`Proxy rate limited: ${resp.status}`);
      } else {
        noteProxyFailure();
        throw new Error(`Proxy error: ${resp.status}`);
      }
    } catch (err) {
      const isAbort = err instanceof Error && (err.name === 'AbortError' || signal?.aborted === true);
      if (isAbort) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.startsWith('Proxy ')) {
        noteProxyFailure();
      }
      if (!directKey) throw err;
      console.warn('[ai-proxy] Proxy unavailable, using direct mode');
    }
  } else {
    console.warn('[ai-proxy] Circuit open — using direct mode');
  }

  if (!directKey) throw new Error('No API key and proxy unavailable');
  const url = target === 'openrouter'
    ? 'https://openrouter.ai/api/v1/chat/completions'
    : 'https://api.groq.com/openai/v1/chat/completions';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${directKey}` },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!resp.ok) {
      let bodyText = '';
      try { bodyText = (await resp.text()).slice(0, 300); } catch { /* body read failed — keep empty */ }
      throw new Error(`Direct-mode error: ${resp.status}${bodyText ? ` — ${bodyText}` : ''}`);
    }
    return await resp.json();
  } catch (err: unknown) {
    const errName = err instanceof Error ? err.name : '';
    if (errName === 'AbortError') {
      if (signal?.aborted === true) throw err;
      throw new Error('Direct-mode request timed out after 60s.');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

export async function callMistralViaProxy(
  endpoint: 'ocr' | 'chat',
  payload: Record<string, unknown>,
  directKey?: string,
  signal?: AbortSignal
): Promise<unknown> {
  if (!isCircuitOpen()) {
    try {
      const resp = await fetch('/api/ai-proxy/mistral?XTransformPort=3001', {
        method: 'POST',
        headers: buildProxyHeaders(),
        body: JSON.stringify({ target: 'mistral', endpoint, payload }),
        signal,
      });
      if (resp.ok) {
        noteProxySuccess();
        return await resp.json();
      }
      if (resp.status === 503) {
        console.warn('[ai-proxy] Proxy has no Mistral keys, falling back to direct mode');
        noteProxySuccess();
      } else if (resp.status === 401) {
        console.warn('[ai-proxy] Proxy rejected request (401 — shared secret mismatch). Falling back to direct mode.');
        noteProxySuccess();
      } else if (resp.status === 429) {
        noteProxyFailure();
        throw new Error(`Proxy rate limited: ${resp.status}`);
      } else {
        noteProxyFailure();
        throw new Error(`Proxy error: ${resp.status}`);
      }
    } catch (err) {
      const isAbort = err instanceof Error && (err.name === 'AbortError' || signal?.aborted === true);
      if (isAbort) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.startsWith('Proxy ')) {
        noteProxyFailure();
      }
      if (!directKey) throw err;
      console.warn('[ai-proxy] Proxy unavailable, using direct mode');
    }
  } else {
    console.warn('[ai-proxy] Circuit open — using direct mode');
  }

  if (!directKey) throw new Error('No API key and proxy unavailable');
  const url = endpoint === 'ocr'
    ? 'https://api.mistral.ai/v1/ocr'
    : 'https://api.mistral.ai/v1/chat/completions';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${directKey}` },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!resp.ok) {
      let bodyText = '';
      try { bodyText = (await resp.text()).slice(0, 300); } catch { /* body read failed — keep empty */ }
      throw new Error(`Direct-mode error: ${resp.status}${bodyText ? ` — ${bodyText}` : ''}`);
    }
    return await resp.json();
  } catch (err: unknown) {
    const errName = err instanceof Error ? err.name : '';
    if (errName === 'AbortError') {
      if (signal?.aborted === true) throw err;
      throw new Error('Direct-mode request timed out after 60s.');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}
