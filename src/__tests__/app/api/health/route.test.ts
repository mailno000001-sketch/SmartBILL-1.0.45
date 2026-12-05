import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from '@/app/api/health/route';

const fetchSpy = vi.fn();
beforeEach(() => {
  fetchSpy.mockReset();
  fetchSpy.mockResolvedValue(
    new Response(JSON.stringify({ ok: true, authConfigured: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetchSpy);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('app/api/health/route.ts — /api/health', () => {
  it('GET is an async function', () => {
    expect(typeof GET).toBe('function');
    expect(GET.constructor.name).toBe('AsyncFunction');
  });

  it('GET returns 200 when ai-proxy is up', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('smartbill');
    expect(body.dependencies.aiProxy.status).toBe('up');
    expect(body.dependencies.aiProxy.authConfigured).toBe(true);
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('GET returns 200 + ok + aiProxy unavailable when the proxy is DOWN (optional dep, v1.0.42 item 4.1)', async () => {
    fetchSpy.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('smartbill');
    expect(body.dependencies.aiProxy.status).toBe('unavailable');
    expect(body.dependencies.aiProxy.authConfigured).toBe(false);
  });

  it('GET returns 200 + ok + aiProxy unavailable when the proxy answers non-200 (v1.0.42 item 4.1)', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response('Internal Server Error', { status: 500 }),
    );
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.dependencies.aiProxy.status).toBe('unavailable');
  });

  it('GET Content-Type is application/json', async () => {
    const res = await GET();
    expect(res.headers.get('content-type')).toContain('application/json');
  });

  it('GET surfaces authConfigured=false when ai-proxy omits the field', async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const res = await GET();
    const body = await res.json();
    expect(body.dependencies.aiProxy.authConfigured).toBe(false);
  });

  it('GET includes buildId from env + version from package.json (REMEDIATION P5.3)', async () => {
    vi.stubEnv('npm_package_version', '9.9.9-test');
    vi.stubEnv('NEXT_PUBLIC_BUILD_ID', 'build-xyz-123');
    const res = await GET();
    const body = await res.json();
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const pkg = JSON.parse(
      // process.cwd() is the project root under vitest (the same ROOT
      readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'),
    ) as { version: string };
    expect(body.version).toBe(pkg.version);
    expect(body.version).not.toBe('0.0.0');
    expect(body.buildId).toBe('build-xyz-123');
    vi.unstubAllEnvs();
  });
});
