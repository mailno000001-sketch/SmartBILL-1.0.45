import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GET as sendOtpGET, POST as sendOtpPOST } from '@/app/api/recovery/send-otp/route';
import { POST as verifyOtpPOST } from '@/app/api/recovery/verify-otp/route';
import {
  MAX_SENDS_PER_WINDOW,
  MAX_VERIFY_ATTEMPTS,
  __resetRelayStateForTests,
  contactHash,
  generateOtpCode,
  otpCodeHmac,
  signToken,
  verifyToken,
  type OtpTokenPayload,
} from '@/app/api/recovery/_lib';

function jsonReq(body: unknown, headers: Record<string, string> = {}): Request {
  return {
    json: async () => body,
    headers: new Headers({
      'content-type': 'application/json',
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
      ...headers,
    }),
  } as unknown as Request;
}
function brokenReq(): Request {
  return {
    json: async () => { throw new Error('bad payload'); },
    headers: new Headers({
      'content-type': 'application/json',
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
    }),
  } as unknown as Request;
}

interface SendResp {
  ok: boolean;
  requestId?: string;
  expiresAt?: number;
  deliveryMode?: string;
  devCode?: string;
  error?: string;
}

beforeEach(() => {
  __resetRelayStateForTests();
  delete process.env.RECOVERY_SMTP_HOST;
  delete process.env.RECOVERY_WEBHOOK_URL;
  delete process.env.RECOVERY_TWILIO_ACCOUNT_SID;
  delete process.env.RECOVERY_TWILIO_AUTH_TOKEN;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('recovery relay _lib — signed tokens', () => {
  it('signs + verifies a token round-trip', () => {
    const token = signToken<OtpTokenPayload>({
      v: 1, jti: 'j1', typ: 'otp', ch: contactHash('email', 'a@b.com'),
      iat: Date.now(), exp: Date.now() + 60_000, oh: otpCodeHmac('123456'),
    });
    const payload = verifyToken<OtpTokenPayload>(token);
    expect(payload).not.toBeNull();
    expect(payload!.typ).toBe('otp');
    expect(payload!.ch).toBe(contactHash('email', 'a@b.com'));
  });
  it('rejects tampered signatures', () => {
    const token = signToken<OtpTokenPayload>({
      v: 1, jti: 'j1', typ: 'otp', ch: 'x', iat: Date.now(), exp: Date.now() + 60_000, oh: 'y',
    });
    const dot = token.indexOf('.');
    const tampered = token.slice(0, dot + 2) + (token.slice(dot + 2) === 'A' ? 'B' : 'A') + token.slice(dot + 3);
    expect(verifyToken(tampered)).toBeNull();
    expect(verifyToken(token + 'x')).toBeNull();
    expect(verifyToken('')).toBeNull();
  });
  it('rejects expired tokens', () => {
    const expired = signToken<OtpTokenPayload>({
      v: 1, jti: 'j1', typ: 'otp', ch: 'x', iat: Date.now() - 120_000, exp: Date.now() - 60_000, oh: 'y',
    });
    expect(verifyToken(expired)).toBeNull();
  });
  it('generates zero-padded 6-digit codes', () => {
    for (let i = 0; i < 50; i++) expect(generateOtpCode()).toMatch(/^\d{6}$/);
  });
  it('hashes contacts stably but distinctly per contact (never plaintext)', () => {
    expect(contactHash('email', 'a@b.com')).toBe(contactHash('email', 'a@b.com'));
    expect(contactHash('email', 'a@b.com')).not.toBe(contactHash('email', 'c@b.com'));
    expect(contactHash('email', 'a@b.com')).not.toContain('@');
  });
});

describe('POST /api/recovery/send-otp', () => {
  it('issues a signed requestId + simulated devCode for a valid email', async () => {
    const res = await sendOtpPOST(jsonReq({ contactType: 'email', contact: 'owner@example.com' }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as SendResp;
    expect(body.ok).toBe(true);
    expect(body.deliveryMode).toBe('simulated');
    expect(body.requestId).toContain('.');
    expect(body.devCode).toMatch(/^\d{6}$/); 
    expect(body.expiresAt).toBeGreaterThan(Date.now());
    expect(JSON.stringify(body)).not.toContain('owner@example.com');
  });

  it('issues a devCode for a valid phone contact', async () => {
    const res = await sendOtpPOST(jsonReq({ contactType: 'phone', contact: '+919876543210' }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as SendResp;
    expect(body.ok).toBe(true);
    expect(body.devCode).toMatch(/^\d{6}$/);
  });

  it('rejects malformed bodies, bad contact types and invalid contacts', async () => {
    expect((await sendOtpPOST(jsonReq({}))).status).toBe(400);
    expect((await sendOtpPOST(brokenReq())).status).toBe(400);
    expect((await sendOtpPOST(jsonReq({ contactType: 'fax', contact: 'x' }))).status).toBe(400);
    expect((await sendOtpPOST(jsonReq({ contactType: 'email', contact: 'not-an-email' }))).status).toBe(400);
    expect((await sendOtpPOST(jsonReq({ contactType: 'phone', contact: '123' }))).status).toBe(400);
    expect((await sendOtpPOST(jsonReq({ contactType: 'email', contact: '' }))).status).toBe(400);
  });

  it('rate limits sends: 3 per contact per window, other contacts unaffected', async () => {
    const contact = { contactType: 'email', contact: 'limited@example.com' } as const;
    expect((await sendOtpPOST(jsonReq(contact))).status).toBe(200);
    expect((await sendOtpPOST(jsonReq(contact))).status).toBe(200);
    expect((await sendOtpPOST(jsonReq(contact))).status).toBe(200);
    const fourth = await sendOtpPOST(jsonReq(contact));
    expect(fourth.status).toBe(429);
    expect(
      (await sendOtpPOST(jsonReq({ contactType: 'email', contact: 'other@example.com' }))).status,
    ).toBe(200);
    expect(MAX_SENDS_PER_WINDOW).toBe(3);
  });
});

describe('POST /api/recovery/verify-otp', () => {
  async function issueCode(contact = 'verify@example.com'): Promise<{ requestId: string; devCode: string }> {
    const res = await sendOtpPOST(jsonReq({ contactType: 'email', contact }));
    const body = (await res.json()) as SendResp;
    return { requestId: body.requestId!, devCode: body.devCode! };
  }

  it('verifies the correct code and returns a ticket', async () => {
    const { requestId, devCode } = await issueCode();
    const res = await verifyOtpPOST(jsonReq({ requestId, code: devCode }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; ticket?: string; ticketExpiresAt?: number };
    expect(body.ok).toBe(true);
    expect(body.ticket).toContain('.');
    expect(body.ticketExpiresAt).toBeGreaterThan(Date.now());
  });

  it('rejects a wrong code softly (attemptsLeft), then verifies the right one', async () => {
    const { requestId, devCode } = await issueCode();
    const wrong = await verifyOtpPOST(jsonReq({ requestId, code: '000000' }));
    expect(wrong.status).toBe(200);
    let body = (await wrong.json()) as { ok: boolean; attemptsLeft: number; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toMatchInlineSnapshot(`"Incorrect code."`);
    expect(body.attemptsLeft).toBe(MAX_VERIFY_ATTEMPTS - 1);
    const right = await verifyOtpPOST(jsonReq({ requestId, code: devCode }));
    body = (await right.json()) as typeof body;
    expect(body.ok).toBe(true);
  });

  it('locks the token out after MAX_VERIFY_ATTEMPTS wrong attempts (429)', async () => {
    const { requestId } = await issueCode();
    for (let i = 0; i < MAX_VERIFY_ATTEMPTS; i++) {
      const res = await verifyOtpPOST(jsonReq({ requestId, code: '999999' }));
      expect(res.status).toBe(200);
    }
    const exhausted = await verifyOtpPOST(jsonReq({ requestId, code: '999999' }));
    expect(exhausted.status).toBe(429);
  });

  it('rejects tampered / malformed / expired requestIds', async () => {
    expect((await verifyOtpPOST(jsonReq({ requestId: 'garbage', code: '123456' }))).status).toBe(400);
    expect((await verifyOtpPOST(jsonReq({ requestId: '', code: '123456' }))).status).toBe(400);
    expect((await verifyOtpPOST(jsonReq({ requestId: 'abc', code: '12ab' }))).status).toBe(400);
    const expired = signToken<OtpTokenPayload>({
      v: 1, jti: 'j1', typ: 'otp', ch: 'x', iat: Date.now() - 120_000, exp: Date.now() - 60_000, oh: 'y',
    });
    expect((await verifyOtpPOST(jsonReq({ requestId: expired, code: '123456' }))).status).toBe(400);
  });
});

describe('GET /api/recovery/send-otp (delivery-mode probe)', () => {
  it('reports the simulated delivery mode when no provider is configured', async () => {
    const res = await sendOtpGET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; deliveryMode: string };
    expect(body.ok).toBe(true);
    expect(body.deliveryMode).toBe('simulated');
  });

  it('reports the webhook delivery mode and posts the OTP to the configured URL', async () => {
    process.env.RECOVERY_WEBHOOK_URL = 'https://gateway.example.com/otp';
    const fetchSpy = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    const probe = await sendOtpGET();
    expect(((await probe.json()) as { deliveryMode: string }).deliveryMode).toBe('webhook');

    const res = await sendOtpPOST(jsonReq({ contactType: 'email', contact: 'hook@example.com' }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as SendResp;
    expect(body.deliveryMode).toBe('webhook');
    expect(body.devCode).toBeUndefined(); 
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://gateway.example.com/otp');
    const payload = JSON.parse(String(init.body)) as { channel: string; contact: string; code: string };
    expect(payload.channel).toBe('email');
    expect(payload.contact).toBe('hook@example.com');
    expect(payload.code).toMatch(/^\d{6}$/);
  });

  it('returns 502 when the configured provider fails to deliver', async () => {
    process.env.RECOVERY_WEBHOOK_URL = 'https://gateway.example.com/otp';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 500 })));
    const res = await sendOtpPOST(jsonReq({ contactType: 'email', contact: 'fail@example.com' }));
    expect(res.status).toBe(502);
  });
});

describe('recovery relay — production fails closed without SMARTBILL_RECOVERY_SECRET', () => {
  const realNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = realNodeEnv;
    delete process.env.SMARTBILL_RECOVERY_SECRET;
    __resetRelayStateForTests();
  });

  it('getRelaySecret throws in production when the secret is missing/short', async () => {
    const { getRelaySecret } = await import('@/app/api/recovery/_lib');
    process.env.NODE_ENV = 'production';
    delete process.env.SMARTBILL_RECOVERY_SECRET;
    expect(() => getRelaySecret()).toThrow(/SMARTBILL_RECOVERY_SECRET/);
    process.env.SMARTBILL_RECOVERY_SECRET = 'short';
    expect(() => getRelaySecret()).toThrow(/SMARTBILL_RECOVERY_SECRET/);
  });

  it('getRelaySecret accepts the 64-hex-char desktop secret in production', async () => {
    const { getRelaySecret } = await import('@/app/api/recovery/_lib');
    process.env.NODE_ENV = 'production';
    process.env.SMARTBILL_RECOVERY_SECRET = 'a'.repeat(64);
    expect(getRelaySecret().length).toBe(32); 
  });

  it('POST send-otp answers 503 (unavailable) in production without a secret', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SMARTBILL_RECOVERY_SECRET;
    const res = await sendOtpPOST(jsonReq({ contactType: 'email', contact: 'prod@example.com' }));
    expect(res.status).toBe(503);
    const body = (await res.json()) as SendResp & { unavailable?: boolean };
    expect(body.ok).toBe(false);
    expect(body.unavailable).toBe(true);
    expect(body.error).toContain('not available on this installation');
  });

  it('GET probe reports unavailable in production without a secret', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SMARTBILL_RECOVERY_SECRET;
    const probe = await sendOtpGET();
    const body = (await probe.json()) as { deliveryMode: string; unavailable?: boolean };
    expect(body.deliveryMode).toBe('simulated');
    expect(body.unavailable).toBe(true);
  });

  it('verify-otp answers 503 (unavailable) in production without a secret', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SMARTBILL_RECOVERY_SECRET;
    const res = await verifyOtpPOST(jsonReq({ requestId: 'anything.sig', code: '123456' }));
    expect(res.status).toBe(503);
    const body = (await res.json()) as { ok: boolean; unavailable?: boolean };
    expect(body.ok).toBe(false);
    expect(body.unavailable).toBe(true);
  });

  it('the dev/test build keeps working with the dev constant (no throw)', async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.SMARTBILL_RECOVERY_SECRET;
    const res = await sendOtpPOST(jsonReq({ contactType: 'email', contact: 'dev@example.com' }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as SendResp;
    expect(body.ok).toBe(true);
    expect(body.requestId).toBeTruthy();
  });
});
