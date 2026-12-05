import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let isProxyAvailable: typeof import('@/services/ai-proxy-client').isProxyAvailable;
let callGeminiViaProxy: typeof import('@/services/ai-proxy-client').callGeminiViaProxy;
let callMistralViaProxy: typeof import('@/services/ai-proxy-client').callMistralViaProxy;

beforeEach(async () => {
  vi.resetModules();
  const mod = await import('@/services/ai-proxy-client');
  isProxyAvailable = mod.isProxyAvailable;
  callGeminiViaProxy = mod.callGeminiViaProxy;
  callMistralViaProxy = mod.callMistralViaProxy;
});

afterEach(() => {
  vi.unstubAllGlobals();
  // Restore NODE_ENV if a test stubbed it (vitest 4.1.10 lacks vi.unstubEnvs).
  if (process.env.NODE_ENV !== 'test') {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'test';
  }
});

function stubFetchResponse(status: number, body: unknown = ''): ReturnType<typeof vi.fn> {
  return vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
}

function stubFetchThrow(err: unknown): ReturnType<typeof vi.fn> {
  return vi.fn(async () => { throw err; });
}

function makeAbortError(message = 'Aborted'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

describe('SEC-FIX: X-SmartBill-Proxy-Secret header', () => {
  it('sends X-SmartBill-Proxy-Secret header when NEXT_PUBLIC_AI_PROXY_SECRET is set', async () => {
    process.env.NEXT_PUBLIC_AI_PROXY_SECRET = 'test-secret-12345';
    vi.resetModules();
    const mod = await import('@/services/ai-proxy-client');
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    await mod.callGeminiViaProxy('gemini-1.5-flash', {});
    const opts = fetchSpy.mock.calls[0][1] as RequestInit;
    expect((opts.headers as Record<string, string>)['X-SmartBill-Proxy-Secret']).toBe('test-secret-12345');
    delete process.env.NEXT_PUBLIC_AI_PROXY_SECRET;
  });

  it('sends the secret header on callMistralViaProxy too', async () => {
    process.env.NEXT_PUBLIC_AI_PROXY_SECRET = 'mistral-secret-67890';
    vi.resetModules();
    const mod = await import('@/services/ai-proxy-client');
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    await mod.callMistralViaProxy('chat', {});
    const opts = fetchSpy.mock.calls[0][1] as RequestInit;
    expect((opts.headers as Record<string, string>)['X-SmartBill-Proxy-Secret']).toBe('mistral-secret-67890');
    delete process.env.NEXT_PUBLIC_AI_PROXY_SECRET;
  });

  it('does NOT send the secret header when NEXT_PUBLIC_AI_PROXY_SECRET is unset', async () => {
    delete process.env.NEXT_PUBLIC_AI_PROXY_SECRET;
    vi.resetModules();
    const mod = await import('@/services/ai-proxy-client');
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    await mod.callGeminiViaProxy('gemini-1.5-flash', {});
    const opts = fetchSpy.mock.calls[0][1] as RequestInit;
    expect((opts.headers as Record<string, string>)['X-SmartBill-Proxy-Secret']).toBeUndefined();
  });

  it('does NOT send the secret header on the /health probe (exempt endpoint)', async () => {
    process.env.NEXT_PUBLIC_AI_PROXY_SECRET = 'health-secret-abc';
    vi.resetModules();
    const mod = await import('@/services/ai-proxy-client');
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    await mod.isProxyAvailable();
    const opts = fetchSpy.mock.calls[0][1] as RequestInit;
    expect((opts.headers as Record<string, string> | undefined)?.['X-SmartBill-Proxy-Secret']).toBeUndefined();
    delete process.env.NEXT_PUBLIC_AI_PROXY_SECRET;
  });
});

describe('isProxyAvailable', () => {
  it('returns false when fetch fails (network error)', async () => {
    vi.stubGlobal('fetch', stubFetchThrow(new Error('Network')));
    expect(await isProxyAvailable()).toBe(false);
  });

  it('treats a 404 as "no proxy route in this build" and CACHES it (no further fetches)', async () => {
    const fetchSpy = stubFetchResponse(404, 'Not Found');
    vi.stubGlobal('fetch', fetchSpy);
    expect(await isProxyAvailable()).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await isProxyAvailable()).toBe(false);
    expect(await isProxyAvailable()).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('a non-404 failure does NOT latch (normal breaker behavior continues)', async () => {
    const fetchSpy = stubFetchResponse(500, 'Server Error');
    vi.stubGlobal('fetch', fetchSpy);
    expect(await isProxyAvailable()).toBe(false);
    expect(await isProxyAvailable()).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('returns true when /health returns { ok: true }', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(200, { ok: true }));
    expect(await isProxyAvailable()).toBe(true);
  });

  it('returns false when /health returns non-ok status', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500, 'Server Error'));
    expect(await isProxyAvailable()).toBe(false);
  });

  it('returns false when /health returns ok: false', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(200, { ok: false }));
    expect(await isProxyAvailable()).toBe(false);
  });

  it('returns false when /health returns missing ok field', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(200, {}));
    expect(await isProxyAvailable()).toBe(false);
  });

  it('returns false when /health returns ok: "true" (string, not boolean)', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(200, { ok: 'true' }));
    expect(await isProxyAvailable()).toBe(false);
  });

  it('returns false when /health returns ok: 1 (number, not boolean)', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(200, { ok: 1 }));
    expect(await isProxyAvailable()).toBe(false);
  });

  it('uses GET method with abort controller signal', async () => {
    const fetchSpy = stubFetchResponse(200, { ok: true });
    vi.stubGlobal('fetch', fetchSpy);
    await isProxyAvailable();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const args = fetchSpy.mock.calls[0];
    expect(args[0]).toBe('/api/ai-proxy/health?XTransformPort=3001');
    const opts = args[1] as RequestInit;
    expect(opts.method).toBe('GET');
    expect(opts.signal).toBeInstanceOf(AbortSignal);
  });

  it('returns false when fetch is aborted (timeout fires before response)', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn(async (_url: string, opts: RequestInit) => {
      await new Promise<void>(resolve => {
        opts.signal?.addEventListener('abort', () => resolve());
      });
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchSpy);
    const promise = isProxyAvailable();
    vi.advanceTimersByTime(2100);
    const r = await promise;
    expect(r).toBe(false);
    vi.useRealTimers();
  });

  it('clears the abort timeout after the response arrives (no leak)', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    vi.stubGlobal('fetch', stubFetchResponse(200, { ok: true }));
    await isProxyAvailable();
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });

  it('clears the abort timeout even when fetch throws', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    vi.stubGlobal('fetch', stubFetchThrow(new Error('boom')));
    await isProxyAvailable();
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });

  it('returns false immediately when circuit breaker is open', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await isProxyAvailable();
    }
    const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    const r = await isProxyAvailable();
    expect(r).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('half-open trial: after cooldown expires, a single trial call is allowed', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await isProxyAvailable();
    }
    vi.advanceTimersByTime(61_000);
    vi.stubGlobal('fetch', stubFetchResponse(200, { ok: true }));
    const r = await isProxyAvailable();
    expect(r).toBe(true);
    vi.useRealTimers();
  });

  it('half-open trial failure immediately re-opens the circuit', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await isProxyAvailable();
    }
    vi.advanceTimersByTime(61_000);
    vi.stubGlobal('fetch', stubFetchThrow(new Error('still down')));
    const r1 = await isProxyAvailable();
    expect(r1).toBe(false);
    const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    const r2 = await isProxyAvailable();
    expect(r2).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('logs a warning when the circuit opens (5 consecutive failures)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await isProxyAvailable();
    }
    const openingWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit breaker opened'));
    expect(openingWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('logs a warning when a half-open trial fails', async () => {
    vi.useFakeTimers();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await isProxyAvailable();
    }
    vi.advanceTimersByTime(61_000);
    warnSpy.mockClear();
    vi.stubGlobal('fetch', stubFetchThrow(new Error('trial fail')));
    await isProxyAvailable();
    const halfOpenWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Half-open trial failed'));
    expect(halfOpenWarning).toBeDefined();
    warnSpy.mockRestore();
    vi.useRealTimers();
  });

  it('noteProxySuccess resets the failure counter after a successful call', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 4; i++) {
      await isProxyAvailable();
    }
    vi.stubGlobal('fetch', stubFetchResponse(200, { ok: true }));
    expect(await isProxyAvailable()).toBe(true);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', stubFetchResponse(500));
    await isProxyAvailable();
    const openingWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit breaker opened'));
    expect(openingWarning).toBeUndefined();
    warnSpy.mockRestore();
  });

  it('4 failures do NOT open the circuit (threshold = 5)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 4; i++) {
      await isProxyAvailable();
    }
    const openingWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit breaker opened'));
    expect(openingWarning).toBeUndefined();
    warnSpy.mockRestore();
  });
});

