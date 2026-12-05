import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import type { NextResponse } from 'next/server';

describe('proxy.ts (middleware)', () => {
  let proxyFn: (_req: NextRequest) => NextResponse;

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  async function loadProxy(nodeEnv: string) {
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.resetModules();
    const mod = await import('@/proxy');
    proxyFn = mod.default;
  }

  function makeRequest(url = 'http://localhost:3000/'): NextRequest {
    return new NextRequest(url);
  }

  it('returns a NextResponse with CSP header', async () => {
    await loadProxy('production');
    const res = proxyFn(makeRequest());
    expect(res).toBeDefined();
    const csp = res.headers.get('Content-Security-Policy');
    expect(csp).not.toBeNull();
  });

  it('includes script-src with a nonce in CSP', async () => {
    await loadProxy('production');
    const res = proxyFn(makeRequest());
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).toMatch(/script-src/);
    expect(csp).toMatch(/'nonce-[^']+'/);
  });

  it('includes default-src self', async () => {
    await loadProxy('production');
    const res = proxyFn(makeRequest());
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).toContain("default-src 'self'");
  });

  it('includes object-src none', async () => {
    await loadProxy('production');
    const res = proxyFn(makeRequest());
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).toContain("object-src 'none'");
  });

  it('sets x-nonce on request headers (x-middleware-request-x-nonce override)', async () => {
    await loadProxy('production');
    const res = proxyFn(makeRequest());
    expect(res).toBeDefined();
    const overridden = (res.headers.get('x-middleware-override-headers') || '').split(',');
    expect(overridden).toContain('x-nonce');
    const stampedNonce = res.headers.get('x-middleware-request-x-nonce');
    expect(stampedNonce).toBeDefined();
    const csp = res.headers.get('Content-Security-Policy') || '';
    const cspNonce = csp.match(/'nonce-([^']+)'/)?.[1];
    expect(stampedNonce).toBe(cspNonce);
  });

  it('each call generates a unique nonce', async () => {
    await loadProxy('production');
    const csp1 = proxyFn(makeRequest()).headers.get('Content-Security-Policy') || '';
    const csp2 = proxyFn(makeRequest()).headers.get('Content-Security-Policy') || '';
    const nonce1 = csp1.match(/'nonce-([^']+)'/)?.[1];
    const nonce2 = csp2.match(/'nonce-([^']+)'/)?.[1];
    expect(nonce1).toBeDefined();
    expect(nonce2).toBeDefined();
    expect(nonce1).not.toBe(nonce2);
  });

  it('includes unsafe-eval in dev mode', async () => {
    await loadProxy('development');
    const res = proxyFn(makeRequest());
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).toContain("'unsafe-eval'");
  });

  it('does NOT include unsafe-eval in production mode', async () => {
    await loadProxy('production');
    const res = proxyFn(makeRequest());
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).not.toContain("'unsafe-eval'");
  });

  it('includes upgrade-insecure-requests in production', async () => {
    await loadProxy('production');
    const res = proxyFn(makeRequest());
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('does NOT include upgrade-insecure-requests in dev', async () => {
    await loadProxy('development');
    const res = proxyFn(makeRequest());
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).not.toContain('upgrade-insecure-requests');
  });

  it('includes Google API domains in connect-src', async () => {
    await loadProxy('production');
    const res = proxyFn(makeRequest());
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).toContain('https://generativelanguage.googleapis.com');
    expect(csp).toContain('https://api.mistral.ai');
    expect(csp).toContain('https://accounts.google.com');
  });

  it('dev mode allows http frame-ancestors', async () => {
    await loadProxy('development');
    const res = proxyFn(makeRequest());
    const csp = res.headers.get('Content-Security-Policy') || '';
    expect(csp).toMatch(/frame-ancestors.*http:\/\/\*/);
  });

  it('config.matcher excludes static assets', async () => {
    const mod = await import('@/proxy');
    expect(mod.config).toBeDefined();
    expect(mod.config.matcher).toBeDefined();
    expect(Array.isArray(mod.config.matcher)).toBe(true);
    expect(mod.config.matcher.length).toBeGreaterThan(0);
  });

  it('matcher pattern actually excludes _next/static, _next/image, favicon + asset extensions', async () => {
    const mod = await import('@/proxy');
    const pattern = String(mod.config.matcher[0]);
    expect(pattern).toContain('_next/static');
    expect(pattern).toContain('_next/image');
    expect(pattern).toContain('favicon.ico');
    for (const ext of ['svg', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'js', 'css', 'woff', 'woff2']) {
      expect(pattern).toContain(ext);
    }
    expect(pattern).toContain('(?!');
  });
});

