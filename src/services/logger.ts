type LogLevel = 'debug' | 'info' | 'warn' | 'error';
interface LogEntry {
  id: string; timestamp: number; level: LogLevel; message: string;
  module?: string; correlationId?: string; extra?: Record<string, unknown>;
}
const MAX_PERSISTED = 1000;
const PERSIST_LEVELS: LogLevel[] = ['warn', 'error'];
const LOG_STORE_KEY = 'smartbill_log_buffer';
const _sessionBuffer: LogEntry[] = [];
const _generateId = (): string => typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const _consoleEmitters: Record<LogLevel, (..._args: unknown[]) => void> = {
  debug: console.debug.bind(console), info: console.info.bind(console),
  warn: console.warn.bind(console), error: console.error.bind(console),
};

const SENSITIVE_KEY_RE = /\b(api[_-]?key|secret|password|passwd|token|gst(in)?|pan|aadhaar|pin|auth[_-]?token|authorization|access[_-]?key|private[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|credentials?)\b/i;
function redactSensitive(extra: unknown, seen?: WeakSet<object>): unknown {
  if (extra === null || extra === undefined) return extra;
  if (Array.isArray(extra)) {
    return extra.map(e => redactSensitive(e, seen));
  }
  if (typeof extra === 'object') {
    if (!seen) seen = new WeakSet();
    if (seen.has(extra as object)) return '[Circular]';
    seen.add(extra as object);
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(extra as Record<string, unknown>)) {
      const v = (extra as Record<string, unknown>)[k];
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '<redacted>';
      } else {
        out[k] = redactSensitive(v, seen);
      }
    }
    return out;
  }
  return extra;
}

let _pendingEntries: LogEntry[] = [];
let _flushTimer: ReturnType<typeof setTimeout> | null = null;
let _flushInFlight: Promise<void> | null = null;
let _flushGeneration = 0;
const FLUSH_INTERVAL_MS = 2000;
const FLUSH_THRESHOLD = 10;

const _flushToIdb = async (): Promise<void> => {
  if (_pendingEntries.length === 0) return;
  if (_flushInFlight) {
    try { await _flushInFlight; } catch {  }
    if (_pendingEntries.length === 0) return;
  }
  const batch = _pendingEntries;
  _pendingEntries = [];
  const batchGeneration = _flushGeneration;
  if (_flushTimer) { clearTimeout(_flushTimer); _flushTimer = null; }
  _flushInFlight = (async () => {
    try {
      const { idb, getDB } = await import('./idb');
      if (typeof getDB === 'function') {
        try {
          const db = await getDB();
          await new Promise<void>((resolve, reject) => {
            if (!db.objectStoreNames.contains('store')) { resolve(); return; }
            const tx = db.transaction('store', 'readwrite');
            const store = tx.objectStore('store');
            const getReq = store.get(LOG_STORE_KEY);
            getReq.onsuccess = () => {
              const existing = (getReq.result as LogEntry[] | undefined) || [];
              existing.push(...batch);
              if (existing.length > MAX_PERSISTED) existing.splice(0, existing.length - MAX_PERSISTED);
              store.put(existing, LOG_STORE_KEY);
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
          });
          return;
        } catch {  }
      }
      const existing = (await idb.get<LogEntry[]>(LOG_STORE_KEY)) || [];
      existing.push(...batch);
      if (existing.length > MAX_PERSISTED) existing.splice(0, existing.length - MAX_PERSISTED);
      await idb.set(LOG_STORE_KEY, existing);
    } catch (e) {
      if (batchGeneration === _flushGeneration) {
        _pendingEntries = [...batch, ..._pendingEntries];
        if (_pendingEntries.length > MAX_PERSISTED) {
          _pendingEntries.length = MAX_PERSISTED;
        }
      }
      console.error(`[logger] Flush to IDB failed, retaining ${batch.length} entr${batch.length === 1 ? 'y' : 'ies'} for retry:`, e);
    }
  })();
  try { await _flushInFlight; } finally { _flushInFlight = null; }
};

export function flushLogger(): Promise<void> {
  if (_flushTimer) { clearTimeout(_flushTimer); _flushTimer = null; }
  return _flushToIdb();
}

const _persistToIdb = (entry: LogEntry): void => {
  if (!PERSIST_LEVELS.includes(entry.level)) return;
  _pendingEntries.push(entry);
  if (_pendingEntries.length >= FLUSH_THRESHOLD) {
    _flushToIdb();
  } else if (!_flushTimer) {
    _flushTimer = setTimeout(_flushToIdb, FLUSH_INTERVAL_MS);
  }
};
const _log = (level: LogLevel, message: string, opts?: { module?: string; extra?: Record<string, unknown> }): void => {
  const sanitizedExtra = opts?.extra !== undefined ? redactSensitive(opts.extra) as Record<string, unknown> : undefined;
  const entry: LogEntry = { id: _generateId(), timestamp: Date.now(), level, message, module: opts?.module, extra: sanitizedExtra };
  const consoleMessage = `[${entry.level.toUpperCase()}]${entry.module ? ` [${entry.module}]` : ''} ${entry.message}`;
  if (process.env.NODE_ENV === 'production') {
    _consoleEmitters[level](consoleMessage);
  } else {
    _consoleEmitters[level](consoleMessage, sanitizedExtra || '');
  }
  _sessionBuffer.push(entry);
  if (_sessionBuffer.length > MAX_PERSISTED) _sessionBuffer.splice(0, _sessionBuffer.length - MAX_PERSISTED);
  _persistToIdb(entry);
};
export const logger = {
  debug: (m: string, o?: { module?: string; extra?: Record<string, unknown> }) => {
    if (process.env.NODE_ENV === 'production') return;
    _log('debug', m, o);
  },
  info: (m: string, o?: { module?: string; extra?: Record<string, unknown> }) => {
    if (process.env.NODE_ENV === 'production') return;
    _log('info', m, o);
  },
  warn: (m: string, o?: { module?: string; extra?: Record<string, unknown> }) => _log('warn', m, o),
  error: (m: string, o?: { module?: string; extra?: Record<string, unknown> }) => _log('error', m, o),
  getSessionLog: (): LogEntry[] => [..._sessionBuffer],
  getPersistedLog: async (): Promise<LogEntry[]> => {
    try { const { idb } = await import('./idb'); return (await idb.get<LogEntry[]>(LOG_STORE_KEY)) || []; } catch { return []; }
  },
  clear: async (): Promise<void> => {
    _flushGeneration++;
    _sessionBuffer.length = 0;
    _pendingEntries = [];
    if (_flushTimer) { clearTimeout(_flushTimer); _flushTimer = null; }
    if (_flushInFlight) {
      await _flushInFlight.catch(() => {});
      _flushInFlight = null;
    }
    try { const { idb } = await import('./idb'); await idb.set(LOG_STORE_KEY, []); } catch {  }
  },
  _redactSensitive: redactSensitive,
};
