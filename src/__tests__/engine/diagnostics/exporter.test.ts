import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  eventsToCsv,
  loggerEntriesToCsv,
  buildDiagnosticsBundle,
  downloadTextFile,
  downloadDiagnosticsJson,
  downloadDiagnosticsCsv,
  __resetStoreForTests,
  __resetCaptureForTests,
  DIAG_BUNDLE_SCHEMA,
  DIAG_ENGINE_VERSION,
  appendEvent,
  setReport,
} from '@/engines/diagnostics';
import type { DiagEvent } from '@/engines/diagnostics/types';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function makeEvent(overrides: Partial<DiagEvent> = {}): DiagEvent {
  return {
    id: 'e1',
    timestamp: 1700000000000,
    level: 'error',
    source: 'capture',
    code: 'CRASH_UNCAUGHT',
    message: 'boom',
    count: 1,
    ...overrides,
  };
}

describe('eventsToCsv', () => {
  it('writes the header row + one row per event', () => {
    const csv = eventsToCsv([makeEvent(), makeEvent({ id: 'e2', level: 'info', code: 'SCAN_MANUAL' })]);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('"timestamp","level","source","code","count","message","context"');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('"CRASH_UNCAUGHT"');
    expect(lines[1]).toContain('"boom"');
    expect(lines[2]).toContain('"SCAN_MANUAL"');
  });

  it('CSV-escapes commas and quotes inside messages', () => {
    const csv = eventsToCsv([makeEvent({ message: 'a, b "quoted" value' })]);
    expect(csv.split('\n')[1]).toContain('"a, b ""quoted"" value"');
  });

  it('serializes context as JSON in the last column', () => {
    const csv = eventsToCsv([makeEvent({ context: { panel: 'Dashboard' } })]);
    expect(csv.split('\n')[1]).toContain('"{""panel"":""Dashboard""}"');
  });
});

describe('loggerEntriesToCsv', () => {
  it('maps the app logger entry shape to columns', () => {
    const csv = loggerEntriesToCsv([
      { id: 'l1', timestamp: 1700000000000, level: 'error', module: 'Panel:Dashboard', message: 'crashed' },
    ]);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('"timestamp","level","module","message"');
    expect(lines[1]).toContain('"error"');
    expect(lines[1]).toContain('"Panel:Dashboard"');
    expect(lines[1]).toContain('"crashed"');
  });

  it('skips non-object entries without throwing', () => {
    expect(() => loggerEntriesToCsv([null, 'junk', 42])).not.toThrow();
    expect(loggerEntriesToCsv([null]).split('\n')).toHaveLength(1);
  });
});

describe('buildDiagnosticsBundle', () => {
  beforeEach(() => {
    __resetStoreForTests();
    __resetCaptureForTests();
  });

  it('produces the v1 bundle schema with engine + app sections', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '0.4.26', buildId: 'test' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      appendEvent('info', 'engine', 'ENGINE_INIT', 'Engine initialized.');
      setReport({
        engineVersion: DIAG_ENGINE_VERSION,
        scannedAt: 1700000000000,
        durationMs: 12,
        score: 92,
        status: 'excellent',
        issueCounts: { critical: 0, error: 0, warning: 0, info: 0 },
        issues: [],
        stats: { companies: 1, invoices: 2, parties: 0, checksRun: 5 },
        autoRepairedCount: 0,
      });
      const bundle = await buildDiagnosticsBundle();
      expect(bundle.schema).toBe(DIAG_BUNDLE_SCHEMA);
      expect(bundle.app.version).toBe('0.4.26');
      expect(bundle.app.buildId).toBe('test');
      expect(bundle.app.userAgent).toBeTruthy();
      expect(bundle.engine.version).toBe(DIAG_ENGINE_VERSION);
      expect(bundle.engine.settings.autoScan).toBe(true);
      expect(bundle.health?.score).toBe(92);
      expect(bundle.events.some((e) => e.code === 'ENGINE_INIT')).toBe(true);
      expect(Array.isArray(bundle.loggerEntries)).toBe(true);
      expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.anything());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('falls back to "unknown" when the health endpoint is unreachable', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const bundle = await buildDiagnosticsBundle();
      expect(bundle.app.version).toBe('unknown');
      expect(bundle.app.buildId).toBe('unknown');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('downloadTextFile', () => {
  it('creates a Blob URL, clicks a real anchor, and hands the browser the download', () => {
    const createObjectUrlSpy = vi.fn().mockReturnValue('blob:test-url');
    const revokeSpy = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: createObjectUrlSpy, revokeObjectURL: revokeSpy });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    let downloadName = '';
    clickSpy.mockImplementation(function (_this: HTMLAnchorElement) {
      downloadName = this.download;
    });
    try {
      downloadTextFile('report.json', '{}', 'application/json');
      expect(createObjectUrlSpy).toHaveBeenCalledOnce();
      expect(clickSpy).toHaveBeenCalledOnce();
      expect(downloadName).toBe('report.json');
    } finally {
      vi.unstubAllGlobals();
      clickSpy.mockRestore();
    }
  });
});

describe('downloadDiagnosticsJson / Csv (integration stubs)', () => {
  let clickSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    __resetStoreForTests();
    __resetCaptureForTests();
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:x'),
      revokeObjectURL: vi.fn(),
    });
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('exports a .json diagnostics report', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const filename = await downloadDiagnosticsJson();
      expect(filename).toMatch(/^smartbill-diagnostics-.*\.json$/);
      expect(clickSpy).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('exports a .csv log export', async () => {
    const filename = await downloadDiagnosticsCsv();
    expect(filename).toMatch(/^smartbill-diagnostics-log-.*\.csv$/);
    expect(clickSpy).toHaveBeenCalledOnce();
  });
});
