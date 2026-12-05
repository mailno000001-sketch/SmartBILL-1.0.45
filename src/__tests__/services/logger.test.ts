import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { logger, flushLogger } from '@/services/logger';
import { idb, getDB } from '@/services/idb';

const LOG_STORE_KEY = 'smartbill_log_buffer';

describe('logger', () => {
  beforeEach(() => {
    return logger.clear();
  });

  it('debug logs to session buffer', () => {
    logger.debug('test debug');
    const log = logger.getSessionLog();
    expect(log.some(e => e.message === 'test debug' && e.level === 'debug')).toBe(true);
  });

  it('info logs to session buffer', () => {
    logger.info('test info');
    const log = logger.getSessionLog();
    expect(log.some(e => e.message === 'test info' && e.level === 'info')).toBe(true);
  });

  it('warn logs to session buffer', () => {
    logger.warn('test warn');
    const log = logger.getSessionLog();
    expect(log.some(e => e.message === 'test warn' && e.level === 'warn')).toBe(true);
  });

  it('error logs to session buffer', () => {
    logger.error('test error');
    const log = logger.getSessionLog();
    expect(log.some(e => e.message === 'test error' && e.level === 'error')).toBe(true);
  });

  it('attaches module + extra to the log entry', () => {
    logger.warn('msg', { module: 'test-mod', extra: { foo: 'bar' } });
    const log = logger.getSessionLog();
    const entry = log.find(e => e.message === 'msg');
    expect(entry?.module).toBe('test-mod');
    expect(entry?.extra?.foo).toBe('bar');
  });

  it('session buffer is capped at MAX_PERSISTED (1000)', () => {
    for (let i = 0; i < 1050; i++) logger.info(`msg-${i}`);
    const log = logger.getSessionLog();
    expect(log.length).toBeLessThanOrEqual(1000);
  });

  it('getSessionLog returns a copy (not the internal array)', () => {
    logger.info('test');
    const log1 = logger.getSessionLog();
    const log2 = logger.getSessionLog();
    expect(log1).not.toBe(log2);
    expect(log1).toEqual(log2);
  });
});

