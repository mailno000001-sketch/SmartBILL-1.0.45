import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  guardJsonPostRequest,
  hasJsonContentType,
  isSameOrigin,
  checkResolvedAddress,
  checkOutboundTarget,
  isDesktopMode,
} from '@/lib/api-guards';
import { POST as reminderPOST } from '@/app/api/reminders/send/route';

function makeReq(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  const all: Record<string, string> = {
    'content-type': 'application/json',
    origin: 'http://localhost:3000',
    host: 'localhost:3000',
    ...headers,
  };
  return {
    json: async () => body,
    headers: new Headers(all),
  } as unknown as Request;
}

const RESOLVE = (_host: string): Promise<string[]> => Promise.resolve([]);

describe('guardJsonPostRequest — content-type', () => {
  it('accepts application/json (incl. charset parameters)', () => {
    expect(hasJsonContentType(makeReq({}, {}) as never)).toBe(true);
    const withCharset = makeReq({}, { 'content-type': 'application/json; charset=utf-8' });
    expect(guardJsonPostRequest(withCharset as never).ok).toBe(true);
  });

  it('rejects text/plain, form data and a missing Content-Type with 415', () => {
    for (const ct of ['text/plain', 'multipart/form-data', '', 'application/x-www-form-urlencoded']) {
      const req = makeReq({}, ct ? { 'content-type': ct } : { 'content-type': '' });
      const verdict = guardJsonPostRequest(req as never);
      expect(verdict.ok).toBe(false);
      if (!verdict.ok) expect(verdict.response.status).toBe(415);
    }
  });
});

describe('guardJsonPostRequest — origin', () => {
  it('accepts a same-origin request (http, explicit ports)', () => {
    const req = makeReq({}, { origin: 'http://localhost:3000', host: 'localhost:3000' });
    expect(guardJsonPostRequest(req as never).ok).toBe(true);
  });

  it('accepts an https Origin behind the gateway (X-Forwarded-Host wins over Host)', () => {
    const req = makeReq({}, {
      origin: 'https://smartbill.example.com',
      host: '127.0.0.1:3000',
      'x-forwarded-host': 'smartbill.example.com',
    });
    expect(isSameOrigin(req as never)).toBe(true);
    expect(guardJsonPostRequest(req as never).ok).toBe(true);
  });

  it('normalizes default ports (https://h:443 == host h)', () => {
    const req = makeReq({}, {
      origin: 'https://smartbill.example.com:443',
      host: 'smartbill.example.com',
    });
    expect(isSameOrigin(req as never)).toBe(true);
  });

  it('rejects a foreign Origin with 403', () => {
    const req = makeReq({}, { origin: 'https://evil.example.net', host: 'localhost:3000' });
    const verdict = guardJsonPostRequest(req as never);
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.response.status).toBe(403);
  });

  it('rejects a MISSING Origin with 403 (non-browser client)', () => {
    const req = makeReq({}, { origin: '' });
    const verdict = guardJsonPostRequest(req as never);
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.response.status).toBe(403);
  });
});

describe('checkResolvedAddress — web (non-desktop) mode blocks', () => {
  const blocked = [
    '127.0.0.1', '127.8.8.8',            
    '10.0.0.5', '10.255.1.1',            
    '172.16.0.1', '172.31.255.255',      
    '192.168.1.10',                       
    '169.254.169.254', '169.254.1.1',    
    '0.0.0.0',                            
    '100.100.100.100',                    
    '::1',                                
    '::',                                 
    'fe80::1',                            
    'fc00::1', 'fd12::1',                 
    '::ffff:127.0.0.1', '::ffff:10.0.0.5',
    '::ffff:192.168.1.10',                
    '::ffff:169.254.169.254',              
    '::ffff:7f00:1', '::ffff:a00:5',      
    '::10.0.0.1',                          
  ];
  for (const ip of blocked) {
    it(`blocks ${ip} outside the desktop app`, () => {
      expect(checkResolvedAddress(ip, false).ok).toBe(false);
    });
  }

  it('allows public addresses in web mode', () => {
    expect(checkResolvedAddress('8.8.8.8', false).ok).toBe(true);
    expect(checkResolvedAddress('2606:4700:4700::1111', false).ok).toBe(true);
    expect(checkResolvedAddress('172.32.0.1', false).ok).toBe(true); 
    expect(checkResolvedAddress('172.15.255.255', false).ok).toBe(true);
    expect(checkResolvedAddress('::ffff:8.8.8.8', false).ok).toBe(true);
    expect(checkResolvedAddress('::ffff:808:808', false).ok).toBe(true);
  });
});

describe('checkResolvedAddress — desktop mode (SB_IDENTITY_TOKEN)', () => {
  it('allows loopback + private LAN (the user\'s own gateways)', () => {
    for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.0.1', '192.168.1.10', '172.20.3.4', '::ffff:192.168.1.10', '::ffff:127.0.0.1']) {
      expect(checkResolvedAddress(ip, true).ok).toBe(true);
    }
  });

  it('still blocks link-local, metadata and ULA in desktop mode', () => {
    for (const ip of ['169.254.169.254', '169.254.1.1', '100.100.100.100', 'fe80::1', 'fc00::1', '::ffff:169.254.169.254', '::ffff:a9fe:a9fe']) {
      expect(checkResolvedAddress(ip, true).ok).toBe(false);
    }
  });
});

