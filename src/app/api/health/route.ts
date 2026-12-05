import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const AI_PROXY_PORT = 3001;
const AI_PROXY_HOST = '127.0.0.1';

interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  buildId: string;
  timestamp: string;
  uptimeSeconds: number;
  dependencies: {
    aiProxy: {
      status: 'up' | 'unavailable';
      latencyMs?: number;
      authConfigured: boolean;
    };
  };
}

const START_TIME = Date.now();

let _serviceVersion: string | null = null;
function getServiceVersion(): string {
  if (_serviceVersion) return _serviceVersion;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- server-side only, cached once
    const pkg = require('../../../../package.json') as { version?: string };
    _serviceVersion = pkg.version || '0.0.0';
  } catch {
    _serviceVersion = process.env.npm_package_version || '0.0.0';
  }
  return _serviceVersion;
}

async function checkAiProxy(): Promise<HealthResponse['dependencies']['aiProxy']> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const resp = await fetch(
      `http://${AI_PROXY_HOST}:${AI_PROXY_PORT}/api/ai-proxy/health`,
      { signal: controller.signal },
    );
    const latencyMs = Date.now() - start;
    if (resp.ok) {
      let authConfigured = false;
      try {
        const body = (await resp.json()) as { authConfigured?: boolean };
        authConfigured = !!body.authConfigured;
      } catch {
      }
      return { status: 'up', latencyMs, authConfigured };
    }
    return { status: 'unavailable', authConfigured: false };
  } catch {
    return { status: 'unavailable', authConfigured: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  const aiProxy = await checkAiProxy();

  const body: HealthResponse = {
    status: 'ok',
    service: 'smartbill',
    version: getServiceVersion(),
    buildId: process.env.NEXT_PUBLIC_BUILD_ID || 'dev',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round((Date.now() - START_TIME) / 1000),
    dependencies: { aiProxy },
  };

  return NextResponse.json(body, { status: 200 });
}
