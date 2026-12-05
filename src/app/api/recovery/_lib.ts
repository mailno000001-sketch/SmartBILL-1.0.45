
import crypto from 'node:crypto';

export const OTP_TTL_MS = 10 * 60_000; 
export const TICKET_TTL_MS = 15 * 60_000; 
export const OTP_LENGTH = 6;

export const MAX_VERIFY_ATTEMPTS = 5;
export const MAX_SENDS_PER_WINDOW = 3;
export const SEND_WINDOW_MS = 15 * 60_000;

export type DeliveryMode = 'smtp' | 'twilio' | 'webhook' | 'simulated';

let _secret: Buffer | null = null;
let _secretWarned = false;

export function getRelaySecret(): Buffer {
  if (_secret) return _secret;
  const env = process.env.SMARTBILL_RECOVERY_SECRET;
  if (env && env.length >= 16) {
    _secret = /^[0-9a-fA-F]{64}$/.test(env)
      ? Buffer.from(env, 'hex')
      : Buffer.from(env, 'utf8');
  } else if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'SMARTBILL_RECOVERY_SECRET is not set (or too short) — the recovery relay refuses to run in production without a real secret. ' +
        'The desktop app generates it at %APPDATA%\\SmartBILL\\recovery_secret; server deployments must set the env var (32+ random bytes).',
    );
  } else {
    if (!_secretWarned) {
      _secretWarned = true;
      console.warn(
        '[recovery-relay] SMARTBILL_RECOVERY_SECRET is not set — using the DEV secret. ' +
          'Set a 32+ byte random value in production.',
      );
    }
    _secret = crypto.createHash('sha256').update('smartbill-recovery-relay-dev-secret').digest();
  }
  return _secret;
}

export interface OtpTokenPayload {
  v: 1;
  jti: string;
  typ: 'otp';
  ch: string;
  iat: number;
  exp: number;
  oh: string;
}

export interface TicketTokenPayload {
  v: 1;
  jti: string;
  typ: 'ticket';
  ch: string;
  iat: number;
  exp: number;
}

type TokenPayload = OtpTokenPayload | TicketTokenPayload;

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function hmac(data: string): string {
  return crypto.createHmac('sha256', getRelaySecret()).update(data).digest('base64url');
}

export function signToken<T extends TokenPayload>(payload: T): string {
  const body = b64url(JSON.stringify(payload));
  return `${body}.${hmac(body)}`;
}

