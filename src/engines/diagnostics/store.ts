import { idb } from '@/services/idb';
import {
  DIAG_STATE_KEY,
  DIAG_MAX_EVENTS,
  DIAG_DEFAULT_SCAN_INTERVAL_MIN,
  DIAG_DEDUPE_WINDOW_MS,
  makeEventId,
} from './constants';
import type {
  DiagEvent,
  DiagEventLevel,
  DiagEventSource,
  DiagnosticsState,
  DiagnosticsSettings,
  HealthReport,
  CrashMarker,
} from './types';

let _state: DiagnosticsState = {
  report: null,
  events: [],
  settings: { autoScan: true, autoRepair: true, scanIntervalMinutes: DIAG_DEFAULT_SCAN_INTERVAL_MIN },
  lastCrashMarker: null,
  dataVersion: 0,
  initializedAt: null,
};
let _loaded = false;
let _loadPromise: Promise<DiagnosticsState> | null = null;
let _saveTimer: ReturnType<typeof setTimeout> | null = null;
const _listeners = new Set<() => void>();

export function loadState(): Promise<DiagnosticsState> {
  if (_loaded) return Promise.resolve(_state);
  if (_loadPromise) return _loadPromise;
  _loadPromise = (async () => {
    try {
      const persisted = await idb.get<Partial<DiagnosticsState>>(DIAG_STATE_KEY);
      if (persisted && typeof persisted === 'object') {
        _state = {
          report: (persisted.report as HealthReport | null) ?? null,
          events: Array.isArray(persisted.events) ? persisted.events : [],
          settings: {
            autoScan: typeof persisted.settings?.autoScan === 'boolean' ? persisted.settings.autoScan : true,
            autoRepair: typeof persisted.settings?.autoRepair === 'boolean' ? persisted.settings.autoRepair : true,
            scanIntervalMinutes:
              typeof persisted.settings?.scanIntervalMinutes === 'number' && persisted.settings.scanIntervalMinutes > 0
                ? persisted.settings.scanIntervalMinutes
                : DIAG_DEFAULT_SCAN_INTERVAL_MIN,
          },
          lastCrashMarker: (persisted.lastCrashMarker as CrashMarker | null) ?? null,
          dataVersion: typeof persisted.dataVersion === 'number' ? persisted.dataVersion : 0,
          initializedAt: typeof persisted.initializedAt === 'number' ? persisted.initializedAt : null,
        };
      }
    } catch (e) {
      console.warn('[diagnostics] state load failed — starting from defaults:', e);
    }
    _loaded = true;
    return _state;
  })();
  return _loadPromise;
}

function schedulePersist(): void {
  if (_saveTimer) return;
  _saveTimer = setTimeout(() => {
    _saveTimer = null;
    idb.set(DIAG_STATE_KEY, _state).catch((e: unknown) => {
      console.warn('[diagnostics] state persist failed:', e);
    });
  }, 150);
}

function notify(): void {
  for (const fn of _listeners) {
    try { fn(); } catch {  }
  }
}

export function subscribe(listener: () => void): () => void {
  _listeners.add(listener);
  return () => { _listeners.delete(listener); };
}

export function getState(): DiagnosticsState {
  return _state;
}

export function getSettings(): DiagnosticsSettings {
  return { ..._state.settings };
}

export function updateSettings(partial: Partial<DiagnosticsSettings>): void {
  const merged = { ..._state.settings, ...partial };
  if (typeof merged.scanIntervalMinutes !== 'number' || !(merged.scanIntervalMinutes > 0)) {
    merged.scanIntervalMinutes = DIAG_DEFAULT_SCAN_INTERVAL_MIN;
  }
  _state = { ..._state, settings: merged };
  schedulePersist();
  notify();
}

export function setReport(report: HealthReport): void {
  _state = { ..._state, report };
  schedulePersist();
  notify();
}

export function appendEvent(
  level: DiagEventLevel,
  source: DiagEventSource,
  code: string,
  message: string,
  context?: Record<string, unknown>,
): DiagEvent {
  const now = Date.now();
  const last = _state.events[_state.events.length - 1];
  if (
    last &&
    last.source === source &&
    last.code === code &&
    last.message === message &&
    now - last.timestamp < DIAG_DEDUPE_WINDOW_MS
  ) {
    const folded: DiagEvent = { ...last, count: (last.count || 1) + 1, timestamp: now };
    _state = { ..._state, events: [..._state.events.slice(0, -1), folded] };
    schedulePersist();
    notify();
    return folded;
  }
  const event: DiagEvent = { id: makeEventId(), timestamp: now, level, source, code, message, count: 1, context };
  const events = [..._state.events, event];
  if (events.length > DIAG_MAX_EVENTS) events.splice(0, events.length - DIAG_MAX_EVENTS);
  _state = { ..._state, events };
  schedulePersist();
  notify();
  return event;
}

export function clearEvents(): void {
  _state = { ..._state, events: [] };
  schedulePersist();
  notify();
}

export function setCrashMarker(marker: CrashMarker | null): void {
  _state = { ..._state, lastCrashMarker: marker };
  schedulePersist();
  notify();
}

export function setInitializedAt(ts: number): void {
  _state = { ..._state, initializedAt: ts };
  schedulePersist();
  notify();
}

export function bumpDataVersion(): number {
  _state = { ..._state, dataVersion: _state.dataVersion + 1 };
  schedulePersist();
  notify();
  return _state.dataVersion;
}

/** Test-only reset (vitest module isolation). */
export function __resetForTests(): void {
  _state = {
    report: null,
    events: [],
    settings: { autoScan: true, autoRepair: true, scanIntervalMinutes: DIAG_DEFAULT_SCAN_INTERVAL_MIN },
    lastCrashMarker: null,
    dataVersion: 0,
    initializedAt: null,
  };
  _loaded = false;
  _loadPromise = null;
  if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
  _listeners.clear();
}
