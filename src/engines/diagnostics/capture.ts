import { logger } from '@/services/logger';
import {
  DIAG_CRASH_LS_KEY,
  DIAG_SESSION_LS_KEY,
} from './constants';
import type { CrashKind, CrashMarker } from './types';
import { appendEvent, setCrashMarker, getState } from './store';

let _installed = false;

interface CapturedError {
  kind: CrashKind;
  message: string;
  stack?: string;
}

function normalizeError(reason: unknown): CapturedError {
  if (reason instanceof Error) {
    return { kind: 'uncaught', message: reason.message, stack: reason.stack };
  }
  if (typeof reason === 'string') return { kind: 'uncaught', message: reason };
  try {
    return { kind: 'uncaught', message: JSON.stringify(reason) };
  } catch {
    return { kind: 'uncaught', message: String(reason) };
  }
}

function mirrorCrashToLocalStorage(marker: CrashMarker): void {
  try {
    localStorage.setItem(DIAG_CRASH_LS_KEY, JSON.stringify(marker));
  } catch {  }
}

function readMirroredCrash(): CrashMarker | null {
  try {
    const raw = localStorage.getItem(DIAG_CRASH_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CrashMarker;
    if (parsed && typeof parsed.message === 'string' && typeof parsed.crashedAt === 'number') {
      return parsed;
    }
  } catch {  }
  try { localStorage.removeItem(DIAG_CRASH_LS_KEY); } catch {  }
  return null;
}

function clearMirroredCrash(): void {
  try { localStorage.removeItem(DIAG_CRASH_LS_KEY); } catch {  }
}

export function captureError(
  kind: CrashKind,
  message: string,
  stack?: string,
  context?: Record<string, unknown>,
): void {
  const marker: CrashMarker = {
    kind,
    message: String(message).slice(0, 500),
    stack: stack ? String(stack).slice(0, 2000) : undefined,
    crashedAt: Date.now(),
    url: typeof window !== 'undefined' ? window.location.href : undefined,
  };
  appendEvent('error', 'capture', `CRASH_${kind.toUpperCase()}`, marker.message, {
    stack: marker.stack,
    ...context,
  });
  try {
    logger.error(`[diagnostics] ${kind}: ${marker.message}`, {
      module: 'Diagnostics',
      extra: { kind, stack: marker.stack, ...context },
    });
  } catch {  }
  setCrashMarker(marker);
  mirrorCrashToLocalStorage(marker);
}

interface SessionMarker { startedAt: number; cleanExit: boolean }

function writeSessionMarker(): void {
  try {
    localStorage.setItem(DIAG_SESSION_LS_KEY, JSON.stringify({ startedAt: Date.now(), cleanExit: false } satisfies SessionMarker));
  } catch {  }
}

function markCleanExit(): void {
  try {
    const raw = localStorage.getItem(DIAG_SESSION_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SessionMarker;
      localStorage.setItem(DIAG_SESSION_LS_KEY, JSON.stringify({ ...parsed, cleanExit: true }));
    }
  } catch {  }
}

export function reconcileCrashMarkers(): { crash: CrashMarker | null; abnormalExit: boolean } {
  const crash = readMirroredCrash();
  let abnormalExit = false;
  if (crash) {
    if (!getState().lastCrashMarker) setCrashMarker(crash);
    appendEvent('error', 'engine', 'CRASH_RECOVERED', `Previous session crashed: ${crash.message}`, {
      kind: crash.kind,
      crashedAt: crash.crashedAt,
      stack: crash.stack,
    });
    clearMirroredCrash();
  }
  try {
    const raw = localStorage.getItem(DIAG_SESSION_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SessionMarker;
      if (parsed && parsed.cleanExit !== true) {
        abnormalExit = true;
        appendEvent('warn', 'engine', 'ABNORMAL_SESSION_EXIT', 'Previous session ended without a clean exit (possible force-close, OOM, or power loss).');
      }
    }
  } catch {  }
  writeSessionMarker();
  return { crash, abnormalExit };
}

export function installGlobalCapture(): void {
  if (_installed || typeof window === 'undefined') return;
  _installed = true;

  window.addEventListener('error', (event: ErrorEvent) => {
    const target = event.target as (EventTarget & { tagName?: unknown; src?: unknown; href?: unknown }) | null;
    if (target && typeof target.tagName === 'string') {
      const src = typeof target.src === 'string' ? target.src
        : typeof target.href === 'string' ? target.href
        : 'unknown resource';
      appendEvent('warn', 'capture', 'RESOURCE_LOAD_FAILED', `Failed to load: ${src.slice(0, 200)}`);
      return;
    }
    captureError('uncaught', event.message || 'Unknown uncaught error', event.error instanceof Error ? event.error.stack : undefined, {
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const normalized = normalizeError(event.reason);
    captureError('rejection', normalized.message, normalized.stack);
  });

  window.addEventListener('pagehide', markCleanExit);
  window.addEventListener('beforeunload', markCleanExit);
}

/** Test-only hook reset (vitest module isolation). */
export function __resetCaptureForTests(): void {
  _installed = false;
  try { localStorage.removeItem(DIAG_CRASH_LS_KEY); } catch {  }
  try { localStorage.removeItem(DIAG_SESSION_LS_KEY); } catch {  }
}
