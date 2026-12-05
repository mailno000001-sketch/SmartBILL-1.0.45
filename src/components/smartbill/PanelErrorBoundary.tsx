'use client';
import React from 'react';
import { Icons } from '@/components/Common';
import { logger } from '@/services/logger';
import { captureError } from '@/engines/diagnostics';

interface Props {
  children: React.ReactNode;
  panelName: string;
  resetKey?: string;
}
interface State {
  hasError: boolean;
  error: Error | null;
}

export class PanelErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }
  override componentDidCatch(error: Error, info: React.ErrorInfo) {
    logger.error(`PanelErrorBoundary caught in "${this.props.panelName}"`, {
      module: `Panel:${this.props.panelName}`,
      extra: {
        message: error.message,
        name: error.name,
        stack: error.stack,
        componentStack: info.componentStack,
        resetKey: this.props.resetKey,
      },
    });
    console.error(`[PanelErrorBoundary] ${this.props.panelName}:`, error, info);
    try {
      captureError('boundary', `Panel "${this.props.panelName}": ${error.message}`, error.stack, {
        panel: this.props.panelName,
        resetKey: this.props.resetKey,
        componentStack: info.componentStack?.slice(0, 2000),
      });
    } catch {  }
  }
  override componentDidUpdate(prevProps: Props) {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      this.props.resetKey !== prevProps.resetKey
    ) {
      this.setState({ hasError: false, error: null });
    }
  }
  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center py-16 text-center p-6" role="alert" aria-live="assertive">
          <Icons.AlertCircle size={48} className="text-destructive mb-4" />
          <h3 className="text-lg font-semibold text-muted-foreground mb-2" tabIndex={-1} ref={(el) => { if (el && this.state.hasError) { try { el.focus(); } catch {  } } }}>Something went wrong</h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-md">
            The {this.props.panelName} panel encountered an error. Try refreshing the page.
            If the problem persists, export your data and contact support.
          </p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="px-4 py-2 bg-[var(--btn-primary-bg)] text-primary-foreground rounded-lg hover:bg-primary transition-colors border-2 border-primary shadow-lg font-semibold"
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default PanelErrorBoundary;
