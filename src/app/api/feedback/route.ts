import { NextRequest, NextResponse } from 'next/server';
import ZAI from 'z-ai-web-dev-sdk';
import { guardJsonPostRequest } from '@/lib/api-guards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FEEDBACK_LENGTH = 8_000;
const MIN_FEEDBACK_LENGTH = 3;

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 60_000;
const feedbackHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (feedbackHits.get(ip) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );
  if (hits.length >= RATE_LIMIT_MAX) {
    feedbackHits.set(ip, hits);
    return true;
  }
  hits.push(now);
  feedbackHits.set(ip, hits);
  if (feedbackHits.size > 1_000) {
    for (const [key, times] of feedbackHits) {
      if (times.every((t) => now - t >= RATE_LIMIT_WINDOW_MS)) {
        feedbackHits.delete(key);
      }
    }
  }
  return false;
}

const SYSTEM_PROMPT = [
  'You are the feedback organizer for SmartBILL, a desktop GST invoicing and accounting app for Indian small businesses.',
  'The user has written their feedback, bug reports, feature requests, or complaints in their OWN language (often Hindi, Marathi, Tamil, Telugu, Bengali, Hinglish, or a mix of languages and scripts).',
  'Your job:',
  '1. Translate everything accurately into clear, simple English.',
  '2. Organize the content into a clean NUMBERED list of distinct items. Group by type when obvious (bugs, feature requests, UX complaints, questions) — one item per line, numbered 1., 2., 3. …',
  '3. Preserve EVERY concrete detail the user mentioned: panel names, field labels, button text, numbers, dates, amounts, and sequences of steps. Never invent details.',
  '4. Phrase bug reports as reproducible problem statements.',
  '5. If a point is ambiguous, translate it as-is and keep the user\'s original wording in parentheses.',
  'Output ONLY the numbered English list — no preamble, no closing remarks, no markdown headers or code fences.',
].join('\n');

interface FeedbackRequestBody {
  feedback?: unknown;
}

export async function POST(req: NextRequest) {
  const guard = guardJsonPostRequest(req);
  if (!guard.ok) return guard.response;

  let feedback = '';
  try {
    const body = (await req.json()) as FeedbackRequestBody;
    if (typeof body.feedback !== 'string') {
      return NextResponse.json(
        { error: 'Missing "feedback" text.' },
        { status: 400 },
      );
    }
    feedback = body.feedback.trim();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body.' },
      { status: 400 },
    );
  }

  if (feedback.length < MIN_FEEDBACK_LENGTH) {
    return NextResponse.json(
      { error: 'Feedback is too short — write at least a few words.' },
      { status: 400 },
    );
  }
  if (feedback.length > MAX_FEEDBACK_LENGTH) {
    return NextResponse.json(
      {
        error: `Feedback is too long (${feedback.length} chars). Keep it under ${MAX_FEEDBACK_LENGTH} characters.`,
      },
      { status: 413 },
    );
  }

  const clientIp =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (isRateLimited(clientIp)) {
    return NextResponse.json(
      {
        error: `Too many feedback submissions. Wait a minute (limit: ${RATE_LIMIT_MAX} per 60s) and try again.`,
      },
      { status: 429 },
    );
  }

  let zai: Awaited<ReturnType<typeof ZAI.create>>;
  try {
    zai = await ZAI.create();
  } catch (initErr) {
    const initMessage = initErr instanceof Error ? initErr.message : String(initErr);
    return NextResponse.json(
      { ok: false, error: 'Feedback organizer is not available in this build' },
      {
        status: 503,
        headers: { 'x-smartbill-reason': encodeURIComponent(initMessage).slice(0, 300) },
      },
    );
  }
  try {
    const completion = await zai.chat.completions.create({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: feedback },
      ],
      thinking: { type: 'disabled' },
    });

    const list = completion.choices[0]?.message?.content?.trim();
    if (!list) {
      throw new Error('The AI returned an empty response. Please try again.');
    }
    return NextResponse.json({ list });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Unknown AI processing error.';
    return NextResponse.json(
      { error: `AI could not organize the feedback: ${message}` },
      { status: 502 },
    );
  }
}
