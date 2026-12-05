'use client';

import { useEffect } from 'react';
import { logger } from '@/services/logger';
import { captureError } from '@/engines/diagnostics';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    logger.error('Root-layout error caught by global-error.tsx', {
      module: 'GlobalError',
      extra: {
        message: error.message,
        name: error.name,
        stack: error.stack,
        digest: error.digest,
        url: typeof window !== 'undefined' ? window.location.href : 'unknown',
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
      },
    });
    console.error('SmartBILL global-error caught:', error);
    try {
      captureError('boundary', `Root layout error: ${error.message}`, error.stack, { digest: error.digest });
    } catch {  }
  }, [error]);

  const handleReload = () => {
    try { reset(); } catch {  }
    window.location.reload();
  };

  const handleDownloadReport = () => {
    try {
      const report = {
        schema: 'smartbill-global-error-report-v1',
        timestamp: new Date().toISOString(),
        error: {
          name: error.name || 'Unknown',
          message: error.message || 'No message',
          stack: error.stack || '',
          digest: error.digest || '',
        },
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
        url: typeof window !== 'undefined' ? window.location.href : 'unknown',
      };
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smartbill-global-error-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Failed to download global error report:', e);
    }
  };

  let bodyClass = 'font-sans antialiased bg-background text-foreground';
  try {
    const pref = localStorage.getItem('smartbill_theme_pref');
    const darkMode = localStorage.getItem('smartbill_dark_mode');
    const isDark =
      pref === 'dark' ||
      ((pref === 'system' || pref === null || pref === '' || pref === undefined) &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches) ||
      (!pref &&
        (darkMode === 'true' || darkMode === '1'));
    if (isDark) bodyClass += ' dark';
  } catch {  }

  return (
    <html lang="en">
      <head>

        <style dangerouslySetInnerHTML={{ __html: `
          body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f1f5f9; }
          body:not(.dark) { background: #f8fafc; color: #0f172a; }
          .sb-ge-card { max-width: 28rem; margin: 4rem auto; padding: 2rem; border-radius: 1rem; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); text-align: center; }
          body:not(.dark) .sb-ge-card { background: #fff; border-color: #e2e8f0; box-shadow: 0 10px 30px rgba(0,0,0,0.08); }
          .sb-ge-icon { width: 4rem; height: 4rem; margin: 0 auto 1rem; border-radius: 1rem; background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.2); display: flex; align-items: center; justify-content: center; }
          .sb-ge-icon i { color: #ef4444; font-size: 1.5rem; }
          .sb-ge-title { font-size: 1.125rem; font-weight: 700; margin: 0 0 0.5rem; }
          .sb-ge-desc { font-size: 0.875rem; opacity: 0.7; line-height: 1.5; margin: 0 0 1rem; }
          .sb-ge-details { margin: 0 0 1rem; text-align: left; }
          .sb-ge-details summary { font-size: 0.75rem; font-weight: 600; opacity: 0.6; cursor: pointer; }
          .sb-ge-details pre { margin: 0.5rem 0 0; padding: 0.75rem; background: rgba(0,0,0,0.2); border-radius: 0.5rem; font-size: 0.75rem; font-family: ui-monospace, monospace; opacity: 0.7; overflow: auto; max-height: 8rem; }
          .sb-ge-actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
          .sb-ge-btn { padding: 0.5rem 1rem; font-size: 0.875rem; font-weight: 600; border-radius: 0.5rem; border: none; cursor: pointer; transition: background 0.15s; }
          .sb-ge-btn-primary { background: #006FFC; color: #fff; }
          .sb-ge-btn-primary:hover { background: #0058C7; }
          .sb-ge-btn-secondary { background: rgba(255,255,255,0.08); color: inherit; }
          .sb-ge-btn-warning { background: rgba(245,158,11,0.12); color: #f59e0b; border: 1px solid rgba(245,158,11,0.3); }
        ` }} />

      </head>
      <body className={bodyClass}>
        <div className="sb-ge-card" role="alert" aria-live="assertive">
          <div className="sb-ge-icon" aria-hidden="true">
            <i>⚠</i>
          </div>
          <h1 className="sb-ge-title" tabIndex={-1} ref={(el) => { if (el) { try { el.focus(); } catch {  } } }}>
            SmartBILL encountered a critical error
          </h1>
          <p className="sb-ge-desc">
            The application could not load. Your data is safe — it's saved in your browser.
            Try reloading the page. If the problem persists, please report this issue.
          </p>
          <details className="sb-ge-details">
            <summary>Error details</summary>
            <pre>
              {error.message || 'No message'}
              {error.stack ? '\n\n' + error.stack.slice(0, 500) : ''}
              {error.digest ? '\n\nDigest: ' + error.digest : ''}
            </pre>
          </details>
          <div className="sb-ge-actions">
            <button type="button" onClick={handleReload} className="sb-ge-btn sb-ge-btn-primary">
              Reload Page
            </button>
            <button type="button" onClick={handleDownloadReport} className="sb-ge-btn sb-ge-btn-warning" title="Save the error + stack trace as a JSON file you can email to support">
              Download Error Report
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