describe('logger — sensitive key redaction', () => {
  beforeEach(() => logger.clear());

  it('redacts "password" key', () => {
    logger.warn('test', { extra: { password: 'secret123' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.password).toBe('<redacted>');
  });

  it('redacts "api_key" key', () => {
    logger.warn('test', { extra: { api_key: 'abc123' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.api_key).toBe('<redacted>');
  });

  it('redacts "apiKey" (camelCase)', () => {
    logger.warn('test', { extra: { apiKey: 'abc123' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.apiKey).toBe('<redacted>');
  });

  it('redacts "token" key', () => {
    logger.warn('test', { extra: { token: 'xyz' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.token).toBe('<redacted>');
  });

  it('redacts "gstin" key', () => {
    logger.warn('test', { extra: { gstin: '27ABCDE1234F1Z5' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.gstin).toBe('<redacted>');
  });

  it('redacts "gst" key', () => {
    logger.warn('test', { extra: { gst: '27ABCDE1234F1Z5' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.gst).toBe('<redacted>');
  });

  it('redacts "pan" key', () => {
    logger.warn('test', { extra: { pan: 'ABCDE1234F' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.pan).toBe('<redacted>');
  });

  it('redacts "aadhaar" key', () => {
    logger.warn('test', { extra: { aadhaar: '123456789012' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.aadhaar).toBe('<redacted>');
  });

  it('redacts "authorization" key', () => {
    logger.warn('test', { extra: { authorization: 'Bearer xyz' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.authorization).toBe('<redacted>');
  });

  it('redacts "refresh_token" key', () => {
    logger.warn('test', { extra: { refresh_token: 'xyz' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.refresh_token).toBe('<redacted>');
  });

  it('redacts "client_secret" key', () => {
    logger.warn('test', { extra: { client_secret: 'xyz' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.client_secret).toBe('<redacted>');
  });

  it('redacts "passwd" key', () => {
    logger.warn('test', { extra: { passwd: 'p' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.passwd).toBe('<redacted>');
  });

  it('redacts "pin" key', () => {
    logger.warn('test', { extra: { pin: '1234' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.pin).toBe('<redacted>');
  });

  it('redacts "auth_token" key', () => {
    logger.warn('test', { extra: { auth_token: 'tok' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.auth_token).toBe('<redacted>');
  });

  it('redacts "access_key" key', () => {
    logger.warn('test', { extra: { access_key: 'ak' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.access_key).toBe('<redacted>');
  });

  it('redacts "access_token" key', () => {
    logger.warn('test', { extra: { access_token: 'at' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.access_token).toBe('<redacted>');
  });

  it('redacts "private_key" key', () => {
    logger.warn('test', { extra: { private_key: 'pk' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.private_key).toBe('<redacted>');
  });

  it('redacts "credentials" key', () => {
    logger.warn('test', { extra: { credentials: 'c' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.credentials).toBe('<redacted>');
  });

  it('redacts "secret" key', () => {
    logger.warn('test', { extra: { secret: 's' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.secret).toBe('<redacted>');
  });

  it('does NOT redact non-sensitive keys', () => {
    logger.warn('test', { extra: { userId: 'u1', action: 'save' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.userId).toBe('u1');
    expect(entry?.extra?.action).toBe('save');
  });

  it('does NOT redact "category" (close to "secret" but not a match)', () => {
    logger.warn('test', { extra: { category: 'sales' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.category).toBe('sales');
  });

  it('does NOT redact "keyboard" (close to "key" but not a match)', () => {
    logger.warn('test', { extra: { keyboard: 'mechanical' } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.keyboard).toBe('mechanical');
  });

  it('redacts nested sensitive keys recursively', () => {
    logger.warn('test', { extra: { user: { password: 'secret', name: 'Alice' } } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    const extra = entry?.extra as Record<string, unknown> | undefined;
    expect((extra?.user as { password?: unknown })?.password).toBe('<redacted>');
    expect((extra?.user as { name?: unknown })?.name).toBe('Alice');
  });

  it('redacts sensitive keys inside arrays', () => {
    logger.warn('test', { extra: { items: [{ token: 't1' }, { name: 'a' }] } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    const items = (entry?.extra as Record<string, unknown> | undefined)?.items as Array<Record<string, unknown>> | undefined;
    expect(items?.[0]?.token).toBe('<redacted>');
    expect(items?.[1]?.name).toBe('a');
  });

  it('redacts sensitive keys in deeply nested objects (3 levels)', () => {
    logger.warn('test', { extra: { a: { b: { c: { password: 'deep' } } } } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    const extra = entry?.extra as Record<string, unknown>;
    const aLevel = extra.a as Record<string, unknown>;
    const bLevel = aLevel.b as Record<string, unknown>;
    const cLevel = bLevel.c as Record<string, unknown>;
    expect(cLevel.password).toBe('<redacted>');
  });

  it('handles circular references in extra', () => {
     
    const obj: any = { name: 'Alice' };
    obj.self = obj;
    logger.warn('test', { extra: obj });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.self).toBe('[Circular]');
    expect(entry?.extra?.name).toBe('Alice');
  });

  it('handles null/undefined extra values', () => {
    logger.warn('test', { extra: { foo: null, bar: undefined } });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra?.foo).toBeNull();
    expect(entry?.extra?.bar).toBeUndefined();
  });

  it('handles null extra (passed as null)', () => {
    logger.warn('test', { extra: null as unknown as Record<string, unknown> });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra).toBeNull();
  });

  it('handles undefined extra (passed as undefined)', () => {
    logger.warn('test', { extra: undefined });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra).toBeUndefined();
  });

  it('handles primitive extra (number) — passed through as-is', () => {
    logger.warn('test', { extra: 42 as unknown as Record<string, unknown> });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra).toBe(42);
  });

  it('handles primitive extra (string) — passed through as-is', () => {
    logger.warn('test', { extra: 'hello' as unknown as Record<string, unknown> });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra).toBe('hello');
  });

  it('handles primitive extra (boolean) — passed through as-is', () => {
    logger.warn('test', { extra: true as unknown as Record<string, unknown> });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    expect(entry?.extra).toBe(true);
  });

  it('handles array extra (top-level) — recurses into elements', () => {
    logger.warn('test', { extra: [{ password: 'p1' }, { name: 'n1' }] as unknown as Record<string, unknown> });
    const entry = logger.getSessionLog().find(e => e.message === 'test');
    const arr = entry?.extra as unknown as Array<Record<string, unknown>>;
    expect(Array.isArray(arr)).toBe(true);
    expect(arr[0].password).toBe('<redacted>');
    expect(arr[1].name).toBe('n1');
  });

  it('_redactSensitive is exposed for testing', () => {
    expect(typeof logger._redactSensitive).toBe('function');
    const r = logger._redactSensitive({ password: 'x' });
    expect(r).toEqual({ password: '<redacted>' });
  });

  it('_redactSensitive returns null when input is null', () => {
    expect(logger._redactSensitive(null)).toBeNull();
  });

  it('_redactSensitive returns undefined when input is undefined', () => {
    expect(logger._redactSensitive(undefined)).toBeUndefined();
  });

  it('_redactSensitive returns primitives as-is (number)', () => {
    expect(logger._redactSensitive(42)).toBe(42);
  });

  it('_redactSensitive returns primitives as-is (string)', () => {
    expect(logger._redactSensitive('hello')).toBe('hello');
  });

  it('_redactSensitive returns primitives as-is (boolean)', () => {
    expect(logger._redactSensitive(true)).toBe(true);
  });

  it('_redactSensitive returns a NEW object (does not mutate input)', () => {
    const input = { password: 'secret', name: 'Alice' };
    const result = logger._redactSensitive(input) as Record<string, unknown>;
    expect(result.password).toBe('<redacted>');
    expect(input.password).toBe('secret');
  });

  it('_redactSensitive detects case-insensitive keys (PASSWORD)', () => {
    const result = logger._redactSensitive({ PASSWORD: 'p' }) as Record<string, unknown>;
    expect(result.PASSWORD).toBe('<redacted>');
  });

  it('_redactSensitive detects case-insensitive keys (ApiKey)', () => {
    const result = logger._redactSensitive({ ApiKey: 'k' }) as Record<string, unknown>;
    expect(result.ApiKey).toBe('<redacted>');
  });

  it('_redactSensitive handles arrays of primitives (no recursion needed)', () => {
    const result = logger._redactSensitive([1, 'two', true]) as unknown[];
    expect(result).toEqual([1, 'two', true]);
  });

  it('_redactSensitive handles circular references in nested objects', () => {
     
    const obj: any = { a: { b: 1 } };
    obj.a.parent = obj;
    const result = logger._redactSensitive(obj) as Record<string, unknown>;
    const aLevel = result.a as Record<string, unknown>;
    expect(aLevel.parent).toBe('[Circular]');
  });
});

describe('logger — _generateId / entry shape', () => {
  beforeEach(() => logger.clear());

  it('each log entry has a unique id', () => {
    logger.warn('msg1');
    logger.warn('msg2');
    const log = logger.getSessionLog();
    expect(log[0].id).not.toBe(log[1].id);
  });

  it('entry has a numeric timestamp', () => {
    logger.warn('test');
    const entry = logger.getSessionLog()[0];
    expect(typeof entry.timestamp).toBe('number');
    expect(entry.timestamp).toBeGreaterThan(0);
  });

  it('entry has the correct level', () => {
    logger.warn('test');
    expect(logger.getSessionLog()[0].level).toBe('warn');
  });

  it('entry message matches input', () => {
    logger.warn('a unique message');
    expect(logger.getSessionLog()[0].message).toBe('a unique message');
  });

  it('module is optional (undefined when not provided)', () => {
    logger.warn('test');
    expect(logger.getSessionLog()[0].module).toBeUndefined();
  });

  it('module is set when provided', () => {
    logger.warn('test', { module: 'my-mod' });
    expect(logger.getSessionLog()[0].module).toBe('my-mod');
  });

  it('correlationId is undefined by default (not set by _log)', () => {
    logger.warn('test');
    expect(logger.getSessionLog()[0].correlationId).toBeUndefined();
  });

  it('extra is undefined when not provided', () => {
    logger.warn('test');
    expect(logger.getSessionLog()[0].extra).toBeUndefined();
  });

  it('id is a string', () => {
    logger.warn('test');
    expect(typeof logger.getSessionLog()[0].id).toBe('string');
    expect(logger.getSessionLog()[0].id.length).toBeGreaterThan(0);
  });
});

describe('logger — getPersistedLog / clear', () => {
  beforeEach(() => logger.clear());

  it('getPersistedLog returns an array', async () => {
    const log = await logger.getPersistedLog();
    expect(Array.isArray(log)).toBe(true);
  });

  it('clear() empties the session buffer', async () => {
    logger.warn('msg1');
    logger.warn('msg2');
    await logger.clear();
    expect(logger.getSessionLog().length).toBe(0);
  });

  it('clear() writes [] to IDB', async () => {
    await logger.clear();
    const persisted = await idb.get<unknown[]>(LOG_STORE_KEY);
    expect(persisted).toEqual([]);
  });

  it('clear() cancels any pending flush timer', async () => {
    logger.warn('pending');
    await logger.clear();
    const persisted = await idb.get<unknown[]>(LOG_STORE_KEY);
    expect(persisted).toEqual([]);
  });

  it('clear() awaits an in-flight flush before clearing', async () => {
    for (let i = 0; i < 10; i++) logger.warn(`msg-${i}`);
    await Promise.resolve();
    await logger.clear();
    const persisted = await idb.get<unknown[]>(LOG_STORE_KEY);
    expect(persisted).toEqual([]);
  });
});

describe('logger — production gating', () => {
  beforeEach(() => logger.clear());

  it('debug is gated behind NODE_ENV !== production', () => {
    const originalEnv = process.env.NODE_ENV;
    vi.stubEnv('NODE_ENV', 'production');
    try {
      logger.debug('prod-debug');
      expect(logger.getSessionLog().length).toBe(0);
    } finally {
      vi.stubEnv('NODE_ENV', originalEnv ?? '');
    }
  });

  it('info is gated behind NODE_ENV !== production', () => {
    const originalEnv = process.env.NODE_ENV;
    vi.stubEnv('NODE_ENV', 'production');
    try {
      logger.info('prod-info');
      expect(logger.getSessionLog().length).toBe(0);
    } finally {
      vi.stubEnv('NODE_ENV', originalEnv ?? '');
    }
  });

  it('warn still logs in production', () => {
    const originalEnv = process.env.NODE_ENV;
    vi.stubEnv('NODE_ENV', 'production');
    try {
      logger.warn('prod-warn');
      expect(logger.getSessionLog().length).toBe(1);
    } finally {
      vi.stubEnv('NODE_ENV', originalEnv ?? '');
    }
  });

  it('error still logs in production', () => {
    const originalEnv = process.env.NODE_ENV;
    vi.stubEnv('NODE_ENV', 'production');
    try {
      logger.error('prod-error');
      expect(logger.getSessionLog().length).toBe(1);
    } finally {
      vi.stubEnv('NODE_ENV', originalEnv ?? '');
    }
  });
});

describe('logger — console emitter (production vs development)', () => {
  beforeEach(() => logger.clear());

  it('production: warn still logs to session buffer', () => {
    const originalEnv = process.env.NODE_ENV;
    vi.stubEnv('NODE_ENV', 'production');
    try {
      logger.warn('prod-msg', { extra: { password: 'p' } });
      const log = logger.getSessionLog();
      expect(log.some(e => e.message === 'prod-msg')).toBe(true);
    } finally {
      vi.stubEnv('NODE_ENV', originalEnv ?? '');
    }
  });

  it('development: warn logs to session buffer with sanitized extra', () => {
    const originalEnv = process.env.NODE_ENV;
    vi.stubEnv('NODE_ENV', 'development');
    try {
      logger.warn('dev-msg', { extra: { password: 'p', name: 'Alice' } });
      const log = logger.getSessionLog();
      const entry = log.find(e => e.message === 'dev-msg');
      expect(entry).toBeDefined();
      expect(entry?.extra?.password).toBe('<redacted>');
      expect(entry?.extra?.name).toBe('Alice');
    } finally {
      vi.stubEnv('NODE_ENV', originalEnv ?? '');
    }
  });

  it('development: warn logs without extra when none provided', () => {
    const originalEnv = process.env.NODE_ENV;
    vi.stubEnv('NODE_ENV', 'development');
    try {
      logger.warn('no-extra');
      const log = logger.getSessionLog();
      const entry = log.find(e => e.message === 'no-extra');
      expect(entry).toBeDefined();
      expect(entry?.extra).toBeUndefined();
    } finally {
      vi.stubEnv('NODE_ENV', originalEnv ?? '');
    }
  });

  it('console message format: entry has module when provided', () => {
    logger.warn('hello', { module: 'mymod' });
    const log = logger.getSessionLog();
    const entry = log.find(e => e.message === 'hello');
    expect(entry?.module).toBe('mymod');
  });

  it('console message format: entry has no module when not provided', () => {
    logger.warn('hello');
    const log = logger.getSessionLog();
    const entry = log.find(e => e.message === 'hello');
    expect(entry).toBeDefined();
    expect(entry?.module).toBeUndefined();
  });

  it('debug logs to session buffer', () => {
    logger.debug('dbg');
    const log = logger.getSessionLog();
    expect(log.some(e => e.message === 'dbg' && e.level === 'debug')).toBe(true);
  });

  it('info logs to session buffer', () => {
    logger.info('inf');
    const log = logger.getSessionLog();
    expect(log.some(e => e.message === 'inf' && e.level === 'info')).toBe(true);
  });

  it('error logs to session buffer', () => {
    logger.error('err');
    const log = logger.getSessionLog();
    expect(log.some(e => e.message === 'err' && e.level === 'error')).toBe(true);
  });
});

describe('logger — IDB persistence (flush)', () => {
  beforeEach(async () => {
    await logger.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does NOT persist debug entries (PERSIST_LEVELS = warn + error only)', async () => {
    logger.debug('dbg');
    await flushLogger();
    const persisted = await logger.getPersistedLog();
    expect(persisted.find(e => e.message === 'dbg')).toBeUndefined();
  });

  it('does NOT persist info entries', async () => {
    logger.info('inf');
    await flushLogger();
    const persisted = await logger.getPersistedLog();
    expect(persisted.find(e => e.message === 'inf')).toBeUndefined();
  });

  it('persists warn entries via flushLogger', async () => {
    logger.warn('warn-1');
    await flushLogger();
    const persisted = await logger.getPersistedLog();
    expect(persisted.find(e => e.message === 'warn-1')).toBeDefined();
  });

  it('persists error entries via flushLogger', async () => {
    logger.error('err-1');
    await flushLogger();
    const persisted = await logger.getPersistedLog();
    expect(persisted.find(e => e.message === 'err-1')).toBeDefined();
  });

  it('flushes immediately when 10 entries accumulate (FLUSH_THRESHOLD)', async () => {
    for (let i = 0; i < 10; i++) logger.warn(`batch-${i}`);
    await new Promise(r => setTimeout(r, 100));
    const persisted = await logger.getPersistedLog();
    expect(persisted.length).toBeGreaterThanOrEqual(10);
  });

  it('flushes via flushLogger() explicitly', async () => {
    logger.warn('explicit-flush');
    await flushLogger();
    const persisted = await logger.getPersistedLog();
    expect(persisted.find(e => e.message === 'explicit-flush')).toBeDefined();
  });

  it('flushLogger cancels the scheduled 2s timer', async () => {
    logger.warn('cancel-test');
    await flushLogger();
    await new Promise(r => setTimeout(r, 50));
    const persisted = await logger.getPersistedLog();
    expect(persisted.filter(e => e.message === 'cancel-test').length).toBe(1);
  });

  it('flushLogger does nothing when there are no pending entries', async () => {
    await expect(flushLogger()).resolves.not.toThrow();
  });

  it('flushes via the atomic getDB path (single readwrite transaction)', async () => {
    logger.warn('atomic-flush');
    await flushLogger();
    const persisted = await logger.getPersistedLog();
    expect(persisted.find(e => e.message === 'atomic-flush')).toBeDefined();
  });

  it('merges new entries with existing persisted entries (get → push → put)', async () => {
    logger.warn('first');
    await flushLogger();
    logger.warn('second');
    await flushLogger();
    const persisted = await logger.getPersistedLog();
    expect(persisted.find(e => e.message === 'first')).toBeDefined();
    expect(persisted.find(e => e.message === 'second')).toBeDefined();
  });

  it('trims the persisted array to MAX_PERSISTED (1000) entries', async () => {
    for (let batch = 0; batch < 105; batch++) {
      for (let i = 0; i < 10; i++) logger.warn(`batch-${batch}-item-${i}`);
      await flushLogger();
    }
    const persisted = await logger.getPersistedLog();
    expect(persisted.length).toBeLessThanOrEqual(1000);
  });

  it('serializes concurrent flushes (in-flight flush awaited before next)', async () => {
    for (let i = 0; i < 10; i++) logger.warn(`first-${i}`);
    const flushP = flushLogger();
    for (let i = 0; i < 10; i++) logger.warn(`second-${i}`);
    const flushP2 = flushLogger();
    await Promise.all([flushP, flushP2]);
    const persisted = await logger.getPersistedLog();
    expect(persisted.length).toBeGreaterThanOrEqual(20);
  });

  it('falls back to non-atomic idb.get + idb.set when getDB is not a function', async () => {
    vi.doMock('@/services/idb', () => {
      const realIdb = idb;
      return { idb: realIdb, getDB: 'not-a-function' as unknown as undefined };
    });
    logger.warn('non-atomic');
    try {
      await flushLogger();
      const persisted = await logger.getPersistedLog();
      expect(persisted.find(e => e.message === 'non-atomic')).toBeDefined();
    } finally {
      vi.doUnmock('@/services/idb');
    }
  });

  it('falls back to non-atomic path when getDB throws', async () => {
    const getDBSpy = vi.spyOn({ getDB }, 'getDB').mockRejectedValue(new Error('getDB failed'));
    logger.warn('getdb-throws');
    try {
      await flushLogger();
      const persisted = await logger.getPersistedLog();
      expect(persisted.find(e => e.message === 'getdb-throws')).toBeDefined();
    } finally {
      getDBSpy.mockRestore();
    }
  });

  it('retains entries in pending queue when IDB flush fails (retry on next flush)', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('IDB write failed'));
    logger.warn('failed-flush');
    try {
      await flushLogger();
      expect(logger.getSessionLog().some(e => e.message === 'failed-flush')).toBe(true);
    } finally {
      setSpy.mockRestore();
    }
  });

  it('retains entry in session buffer when flush fails', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('IDB write failed'));
    logger.warn('fail-with-console');
    try {
      await flushLogger();
      expect(logger.getSessionLog().some(e => e.message === 'fail-with-console')).toBe(true);
    } finally {
      setSpy.mockRestore();
    }
  });

  it('retains single entry in session buffer on flush failure', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('IDB write failed'));
    logger.warn('single-fail');
    try {
      await flushLogger();
      expect(logger.getSessionLog().some(e => e.message === 'single-fail')).toBe(true);
    } finally {
      setSpy.mockRestore();
    }
  });

  it('retains multiple entries in session buffer on flush failure', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('IDB write failed'));
    logger.warn('fail-1');
    logger.warn('fail-2');
    try {
      await flushLogger();
      expect(logger.getSessionLog().some(e => e.message === 'fail-1')).toBe(true);
      expect(logger.getSessionLog().some(e => e.message === 'fail-2')).toBe(true);
    } finally {
      setSpy.mockRestore();
    }
  });

  it('caps the in-memory retry queue at MAX_PERSISTED (1000) on persistent failure', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('persistent failure'));
    for (let batch = 0; batch < 105; batch++) {
      for (let i = 0; i < 10; i++) logger.warn(`fail-${batch}-${i}`);
      await flushLogger();
    }
    expect(logger.getSessionLog().length).toBeLessThanOrEqual(1000);
    setSpy.mockRestore();
  });
});

describe('flushLogger', () => {
  beforeEach(async () => {
    await logger.clear();
  });

  it('returns a Promise', () => {
    expect(flushLogger()).toBeInstanceOf(Promise);
  });

  it('does not throw when there are no pending entries', async () => {
    await expect(flushLogger()).resolves.not.toThrow();
  });

  it('clears the flush timer when called (no double-flush)', async () => {
    logger.warn('test');
    await flushLogger();
    await new Promise(r => setTimeout(r, 10));
    const persisted = await logger.getPersistedLog();
    expect(persisted.filter(e => e.message === 'test').length).toBe(1);
  });
});

describe('logger — transaction error/abort paths (atomic flush)', () => {
  beforeEach(async () => {
    await logger.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('falls back to non-atomic path when getDB throws', async () => {
    const getDBSpy = vi.spyOn(await import('@/services/idb'), 'getDB').mockRejectedValue(new Error('DB closed'));
    logger.warn('getdb-fail-test');
    await flushLogger();
    await new Promise(r => setTimeout(r, 50));
    getDBSpy.mockRestore();

    const persisted = await logger.getPersistedLog();
    expect(persisted.some(e => e.message === 'getdb-fail-test')).toBe(true);
  });

  it('falls back to non-atomic path when store does not contain "store"', async () => {
    const db = await getDB();
    const containsSpy = vi.spyOn(db.objectStoreNames, 'contains').mockReturnValue(false);

    logger.warn('no-store-test');
    await flushLogger();
    await new Promise(r => setTimeout(r, 50));
    containsSpy.mockRestore();

    expect(logger.getSessionLog().some(e => e.message === 'no-store-test')).toBe(true);
  });

  it('flush retry: prepends batch back to _pendingEntries on IDB failure', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('QuotaExceeded'));
    logger.warn('retry-test');
    await flushLogger();
    await new Promise(r => setTimeout(r, 50));

    expect(logger.getSessionLog().some(e => e.message === 'retry-test')).toBe(true);
    setSpy.mockRestore();
  });

  it('flush does nothing when _pendingEntries is empty', async () => {
    await expect(flushLogger()).resolves.not.toThrow();
  });

  it('clear() catches in-flight flush failure without throwing', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('Flush fail'));
    logger.warn('clear-catch-test');
    const flushPromise = flushLogger();
    await expect(logger.clear()).resolves.not.toThrow();
    await flushPromise.catch(() => undefined);
    setSpy.mockRestore();
  });

  it('REMEDIATION P2.4: flush failure after clear() does NOT re-persist the cleared entries', async () => {
    const getDBSpy = vi.spyOn(await import('@/services/idb'), 'getDB').mockRejectedValue(new Error('DB closed'));
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('IDB write failed'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      logger.warn('race-entry-1');
      logger.warn('race-entry-2');
      const flushPromise = flushLogger();
      const clearPromise = logger.clear();
      await Promise.all([flushPromise.catch(() => undefined), clearPromise]);
      setSpy.mockRestore();
      getDBSpy.mockRestore();
      await flushLogger();
      const persisted = await logger.getPersistedLog();
      expect(persisted.find(e => e.message === 'race-entry-1')).toBeUndefined();
      expect(persisted.find(e => e.message === 'race-entry-2')).toBeUndefined();
    } finally {
      getDBSpy.mockRestore();
      setSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it('REMEDIATION P2.4 (control): flush failure WITHOUT clear() still re-queues for retry', async () => {
    const getDBSpy = vi.spyOn(await import('@/services/idb'), 'getDB').mockRejectedValue(new Error('DB closed'));
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('IDB write failed'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      logger.warn('retry-entry');
      await flushLogger().catch(() => undefined); 
      setSpy.mockRestore();
      getDBSpy.mockRestore();
      await flushLogger();                        
      const persisted = await logger.getPersistedLog();
      expect(persisted.find(e => e.message === 'retry-entry')).toBeDefined();
    } finally {
      getDBSpy.mockRestore();
      setSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it('FLUSH_THRESHOLD triggers immediate flush (10 entries)', async () => {
    for (let i = 0; i < 10; i++) {
      logger.warn(`threshold-${i}`);
    }
    await new Promise(r => setTimeout(r, 100));
    const persisted = await logger.getPersistedLog();
    expect(persisted.filter(e => e.message?.startsWith('threshold-')).length).toBe(10);
  });

  it('persists error entries via flush', async () => {
    logger.error('err-flush-test');
    await flushLogger();
    await new Promise(r => setTimeout(r, 50));
    const persisted = await logger.getPersistedLog();
    expect(persisted.some(e => e.message === 'err-flush-test' && e.level === 'error')).toBe(true);
  });

  it('flush with concurrent in-flight flush waits then re-checks', async () => {
    logger.warn('concurrent-1');
    const p1 = flushLogger();
    logger.warn('concurrent-2');
    const p2 = flushLogger();
    await Promise.all([p1, p2]);
    await new Promise(r => setTimeout(r, 50));

    const persisted = await logger.getPersistedLog();
    expect(persisted.some(e => e.message === 'concurrent-1')).toBe(true);
    expect(persisted.some(e => e.message === 'concurrent-2')).toBe(true);
  });

  it('clear() awaits in-flight flush before writing empty array', async () => {
    logger.warn('clear-inflight-test');
    const flushPromise = flushLogger();
    await logger.clear();
    await flushPromise;

    const persisted = await logger.getPersistedLog();
    expect(persisted).toEqual([]);
  });
});

describe('logger — atomic flush tx.onerror / tx.onabort handlers (lines 102-103)', () => {
  beforeEach(async () => {
    await logger.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function makeFakeTx(error: Error | null) {
    const fakeReq = { onsuccess: null as (() => void) | null, result: [] as unknown[] };
    const fakeStore = {
      get: () => fakeReq,
      put: () => {  },
    };
    return {
      objectStore: () => fakeStore,
      error,
      oncomplete: null as (() => void) | null,
      onerror: null as (() => void) | null,
      onabort: null as (() => void) | null,
    };
  }

  it('fires tx.onerror and rejects with tx.error → falls back to non-atomic (line 102)', async () => {
    const db = await getDB();
    const fakeTx = makeFakeTx(new Error('Mock tx error'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as never);

    logger.warn('tx-onerror-test');
    const flushPromise = flushLogger();
    for (let i = 0; i < 100; i++) {
      if (fakeTx.onerror !== null) break;
      await new Promise(r => setTimeout(r, 5));
    }
    expect(fakeTx.onerror).not.toBeNull();
    fakeTx.onerror!();
    await flushPromise;
    txSpy.mockRestore();
    await new Promise(r => setTimeout(r, 20));

    const persisted = await logger.getPersistedLog();
    expect(persisted.some(e => e.message === 'tx-onerror-test')).toBe(true);
  });

  it('fires tx.onabort with tx.error set → rejects with tx.error (line 103, truthy branch)', async () => {
    const db = await getDB();
    const fakeTx = makeFakeTx(new Error('Mock abort error'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as never);

    logger.warn('tx-onabort-with-error');
    const flushPromise = flushLogger();
    for (let i = 0; i < 100; i++) {
      if (fakeTx.onabort !== null) break;
      await new Promise(r => setTimeout(r, 5));
    }
    expect(fakeTx.onabort).not.toBeNull();
    fakeTx.onabort!();
    await flushPromise;
    txSpy.mockRestore();
    await new Promise(r => setTimeout(r, 20));

    const persisted = await logger.getPersistedLog();
    expect(persisted.some(e => e.message === 'tx-onabort-with-error')).toBe(true);
  });

  it('fires tx.onabort with tx.error null → rejects with synthetic "Transaction aborted" (line 103, falsy branch)', async () => {
    const db = await getDB();
    const fakeTx = makeFakeTx(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as never);

    logger.warn('tx-onabort-null-error');
    const flushPromise = flushLogger();
    for (let i = 0; i < 100; i++) {
      if (fakeTx.onabort !== null) break;
      await new Promise(r => setTimeout(r, 5));
    }
    expect(fakeTx.onabort).not.toBeNull();
    fakeTx.onabort!();
    await flushPromise;
    txSpy.mockRestore();
    await new Promise(r => setTimeout(r, 20));

    const persisted = await logger.getPersistedLog();
    expect(persisted.some(e => e.message === 'tx-onabort-null-error')).toBe(true);
  });
});

describe('logger — non-atomic path trims persisted array to MAX_PERSISTED (line 111)', () => {
  beforeEach(async () => {
    await logger.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('trims the existing persisted array down to 1000 entries on the non-atomic path', async () => {
    const bigArray = Array.from({ length: 1001 }, (_, i) => ({
      id: `old-${i}`, timestamp: 0, level: 'warn' as const, message: `old-${i}`,
    }));
    await idb.set(LOG_STORE_KEY, bigArray);

    const idbModule = await import('@/services/idb');
    const getDBSpy = vi.spyOn(idbModule, 'getDB').mockRejectedValue(new Error('skip atomic'));

    logger.warn('trim-test');
    await flushLogger();
    getDBSpy.mockRestore();

    const persisted = await idb.get<typeof bigArray>(LOG_STORE_KEY);
    expect(persisted).toBeDefined();
    expect(persisted!.length).toBe(1000);
    expect(persisted!.some(e => e.message === 'trim-test')).toBe(true);
  });
});

describe('logger — outer catch: prepend + cap + console.error (lines 118, 124-125, 127)', () => {
  beforeEach(async () => {
    await logger.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('on IDB failure: prepends batch back to _pendingEntries and logs to console.error (lines 118, 127)', async () => {
    const idbModule = await import('@/services/idb');
    const getDBSpy = vi.spyOn(idbModule, 'getDB').mockRejectedValue(new Error('skip atomic'));
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('IDB write failed'));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {  });

    logger.warn('prepend-test');
    await flushLogger();

    expect(consoleSpy).toHaveBeenCalled();
    const firstCallArg = consoleSpy.mock.calls[0][0] as string;
    expect(firstCallArg).toContain('[logger] Flush to IDB failed');
    expect(firstCallArg).toContain('1 entry');

    getDBSpy.mockRestore();
    setSpy.mockRestore();
    await flushLogger();
    await new Promise(r => setTimeout(r, 20));

    const persisted = await logger.getPersistedLog();
    expect(persisted.some(e => e.message === 'prepend-test')).toBe(true);
  });

  it('caps the in-memory retry queue at MAX_PERSISTED (1000) after prepend (lines 124-125)', async () => {
    const idbModule = await import('@/services/idb');
    let rejectGetDB!: (_e: Error) => void;
    const getDBSpy = vi.spyOn(idbModule, 'getDB').mockImplementationOnce(() => {
      return new Promise<never>((_, reject) => { rejectGetDB = reject; });
    });
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValueOnce(new Error('one-shot fail'));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {  });

    for (let i = 0; i < 1001; i++) logger.warn(`cap-test-${i}`);

    const deadline = Date.now() + 5000;
    while (typeof rejectGetDB !== 'function' && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 5));
    }
    expect(typeof rejectGetDB).toBe('function');
    rejectGetDB(new Error('controlled fail'));
    await flushLogger();
    getDBSpy.mockRestore();
    setSpy.mockRestore();
    await new Promise(r => setTimeout(r, 30));

    expect(consoleSpy).toHaveBeenCalled();

    await flushLogger();
    await new Promise(r => setTimeout(r, 20));

    const persisted = await logger.getPersistedLog();
    expect(persisted.length).toBe(1000);
    expect(persisted.some(e => typeof e.message === 'string' && e.message.startsWith('cap-test-'))).toBe(true);
  });
});

describe('logger — getPersistedLog catch block (line 182)', () => {
  beforeEach(async () => {
    await logger.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns [] when idb.get throws (line 182 catch block)', async () => {
    const getSpy = vi.spyOn(idb, 'get').mockRejectedValue(new Error('IDB read fail'));
    const result = await logger.getPersistedLog();
    expect(result).toEqual([]);
    getSpy.mockRestore();
  });
});
