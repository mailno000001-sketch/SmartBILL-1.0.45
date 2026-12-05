
import * as crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { guardJsonPostRequest } from '@/lib/api-guards';
import {
  OTP_TTL_MS,
  contactHash,
  deliverOtp,
  generateOtpCode,
  otpCodeHmac,
  signToken,
  checkSendRateLimit,
  resolveDeliveryConfig,
  getRelaySecret,
} from '../_lib';
import { normalizeContact, validateContact, type RecoveryContactType } from '@/services/appLock';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface SendOtpBody {
  contactType?: unknown;
  contact?: unknown;
}

export async function POST(request: Request) {
  const guard = guardJsonPostRequest(request as NextRequest);
  if (!guard.ok) return guard.response;
  let body: SendOtpBody;
  try {
    body = (await request.json()) as SendOtpBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }
  const contactType = body.contactType;
  const contact = body.contact;
  if (contactType !== 'email' && contactType !== 'phone') {
    return NextResponse.json({ ok: false, error: 'contactType must be "email" or "phone".' }, { status: 400 });
  }
  if (typeof contact !== 'string' || contact.length === 0 || contact.length > 254) {
    return NextResponse.json({ ok: false, error: 'A contact is required.' }, { status: 400 });
  }
  const normalized = normalizeContact(contactType as RecoveryContactType, contact);
  const validationError = validateContact(contactType as RecoveryContactType, normalized);
  if (validationError) {
    return NextResponse.json({ ok: false, error: validationError }, { status: 400 });
  }

  let contactKey: string;
  try {
    contactKey = contactHash(contactType, normalized).slice(0, 24); 
  } catch (err) {
    if (err instanceof Error && err.message.includes('SMARTBILL_RECOVERY_SECRET')) {
      return NextResponse.json(
        {
          ok: false,
          error: 'OTP recovery is not available on this installation — no relay secret is configured.',
          unavailable: true,
        },
        { status: 503 },
      );
    }
    throw err;
  }
  if (!checkSendRateLimit(contactKey)) {
    return NextResponse.json(
      { ok: false, error: 'Too many codes sent. Wait a few minutes and try again.' },
      { status: 429 },
    );
  }

  const now = Date.now();
  const expiresAt = now + OTP_TTL_MS;
  const code = generateOtpCode();
  let delivery: Awaited<ReturnType<typeof deliverOtp>>;
  let requestId: string;
  try {
    delivery = await deliverOtp({ channel: contactType, contact: normalized, code, expiresAt });
    requestId = signToken({
      v: 1,
      jti: crypto.randomUUID(),
      typ: 'otp',
      ch: contactHash(contactType, normalized),
      iat: now,
      exp: expiresAt,
      oh: otpCodeHmac(code),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error && err.message.includes('SMARTBILL_RECOVERY_SECRET')
            ? 'OTP recovery is not available on this installation — no relay secret is configured.'
            : 'Could not deliver the code. Try again in a moment.',
        unavailable: true,
      },
      { status: 503 },
    );
  }
  if (!delivery.ok) {
    return NextResponse.json(
      { ok: false, error: 'Could not deliver the code. Try again in a moment.' },
      { status: 502 },
    );
  }

  return NextResponse.json({
    ok: true,
    requestId,
    expiresAt,
    deliveryMode: delivery.mode,
    ...(delivery.mode === 'simulated' && process.env.NODE_ENV !== 'production'
      ? { devCode: code }
      : {}),
  });
}

export async function GET() {
  const { mode } = resolveDeliveryConfig();
  let unavailable = false;
  try {
    getRelaySecret();
  } catch {
    unavailable = true;
  }
  return NextResponse.json({ ok: true, deliveryMode: mode, ...(unavailable ? { unavailable: true } : {}) });
}