describe('callGeminiViaProxy', () => {
  it('returns JSON on successful proxy call', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(200, { data: 'ok' }));
    expect(await callGeminiViaProxy('gemini-1.5-flash', { prompt: 'hi' })).toEqual({ data: 'ok' });
  });

  it('POSTs to /api/ai-proxy/gemini?XTransformPort=3001 with target:model:payload body', async () => {
    const fetchSpy = stubFetchResponse(200, { ok: true });
    vi.stubGlobal('fetch', fetchSpy);
    await callGeminiViaProxy('gemini-1.5-flash', { prompt: 'hi' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/ai-proxy/gemini?XTransformPort=3001');
    const reqInit = opts as RequestInit;
    expect(reqInit.method).toBe('POST');
    expect((reqInit.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(reqInit.body as string)).toEqual({ target: 'gemini', model: 'gemini-1.5-flash', payload: { prompt: 'hi' } });
  });

  it('throws on 429 rate limited', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(429, 'Rate Limited'));
    await expect(callGeminiViaProxy('gemini-1.5-flash', {})).rejects.toThrow(/rate limited/i);
  });

  it('throws on non-503/429 error status', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500, 'Server Error'));
    await expect(callGeminiViaProxy('gemini-1.5-flash', {})).rejects.toThrow(/Proxy error/i);
  });

  it('falls back to direct mode on 503 (no keys) when directKey provided', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls++;
      if (calls === 1) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));
    const r = await callGeminiViaProxy('gemini-1.5-flash', {}, 'direct-api-key');
    expect(r).toEqual({ ok: true });
    expect(calls).toBe(2);
  });

  it('logs a warning when proxy has no Gemini keys (503)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (_url: string, _opts: RequestInit) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    await callGeminiViaProxy('gemini-1.5-flash', {}, 'direct-key');
    const noKeysWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Proxy has no Gemini keys'));
    expect(noKeysWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('throws the original fetch error when no directKey and proxy fails', async () => {
    vi.stubGlobal('fetch', stubFetchThrow(new Error('Network down')));
    await expect(callGeminiViaProxy('gemini-1.5-flash', {})).rejects.toThrow('Network down');
  });

  it('throws on invalid model name (path-traversal suspect)', async () => {
    vi.stubGlobal('fetch', stubFetchThrow(new Error('Should not reach')));
    await expect(callGeminiViaProxy('../etc/passwd', {}, 'direct-key')).rejects.toThrow(/path-traversal/i);
  });

  it('throws on invalid model name with spaces', async () => {
    vi.stubGlobal('fetch', stubFetchThrow(new Error('Should not reach')));
    await expect(callGeminiViaProxy('gemini 1.5 flash', {}, 'direct-key')).rejects.toThrow(/path-traversal/i);
  });

  it('throws on invalid model name with slashes', async () => {
    vi.stubGlobal('fetch', stubFetchThrow(new Error('Should not reach')));
    await expect(callGeminiViaProxy('models/gemini-1.5', {}, 'direct-key')).rejects.toThrow(/path-traversal/i);
  });

  it('accepts a valid model name with dots, hyphens, underscores', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    const r = await callGeminiViaProxy('gemini-1.5-flash-latest', {}, 'direct-key');
    expect(r).toEqual({ ok: true });
  });

  it('direct-mode Gemini 400/401/500 reject with status-bearing errors [REMEDIATION P2.5]', async () => {
    for (const status of [400, 401, 500]) {
      vi.stubGlobal('fetch', vi.fn(async (_url: string) => {
        const u = String(_url);
        if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
        return new Response(JSON.stringify({ error: { message: `upstream-boom-${status}` } }), { status });
      }));
      let err: unknown;
      try {
        await callGeminiViaProxy('gemini-1.5-flash', {}, 'direct-key');
      } catch (e) {
        err = e;
      }
      expect(err, `status ${status} must reject`).toBeInstanceOf(Error);
      expect((err as Error).message).toContain(`Direct-mode error: ${status}`);
      expect((err as Error).message).toContain(`upstream-boom-${status}`);
    }
  });

  it('direct-mode Gemini 200 still returns the parsed JSON (control for P2.5)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    await expect(callGeminiViaProxy('gemini-1.5-flash', {}, 'direct-key')).resolves.toEqual({ ok: true });
  });

  it('TEST-C: 401 (auth failed) falls through to direct mode with a directKey (Gemini path, covers line 206)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls++;
      if (calls === 1) return new Response('Unauthorized', { status: 401 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    const r = await callGeminiViaProxy('gemini-1.5-flash', {}, 'direct-api-key');
    expect(r).toEqual({ ok: true });
    expect(calls).toBe(2); 
    const secretWarning = warnSpy.mock.calls.find(c =>
      String(c[0]).includes('shared secret mismatch')
    );
    expect(secretWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('TEST-C: 401 without a directKey throws "No API key and proxy unavailable" (Gemini path, no circuit penalty)', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(401, 'Unauthorized'));
    await expect(callGeminiViaProxy('gemini-1.5-flash', {})).rejects.toThrow(/No API key and proxy unavailable/);
  });

  it('AbortError from caller signal is re-thrown (not counted against circuit)', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    vi.stubGlobal('fetch', stubFetchThrow(new DOMException('Aborted', 'AbortError')));
    await expect(callGeminiViaProxy('gemini-1.5-flash', {}, 'key', ctrl.signal)).rejects.toThrow();
  });

  it('AbortError detected via signal.aborted === true (no AbortError name)', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    vi.stubGlobal('fetch', stubFetchThrow(new Error('fetch aborted'))); 
    await expect(callGeminiViaProxy('gemini-1.5-flash', {}, 'key', ctrl.signal)).rejects.toThrow('fetch aborted');
  });

  it('direct-mode fetch uses x-goog-api-key header', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callGeminiViaProxy('gemini-1.5-flash', { prompt: 'hi' }, 'my-key');
    const directCall = fetchSpy.mock.calls[1];
    const opts = directCall[1] as RequestInit;
    expect((opts.headers as Record<string, string>)['x-goog-api-key']).toBe('my-key');
  });

  it('direct-mode URL is https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent', async () => {
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callGeminiViaProxy('gemini-1.5-flash', {}, 'my-key');
    const directUrl = fetchSpy.mock.calls[1][0];
    expect(directUrl).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent');
  });

  it('direct-mode passes the payload as JSON body', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callGeminiViaProxy('gemini-1.5-flash', { prompt: 'hi' }, 'my-key');
    const opts = fetchSpy.mock.calls[1][1] as RequestInit;
    expect(JSON.parse(opts.body as string)).toEqual({ prompt: 'hi' });
  });

  it('direct-mode combines caller signal with internal timeout (signal already aborted before fetch)', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchSpy);
    await expect(callGeminiViaProxy('gemini-1.5-flash', {}, 'my-key', ctrl.signal)).rejects.toThrow();
  });

  it('direct-mode: AbortError from caller signal re-throws raw (not converted to timeout error)', async () => {
    const ctrl = new AbortController();
    const fetchSpy = vi.fn(async (_url: string, opts: RequestInit) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      await new Promise<void>(resolve => opts.signal?.addEventListener('abort', () => resolve()));
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchSpy);
    const promise = callGeminiViaProxy('gemini-1.5-flash', {}, 'my-key', ctrl.signal);
    setTimeout(() => ctrl.abort(), 10);
    await expect(promise).rejects.toThrow();
  });

  it('direct-mode: caller signal aborted + AbortError thrown → re-throws raw err (line 238 path)', async () => {
    const ctrl = new AbortController();
    ctrl.abort(); 
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      throw makeAbortError();
    });
    vi.stubGlobal('fetch', fetchSpy);
    const err = await callGeminiViaProxy('gemini-1.5-flash', {}, 'my-key', ctrl.signal).catch(e => e) as Error;
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('AbortError');
    expect(err.message).toBe('Aborted');
  });

  it('direct-mode: 60s timeout fires AbortError → converted to timeout error message', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn(async (_url: string, opts: RequestInit) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Promise<Response>((_, reject) => {
        opts.signal?.addEventListener('abort', () => reject(makeAbortError()));
      });
    });
    vi.stubGlobal('fetch', fetchSpy);
    const promise = callGeminiViaProxy('gemini-1.5-flash', {}, 'my-key');
    const wrapped = promise.catch(e => e);
    await vi.advanceTimersByTimeAsync(61_000);
    const err = await wrapped as Error;
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('Direct-mode request timed out after 60s.');
    vi.useRealTimers();
  });

  it('direct-mode: non-AbortError fetch failure is re-thrown as-is', async () => {
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      throw new Error('Upstream 500');
    });
    vi.stubGlobal('fetch', fetchSpy);
    await expect(callGeminiViaProxy('gemini-1.5-flash', {}, 'my-key')).rejects.toThrow('Upstream 500');
  });

  it('direct-mode: fetch throws a non-Error value (string) — re-thrown as-is', async () => {
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      throw 'string error';
    });
    vi.stubGlobal('fetch', fetchSpy);
    await expect(callGeminiViaProxy('gemini-1.5-flash', {}, 'my-key')).rejects.toBe('string error');
  });

  it('production mode with a user key: direct mode runs (documented packaged-app behavior)', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    vi.stubGlobal('fetch', stubFetchThrow(new Error('Network down')));
    await expect(callGeminiViaProxy('gemini-1.5-flash', {}, 'direct-key')).rejects.toThrow(/Network down/);
  });

  it('production mode + proxy 503: falls back to direct mode with the user key', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    vi.stubGlobal('fetch', stubFetchResponse(503));
    await expect(callGeminiViaProxy('gemini-1.5-flash', {}, 'direct-key')).rejects.toThrow(/Direct-mode error: 503/);
  });

  it('production mode without a key still fails clearly (circuit open)', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    }
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    vi.stubGlobal('fetch', stubFetchResponse(500));
    await expect(callGeminiViaProxy('gemini-1.5-flash', {})).rejects.toThrow(/No API key and proxy unavailable/);
  });

  it('circuit open: falls through to direct mode (logs "Circuit open")', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    }
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchSpy = vi.fn(async (_url: string) => {
      return new Response(JSON.stringify({ ok: 'direct' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    const r = await callGeminiViaProxy('gemini-1.5-flash', {}, 'direct-key');
    expect(r).toEqual({ ok: 'direct' });
    const circuitOpenWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit open'));
    expect(circuitOpenWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('circuit open + no direct key → throws "No API key and proxy unavailable"', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    }
    vi.stubGlobal('fetch', stubFetchResponse(500));
    await expect(callGeminiViaProxy('gemini-1.5-flash', {})).rejects.toThrow(/No API key and proxy unavailable/);
  });

  it('network error falls back to direct mode when directKey provided (counts against circuit)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) throw new Error('Network down');
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    const r = await callGeminiViaProxy('gemini-1.5-flash', {}, 'my-key');
    expect(r).toEqual({ ok: true });
    const directModeWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Proxy unavailable, using direct mode'));
    expect(directModeWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('network error WITHOUT "Proxy " prefix counts against the circuit', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', stubFetchThrow(new Error('Network down')));
    for (let i = 0; i < 5; i++) {
      await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    }
    const openingWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit breaker opened'));
    expect(openingWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('does NOT count against circuit when error starts with "Proxy " (already counted)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', stubFetchResponse(429));
    for (let i = 0; i < 4; i++) {
      await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    }
    const openingWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit breaker opened'));
    expect(openingWarning).toBeUndefined();
    warnSpy.mockRestore();
  });

  it('clears the 60s timeout after direct-mode fetch resolves', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callGeminiViaProxy('gemini-1.5-flash', {}, 'my-key');
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });

  it('clears the 60s timeout even when direct-mode fetch throws', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      throw new Error('direct-mode boom');
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callGeminiViaProxy('gemini-1.5-flash', {}, 'my-key').catch(() => {});
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });
});

describe('callMistralViaProxy', () => {
  it('returns JSON on successful proxy call', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(200, { ok: true }));
    expect(await callMistralViaProxy('chat', { messages: [] })).toEqual({ ok: true });
  });

  it('POSTs to /api/ai-proxy/mistral?XTransformPort=3001 with target:endpoint:payload body', async () => {
    const fetchSpy = stubFetchResponse(200, { ok: true });
    vi.stubGlobal('fetch', fetchSpy);
    await callMistralViaProxy('chat', { messages: [] });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, opts] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/ai-proxy/mistral?XTransformPort=3001');
    const reqInit = opts as RequestInit;
    expect(reqInit.method).toBe('POST');
    expect((reqInit.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(reqInit.body as string)).toEqual({ target: 'mistral', endpoint: 'chat', payload: { messages: [] } });
  });

  it('throws on 429 rate limited', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(429, 'Rate Limited'));
    await expect(callMistralViaProxy('chat', {})).rejects.toThrow(/rate limited/i);
  });

  it('throws on 500 server error', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500, 'Server Error'));
    await expect(callMistralViaProxy('chat', {})).rejects.toThrow(/Proxy error/i);
  });

  it('SEC-FIX: 401 (auth failed) falls through to direct mode with a directKey (no circuit penalty)', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls++;
      if (calls === 1) return new Response('Unauthorized', { status: 401 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));
    const r = await callMistralViaProxy('chat', {}, 'mistral-key');
    expect(r).toEqual({ ok: true });
    expect(calls).toBe(2);
  });

  it('SEC-FIX: 401 without a directKey throws "No API key and proxy unavailable" (falls through, no circuit penalty)', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(401, 'Unauthorized'));
    await expect(callMistralViaProxy('chat', {})).rejects.toThrow(/No API key and proxy unavailable/);
  });

  it('direct-mode Mistral 400/401/500 reject with status-bearing errors [REMEDIATION P2.5]', async () => {
    for (const status of [400, 401, 500]) {
      vi.stubGlobal('fetch', vi.fn(async (_url: string) => {
        const u = String(_url);
        if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
        return new Response(JSON.stringify({ message: `mistral-boom-${status}` }), { status });
      }));
      let err: unknown;
      try {
        await callMistralViaProxy('chat', {}, 'direct-key');
      } catch (e) {
        err = e;
      }
      expect(err, `status ${status} must reject`).toBeInstanceOf(Error);
      expect((err as Error).message).toContain(`Direct-mode error: ${status}`);
      expect((err as Error).message).toContain(`mistral-boom-${status}`);
    }
  });

  it('throws on 401 unauthorized (legacy: with directKey, falls through to direct mode)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('Unauthorized', { status: 401 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    const r = await callMistralViaProxy('chat', {}, 'direct-key');
    expect(r).toEqual({ ok: true });
  });

  it('falls back to direct mode on 503', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls++;
      if (calls === 1) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));
    const r = await callMistralViaProxy('chat', {}, 'mistral-key');
    expect(r).toEqual({ ok: true });
    expect(calls).toBe(2);
  });

  it('logs a warning when proxy has no Mistral keys (503)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    await callMistralViaProxy('chat', {}, 'mistral-key');
    const noKeysWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Proxy has no Mistral keys'));
    expect(noKeysWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('throws the original fetch error when no directKey + proxy fails', async () => {
    vi.stubGlobal('fetch', stubFetchThrow(new Error('Network down')));
    await expect(callMistralViaProxy('chat', {})).rejects.toThrow('Network down');
  });

  it('AbortError from caller signal is re-thrown', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    vi.stubGlobal('fetch', stubFetchThrow(new DOMException('Aborted', 'AbortError')));
    await expect(callMistralViaProxy('chat', {}, 'key', ctrl.signal)).rejects.toThrow();
  });

  it('AbortError detected via signal.aborted === true (no AbortError name)', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    vi.stubGlobal('fetch', stubFetchThrow(new Error('generic error')));
    await expect(callMistralViaProxy('chat', {}, 'key', ctrl.signal)).rejects.toThrow('generic error');
  });

  it('direct-mode URL for "chat" endpoint is /v1/chat/completions', async () => {
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callMistralViaProxy('chat', {}, 'mistral-key');
    const directUrl = fetchSpy.mock.calls[1][0];
    expect(directUrl).toBe('https://api.mistral.ai/v1/chat/completions');
  });

  it('direct-mode URL for "ocr" endpoint is /v1/ocr', async () => {
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callMistralViaProxy('ocr', {}, 'mistral-key');
    const directUrl = fetchSpy.mock.calls[1][0];
    expect(directUrl).toBe('https://api.mistral.ai/v1/ocr');
  });

  it('direct-mode uses Authorization: Bearer <key> header', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callMistralViaProxy('chat', {}, 'mistral-key');
    const opts = fetchSpy.mock.calls[1][1] as RequestInit;
    expect((opts.headers as Record<string, string>)['Authorization']).toBe('Bearer mistral-key');
  });

  it('direct-mode passes payload as JSON body', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callMistralViaProxy('chat', { messages: [{ role: 'user', content: 'hi' }] }, 'mistral-key');
    const opts = fetchSpy.mock.calls[1][1] as RequestInit;
    expect(JSON.parse(opts.body as string)).toEqual({ messages: [{ role: 'user', content: 'hi' }] });
  });

  it('direct-mode: 60s timeout fires AbortError → converted to timeout error message', async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn(async (_url: string, opts: RequestInit) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Promise<Response>((_, reject) => {
        opts.signal?.addEventListener('abort', () => reject(makeAbortError()));
      });
    });
    vi.stubGlobal('fetch', fetchSpy);
    const promise = callMistralViaProxy('chat', {}, 'mistral-key');
    const wrapped = promise.catch(e => e);
    await vi.advanceTimersByTimeAsync(61_000);
    const err = await wrapped as Error;
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('Direct-mode request timed out after 60s.');
    vi.useRealTimers();
  });

  it('direct-mode: caller signal abort → re-throws raw AbortError (not timeout error)', async () => {
    vi.useFakeTimers();
    const ctrl = new AbortController();
    const fetchSpy = vi.fn(async (_url: string, opts: RequestInit) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Promise<Response>((_, reject) => {
        opts.signal?.addEventListener('abort', () => reject(makeAbortError()));
      });
    });
    vi.stubGlobal('fetch', fetchSpy);
    const promise = callMistralViaProxy('chat', {}, 'mistral-key', ctrl.signal);
    const wrapped = promise.catch(e => e);
    setTimeout(() => ctrl.abort(), 10);
    await vi.advanceTimersByTimeAsync(20);
    const err = await wrapped as Error;
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('AbortError');
    vi.useRealTimers();
  });

  it('direct-mode: signal already aborted before fetch starts → controller.abort() fires synchronously', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchSpy);
    await expect(callMistralViaProxy('chat', {}, 'mistral-key', ctrl.signal)).rejects.toThrow();
  });

  it('direct-mode: non-AbortError fetch failure is re-thrown as-is', async () => {
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      throw new Error('Mistral 500');
    });
    vi.stubGlobal('fetch', fetchSpy);
    await expect(callMistralViaProxy('chat', {}, 'mistral-key')).rejects.toThrow('Mistral 500');
  });

  it('direct-mode: fetch throws a non-Error value (string) — re-thrown as-is', async () => {
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      throw 'mistral string error';
    });
    vi.stubGlobal('fetch', fetchSpy);
    await expect(callMistralViaProxy('chat', {}, 'mistral-key')).rejects.toBe('mistral string error');
  });

  it('production mode with a user key: direct mode runs (documented packaged-app behavior)', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    vi.stubGlobal('fetch', stubFetchThrow(new Error('Network down')));
    await expect(callMistralViaProxy('chat', {}, 'direct-key')).rejects.toThrow(/Network down/);
  });

  it('production mode + proxy 503: falls back to direct mode with the user key', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    vi.stubGlobal('fetch', stubFetchResponse(503));
    await expect(callMistralViaProxy('chat', {}, 'direct-key')).rejects.toThrow(/Direct-mode error: 503/);
  });

  it('circuit open: falls through to direct mode (logs "Circuit open")', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await callMistralViaProxy('chat', {}).catch(() => {});
    }
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: 'direct' }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    const r = await callMistralViaProxy('chat', {}, 'mistral-key');
    expect(r).toEqual({ ok: 'direct' });
    const circuitOpenWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit open'));
    expect(circuitOpenWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('circuit open + no direct key → throws "No API key and proxy unavailable"', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await callMistralViaProxy('chat', {}).catch(() => {});
    }
    vi.stubGlobal('fetch', stubFetchResponse(500));
    await expect(callMistralViaProxy('chat', {})).rejects.toThrow(/No API key and proxy unavailable/);
  });

  it('network error falls back to direct mode when directKey provided', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) throw new Error('Network down');
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    const r = await callMistralViaProxy('chat', {}, 'mistral-key');
    expect(r).toEqual({ ok: true });
    const directModeWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Proxy unavailable, using direct mode'));
    expect(directModeWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('5 network errors open the circuit (counts against circuit)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', stubFetchThrow(new Error('Network down')));
    for (let i = 0; i < 5; i++) {
      await callMistralViaProxy('chat', {}).catch(() => {});
    }
    const openingWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit breaker opened'));
    expect(openingWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('does NOT count against circuit when error starts with "Proxy "', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', stubFetchResponse(429));
    for (let i = 0; i < 4; i++) {
      await callMistralViaProxy('chat', {}).catch(() => {});
    }
    const openingWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit breaker opened'));
    expect(openingWarning).toBeUndefined();
    warnSpy.mockRestore();
  });

  it('clears the 60s timeout after direct-mode fetch resolves', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callMistralViaProxy('chat', {}, 'mistral-key');
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });

  it('clears the 60s timeout even when direct-mode fetch throws', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const fetchSpy = vi.fn(async (_url: string) => {
      const u = String(_url);
      if (u.includes('/api/ai-proxy/')) return new Response('No keys', { status: 503 });
      throw new Error('direct-mode boom');
    });
    vi.stubGlobal('fetch', fetchSpy);
    await callMistralViaProxy('chat', {}, 'mistral-key').catch(() => {});
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });
});