describe('proxy.ts — /__sb_identity sidecar identity endpoint', () => {
  let proxyFn: (_req: NextRequest) => NextResponse;

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  async function loadProxy(nodeEnv: string) {
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.resetModules();
    const mod = await import('@/proxy');
    proxyFn = mod.default;
  }

  function makeRequest(
    url = 'http://localhost:3000/',
    headers?: Record<string, string>,
  ): NextRequest {
    return new NextRequest(url, headers ? { headers } : undefined);
  }

  it('returns 404 when SB_IDENTITY_TOKEN is unset (probing learns nothing)', async () => {
    vi.stubEnv('SB_IDENTITY_TOKEN', '');
    await loadProxy('production');
    const res = proxyFn(makeRequest('http://localhost:3000/__sb_identity'));
    expect(res.status).toBe(404);
    expect(res.headers.get('X-SB-Identity')).toBeNull();
  });

  it('env set + NO header → 404 (a bare GET must not reveal the token)', async () => {
    vi.stubEnv('SB_IDENTITY_TOKEN', 'launch-token-xyz');
    await loadProxy('production');
    const res = proxyFn(makeRequest('http://localhost:3000/__sb_identity'));
    expect(res.status).toBe(404);
    expect(res.headers.get('X-SB-Identity')).toBeNull();
    expect(await res.text()).toBe('Not Found');
  });

  it('env set + WRONG header value → 404 (indistinguishable from unarmed)', async () => {
    vi.stubEnv('SB_IDENTITY_TOKEN', 'launch-token-xyz');
    await loadProxy('production');
    const res = proxyFn(
      makeRequest('http://localhost:3000/__sb_identity', {
        'x-sb-identity': 'guessed-wrong-token',
      }),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('X-SB-Identity')).toBeNull();
    expect(await res.text()).toBe('Not Found');
  });

  it('env set + correct header → echoes the token (header + body + no-store)', async () => {
    vi.stubEnv('SB_IDENTITY_TOKEN', 'launch-token-xyz');
    await loadProxy('production');
    const res = proxyFn(
      makeRequest('http://localhost:3000/__sb_identity', {
        'x-sb-identity': 'launch-token-xyz',
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('smartbill-sidecar-identity launch-token-xyz');
    expect(res.headers.get('X-SB-Identity')).toBe('launch-token-xyz');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('header matching is exact (prefix/substring of the token is rejected)', async () => {
    vi.stubEnv('SB_IDENTITY_TOKEN', 'launch-token-xyz');
    await loadProxy('production');
    const res = proxyFn(
      makeRequest('http://localhost:3000/__sb_identity', {
        'x-sb-identity': 'launch-token',
      }),
    );
    expect(res.status).toBe(404);
  });

  it('identity endpoint does NOT consume a CSP nonce (early return before nonce generation)', async () => {
    vi.stubEnv('SB_IDENTITY_TOKEN', 'tok');
    await loadProxy('production');
    const res = proxyFn(
      makeRequest('http://localhost:3000/__sb_identity', { 'x-sb-identity': 'tok' }),
    );
    expect(res.headers.get('Content-Security-Policy')).toBeNull();
  });

  it('non-identity paths are unaffected (normal CSP flow still runs)', async () => {
    vi.stubEnv('SB_IDENTITY_TOKEN', 'tok');
    await loadProxy('production');
    const res = proxyFn(makeRequest('http://localhost:3000/some-panel'));
    expect(res.headers.get('Content-Security-Policy')).not.toBeNull();
  });
});

describe('proxy.ts — standard security headers (SEC-REVIEW FIX 2026-08)', () => {
  let proxyFn: (_req: NextRequest) => NextResponse;

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  async function loadProxy(nodeEnv: string) {
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.resetModules();
    const mod = await import('@/proxy');
    proxyFn = mod.default;
  }

  function makeRequest(url = 'http://localhost:3000/'): NextRequest {
    return new NextRequest(url);
  }

  it('sets X-Content-Type-Options: nosniff (MIME-sniffing XSS vector)', async () => {
    await loadProxy('production');
    expect(proxyFn(makeRequest()).headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('sets Referrer-Policy: strict-origin-when-cross-origin', async () => {
    await loadProxy('production');
    expect(proxyFn(makeRequest()).headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
  });

  it('disables unused powerful APIs via Permissions-Policy', async () => {
    await loadProxy('production');
    const pp = proxyFn(makeRequest()).headers.get('Permissions-Policy') || '';
    for (const api of ['camera=()', 'microphone=()', 'geolocation=()', 'payment=()', 'usb=()', 'bluetooth=()', 'interest-cohort=()']) {
      expect(pp).toContain(api);
    }
  });

  it('production: X-Frame-Options SAMEORIGIN + HSTS are set (frame-ancestors redundancy)', async () => {
    await loadProxy('production');
    const headers = proxyFn(makeRequest()).headers;
    expect(headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
    const hsts = headers.get('Strict-Transport-Security');
    expect(hsts).toBe('max-age=31536000; includeSubDomains');
    expect(hsts).toContain('includeSubDomains');
    expect(hsts).not.toContain('_');
  });

  it('dev: X-Frame-Options + HSTS are OMITTED (sandbox IDE cross-origin iframe preview)', async () => {
    await loadProxy('development');
    const headers = proxyFn(makeRequest()).headers;
    expect(headers.get('X-Frame-Options')).toBeNull();
    expect(headers.get('Strict-Transport-Security')).toBeNull();
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
  });

  it('production: frame-ancestors is \'self\' ONLY (sandbox origin not baked into the shipped product)', async () => {
    await loadProxy('production');
    const csp = proxyFn(makeRequest()).headers.get('Content-Security-Policy') || '';
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).not.toContain('space-z.ai');
  });

  it('production + SB_ALLOW_SANDBOX_FRAMING=1: sandbox preview origin is re-enabled', async () => {
    vi.stubEnv('SB_ALLOW_SANDBOX_FRAMING', '1');
    await loadProxy('production');
    const csp = proxyFn(makeRequest()).headers.get('Content-Security-Policy') || '';
    expect(csp).toContain("frame-ancestors 'self' https://*.space-z.ai");
  });

  it('non-production, non-dev build (e.g. NODE_ENV=test): sandbox preview origin stays allowed', async () => {
    await loadProxy('test');
    const csp = proxyFn(makeRequest()).headers.get('Content-Security-Policy') || '';
    expect(csp).toContain("frame-ancestors 'self' https://*.space-z.ai");
  });
});
