
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { guardJsonPostRequest } from '@/lib/api-guards';
import {
  TICKET_TTL_MS,
  otpCodeHmac,
  safeEqualHex,
  signToken,
  verifyToken,
  checkVerifyAttempt,
  clearVerifyAttempts,
  isOtpConsumed,
  markOtpConsumed,
  type OtpTokenPayload,
} from '../_lib';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface VerifyOtpBody {
  requestId?: unknown;
  code?: unknown;
}

export async function POST(request: Request) {
  const guard = guardJsonPostRequest(request as NextRequest);
  if (!guard.ok) return guard.response;

  let body: VerifyOtpBody;
  try {
    body = (await request.json()) as VerifyOtpBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }
  const requestId = body.requestId;
  const code = body.code;
  if (typeof requestId !== 'string' || requestId.length === 0 || requestId.length > 2048) {
    return NextResponse.json({ ok: false, error: 'A requestId is required.' }, { status: 400 });
  }
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ ok: false, error: 'Enter the 6-digit code.' }, { status: 400 });
  }

  let payload: OtpTokenPayload | null;
  try {
    payload = verifyToken<OtpTokenPayload>(requestId);
  } catch (err) {
    if (err instanceof Error && err.message.includes('SMARTBILL_RECOVERY_SECRET')) {
      return NextResponse.json(
        { ok: false, error: 'OTP recovery is not available on this installation — no relay secret is configured.', unavailable: true },
        { status: 503 },
      );
    }
    throw err;
  }
  if (!payload || payload.typ !== 'otp' || !payload.jti || !payload.ch || !payload.oh) {
    return NextResponse.json({ ok: false, error: 'This code request has expired. Send a new code.' }, { status: 400 });
  }
  if (isOtpConsumed(payload.jti)) {
    return NextResponse.json({ ok: false, error: 'This code was already used. Send a new code.' }, { status: 400 });
  }

  const attemptsLeft = checkVerifyAttempt(payload.jti);
  if (attemptsLeft < 0) {
    return NextResponse.json(
      { ok: false, error: 'Too many incorrect codes. Send a new code and try again.' },
      { status: 429 },
    );
  }

  const candidateHmac = otpCodeHmac(code);
  if (!safeEqualHex(candidateHmac, payload.oh)) {
    return NextResponse.json({ ok: false, attemptsLeft, error: 'Incorrect code.' });
  }

  clearVerifyAttempts(payload.jti);
  markOtpConsumed(payload.jti);
  const now = Date.now();
  const ticket = signToken({
    v: 1,
    jti: crypto.randomUUID(),
    typ: 'ticket',
    ch: payload.ch,
    iat: now,
    exp: now + TICKET_TTL_MS,
  });
  return NextResponse.json({
    ok: true,
    ticket,
    ticketExpiresAt: now + TICKET_TTL_MS,
  });
}
