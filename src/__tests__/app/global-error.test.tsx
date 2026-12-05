import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';

import GlobalError from '@/app/global-error';
import { logger } from '@/services/logger';

function makeError(overrides: Partial<Error & { digest?: string }> = {}): Error & { digest?: string } {
  const err = new Error('Something exploded in the root layout');
  (err as Error & { digest?: string }).digest = 'digest-abc-123';
  Object.assign(err, overrides);
  return err as Error & { digest?: string };
}

let resetMock: ReturnType<typeof vi.fn<() => void>>;
let loggerErrorSpy: ReturnType<typeof vi.spyOn>;
let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
let reloadMock: ReturnType<typeof vi.fn<() => void>>;
let originalLocation: Location;

function mountError(error: Error & { digest?: string } = makeError()) {
  return render(<GlobalError error={error} reset={resetMock} />);
}

function renderStaticAndGetBodyClass(error: Error & { digest?: string } = makeError()): { markup: string; bodyClass: string } {
  const markup = renderToStaticMarkup(<GlobalError error={error} reset={() => {}} />);
  const bodyClass = markup.match(/<body class="([^"]*)"/)?.[1] ?? '';
  return { markup, bodyClass };
}

beforeEach(() => {
  resetMock = vi.fn<() => void>();
  loggerErrorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
  consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  reloadMock = vi.fn<() => void>();
  originalLocation = window.location;
  Object.defineProperty(window, 'location', {
    value: { ...window.location, reload: reloadMock },
    configurable: true,
    writable: true,
  });
  localStorage.clear();
});

afterEach(() => {
  Object.defineProperty(window, 'location', {
    value: originalLocation,
    configurable: true,
    writable: true,
  });
  vi.restoreAllMocks();
});