describe('circuit breaker integration', () => {
  it('failures from isProxyAvailable open the circuit for callGeminiViaProxy', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await isProxyAvailable();
    }
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(callGeminiViaProxy('gemini-1.5-flash', {})).rejects.toThrow(/No API key and proxy unavailable/);
    const circuitOpenWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit open'));
    expect(circuitOpenWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('failures from callGeminiViaProxy open the circuit for callMistralViaProxy', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    }
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(callMistralViaProxy('chat', {})).rejects.toThrow(/No API key and proxy unavailable/);
    const circuitOpenWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit open'));
    expect(circuitOpenWarning).toBeDefined();
    warnSpy.mockRestore();
  });

  it('a single success after 4 failures resets the counter', async () => {
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 4; i++) {
      await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    }
    vi.stubGlobal('fetch', stubFetchResponse(200, { ok: true }));
    await callGeminiViaProxy('gemini-1.5-flash', {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', stubFetchResponse(500));
    await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    const openingWarning = warnSpy.mock.calls.find(c => String(c[0]).includes('Circuit breaker opened'));
    expect(openingWarning).toBeUndefined();
    warnSpy.mockRestore();
  });

  it('circuit auto-recovers after the 60s cooldown expires (half-open trial succeeds)', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    }
    vi.advanceTimersByTime(61_000);
    vi.stubGlobal('fetch', stubFetchResponse(200, { ok: 'recovered' }));
    const r = await callGeminiViaProxy('gemini-1.5-flash', {});
    expect(r).toEqual({ ok: 'recovered' });
    vi.useRealTimers();
  });

  it('half-open trial failure re-opens the circuit for 60s more', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', stubFetchResponse(500));
    for (let i = 0; i < 5; i++) {
      await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    }
    vi.advanceTimersByTime(61_000); 
    vi.stubGlobal('fetch', stubFetchThrow(new Error('trial boom')));
    await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    const fetchSpy = vi.fn(async () => new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    await callGeminiViaProxy('gemini-1.5-flash', {}).catch(() => {});
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
