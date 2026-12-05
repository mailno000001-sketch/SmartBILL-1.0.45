import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

function generateNonce(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function constantTimeEqual(a: string, b: string): boolean {
  let mismatch = a.length === b.length ? 0 : 1;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export default function proxy(request: NextRequest): NextResponse {
  if (request.nextUrl.pathname === '/__sb_identity') {
    const token = process.env.SB_IDENTITY_TOKEN;
    const provided = request.headers.get('x-sb-identity');
    if (!token || !provided || !constantTimeEqual(provided, token)) {
      return new NextResponse('Not Found', { status: 404 });
    }
    const res = new NextResponse(`smartbill-sidecar-identity ${token}`, {
      status: 200,
      headers: {
        'X-SB-Identity': token,
        'Cache-Control': 'no-store',
      },
    });
    return res;
  }

  const isDev = process.env.NODE_ENV === 'development';
  const nonce = generateNonce();

  const scriptSrc = isDev
    ? `script-src 'self' 'nonce-${nonce}' 'unsafe-eval' https://accounts.google.com`
    : `script-src 'self' 'nonce-${nonce}' https://accounts.google.com`;

  const allowSandboxFraming =
    process.env.NODE_ENV !== 'production' || process.env.SB_ALLOW_SANDBOX_FRAMING === '1';

  const csp = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https:",
    'connect-src \'self\' https://generativelanguage.googleapis.com https://api.mistral.ai https://api.openrouter.ai https://api.groq.com https://accounts.google.com https://www.googleapis.com',
    "frame-src 'self' https://accounts.google.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    isDev
      ? "frame-ancestors 'self' http://* https://*"
      : `frame-ancestors 'self'${allowSandboxFraming ? ' https://*.space-z.ai' : ''}`,
    "base-uri 'self'",
    "form-action 'self'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.headers.set('Content-Security-Policy', csp);

  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), interest-cohort=()',
  );
  if (!isDev) {
    response.headers.set('X-Frame-Options', 'SAMEORIGIN');
    response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|js|css|html|woff|woff2)$).*)',
  ],
};
