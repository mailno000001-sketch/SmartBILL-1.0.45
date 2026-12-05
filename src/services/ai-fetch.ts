
import { logger } from './logger';

interface CircuitState {
  failures: number;
  openUntil: number; 
}
const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_COOLDOWN_MS = 60_000;
const circuitByProvider = new Map<string, CircuitState>();

const getCircuit = (provider: string): CircuitState => {
  let s = circuitByProvider.get(provider);
  if (!s) { s = { failures: 0, openUntil: 0 }; circuitByProvider.set(provider, s); }
  return s;
};

const isCircuitOpen = (provider: string): boolean => {
  const s = getCircuit(provider);
  if (s.openUntil === 0) return false;
  if (Date.now() >= s.openUntil) {
    s.openUntil = 0;
    s.failures = 0;
    return false;
  }
  return true;
};

const noteFailure = (provider: string): void => {
  const s = getCircuit(provider);
  s.failures++;
  if (s.failures >= CIRCUIT_FAILURE_THRESHOLD) {
    s.openUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
    logger.warn(`Circuit breaker opened for provider "${provider}" for ${CIRCUIT_COOLDOWN_MS}ms after ${s.failures} consecutive failures`, { module: 'ai-fetch', extra: { provider, failures: s.failures, cooldownMs: CIRCUIT_COOLDOWN_MS } });
  }
};

const noteSuccess = (provider: string): void => {
  const s = getCircuit(provider);
  s.failures = 0;
  s.openUntil = 0;
};

/** Probe-style availability check for a provider: true when the circuit is
 * closed (a half-open trial slot is resolved as success — the caller is
 * implicitly about to use the provider).
 * @internal Test-support export — the app itself infers availability from the
 *           fetch path; the vitest suite uses this to assert circuit state. */
export function isProviderAvailable(provider: string): boolean {
  const open = isCircuitOpen(provider);
  if (open) return false;
  noteSuccess(provider);
  return true;
}

/** Reset the circuit breaker for a provider. Test-support export — the
 *  vitest suite uses it to isolate circuit state between cases; the app
 *  itself never needs a manual reset. */
export function resetProviderCircuit(provider: string): void {
  circuitByProvider.delete(provider);
}

export async function fetchWithRetry(
  url: string,
  options: RequestInit,
  delays: number[] = [1000, 2000],
  signal?: AbortSignal
): Promise<unknown> {
  for (let i = 0; i <= delays.length; i++) {
    const ctrl = new AbortController();
    let timedOut = false;
    const onAbort = () => ctrl.abort();
    if (signal) {
      if (signal.aborted) ctrl.abort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    const timeoutId = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, 15000);
    try {
      const response = await fetch(url, { ...options, signal: ctrl.signal });
      if (!response.ok) {
        let errBody = '';
        try {
          const errJson = await response.json();
          errBody = errJson?.error?.message || '';
        } catch {
        }
        if (response.status === 401 || response.status === 403)
          throw new Error(
            'HTTP 401/403: Invalid API Key. Please verify your API Key in Settings.'
          );
        if (response.status === 429)
          throw new Error(
            'HTTP 429: API quota exceeded or rate limited. ' +
              (errBody
                ? '(' + Array.from(errBody).slice(0, 120).join('') + ')'
                : 'Please check your plan/billing or wait a moment.')
          );
        if (
          response.status >= 400 &&
          response.status < 500 &&
          response.status !== 429
        )
          throw new Error(
            `HTTP ${response.status}: Bad request or resource not found. ` +
              (errBody ? '(' + Array.from(errBody).slice(0, 100).join('') + ')' : '')
          );
        throw new Error(`HTTP ${response.status}: ${errBody || 'Server error'}`);
      }
      if (signal) signal.removeEventListener('abort', onAbort);
      clearTimeout(timeoutId);
      return await response.json();
    } catch (error: unknown) {
      clearTimeout(timeoutId);
      if (signal) signal.removeEventListener('abort', onAbort);
      const e = error as { message?: string; name?: string } | null | undefined;
      const errMsg = e && e.message ? e.message : String(error);
      if (signal?.aborted) throw error;
      if (timedOut && e?.name === 'AbortError') {
        throw new Error('Request timed out after 15s');
      }
      if (e && e.name === 'AbortError') throw error;
      if (errMsg.includes('timed out')) throw error;
      if (
        errMsg.includes('Invalid API Key') ||
        errMsg.includes('Bad request') ||
        errMsg.includes('quota exceeded') ||
        errMsg.includes('Rate limit')
      )
        throw error;
      if (i === delays.length)
        throw new Error('Failed after multiple retries: ' + errMsg);
      await new Promise((r) => setTimeout(r, delays[i]));
    }
  }
  throw new Error('fetchWithRetry: retry loop exhausted without returning');
}

export async function fetchAIWithKeyRotation(
  keys: string[],
  fetchOptionsBuilder: (_key: string) => { url: string; options: RequestInit },
  signal?: AbortSignal
): Promise<unknown> {
  if (!keys || keys.length === 0) {
    throw new Error('No API keys configured for this provider. Please verify your API Key in Settings.');
  }
  const sampleUrl = fetchOptionsBuilder(keys[0] || '').url || '';
  const provider = sampleUrl.includes('generativelanguage.googleapis.com')
    ? 'gemini'
    : sampleUrl.includes('api.mistral.ai')
      ? 'mistral'
      : sampleUrl.includes('openrouter.ai')
        ? 'openrouter'
        : sampleUrl.includes('api.groq.com')
          ? 'groq'
          : 'default';

  if (isCircuitOpen(provider)) {
    throw new Error(
      `${provider === 'default' ? 'AI provider' : provider.charAt(0).toUpperCase() + provider.slice(1)} appears to be down — circuit breaker is open. Try again in a minute.`
    );
  }

  const shuffledKeys = [...keys];
  for (let i = shuffledKeys.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledKeys[i], shuffledKeys[j]] = [shuffledKeys[j], shuffledKeys[i]];
  }
  let lastError: Error | null = null;
  for (const key of shuffledKeys) {
    try {
      const { url, options } = fetchOptionsBuilder(key);
      const result = await fetchWithRetry(
        url,
        options,
        [1000, 2000],
        signal
      );
      noteSuccess(provider);
      return result;
    } catch (err: unknown) {
      const e = err as { name?: string } | null | undefined;
      if (e?.name === 'AbortError') throw err;
      lastError = err as Error;
    }
  }
  noteFailure(provider);
  throw lastError || new Error('All configured API keys failed.');
}