describe('global-error.tsx — Next.js root-layout error boundary', () => {
  it('renders its OWN <html> + <body> (global-error replaces the root layout)', () => {
    const { markup } = renderStaticAndGetBodyClass();
    expect(markup.startsWith('<html lang="en">')).toBe(true);
    expect(markup).toContain('<body class="');
    expect(markup).toContain('</body></html>');
  });

  it('renders the alert card with the critical-error title + data-safe reassurance', () => {
    mountError();
    const alert = screen.getByRole('alert');
    expect(alert.getAttribute('aria-live')).toBe('assertive');
    expect(screen.getByText('SmartBILL encountered a critical error')).toBeInTheDocument();
    expect(screen.getByText(/Your data is safe — it's saved in your browser/i)).toBeInTheDocument();
  });

  it('renders the warning glyph icon (aria-hidden)', () => {
    const { container } = mountError();
    const icon = container.querySelector('.sb-ge-icon');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.textContent).toContain('⚠');
  });

  it('renders BOTH recovery actions (Reload Page + Download Error Report)', () => {
    mountError();
    expect(screen.getByRole('button', { name: 'Reload Page' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download Error Report' })).toBeInTheDocument();
  });

  it('routes the crash through the structured logger (module GlobalError + error details)', () => {
    const err = makeError();
    mountError(err);
    expect(loggerErrorSpy).toHaveBeenCalledTimes(2);
    expect(loggerErrorSpy).toHaveBeenCalledWith('Root-layout error caught by global-error.tsx', expect.anything());
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      'Root-layout error caught by global-error.tsx',
      expect.objectContaining({
        module: 'GlobalError',
        extra: expect.objectContaining({
          message: err.message,
          name: 'Error',
          stack: err.stack,
          digest: 'digest-abc-123',
          url: expect.any(String),
          userAgent: expect.any(String),
        }),
      }),
    );
  });

  it('mirrors the crash to console.error for DevTools visibility', () => {
    const err = makeError();
    mountError(err);
    expect(consoleErrorSpy).toHaveBeenCalledWith('SmartBILL global-error caught:', err);
  });

  it('re-logs when the error object CHANGES (useEffect dep)', () => {
    const { rerender } = mountError(makeError());
    const second = makeError();
    rerender(<GlobalError error={second} reset={resetMock} />);
    expect(loggerErrorSpy).toHaveBeenCalledTimes(4);
    expect(loggerErrorSpy).toHaveBeenNthCalledWith(3,
      'Root-layout error caught by global-error.tsx',
      expect.objectContaining({
        extra: expect.objectContaining({ message: second.message }),
      }),
    );
    expect(loggerErrorSpy).toHaveBeenLastCalledWith(
      expect.stringContaining(`Root layout error: ${second.message}`),
      expect.objectContaining({ module: 'Diagnostics' }),
    );
  });

  it('"Reload Page" calls reset() then window.location.reload()', () => {
    mountError();
    fireEvent.click(screen.getByRole('button', { name: 'Reload Page' }));
    expect(resetMock).toHaveBeenCalledTimes(1);
    expect(reloadMock).toHaveBeenCalledTimes(1);
    expect(resetMock.mock.invocationCallOrder[0]).toBeLessThan(reloadMock.mock.invocationCallOrder[0]);
  });

  it('"Reload Page" swallows a THROWING reset() and still reloads', () => {
    resetMock = vi.fn<() => void>(() => { throw new Error('boundary already torn down'); });
    mountError();
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Reload Page' }))).not.toThrow();
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('shows error message + digest in the "Error details" disclosure', () => {
    mountError(makeError({ digest: 'd-42' }));
    const details = screen.getByText('Error details').closest('details');
    expect(details).not.toBeNull();
    expect(details?.querySelector('pre')?.textContent).toContain('Something exploded in the root layout');
    expect(details?.querySelector('pre')?.textContent).toContain('Digest: d-42');
  });

  it('truncates the stack trace at 500 chars in the details disclosure', () => {
    const longStack = 'S'.repeat(600);
    mountError(makeError({ stack: longStack }));
    const pre = screen.getByText('Error details').closest('details')?.querySelector('pre');
    expect(pre?.textContent).toContain('S'.repeat(500));
    expect(pre?.textContent).not.toContain('S'.repeat(501));
  });

  it('falls back to "No message" when the error has an empty message', () => {
    mountError(makeError({ message: '' }));
    const pre = screen.getByText('Error details').closest('details')?.querySelector('pre');
    expect(pre?.textContent).toContain('No message');
  });

  it('focuses the title heading on mount (tabIndex -1 + programmatic focus)', () => {
    mountError();
    const h1 = screen.getByText('SmartBILL encountered a critical error');
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(h1);
  });
});

describe('global-error.tsx — Download Error Report', () => {
  let createObjectURLSpy: ReturnType<typeof vi.spyOn>;
  let revokeObjectURLSpy: ReturnType<typeof vi.spyOn>;
  let anchorClickSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  it('downloads a smartbill-global-error-report-v1 JSON blob and revokes the URL', async () => {
    const err = makeError();
    mountError(err);
    fireEvent.click(screen.getByRole('button', { name: 'Download Error Report' }));

    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    const blob = createObjectURLSpy.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('application/json');
    const report = JSON.parse(await blob.text()) as Record<string, unknown>;
    expect(report.schema).toBe('smartbill-global-error-report-v1');
    expect(report.timestamp).toEqual(expect.any(String));
    expect(report.error).toEqual({
      name: 'Error',
      message: err.message,
      stack: err.stack,
      digest: 'digest-abc-123',
    });
    expect(report.userAgent).toEqual(expect.any(String));
    expect(report.url).toEqual(expect.any(String));

    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    const anchor = anchorClickSpy.mock.instances[0] as HTMLAnchorElement;
    expect(anchor.href).toBe('blob:mock-url');
    expect(anchor.download).toMatch(/^smartbill-global-error-\d{4}-\d{2}-\d{2}T.*\.json$/);
    expect(document.querySelector('a[download^="smartbill-global-error-"]')).toBeNull();
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-url');
  });

  it('reports a failure via console.error when the blob download throws (no crash)', () => {
    createObjectURLSpy.mockImplementation(() => { throw new Error('blob API unavailable'); });
    mountError();
    expect(() =>
      fireEvent.click(screen.getByRole('button', { name: 'Download Error Report' }))
    ).not.toThrow();
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      'Failed to download global error report:',
      expect.any(Error)
    );
  });
});

describe('global-error.tsx — synchronous dark-mode class (no light flash)', () => {
  it('applies the `dark` class when smartbill_theme_pref === "dark"', () => {
    localStorage.setItem('smartbill_theme_pref', 'dark');
    expect(renderStaticAndGetBodyClass().bodyClass).toContain('dark');
  });

  it('resolves system preference against prefers-color-scheme: dark', () => {
    localStorage.setItem('smartbill_theme_pref', 'system');
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: true, media: '(prefers-color-scheme: dark)', onchange: null,
      addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    })));
    try {
      expect(renderStaticAndGetBodyClass().bodyClass).toContain('dark');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('honours the legacy smartbill_dark_mode="true" key when no pref is stored', () => {
    localStorage.setItem('smartbill_dark_mode', 'true');
    expect(renderStaticAndGetBodyClass().bodyClass).toContain('dark');
  });

  it('honours the legacy smartbill_dark_mode="1" key (numeric variant)', () => {
    localStorage.setItem('smartbill_dark_mode', '1');
    expect(renderStaticAndGetBodyClass().bodyClass).toContain('dark');
  });

  it('stays light for an explicit "light" preference', () => {
    localStorage.setItem('smartbill_theme_pref', 'light');
    expect(renderStaticAndGetBodyClass().bodyClass).not.toContain('dark');
  });

  it('stays light when nothing is stored (default)', () => {
    expect(renderStaticAndGetBodyClass().bodyClass).not.toContain('dark');
  });

  it('defaults to light when localStorage access THROWS (private mode)', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => { throw new Error('SecurityError'); },
    });
    try {
      expect(renderStaticAndGetBodyClass().bodyClass).not.toContain('dark');
    } finally {
      if (original) Object.defineProperty(window, 'localStorage', original);
      else delete (window as unknown as Record<string, unknown>).localStorage;
    }
  });

  it('body carries the base font/background utility classes', () => {
    localStorage.setItem('smartbill_theme_pref', 'dark');
    const cls = renderStaticAndGetBodyClass().bodyClass;
    expect(cls).toContain('font-sans');
    expect(cls).toContain('bg-background');
    expect(cls).toContain('text-foreground');
  });

  it('the inline minimal CSS is embedded in <head> (presentable even before globals.css loads)', () => {
    const { markup } = renderStaticAndGetBodyClass();
    expect(markup).toContain('.sb-ge-card');
    expect(markup).toContain('.sb-ge-btn-primary');
  });
});