export function verifyToken<T extends TokenPayload>(token: unknown): T | null {
  if (typeof token !== 'string' || token.length > 2048) return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = hmac(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    if (!payload || typeof payload !== 'object' || payload.v !== 1) return null;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function generateOtpCode(): string {
  return crypto.randomInt(0, 10 ** OTP_LENGTH).toString().padStart(OTP_LENGTH, '0');
}

export function otpCodeHmac(code: string): string {
  return crypto.createHmac('sha256', getRelaySecret()).update(`otp:${code}`).digest('base64url');
}

export function contactHash(type: string, contact: string): string {
  return crypto
    .createHmac('sha256', getRelaySecret())
    .update(`contact:${type}:${contact.toLowerCase()}`)
    .digest('base64url');
}

export function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}

const sendWindows = new Map<string, number[]>();

export function checkSendRateLimit(contactKey: string): boolean {
  const now = Date.now();
  if (sendWindows.size > 128) {
    for (const [k, stamps] of sendWindows) {
      if (stamps.every((t) => now - t >= SEND_WINDOW_MS)) sendWindows.delete(k);
    }
  }
  const stamps = (sendWindows.get(contactKey) || []).filter((t) => now - t < SEND_WINDOW_MS);
  if (stamps.length >= MAX_SENDS_PER_WINDOW) {
    sendWindows.set(contactKey, stamps);
    return false;
  }
  stamps.push(now);
  sendWindows.set(contactKey, stamps);
  return true;
}

const verifyAttempts = new Map<string, { count: number; at: number }>();

export function checkVerifyAttempt(jti: string): number {
  const now = Date.now();
  if (verifyAttempts.size > 64) {
    for (const [k, e] of verifyAttempts) {
      if (now - e.at > OTP_TTL_MS) verifyAttempts.delete(k);
    }
  }
  const used = verifyAttempts.get(jti)?.count || 0;
  if (used >= MAX_VERIFY_ATTEMPTS) return -1;
  verifyAttempts.set(jti, { count: used + 1, at: now });
  return MAX_VERIFY_ATTEMPTS - used - 1;
}

export function clearVerifyAttempts(jti: string): void {
  verifyAttempts.delete(jti);
}

const consumedOtps = new Map<string, number>();

export function isOtpConsumed(jti: string): boolean {
  const at = consumedOtps.get(jti);
  if (at === undefined) return false;
  return Date.now() - at <= OTP_TTL_MS;
}

export function markOtpConsumed(jti: string): void {
  const now = Date.now();
  for (const [k, at] of consumedOtps) {
    if (now - at > OTP_TTL_MS) consumedOtps.delete(k);
  }
  consumedOtps.set(jti, now);
}

export function __resetRelayStateForTests(): void {
  sendWindows.clear();
  verifyAttempts.clear();
  consumedOtps.clear();
  _secret = null;
  _secretWarned = false;
}

export interface DeliveryConfig {
  mode: DeliveryMode;
}

export function resolveDeliveryConfig(): DeliveryConfig {
  if (process.env.RECOVERY_SMTP_HOST) return { mode: 'smtp' };
  if (process.env.RECOVERY_TWILIO_ACCOUNT_SID && process.env.RECOVERY_TWILIO_AUTH_TOKEN) return { mode: 'twilio' };
  if (process.env.RECOVERY_WEBHOOK_URL) return { mode: 'webhook' };
  return { mode: 'simulated' };
}

interface SendEmailViaSmtpOptions {
  to: string;
  code: string;
  expiresAt: number;
}

async function sendEmailViaSmtp(opts: SendEmailViaSmtpOptions): Promise<void> {
  const nodemailer = await import('nodemailer');
  const port = parseInt(process.env.RECOVERY_SMTP_PORT || '587', 10);
  const secure = (process.env.RECOVERY_SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  const transport = nodemailer.createTransport({
    host: process.env.RECOVERY_SMTP_HOST,
    port,
    secure,
    auth: process.env.RECOVERY_SMTP_USER
      ? { user: process.env.RECOVERY_SMTP_USER, pass: process.env.RECOVERY_SMTP_PASS || '' }
      : undefined,
  });
  const from = process.env.RECOVERY_SMTP_FROM || 'SmartBILL <no-reply@smartbill.local>';
  await transport.sendMail({
    from,
    to: opts.to,
    subject: `SmartBILL unlock code: ${opts.code}`,
    text:
      `Your SmartBILL unlock code is ${opts.code}.\n\n` +
      `It expires at ${new Date(opts.expiresAt).toLocaleString('en-IN')} (10 minutes).\n\n` +
      `If you did not request this code, you can ignore this email — your data is safe on your device.\n` +
      `— SmartBILL (offline-first billing)`,
  });
}

interface SendSmsViaTwilioOptions {
  to: string;
  code: string;
  expiresAt: number;
}

async function sendSmsViaTwilio(opts: SendSmsViaTwilioOptions): Promise<void> {
  const sid = process.env.RECOVERY_TWILIO_ACCOUNT_SID as string;
  const token = process.env.RECOVERY_TWILIO_AUTH_TOKEN as string;
  const body = new URLSearchParams();
  body.set('To', opts.to);
  if (process.env.RECOVERY_TWILIO_MESSAGING_SERVICE_SID) {
    body.set('MessagingServiceSid', process.env.RECOVERY_TWILIO_MESSAGING_SERVICE_SID);
  } else {
    body.set('From', process.env.RECOVERY_TWILIO_FROM || '');
  }
  body.set('Body', `Your SmartBILL unlock code is ${opts.code}. It expires in 10 minutes.`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`twilio responded ${resp.status}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

interface PostWebhookOptions {
  channel: 'email' | 'phone';
  contact: string;
  code: string;
  expiresAt: number;
}

async function postWebhook(opts: PostWebhookOptions): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (process.env.RECOVERY_WEBHOOK_TOKEN) {
    headers.Authorization = `Bearer ${process.env.RECOVERY_WEBHOOK_TOKEN}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const resp = await fetch(process.env.RECOVERY_WEBHOOK_URL as string, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        service: 'smartbill-unlock-recovery',
        channel: opts.channel,
        contact: opts.contact,
        code: opts.code,
        expiresAt: new Date(opts.expiresAt).toISOString(),
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`webhook responded ${resp.status}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

export interface DeliveryResult {
  ok: boolean;
  mode: DeliveryMode;
  error?: string;
}

export async function deliverOtp(params: {
  channel: 'email' | 'phone';
  contact: string;
  code: string;
  expiresAt: number;
}): Promise<DeliveryResult> {
  const { mode } = resolveDeliveryConfig();
  try {
    if (mode === 'smtp') {
      if (params.channel !== 'email') {
        return { ok: false, mode, error: 'SMTP delivery is configured for email contacts only.' };
      }
      await sendEmailViaSmtp({ to: params.contact, code: params.code, expiresAt: params.expiresAt });
      return { ok: true, mode };
    }
    if (mode === 'twilio') {
      if (params.channel !== 'phone') {
        return { ok: false, mode, error: 'Twilio SMS delivery is configured for phone contacts only.' };
      }
      await sendSmsViaTwilio({ to: params.contact, code: params.code, expiresAt: params.expiresAt });
      return { ok: true, mode };
    }
    if (mode === 'webhook') {
      await postWebhook({ channel: params.channel, contact: params.contact, code: params.code, expiresAt: params.expiresAt });
      return { ok: true, mode };
    }
    console.info(
      `[recovery-relay] SIMULATED delivery to ${params.channel} contact (no SMTP/Twilio/webhook configured) — ` +
        `OTP: ${params.code} (valid until ${new Date(params.expiresAt).toISOString()})`,
    );
    return { ok: true, mode };
  } catch (e) {
    return { ok: false, mode, error: e instanceof Error ? e.message : 'delivery failed' };
  }
}
