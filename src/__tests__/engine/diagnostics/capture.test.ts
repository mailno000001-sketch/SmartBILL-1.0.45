import { describe, it, expect, beforeEach } from 'vitest';
import {
  captureError,
  installGlobalCapture,
  reconcileCrashMarkers,
  __resetStoreForTests,
  __resetCaptureForTests,
  getState,
  DIAG_CRASH_LS_KEY,
  DIAG_SESSION_LS_KEY,
} from '@/engines/diagnostics';

beforeEach(() => {
  __resetStoreForTests();
  __resetCaptureForTests();
  localStorage.clear();
});

describe('captureError', () => {
  it('records an event + sets the pending crash marker', () => {
    captureError('uncaught', 'Something exploded', 'stack-line-1');
    const state = getState();
    expect(state.events).toHaveLength(1);
    expect(state.events[0]).toMatchObject({
      level: 'error',
      source: 'capture',
      code: 'CRASH_UNCAUGHT',
      message: 'Something exploded',
    });
    expect(state.lastCrashMarker).toMatchObject({ kind: 'uncaught', message: 'Something exploded' });
    expect(state.lastCrashMarker?.stack).toBe('stack-line-1');
  });

  it('writes the synchronous localStorage crash mirror', () => {
    captureError('rejection', 'Promise rejected');
    const raw = localStorage.getItem(DIAG_CRASH_LS_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!)).toMatchObject({ kind: 'rejection', message: 'Promise rejected' });
  });

  it('folds identical captures inside the dedupe window into one event', () => {
    captureError('uncaught', 'Loop error');
    captureError('uncaught', 'Loop error');
    captureError('uncaught', 'Loop error');
    const events = getState().events;
    expect(events).toHaveLength(1);
    expect(events[0].count).toBe(3);
  });

  it('keeps distinct messages as separate events', () => {
    captureError('uncaught', 'Error A');
    captureError('uncaught', 'Error B');
    expect(getState().events).toHaveLength(2);
  });

  it('truncates pathological inputs (no unbounded storage)', () => {
    captureError('manual', 'X'.repeat(5_000), 'S'.repeat(20_000));
    const marker = getState().lastCrashMarker!;
    expect(marker.message.length).toBeLessThanOrEqual(500);
    expect(marker.stack?.length).toBeLessThanOrEqual(2000);
  });
});

describe('installGlobalCapture', () => {
  it('captures uncaught window error events', () => {
    installGlobalCapture();
    const error = new Error('Render loop broke');
    window.dispatchEvent(new ErrorEvent('error', { message: 'Render loop broke', error }));
    const state = getState();
    expect(state.events.some((e) => e.code === 'CRASH_UNCAUGHT' && e.message === 'Render loop broke')).toBe(true);
    expect(state.lastCrashMarker?.message).toBe('Render loop broke');
  });

  it('captures unhandled promise rejections', () => {
    installGlobalCapture();
    const ev = new Event('unhandledrejection');
    (ev as Event & { reason: unknown }).reason = new Error('Async failed');
    window.dispatchEvent(ev);
    const state = getState();
    expect(state.events.some((e) => e.code === 'CRASH_REJECTION' && e.message === 'Async failed')).toBe(true);
  });

  it('normalizes non-Error rejection reasons without throwing', () => {
    installGlobalCapture();
    const ev = new Event('unhandledrejection');
    (ev as Event & { reason: unknown }).reason = 'plain string reason';
    window.dispatchEvent(ev);
    expect(getState().events.some((e) => e.code === 'CRASH_REJECTION' && e.message === 'plain string reason')).toBe(true);
    const ev2 = new Event('unhandledrejection');
    window.dispatchEvent(ev2);
    expect(getState().events.filter((e) => e.code === 'CRASH_REJECTION').length).toBeGreaterThanOrEqual(2);
  });

  it('does not treat resource-load failures as JS crashes', () => {
    installGlobalCapture();
    const img = document.createElement('img');
    img.src = 'https://example.com/missing.png';
    img.dispatchEvent(new ErrorEvent('error', { message: 'img load failed' }));
    expect(getState().lastCrashMarker).toBeNull();
  });

  it('is idempotent — a second install does not double-capture', () => {
    installGlobalCapture();
    installGlobalCapture();
    window.dispatchEvent(new ErrorEvent('error', { message: 'Once only', error: new Error('Once only') }));
    const state = getState();
    const crashEvents = state.events.filter((e) => e.message === 'Once only');
    expect(crashEvents).toHaveLength(1);
  });
});

describe('reconcileCrashMarkers', () => {
  it('folds a mirrored crash into the state and clears the mirror', () => {
    localStorage.setItem(DIAG_CRASH_LS_KEY, JSON.stringify({
      kind: 'uncaught',
      message: 'Hard crash from last session',
      crashedAt: 1000,
    }));
    const result = reconcileCrashMarkers();
    expect(result.crash?.message).toBe('Hard crash from last session');
    expect(getState().lastCrashMarker?.message).toBe('Hard crash from last session');
    expect(getState().events.some((e) => e.code === 'CRASH_RECOVERED')).toBe(true);
    expect(localStorage.getItem(DIAG_CRASH_LS_KEY)).toBeNull();
  });

  it('reports an abnormal session exit (no clean-exit marker)', () => {
    localStorage.setItem(DIAG_SESSION_LS_KEY, JSON.stringify({ startedAt: 1, cleanExit: false }));
    const result = reconcileCrashMarkers();
    expect(result.abnormalExit).toBe(true);
    expect(getState().events.some((e) => e.code === 'ABNORMAL_SESSION_EXIT')).toBe(true);
  });

  it('writes a fresh session heartbeat with cleanExit=false', () => {
    reconcileCrashMarkers();
    const raw = localStorage.getItem(DIAG_SESSION_LS_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).cleanExit).toBe(false);
  });

  it('does not flag a clean exit', () => {
    localStorage.setItem(DIAG_SESSION_LS_KEY, JSON.stringify({ startedAt: 1, cleanExit: true }));
    const result = reconcileCrashMarkers();
    expect(result.abnormalExit).toBe(false);
    expect(getState().events.filter((e) => e.code === 'ABNORMAL_SESSION_EXIT')).toHaveLength(0);
  });

  it('drops a corrupt localStorage crash mirror instead of throwing', () => {
    localStorage.setItem(DIAG_CRASH_LS_KEY, '{not json');
    expect(() => reconcileCrashMarkers()).not.toThrow();
    expect(getState().events.some((e) => e.code === 'CRASH_RECOVERED')).toBe(false);
  });

  it('ignores a mirrored marker when a newer one is already pending', () => {
    captureError('uncaught', 'Newer crash');
    localStorage.setItem(DIAG_CRASH_LS_KEY, JSON.stringify({
      kind: 'uncaught',
      message: 'Older crash',
      crashedAt: 1000,
    }));
    reconcileCrashMarkers();
    expect(getState().lastCrashMarker?.message).toBe('Newer crash');
    expect(localStorage.getItem(DIAG_CRASH_LS_KEY)).toBeNull();
  });
});