describe('checkOutboundTarget — DNS resolution + scheme checks', () => {
  it('blocks a hostname that resolves to an IPv4-MAPPED private IPv6 (dns.lookup dual-stack form)', async () => {
    const verdict = await checkOutboundTarget('https://internal.example.com/hook', {
      desktop: false,
      resolver: async () => ['::ffff:10.0.0.1'],
    });
    expect(verdict.ok).toBe(false);
  });

  it('blocks an [::ffff:10.0.0.1] URL literal host (WHATWG hex-serialized form)', async () => {
    const verdict = await checkOutboundTarget('http://[::ffff:10.0.0.1]/hook', {
      desktop: false,
      resolver: RESOLVE,
    });
    expect(verdict.ok).toBe(false);
  });

  it('blocks a hostname that resolves to a PRIVATE address (every address checked)', async () => {
    const verdict = await checkOutboundTarget('https://internal.example.com/hook', {
      desktop: false,
      resolver: async () => ['10.1.2.3'],
    });
    expect(verdict.ok).toBe(false);
  });

  it('blocks a hostname with MIXED public + private resolutions', async () => {
    const verdict = await checkOutboundTarget('https://mixed.example.com/hook', {
      desktop: false,
      resolver: async () => ['8.8.8.8', '192.168.0.9'],
    });
    expect(verdict.ok).toBe(false);
  });

  it('allows a hostname resolving to public addresses only', async () => {
    const verdict = await checkOutboundTarget('https://public.example.com/hook', {
      desktop: false,
      resolver: async () => ['1.2.3.4', '2606:4700::1'],
    });
    expect(verdict.ok).toBe(true);
  });

  it('the SAME helper re-validates a REDIRECT Location target (the route uses redirect: manual)', async () => {
    const redirectLocation = 'http://127.0.0.1:9123/secret';
    const verdict = await checkOutboundTarget(redirectLocation, {
      desktop: false,
      resolver: RESOLVE,
    });
    expect(verdict.ok).toBe(false);
  });

  it('blocks non-http(s) schemes and embedded credentials', async () => {
    expect((await checkOutboundTarget('file:///etc/passwd', { resolver: RESOLVE })).ok).toBe(false);
    expect((await checkOutboundTarget('https://user:pass@example.com/hook', { resolver: RESOLVE })).ok).toBe(false);
  });

  it('blocks the metadata hostname in EVERY mode', async () => {
    for (const desktop of [false, true]) {
      expect((await checkOutboundTarget('http://metadata.google.internal/', { desktop, resolver: RESOLVE })).ok).toBe(false);
      expect((await checkOutboundTarget('http://169.254.169.254/latest/meta-data/', { desktop, resolver: RESOLVE })).ok).toBe(false);
    }
  });
});

describe('isDesktopMode', () => {
  afterEach(() => { delete process.env.SB_IDENTITY_TOKEN; });

  it('is true only when SB_IDENTITY_TOKEN is set (the Rust shell sets it)', () => {
    delete process.env.SB_IDENTITY_TOKEN;
    expect(isDesktopMode()).toBe(false);
    process.env.SB_IDENTITY_TOKEN = 'launch-token';
    expect(isDesktopMode()).toBe(true);
  });
});

describe('POST /api/reminders/send — guard wiring (v1.0.42 item 3.4)', () => {
  const payload = { invoiceNumber: 'INV-1', party: 'Acme', amount: 100 };

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SB_IDENTITY_TOKEN;
  });

  it('rejects a text/plain body with 415 (no-preflight cross-site POST)', async () => {
    const req = makeReq({ url: 'https://public.example.com/hook', payload }, { 'content-type': 'text/plain' });
    const res = await reminderPOST(req as never);
    expect(res.status).toBe(415);
  });

  it('rejects a missing Origin with 403', async () => {
    const req = makeReq({ url: 'https://public.example.com/hook', payload }, { origin: '' });
    const res = await reminderPOST(req as never);
    expect(res.status).toBe(403);
  });

  it('rejects a foreign Origin with 403', async () => {
    const req = makeReq({ url: 'https://public.example.com/hook', payload }, { origin: 'https://evil.example.net' });
    const res = await reminderPOST(req as never);
    expect(res.status).toBe(403);
  });

  it('blocks a loopback target in web mode with 400 (SSRF guard)', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const req = makeReq({ url: 'http://127.0.0.1:9123/hook', payload });
    const res = await reminderPOST(req as never);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('Blocked target');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('blocks a DNS-resolved private target in web mode', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const res = await reminderPOST(makeReq({ url: 'http://172.16.0.9:8080/hook', payload }) as never);
    expect(res.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('allows a LAN target in DESKTOP mode and fetches with redirect: manual', async () => {
    process.env.SB_IDENTITY_TOKEN = 'launch-token';
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response('ok', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const res = await reminderPOST(makeReq({ url: 'http://192.168.1.10:5678/hook', payload }) as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; httpStatus: number };
    expect(body.ok).toBe(true);
    expect(body.httpStatus).toBe(200);
    const init = fetchSpy.mock.calls[0][1] as RequestInit;
    expect(init.redirect).toBe('manual');
  });

  it('reports a 3xx answer WITHOUT following the redirect', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:9/x' } }),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const res = await reminderPOST(makeReq({ url: 'https://public.example.com/hook', payload }) as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; httpStatus: number; detail: string };
    expect(body.ok).toBe(false);
    expect(body.httpStatus).toBe(302);
    expect(body.detail).toContain('redirect');
    expect(fetchSpy).toHaveBeenCalledTimes(1); 
  });
});
