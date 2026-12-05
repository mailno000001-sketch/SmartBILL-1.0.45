import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const createMock = vi.fn();
const completionsCreateMock = vi.fn();
vi.mock('z-ai-web-dev-sdk', () => ({
  default: {
    create: (...args: unknown[]) => createMock(...args),
    chat: { completions: { create: (...args: unknown[]) => completionsCreateMock(...args) } },
  },
}));

import { POST } from '@/app/api/feedback/route';

function makeReq(body: unknown, headers: Record<string, string> = {}): Request {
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

beforeEach(() => {
  createMock.mockReset();
  completionsCreateMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('POST /api/feedback — request guard (item 3.4)', () => {
  it('rejects a text/plain body with 415', async () => {
    const res = await POST(makeReq({ feedback: 'some feedback text' }, { 'content-type': 'text/plain' }) as never);
    expect(res.status).toBe(415);
  });

  it('rejects a foreign Origin with 403', async () => {
    const res = await POST(makeReq({ feedback: 'some feedback text' }, { origin: 'https://evil.example.net' }) as never);
    expect(res.status).toBe(403);
  });

  it('rejects a missing Origin with 403', async () => {
    const res = await POST(makeReq({ feedback: 'some feedback text' }, { origin: '' }) as never);
    expect(res.status).toBe(403);
  });
});

describe('POST /api/feedback — SDK-init 503 contract (item 4.2)', () => {
  it('returns 503 + the exact build message when ZAI.create() fails (no platform config)', async () => {
    createMock.mockRejectedValueOnce(new Error('Configuration file not found or invalid. Please create .z-ai-config in your project, home directory, or /etc/.'));
    const res = await POST(makeReq({ feedback: 'some feedback text' }) as never);
    expect(res.status).toBe(503);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toBe('Feedback organizer is not available in this build');
    expect(completionsCreateMock).not.toHaveBeenCalled();
  });
});

describe('POST /api/feedback — validation + happy paths', () => {
  it('rejects a too-short feedback with 400', async () => {
    const res = await POST(makeReq({ feedback: 'ab' }) as never);
    expect(res.status).toBe(400);
  });

  it('rejects an over-long feedback with 413', async () => {
    const res = await POST(makeReq({ feedback: 'x'.repeat(8_001) }) as never);
    expect(res.status).toBe(413);
  });

  it('returns the organized list on success (200)', async () => {
    createMock.mockResolvedValueOnce({ chat: { completions: { create: completionsCreateMock } } });
    completionsCreateMock.mockResolvedValueOnce({
      choices: [{ message: { content: '1. Fixed the save button\n2. Added dark mode' } }],
    });
    const res = await POST(makeReq({ feedback: 'the save button is broken and I want dark mode' }) as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { list: string };
    expect(body.list).toContain('1. Fixed the save button');
  });

  it('returns 502 when the upstream completion fails', async () => {
    createMock.mockResolvedValueOnce({ chat: { completions: { create: completionsCreateMock } } });
    completionsCreateMock.mockRejectedValueOnce(new Error('rate limited upstream'));
    const res = await POST(makeReq({ feedback: 'some feedback text' }) as never);
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('AI could not organize the feedback');
  });
});
