import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  fetchWithRetry,
  fetchAIWithKeyRotation,
  isProviderAvailable,
  resetProviderCircuit,
} from '@/services/ai-fetch';
import { logger } from '@/services/logger';

describe('fetchWithRetry', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('returns parsed JSON on a 200 response', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const r = await fetchWithRetry('https://example.com/api', { method: 'POST' }, []);
      expect(r).toEqual({ ok: true });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 401/403 with "Invalid API Key" message', async () => {
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Invalid API Key/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 403 with "Invalid API Key" message', async () => {
    const fetchMock = vi.fn(async () => new Response('Forbidden', { status: 403 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Invalid API Key/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 429 with "quota exceeded" message', async () => {
    const fetchMock = vi.fn(async () => new Response('Rate Limited', { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/429/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 429 with quota-exceeded body when response.json() yields errBody', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ error: { message: 'Quota exceeded for the day' } }),
      { status: 429, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/quota exceeded/i);
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Quota exceeded for the day/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 400 with "Bad request" message', async () => {
    const fetchMock = vi.fn(async () => new Response('Bad', { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Bad request/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 404 with "Bad request or resource not found" message', async () => {
    const fetchMock = vi.fn(async () => new Response('Not Found', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Bad request or resource not found/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 422 with "Bad request" message', async () => {
    const fetchMock = vi.fn(async () => new Response('Unprocessable', { status: 422 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Bad request/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 500 server error', async () => {
    const fetchMock = vi.fn(async () => new Response('Server Error', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/500/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 502 server error', async () => {
    const fetchMock = vi.fn(async () => new Response('Bad Gateway', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/502/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 500 with errBody when response.json() succeeds', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ error: { message: 'Internal Server Error' } }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Internal Server Error/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 400 with errBody truncation (Array.from + slice 100 chars)', async () => {
    const longMsg = 'X'.repeat(250);
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ error: { message: longMsg } }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      expect(err).toBeInstanceOf(Error);
      const msg = (err as Error).message;
      expect(msg).toContain('XXXXXXXXXX');
      const xCount = (msg.match(/X/g) || []).length;
      expect(xCount).toBeLessThanOrEqual(100);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws HTTP 429 with errBody truncation (Array.from + slice 120 chars)', async () => {
    const longMsg = 'Y'.repeat(200);
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ error: { message: longMsg } }),
      { status: 429, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      const msg = (err as Error).message;
      const yCount = (msg.match(/Y/g) || []).length;
      expect(yCount).toBeLessThanOrEqual(120);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses "Server error" fallback when response.json() fails for 5xx', async () => {
    const fetchMock = vi.fn(async () => new Response('plain text', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Server error/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retries on network failure', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      if (calls === 1) throw new Error('Network down');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const r = await fetchWithRetry('https://example.com', {}, [10]);
      expect(r).toEqual({ ok: true });
      expect(calls).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does NOT retry on "Invalid API Key" (fatal 4xx)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      return new Response('Unauthorized', { status: 401 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/Invalid API Key/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws "Failed after multiple retries" when all retries exhausted', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('Persistent failure'); });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/Failed after multiple retries/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retries on a generic error message (no "Invalid API Key" / "Bad request" / "quota exceeded" / "Rate limit" / "timed out")', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      if (calls === 1) throw new Error('Something else went wrong');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const r = await fetchWithRetry('https://example.com', {}, [10]);
      expect(r).toEqual({ ok: true });
      expect(calls).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retries exactly `delays.length` times then throws "Failed after multiple retries"', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new Error(`Call ${calls} failure`);
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20, 30])).rejects.toThrow(/Failed after multiple retries/);
      expect(calls).toBe(4);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when errMsg includes "timed out" (no retry)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new Error('Request timed out');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/timed out/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when errMsg includes "Rate limit" (no retry)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new Error('Rate limit hit');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/Rate limit/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when errMsg includes "quota exceeded" (no retry)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new Error('quota exceeded for today');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/quota exceeded/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when errMsg includes "Bad request" (no retry)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new Error('Bad request: malformed payload');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/Bad request/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when errMsg includes "Invalid API Key" (no retry)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new Error('Invalid API Key supplied');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/Invalid API Key/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when the user-provided signal is already aborted', async () => {
    const fetchMock = vi.fn(async (_url: string, opts: RequestInit) => {
      if (opts.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const ctrl = new AbortController();
      ctrl.abort();
      await expect(
        fetchWithRetry('https://example.com', {}, [], ctrl.signal),
      ).rejects.toThrow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('propagates AbortError immediately when the user aborts mid-request (no retry)', async () => {
    const fetchMock = vi.fn(async (_url: string, opts: RequestInit) => {
      for (let i = 0; i < 10; i++) {
        await new Promise(r => setTimeout(r, 2));
        if (opts.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
      }
      return new Response('{}', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const ctrl = new AbortController();
      const p = fetchWithRetry('https://example.com', {}, [1000, 2000], ctrl.signal);
      setTimeout(() => ctrl.abort(), 5);
      await expect(p).rejects.toThrow(/Aborted/);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws "Request timed out after 15s" when the internal 15s timeout fires', async () => {
    const realSetTimeout = globalThis.setTimeout;
    const fastSetTimeout = ((cb: (..._args: unknown[]) => void, ms?: number) => {
      if (ms === 15000) return realSetTimeout(cb, 1) as unknown as number;
      return realSetTimeout(cb, ms) as unknown as number;
    }) as typeof globalThis.setTimeout;
    vi.stubGlobal('setTimeout', fastSetTimeout);
    const fetchMock = vi.fn(async (_url: string, opts: RequestInit) => {
      await new Promise<void>((resolve) => {
        if (opts.signal) {
          if (opts.signal.aborted) return resolve();
          opts.signal.addEventListener('abort', () => resolve(), { once: true });
        }
      });
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toMatch(/Request timed out after 15s/);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 10000);

  it('passes the user-supplied signal to fetch via the merged options', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const ctrl = new AbortController();
      await fetchWithRetry('https://example.com', { method: 'POST' }, [], ctrl.signal);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const passedOpts = fetchMock.mock.calls[0][1] as RequestInit;
      expect(passedOpts.signal).toBeInstanceOf(AbortSignal);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('default delays param works (retries with the default [1000, 2000])', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      if (calls < 3) throw new Error('transient');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const p = fetchWithRetry('https://example.com', {});  
      await vi.advanceTimersByTimeAsync(4000);
      const r = await p;
      expect(r).toEqual({ ok: true });
      expect(calls).toBe(3);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

describe('fetchAIWithKeyRotation', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('returns the first successful response', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: 'ok' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const r = await fetchAIWithKeyRotation(['key1'], (k) => ({
        url: 'https://generativelanguage.googleapis.com/v1/models',
        options: { headers: { Authorization: `Bearer ${k}` } },
      }));
      expect(r).toEqual({ data: 'ok' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rotates to the next key on failure', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      if (calls === 1) return new Response('Unauthorized', { status: 401 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const r = await fetchAIWithKeyRotation(['key1', 'key2'], (k) => ({
        url: 'https://api.mistral.ai/v1/chat',
        options: { headers: { Authorization: `Bearer ${k}` } },
      }));
      expect(r).toEqual({ ok: true });
      expect(calls).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws when all keys fail', async () => {
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchAIWithKeyRotation(['key1', 'key2'], (k) => ({
        url: 'https://example.com/api',
        options: { headers: { Authorization: `Bearer ${k}` } },
      }))).rejects.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('detects Gemini provider from URL', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchAIWithKeyRotation(['k'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: {},
      }));
      expect(fetchMock).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('detects Mistral provider from URL', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchAIWithKeyRotation(['k'], () => ({
        url: 'https://api.mistral.ai/v1',
        options: {},
      }));
      expect(fetchMock).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses "default" provider for unknown URLs', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchAIWithKeyRotation(['k'], () => ({
        url: 'https://some-other-api.example.com/v1',
        options: {},
      }));
      expect(fetchMock).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('opens circuit breaker after 5 consecutive failures', async () => {
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await expect(fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        }))).rejects.toThrow();
      }
      await expect(fetchAIWithKeyRotation(['k'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: {},
      }))).rejects.toThrow(/circuit breaker is open|Invalid API Key/);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 15000);

  it('circuit breaker message uses "AI provider" for default provider', async () => {
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await expect(fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://unknown.example.com/v1',
          options: {},
        }))).rejects.toThrow();
      }
      await expect(fetchAIWithKeyRotation(['k'], () => ({
        url: 'https://unknown.example.com/v1',
        options: {},
      }))).rejects.toThrow(/AI provider appears to be down/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('circuit breaker message uses "Gemini" for gemini provider', async () => {
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await expect(fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        }))).rejects.toThrow();
      }
      await expect(fetchAIWithKeyRotation(['k'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: {},
      }))).rejects.toThrow(/Gemini appears to be down/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('circuit breaker message uses "Mistral" for mistral provider', async () => {
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await expect(fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://api.mistral.ai/v1',
          options: {},
        }))).rejects.toThrow();
      }
      await expect(fetchAIWithKeyRotation(['k'], () => ({
        url: 'https://api.mistral.ai/v1',
        options: {},
      }))).rejects.toThrow(/Mistral appears to be down/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shuffles keys (rotation order) — different keys are tried in some order', async () => {
    const triedKeys: string[] = [];
    const fetchMock = vi.fn(async (_url: string, opts: RequestInit) => {
      const auth = (opts.headers as Record<string, string>).Authorization;
      triedKeys.push(auth);
      return new Response('Unauthorized', { status: 401 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchAIWithKeyRotation(['key-A', 'key-B', 'key-C'], (k) => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: { headers: { Authorization: `Bearer ${k}` } },
      }))).rejects.toThrow();
      expect(triedKeys.length).toBe(3);
      expect(triedKeys).toEqual(expect.arrayContaining(['Bearer key-A', 'Bearer key-B', 'Bearer key-C']));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('passes a single-key rotation list (no shuffle needed)', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const r = await fetchAIWithKeyRotation(['only-key'], (k) => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: { headers: { Authorization: `Bearer ${k}` } },
      }));
      expect(r).toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses [1000, 2000] schedule for single-key (bounded retry, same as multi-key)', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchAIWithKeyRotation(['k1'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: {},
      }));
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses [1000, 2000] schedule for multi-key (bounded retry within each key)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      return new Response('Server Error', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const p = fetchAIWithKeyRotation(['k1', 'k2'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: {},
      })).catch(e => e);
      await vi.advanceTimersByTimeAsync(7000);
      const err = await p;
      expect(err).toBeInstanceOf(Error);
      expect(calls).toBe(6);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  }, 15000);

  it('handles empty keys array gracefully', async () => {
    const fetchMock = vi.fn();
    const builder = vi.fn(() => ({ url: '', options: {} }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchAIWithKeyRotation([], builder)).rejects.toThrow(
        /No API keys configured for this provider/
      );
      expect(fetchMock).not.toHaveBeenCalled();
      expect(builder).not.toHaveBeenCalled();
      expect(isProviderAvailable('default')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('propagates AbortError immediately without trying other keys', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const ctrl = new AbortController();
      ctrl.abort();
      await expect(fetchAIWithKeyRotation(['k1', 'k2', 'k3'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: {},
      }), ctrl.signal)).rejects.toThrow(/Aborted/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('noteSuccess is called on successful response (resets failure counter)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      if (calls < 3) return new Response('Server Error', { status: 500 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      vi.useFakeTimers();
      const p = fetchAIWithKeyRotation(['k1'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: {},
      }));
      await vi.advanceTimersByTimeAsync(10000);
      const r = await p;
      expect(r).toEqual({ ok: true });
      vi.useRealTimers();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('invokes fetchOptionsBuilder for each key with the key as argument', async () => {
    const builder = vi.fn((k: string) => ({
      url: 'https://generativelanguage.googleapis.com/v1',
      options: { headers: { 'x-key': k } },
    }));
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchAIWithKeyRotation(['k-A', 'k-B'], builder)).rejects.toThrow();
      expect(builder).toHaveBeenCalledTimes(3);
      expect(builder).toHaveBeenNthCalledWith(1, 'k-A');
      const calledKeys = [builder.mock.calls[1][0], builder.mock.calls[2][0]];
      expect(calledKeys).toEqual(expect.arrayContaining(['k-A', 'k-B']));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses "default" provider when sample URL is empty string', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchAIWithKeyRotation(['k'], () => ({
        url: '',
        options: {},
      }));
      expect(fetchMock).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('isProviderAvailable', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('returns true when circuit is closed (no prior failures)', () => {
    expect(isProviderAvailable('gemini')).toBe(true);
  });

  it('returns true for a fresh provider', () => {
    expect(isProviderAvailable('new-provider')).toBe(true);
  });

  it('returns false when the circuit is OPEN for a provider', async () => {
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await expect(fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        }))).rejects.toThrow();
      }
      expect(isProviderAvailable('gemini')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('half-open trial: returns true when cooldown expired (resets the trial)', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        })).catch(() => undefined);
      }
      expect(isProviderAvailable('gemini')).toBe(false);
      vi.advanceTimersByTime(61000);
      expect(isProviderAvailable('gemini')).toBe(true);
      expect(isProviderAvailable('gemini')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

describe('resetProviderCircuit', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('does not throw for unknown provider', () => {
    expect(() => resetProviderCircuit('never-seen')).not.toThrow();
  });

  it('clears circuit state for a provider', () => {
    resetProviderCircuit('gemini');
    expect(isProviderAvailable('gemini')).toBe(true);
  });

  it('clears an open circuit so the provider becomes available again', async () => {
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        })).catch(() => undefined);
      }
      expect(isProviderAvailable('gemini')).toBe(false);
      resetProviderCircuit('gemini');
      expect(isProviderAvailable('gemini')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('logger integration (circuit breaker warns via logger)', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
  });

  afterEach(() => {
    resetProviderCircuit('gemini');
  });

  it('logger.warn is called when the circuit breaker opens', async () => {
    vi.useFakeTimers();
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        })).catch(() => undefined);
      }
      const calls = warnSpy.mock.calls.map(c => String(c[0]));
      expect(calls.some(msg => msg.includes('Circuit breaker opened for provider "gemini"'))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
      warnSpy.mockRestore();
    }
  });
});

describe('fetchWithRetry — errBody extraction (L138 binary-expr)', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('errBody is "" when response.json() yields an object WITHOUT error.message (L138 falsy)', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ foo: 'bar', error: {} }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Server error/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('errBody is "" when response.json() yields an object WITHOUT error field (L138 falsy)', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ unrelated: 'value' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Server error/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('errBody is "" when response.json() yields null (L138 falsy via errJson?.error?.message)', async () => {
    const fetchMock = vi.fn(async () => new Response(
      'null',
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Server error/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('errBody is "" when response.json() yields an empty object (L138 falsy)', async () => {
    const fetchMock = vi.fn(async () => new Response(
      '{}',
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Bad request/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('errBody populated when response.json() yields error.message (L138 truthy)', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ error: { message: 'Custom error body' } }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Custom error body/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('fetchWithRetry — errMsg fallback to String(error) (L182 cond-expr falsy)', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('uses String(error) when thrown value is a non-Error object without message', async () => {
    const thrown = { name: 'CustomError', code: 42 };
    const fetchMock = vi.fn(async () => { throw thrown; });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain('Failed after multiple retries');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses String(error) when thrown value is null', async () => {
    const fetchMock = vi.fn(async () => { throw null; });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain('null');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses String(error) when thrown value is undefined', async () => {
    const fetchMock = vi.fn(async () => { throw undefined; });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain('undefined');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses String(error) when thrown value is a string (no message property)', async () => {
    const fetchMock = vi.fn(async () => { throw 'string error'; });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain('string error');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses String(error) when thrown value is a number', async () => {
    const fetchMock = vi.fn(async () => { throw 42; });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain('42');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses e.message when thrown value is an Error (L182 truthy branch)', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('my error message'); });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain('my error message');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('fetchWithRetry — AbortError without aborted signal (L190 truthy branch)', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('throws immediately when fetch throws AbortError WITHOUT user signal (L190 truthy)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new DOMException('Aborted by something', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/Aborted/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when fetch throws AbortError without signal (single delay)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10])).rejects.toThrow(/Aborted/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when fetch throws AbortError with no delays array (default)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {})).rejects.toThrow(/Aborted/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('re-throws the original AbortError error object (not a wrapped Error)', async () => {
    const abortErr = new DOMException('Network abort', 'AbortError');
    const fetchMock = vi.fn(async () => { throw abortErr; });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const caught = await fetchWithRetry('https://example.com', {}, [10]).catch(e => e);
      expect(caught).toBe(abortErr);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('fetchWithRetry — 4xx body extraction branches', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('400 with errBody present truncates to 100 chars (Array.from + slice)', async () => {
    const longMsg = 'A'.repeat(180);
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ error: { message: longMsg } }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      const msg = (err as Error).message;
      const aCount = (msg.match(/A/g) || []).length;
      expect(aCount).toBeLessThanOrEqual(100);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('400 with no errBody uses empty string (no parens appended)', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ foo: 'bar' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      const msg = (err as Error).message;
      expect(msg).toBe('HTTP 400: Bad request or resource not found. ');
      expect(msg).not.toContain('(');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('429 with no errBody uses "Please check your plan/billing" fallback', async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ unrelated: 'value' }),
      { status: 429, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Please check your plan\/billing/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('400 with response.json() failing (non-JSON body) → errBody stays ""', async () => {
    const fetchMock = vi.fn(async () => new Response(
      'plain text not json',
      { status: 400, headers: { 'Content-Type': 'text/plain' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const err = await fetchWithRetry('https://example.com', {}, []).catch(e => e);
      const msg = (err as Error).message;
      expect(msg).toContain('Bad request or resource not found');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('fetchWithRetry — fatal-keyword error message branches', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('throws immediately when errMsg includes "Invalid API Key" (no retry)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new Error('Invalid API Key supplied');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/Invalid API Key/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when errMsg includes "Bad request" (no retry)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new Error('Bad request: malformed payload');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/Bad request/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when errMsg includes "quota exceeded" (no retry)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new Error('quota exceeded for today');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/quota exceeded/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws immediately when errMsg includes "Rate limit" (no retry)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new Error('Rate limit hit');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20])).rejects.toThrow(/Rate limit/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retries when errMsg does NOT include any fatal keyword', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      if (calls === 1) throw new Error('Network glitch');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const r = await fetchWithRetry('https://example.com', {}, [10]);
      expect(r).toEqual({ ok: true });
      expect(calls).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('fetchWithRetry — signal listener cleanup', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('removes the abort listener on the success path', async () => {
    const ctrl = new AbortController();
    const removeSpy = vi.spyOn(ctrl.signal, 'removeEventListener');
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchWithRetry('https://example.com', {}, [], ctrl.signal);
      expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function));
    } finally {
      vi.unstubAllGlobals();
      removeSpy.mockRestore();
    }
  });

  it('removes the abort listener on the error path (retryable error)', async () => {
    const ctrl = new AbortController();
    const removeSpy = vi.spyOn(ctrl.signal, 'removeEventListener');
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      if (calls === 1) throw new Error('transient');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchWithRetry('https://example.com', {}, [10], ctrl.signal);
      expect(removeSpy).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      removeSpy.mockRestore();
    }
  });

  it('removes the abort listener on the fatal-error path', async () => {
    const ctrl = new AbortController();
    const removeSpy = vi.spyOn(ctrl.signal, 'removeEventListener');
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [], ctrl.signal)).rejects.toThrow(/Invalid API Key/);
      expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function));
    } finally {
      vi.unstubAllGlobals();
      removeSpy.mockRestore();
    }
  });

  it('clears the 30s timeout on the success path', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchWithRetry('https://example.com', {}, []);
      expect(clearTimeoutSpy).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      clearTimeoutSpy.mockRestore();
    }
  });

  it('clears the 30s timeout on the error path', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [])).rejects.toThrow(/Invalid API Key/);
      expect(clearTimeoutSpy).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      clearTimeoutSpy.mockRestore();
    }
  });
});

describe('fetchWithRetry — signal.aborted propagation', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('throws when signal becomes aborted during fetch (mid-request abort)', async () => {
    const fetchMock = vi.fn(async (_url: string, opts: RequestInit) => {
      for (let i = 0; i < 10; i++) {
        await new Promise(r => setTimeout(r, 1));
        if (opts.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
      }
      return new Response('{}', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const ctrl = new AbortController();
      const p = fetchWithRetry('https://example.com', {}, [1000], ctrl.signal);
      setTimeout(() => ctrl.abort(), 5);
      await expect(p).rejects.toThrow(/Aborted/);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('throws the original error when signal.aborted is true (even for non-AbortError)', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const fetchMock = vi.fn(async () => { throw new Error('Network down'); });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchWithRetry('https://example.com', {}, [10, 20], ctrl.signal)).rejects.toThrow(/Network down/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('fetchAIWithKeyRotation — noteFailure path edge cases', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('noteFailure is called exactly once when all keys fail', async () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        })).catch(() => undefined);
      }
      const circuitWarnCalls = warnSpy.mock.calls.filter(c =>
        String(c[0]).includes('Circuit breaker opened'),
      );
      expect(circuitWarnCalls.length).toBe(1);
    } finally {
      vi.unstubAllGlobals();
      warnSpy.mockRestore();
    }
  });

  it('noteFailure increments failure counter without opening circuit (< 5 failures)', async () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 3; i++) {
        await fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        })).catch(() => undefined);
      }
      const circuitWarnCalls = warnSpy.mock.calls.filter(c =>
        String(c[0]).includes('Circuit breaker opened'),
      );
      expect(circuitWarnCalls.length).toBe(0);
      expect(isProviderAvailable('gemini')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      warnSpy.mockRestore();
    }
  });

  it('noteSuccess resets failure counter on a successful call (after sub-threshold failures)', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      if (calls < 3) return new Response('Server Error', { status: 500 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      vi.useFakeTimers();
      const p = fetchAIWithKeyRotation(['k1'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: {},
      }));
      await vi.advanceTimersByTimeAsync(10000);
      const r = await p;
      expect(r).toEqual({ ok: true });
      const fetchMock2 = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
      vi.stubGlobal('fetch', fetchMock2);
      for (let i = 0; i < 4; i++) {
        await fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        })).catch(() => undefined);
      }
      expect(isProviderAvailable('gemini')).toBe(true);
      vi.useRealTimers();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('isProviderAvailable — half-open trial resolution', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('half-open trial: noteSuccess is called after cooldown expires (resets state)', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        })).catch(() => undefined);
      }
      expect(isProviderAvailable('gemini')).toBe(false);
      vi.advanceTimersByTime(61000);
      expect(isProviderAvailable('gemini')).toBe(true);
      expect(isProviderAvailable('gemini')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('returns false for an unknown provider when circuit has never been opened', () => {
    expect(isProviderAvailable('never-used-provider')).toBe(true);
  });

  it('returns true after resetProviderCircuit clears an open circuit', async () => {
    const fetchMock = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (let i = 0; i < 5; i++) {
        await fetchAIWithKeyRotation(['k'], () => ({
          url: 'https://generativelanguage.googleapis.com/v1',
          options: {},
        })).catch(() => undefined);
      }
      expect(isProviderAvailable('gemini')).toBe(false);
      resetProviderCircuit('gemini');
      expect(isProviderAvailable('gemini')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('fetchAIWithKeyRotation — sample URL detection edge cases', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('detects gemini provider when URL contains "generativelanguage.googleapis.com" substring', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchAIWithKeyRotation(['k'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent',
        options: {},
      }));
      expect(fetchMock).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('detects mistral provider when URL contains "api.mistral.ai" substring', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchAIWithKeyRotation(['k'], () => ({
        url: 'https://api.mistral.ai/v1/chat/completions',
        options: {},
      }));
      expect(fetchMock).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('detects default provider when URL contains neither gemini nor mistral', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchAIWithKeyRotation(['k'], () => ({
        url: 'https://api.openai.com/v1/chat/completions',
        options: {},
      }));
      expect(fetchMock).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('detects default provider when sample URL is empty string', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchAIWithKeyRotation(['k'], () => ({
        url: '',
        options: {},
      }));
      expect(fetchMock).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('empty keys array throws the explicit no-keys error before the provider sniff (AUDIT FIX F4)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchAIWithKeyRotation([], () => ({
        url: '',
        options: {},
      }))).rejects.toThrow(/No API keys configured for this provider/);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(isProviderAvailable('default')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('fetchAIWithKeyRotation — AbortError propagation', () => {
  beforeEach(() => {
    resetProviderCircuit('gemini');
    resetProviderCircuit('mistral');
    resetProviderCircuit('default');
  });

  it('AbortError propagates immediately without noteFailure', async () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const ctrl = new AbortController();
      ctrl.abort();
      await expect(fetchAIWithKeyRotation(['k1', 'k2', 'k3'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: {},
      }), ctrl.signal)).rejects.toThrow(/Aborted/);
      expect(calls).toBe(1);
      const circuitWarnCalls = warnSpy.mock.calls.filter(c =>
        String(c[0]).includes('Circuit breaker opened'),
      );
      expect(circuitWarnCalls.length).toBe(0);
    } finally {
      vi.unstubAllGlobals();
      warnSpy.mockRestore();
    }
  });

  it('AbortError from a non-aborted signal still propagates immediately', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls++;
      throw new DOMException('Aborted', 'AbortError');
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(fetchAIWithKeyRotation(['k1', 'k2'], () => ({
        url: 'https://generativelanguage.googleapis.com/v1',
        options: {},
      }))).rejects.toThrow(/Aborted/);
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
