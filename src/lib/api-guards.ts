import { NextRequest, NextResponse } from 'next/server';
import * as dns from 'node:dns/promises';

export function isDesktopMode(): boolean {
  return typeof process.env.SB_IDENTITY_TOKEN === 'string' && process.env.SB_IDENTITY_TOKEN.length > 0;
}

export function hasJsonContentType(req: NextRequest): boolean {
  const raw = req.headers.get('content-type') || '';
  const mime = raw.split(';')[0]?.trim().toLowerCase() || '';
  return mime === 'application/json';
}

export function expectedRequestHost(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-host');
  if (fwd && fwd.trim()) return fwd.split(',')[0]!.trim();
  return (req.headers.get('host') || '').trim();
}

export function isSameOrigin(req: NextRequest): boolean {
  const origin = (req.headers.get('origin') || '').trim();
  if (!origin) return false; 
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }
  const expectedHost = expectedRequestHost(req).toLowerCase();
  if (!expectedHost) return false;
  const originHost = originUrl.host.toLowerCase(); 
  const originScheme = originUrl.protocol.replace(':', '');
  const stripDefaultPort = (hostPort: string, scheme: string): string => {
    if (scheme === 'https' && hostPort.endsWith(':443')) return hostPort.slice(0, -4);
    if (scheme === 'http' && hostPort.endsWith(':80')) return hostPort.slice(0, -3);
    return hostPort;
  };
  const normalizedOrigin = stripDefaultPort(originHost, originScheme);
  const normalizedExpected = stripDefaultPort(expectedHost, originScheme);
  return normalizedOrigin === normalizedExpected;
}

export type JsonPostGuardResult =
  | { ok: true }
  | { ok: false; response: NextResponse };

export function guardJsonPostRequest(req: NextRequest): JsonPostGuardResult {
  if (!hasJsonContentType(req)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Content-Type must be application/json.' },
        { status: 415 },
      ),
    };
  }
  if (!isSameOrigin(req)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Cross-site requests are not allowed.' },
        { status: 403 },
      ),
    };
  }
  return { ok: true };
}

const METADATA_HOSTNAMES = new Set([
  'metadata.google.internal',
  'metadata.goog',
]);

function isAlwaysBlockedIpv4(ip: string): boolean {
  if (ip.startsWith('169.254.')) return true;
  if (ip === '100.100.100.100') return true;
  return false;
}

function ipv4InPrivateRange(ip: string): boolean {
  const octets = ip.split('.').map(o => Number.parseInt(o, 10));
  if (octets.length !== 4 || octets.some(o => Number.isNaN(o))) return false;
  const [a, b] = octets as [number, number, number, number];
  if (a === 10) return true;                       
  if (a === 192 && b === 168) return true;         
  if (a === 172 && b >= 16 && b <= 31) return true; 
  if (a === 127) return true;                      
  if (a === 0) return true;                        
  return false;
}

function isSpecialIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1') return true;                 
  if (lower === '::') return true;                  
  const firstGroup = Number.parseInt(lower.split(':')[0] || '0', 16);
  if (!Number.isNaN(firstGroup)) {
    if (firstGroup >= 0xfe80 && firstGroup <= 0xfebf) return true; 
    if (firstGroup >= 0xfc00 && firstGroup <= 0xfdff) return true; 
  }
  return false;
}

function parseIpLiteral(host: string): string | null {
  const bare = host.replace(/^\[|\]$/g, ''); 
  if (bare.includes(':')) return bare;        
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(bare)) return bare; 
  return null;
}

export type TargetPolicyResult =
  | { ok: true }
  | { ok: false; reason: string };

export function checkResolvedAddress(ip: string, desktop: boolean): TargetPolicyResult {
  // IPv4-mapped / IPv4-compatible IPv6 forms (::ffff:10.0.0.1, ::ffff:a00:1, ::10.0.0.1)
  // embed an IPv4 address and connect to it — reduce them to the embedded IPv4 and run
  // the IPv4 policy so they cannot slip past the IPv6 branch (web mode would otherwise
  // allow a private target written in mapped form). Both text forms are handled: the
  // dotted form (dns.lookup on dual-stack hosts) and the hex-groups form (WHATWG URL
  // serialization of an [::ffff:127.0.0.1] literal host).
  let v4: string | null = null;
  if (ip.includes(':')) {
    const lower = ip.toLowerCase();
    const mapped = /^::(?:ffff:)?(\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f]{1,4}:[0-9a-f]{1,4})$/.exec(lower);
    if (mapped) {
      const tail = mapped[1]!;
      if (tail.includes('.')) {
        v4 = tail;
      } else {
        const [hiRaw, loRaw] = tail.split(':') as [string, string];
        const hi = Number.parseInt(hiRaw, 16);
        const lo = Number.parseInt(loRaw, 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          v4 = [(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255].join('.');
        }
      }
    }
  } else {
    v4 = ip;
  }
  if (v4 !== null) {
    if (isAlwaysBlockedIpv4(v4)) {
      return { ok: false, reason: `IPv4 address ${v4} (mapped IPv6 ${ip}) is link-local or a cloud-metadata endpoint` };
    }
    const blockedInWebMode = ipv4InPrivateRange(v4);
    if (blockedInWebMode && !desktop) {
      return { ok: false, reason: `IPv4 address ${v4} (mapped IPv6 ${ip}) is loopback/private and this is not the desktop app` };
    }
    return { ok: true };
  }
  if (isSpecialIpv6(ip)) return { ok: false, reason: `IPv6 address ${ip} is loopback/link-local/ULA/unspecified` };
  return { ok: true };
}

function isMetadataHostname(host: string): boolean {
  return METADATA_HOSTNAMES.has(host.toLowerCase()) || host.toLowerCase() === '169.254.169.254';
}

export type ResolveDns = (_host: string) => Promise<string[]>;

const defaultResolveDns: ResolveDns = async (host) => {
  const results = await dns.lookup(host, { all: true, verbatim: true });
  return results.map(r => r.address);
};

export async function checkOutboundTarget(
  url: string,
  opts?: { desktop?: boolean; resolver?: ResolveDns },
): Promise<TargetPolicyResult> {
  const desktop = opts?.desktop ?? isDesktopMode();
  const resolver = opts?.resolver ?? defaultResolveDns;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: 'Invalid URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only http(s) URLs are allowed.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'URLs with embedded credentials are not allowed.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (isMetadataHostname(host)) {
    return { ok: false, reason: `${host} is a cloud-metadata endpoint` };
  }
  const literal = parseIpLiteral(host);
  const addresses = literal ? [literal] : await resolver(host).catch(() => [] as string[]);
  if (!literal && addresses.length === 0) {
    return { ok: true };
  }
  for (const addr of addresses) {
    const verdict = checkResolvedAddress(addr, desktop);
    if (!verdict.ok) return verdict;
  }
  return { ok: true };
}

