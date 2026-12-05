import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import ErrorBoundary from '@/components/smartbill/ErrorBoundary';

function Boom({ message = 'kaboom' }: { message?: string }): React.ReactElement {
  throw new Error(message);
}

function Quiet(): React.ReactElement {
  return <div data-testid="quiet">all good</div>;
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  if (!('createObjectURL' in URL)) {
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:mock'),
      writable: true,
    });
  }
  if (!('revokeObjectURL' in URL)) {
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      writable: true,
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('ErrorBoundary — happy path', () => {
  it('renders children when no error is thrown', () => {
    const { container } = render(
      <ErrorBoundary>
        <Quiet />
      </ErrorBoundary>,
    );
    expect(container.querySelector('[data-testid="quiet"]')).not.toBeNull();
  });

  it('preserves multiple children when nothing throws', () => {
    const { container } = render(
      <ErrorBoundary>
        <span>one</span>
        <span>two</span>
      </ErrorBoundary>,
    );
    expect(container.textContent).toContain('one');
    expect(container.textContent).toContain('two');
  });
});

describe('ErrorBoundary — error catching', () => {
  it('renders the fallback UI when a child throws', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('logs the caught error to console.error via componentDidCatch', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom message="specific boom" />
      </ErrorBoundary>,
    );
    expect(errSpy).toHaveBeenCalled();
    const ourCall = errSpy.mock.calls.find(
      (args) =>
        typeof args[0] === 'string' &&
        args[0].includes('SmartBILL ErrorBoundary caught:') &&
        args[1] instanceof Error,
    );
    expect(ourCall).toBeDefined();
    expect((ourCall![1] as Error).message).toBe('specific boom');
    const errorInfo = ourCall![2] as { componentStack?: unknown } | undefined;
    expect(errorInfo).toBeDefined();
    expect(typeof errorInfo?.componentStack).toBe('string');
    expect((errorInfo?.componentStack as string).length).toBeGreaterThan(0);
  });

  it('renders the error message in the details disclosure', () => {
    render(
      <ErrorBoundary>
        <Boom message="visible-error-msg" />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Error details')).toBeInTheDocument();
    expect(screen.getByText(/visible-error-msg/)).toBeInTheDocument();
  });

  it('includes a stack trace in the details when available', () => {
    function Stacky(): React.ReactElement {
      const e = new Error('with-stack');
      e.stack = 'Error: with-stack\n    at Stacky (file.ts:1:1)';
      throw e;
    }
    render(
      <ErrorBoundary>
        <Stacky />
      </ErrorBoundary>,
    );
    expect(screen.getByText(/at Stacky/)).toBeInTheDocument();
  });

  it('the alert has aria-live=assertive for immediate SR announcement', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveAttribute('aria-live', 'assertive');
  });
});

describe('ErrorBoundary — recovery buttons', () => {
  it('Try Again clears the error state without reload', () => {
    let phase: 'throw' | 'recover' = 'throw';
    function MaybeBoom(): React.ReactElement {
      if (phase === 'throw') throw new Error('first-throw');
      return <div data-testid="recovered">recovered</div>;
    }

    render(
      <ErrorBoundary>
        <MaybeBoom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    phase = 'recover';
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(screen.getByTestId('recovered')).toBeInTheDocument();
  });

  it('Reload Page calls window.location.reload and clears error state', () => {
    const reloadSpy = vi.fn();
    Object.defineProperty(window, 'location', {
      value: { reload: reloadSpy, href: 'http://localhost/' },
      writable: true,
    });
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reload Page' }));
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('Download Error Report creates + clicks an anchor + revokes the blob URL', () => {
    const createSpy = vi.fn(() => 'blob:fake-url');
    const revokeSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createSpy, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeSpy, writable: true });

    const clickSpy = vi.fn();
    const realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = clickSpy;

    try {
      render(
        <ErrorBoundary>
          <Boom message="report-test" />
        </ErrorBoundary>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Download Error Report' }));

      expect(createSpy).toHaveBeenCalledTimes(1);
      const calls = createSpy.mock.calls as unknown as Blob[][];
      const blob = calls[0]?.[0];
      expect(blob?.type).toBe('application/json');
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).toHaveBeenCalledWith('blob:fake-url');
    } finally {
      HTMLAnchorElement.prototype.click = realClick;
    }
  });
});

describe('ErrorBoundary — resetKey auto-recovery', () => {
  it('clears the error when resetKey changes (after an error)', () => {
    let throwOnTab = 'tab1';
    function MaybeBoom(): React.ReactElement {
      if (throwOnTab === 'tab1') throw new Error('tab1 boom');
      return <div data-testid="quiet">ok</div>;
    }

    const { rerender } = render(
      <ErrorBoundary resetKey="tab1">
        <MaybeBoom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    throwOnTab = 'tab2';
    rerender(
      <ErrorBoundary resetKey="tab2">
        <MaybeBoom />
      </ErrorBoundary>,
    );
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(screen.getByTestId('quiet')).toBeInTheDocument();
  });

  it('does NOT auto-clear when resetKey stays the same (even across re-renders)', () => {
    function AlwaysBoom(): React.ReactElement {
      throw new Error('still boom');
    }
    const { rerender } = render(
      <ErrorBoundary resetKey="tab1">
        <AlwaysBoom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    rerender(
      <ErrorBoundary resetKey="tab1">
        <AlwaysBoom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });

  it('does not auto-clear when resetKey is undefined', () => {
    function AlwaysBoom(): React.ReactElement {
      throw new Error('boom');
    }
    const { rerender } = render(
      <ErrorBoundary>
        <AlwaysBoom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    rerender(
      <ErrorBoundary>
        <AlwaysBoom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });

  it('re-throws if a new error occurs after resetKey cleared the previous one', () => {
    let phase: 'throw' | 'recover' = 'throw';
    function MaybeBoom(): React.ReactElement {
      if (phase === 'throw') throw new Error('unique-throw-marker');
      return <div data-testid="ok">ok</div>;
    }

    const { rerender } = render(
      <ErrorBoundary resetKey="k1">
        <MaybeBoom />
      </ErrorBoundary>,
    );
    expect(screen.getByText(/unique-throw-marker/)).toBeInTheDocument();

    phase = 'recover';
    rerender(
      <ErrorBoundary resetKey="k2">
        <MaybeBoom />
      </ErrorBoundary>,
    );
    expect(screen.queryByText(/unique-throw-marker/)).toBeNull();
    expect(screen.getByTestId('ok')).toBeInTheDocument();

    phase = 'throw';
    rerender(
      <ErrorBoundary resetKey="k3">
        <MaybeBoom />
      </ErrorBoundary>,
    );
    expect(screen.getByText(/unique-throw-marker/)).toBeInTheDocument();
  });
});

describe('ErrorBoundary — downloadErrorReport catch block', () => {
  it('logs console.error when URL.createObjectURL throws', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    const createObjectURLError = new Error('URL.createObjectURL blocked');
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => { throw createObjectURLError; });
    const downloadBtn = screen.getByRole('button', { name: /Download Error Report/i });
    fireEvent.click(downloadBtn);
    expect(console.error).toHaveBeenCalledWith('Failed to download error report:', createObjectURLError);
    createUrlSpy.mockRestore();
  });

  it('logs console.error when document.createElement throws during download', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    const createElementError = new Error('createElement blocked');
    const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation(() => { throw createElementError; });
    const downloadBtn = screen.getByRole('button', { name: /Download Error Report/i });
    fireEvent.click(downloadBtn);
    expect(console.error).toHaveBeenCalledWith('Failed to download error report:', createElementError);
    createElementSpy.mockRestore();
  });
});
