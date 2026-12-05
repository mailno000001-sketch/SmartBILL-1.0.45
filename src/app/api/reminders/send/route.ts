import { NextRequest, NextResponse } from 'next/server';
import { guardJsonPostRequest, checkOutboundTarget } from '@/lib/api-guards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_PAYLOAD_CHARS = 16_384;
const MAX_URL_CHARS = 2_048;
const MAX_TOKEN_CHARS = 512;
const WEBHOOK_TIMEOUT_MS = 10_000;

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;
const sendHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (sendHits.get(ip) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );
  if (hits.length >= RATE_LIMIT_MAX) {
    sendHits.set(ip, hits);
    return true;
  }
  hits.push(now);
  sendHits.set(ip, hits);
  if (sendHits.size > 1_000) {
    for (const [key, times] of sendHits) {
      if (times.every((t) => now - t >= RATE_LIMIT_WINDOW_MS)) {
        sendHits.delete(key);
      }
    }
  }
  return false;
}

interface ReminderSendRequestBody {
  url?: unknown;
  token?: unknown;
  payload?: unknown;
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const guard = guardJsonPostRequest(req);
  if (!guard.ok) return guard.response;

  let url = '';
  let token = '';
  let payload: unknown = null;
  try {
    const body = (await req.json()) as ReminderSendRequestBody;
    if (typeof body.url !== 'string') {
      return NextResponse.json(
        { error: 'Missing reminder webhook "url".' },
        { status: 400 },
      );
    }
    url = body.url.trim();
    if (typeof body.token === 'string') token = body.token.trim();
    payload = body.payload;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body.' },
      { status: 400 },
    );
  }

  if (!isHttpUrl(url) || url.length > MAX_URL_CHARS) {
    return NextResponse.json(
      { error: 'The reminder webhook URL must be an absolute http(s) URL.' },
      { status: 400 },
    );
  }
  const policy = await checkOutboundTarget(url);
  if (!policy.ok) {
    return NextResponse.json(
      { error: `Blocked target: ${policy.reason}` },
      { status: 400 },
    );
  }
  if (token.length > MAX_TOKEN_CHARS) {
    return NextResponse.json(
      { error: 'The webhook token is too long.' },
      { status: 400 },
    );
  }
  if (!payload || typeof payload !== 'object') {
    return NextResponse.json(
      { error: 'Missing reminder "payload" object.' },
      { status: 400 },
    );
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(payload);
  } catch {
    return NextResponse.json(
      { error: 'The reminder payload is not JSON-serializable.' },
      { status: 400 },
    );
  }
  if (serialized.length > MAX_PAYLOAD_CHARS) {
    return NextResponse.json(
      { error: `Reminder payload too large (${serialized.length} chars).` },
      { status: 413 },
    );
  }

  const clientIp =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (isRateLimited(clientIp)) {
    return NextResponse.json(
      {
        error: `Too many reminder sends. Wait a minute (limit: ${RATE_LIMIT_MAX} per 60s) and try again.`,
      },
      { status: 429 },
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: serialized,
      signal: controller.signal,
      cache: 'no-store',
      redirect: 'manual',
    });
    return NextResponse.json({
      ok: res.ok,
      httpStatus: res.status,
      detail: res.ok
        ? `Webhook accepted the reminder (HTTP ${res.status}).`
        : res.status >= 300 && res.status < 400
          ? `Webhook answered with a redirect (HTTP ${res.status}) — redirects are not followed.`
          : `Webhook rejected the reminder (HTTP ${res.status}).`,
    });
  } catch (err: unknown) {
    const aborted =
      controller.signal.aborted ||
      (err instanceof Error && err.name === 'AbortError');
    const message = aborted
      ? 'The webhook timed out (10s).'
      : err instanceof Error
        ? err.message
        : 'network error';
    return NextResponse.json(
      { error: `Webhook unreachable: ${message}` },
      { status: 502 },
    );
  } finally {
    clearTimeout(timer);
  }
}
