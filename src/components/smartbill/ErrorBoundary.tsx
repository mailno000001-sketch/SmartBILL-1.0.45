'use client';

import React from 'react';
import { logger } from '@/services/logger';
import { captureError } from '@/engines/diagnostics';

interface State {
  hasError: boolean;
  error: Error | null;
  lastResetKey: string | undefined;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
}

export default class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  State
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, lastResetKey: props.resetKey };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    logger.error('React render error caught by ErrorBoundary', {
      module: 'ErrorBoundary',
      extra: {
        message: error.message,
        name: error.name,
        stack: error.stack,
        componentStack: errorInfo.componentStack,
        activeTab:
          (typeof window !== 'undefined' && window.__SMARTBILL_ACTIVE_TAB) || 'unknown',
        lastAction:
          (typeof window !== 'undefined' && window.__SMARTBILL_LAST_ACTION) || 'unknown',
        resetKey: this.props.resetKey,
      },
    });
    console.error('SmartBILL ErrorBoundary caught:', error, errorInfo);
    try {
      captureError('boundary', error.message, error.stack, {
        activeTab: (typeof window !== 'undefined' && window.__SMARTBILL_ACTIVE_TAB) || 'unknown',
        componentStack: errorInfo.componentStack?.slice(0, 2000),
      });
    } catch {  }
  }

  override componentDidUpdate() {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      this.props.resetKey !== this.state.lastResetKey
    ) {
      this.setState({ hasError: false, error: null, lastResetKey: this.props.resetKey });
    }
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  handleDismiss = () => {
    this.setState({ hasError: false, error: null });
  };

  handleDownloadReport = () => {
    try {
      const report = {
        schema: 'smartbill-error-report-v1',
        timestamp: new Date().toISOString(),
        error: {
          name: this.state.error?.name || 'Unknown',
          message: this.state.error?.message || 'No message',
          stack: this.state.error?.stack || '',
        },
        activeTab: (typeof window !== 'undefined' && window.__SMARTBILL_ACTIVE_TAB) || 'unknown',
        lastAction: (typeof window !== 'undefined' && window.__SMARTBILL_LAST_ACTION) || 'unknown',
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
        url: typeof window !== 'undefined' ? window.location.href : 'unknown',
        resetKey: this.props.resetKey,
      };
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smartbill-error-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Failed to download error report:', e);
    }
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-muted p-4" role="alert" aria-live="assertive">
          <div className="max-w-md w-full bg-card rounded-2xl shadow-xl border border-border p-8 text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-destructive/10 border border-destructive/20 flex items-center justify-center">
              <i className="fa-solid fa-triangle-exclamation text-2xl text-destructive" aria-hidden="true"></i>
            </div>
            <h2 className="text-lg font-bold text-foreground mb-2" tabIndex={-1} ref={(el) => {  if (el && this.state.hasError) { try { el.focus(); } catch {  } } }}>Something went wrong</h2>
            <p className="text-sm text-muted-foreground font-medium mb-4 leading-6">
              An unexpected error occurred. Your data is safe — it's saved in your browser.
              Try reloading the page. If the problem persists, please report this issue.
            </p>
            {this.state.error && (
              <details className="mb-4 text-left">
                <summary className="text-xs font-semibold text-muted-foreground cursor-pointer hover:text-muted-foreground">
                  Error details
                </summary>
                <pre className="mt-2 p-3 bg-muted rounded-lg text-xs font-mono text-muted-foreground overflow-x-auto max-h-32 overflow-y-auto">
                  {this.state.error.message}
                  {this.state.error.stack && '\n\n' + this.state.error.stack.slice(0, 500)}
                </pre>
              </details>
            )}
            <div className="flex gap-2 justify-center flex-wrap">
              <button
                type="button"
                onClick={this.handleDismiss}
                className="px-4 py-2 text-sm font-semibold text-muted-foreground bg-secondary hover:bg-accent rounded-lg transition-colors"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="px-4 py-2 text-sm font-semibold btn-primary rounded-lg transition-colors"
              >
                Reload Page
              </button>

              <button
                type="button"
                onClick={this.handleDownloadReport}
                className="px-4 py-2 text-sm font-semibold text-[var(--sb-warning-ink)] bg-[var(--sb-warning-soft)] hover:bg-[color-mix(in_oklch,var(--sb-warning-soft)_80%,transparent)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-lg transition-colors"
                title="Save the error + stack trace as a JSON file you can email to support"
              >
                Download Error Report
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
