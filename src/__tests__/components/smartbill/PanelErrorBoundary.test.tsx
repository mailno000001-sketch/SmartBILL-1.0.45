import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { PanelErrorBoundary } from '@/components/smartbill/PanelErrorBoundary';

function Boom({ message = 'panel-boom' }: { message?: string }): React.ReactElement {
  throw new Error(message);
}

function Quiet(): React.ReactElement {
  return <div data-testid="quiet">panel content</div>;
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('PanelErrorBoundary — happy path', () => {
  it('renders children when no error is thrown', () => {
    const { container } = render(
      <PanelErrorBoundary panelName="Dashboard">
        <Quiet />
      </PanelErrorBoundary>,
    );
    expect(container.querySelector('[data-testid="quiet"]')).not.toBeNull();
  });

  it('renders multiple children when nothing throws', () => {
    const { container } = render(
      <PanelErrorBoundary panelName="Dashboard">
        <span>one</span>
        <span>two</span>
      </PanelErrorBoundary>,
    );
    expect(container.textContent).toContain('one');
    expect(container.textContent).toContain('two');
  });
});

describe('PanelErrorBoundary — error catching', () => {
  it('renders the fallback UI when a child throws', () => {
    render(
      <PanelErrorBoundary panelName="Dashboard">
        <Boom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveAttribute('aria-live', 'assertive');
  });

  it('includes the panelName in the fallback copy', () => {
    render(
      <PanelErrorBoundary panelName="Sales Register">
        <Boom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByText(/Sales Register panel encountered an error/)).toBeInTheDocument();
  });

  it('logs the caught error to console.error with the panelName prefix', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <PanelErrorBoundary panelName="Settings">
        <Boom message="specific panel error" />
      </PanelErrorBoundary>,
    );
    const ourCall = errSpy.mock.calls.find(
      (args) =>
        typeof args[0] === 'string' &&
        args[0].includes('[PanelErrorBoundary]') &&
        args[0].includes('Settings') &&
        args[1] instanceof Error,
    );
    expect(ourCall).toBeDefined();
    expect((ourCall![1] as Error).message).toBe('specific panel error');
    const errorInfo = ourCall![2] as { componentStack?: unknown } | undefined;
    expect(errorInfo).toBeDefined();
    expect(typeof errorInfo?.componentStack).toBe('string');
    expect((errorInfo?.componentStack as string).length).toBeGreaterThan(0);
  });

  it('renders the Try Again button', () => {
    render(
      <PanelErrorBoundary panelName="Dashboard">
        <Boom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeInTheDocument();
  });
});

describe('PanelErrorBoundary — recovery', () => {
  it('Try Again clears the error state and re-renders children', () => {
    let phase: 'throw' | 'recover' = 'throw';
    function MaybeBoom(): React.ReactElement {
      if (phase === 'throw') throw new Error('panel-boom');
      return <div data-testid="recovered">recovered</div>;
    }

    render(
      <PanelErrorBoundary panelName="Dashboard">
        <MaybeBoom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    phase = 'recover';
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(screen.getByTestId('recovered')).toBeInTheDocument();
  });
});

describe('PanelErrorBoundary — resetKey auto-recovery', () => {
  it('clears the error when resetKey changes (after an error)', () => {
    let phase: 'throw' | 'recover' = 'throw';
    function MaybeBoom(): React.ReactElement {
      if (phase === 'throw') throw new Error('panel-boom');
      return <div data-testid="ok">ok</div>;
    }

    const { rerender } = render(
      <PanelErrorBoundary panelName="Dashboard" resetKey="k1">
        <MaybeBoom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    phase = 'recover';
    rerender(
      <PanelErrorBoundary panelName="Dashboard" resetKey="k2">
        <MaybeBoom />
      </PanelErrorBoundary>,
    );
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(screen.getByTestId('ok')).toBeInTheDocument();
  });

  it('does NOT auto-clear when resetKey stays the same', () => {
    function AlwaysBoom(): React.ReactElement {
      throw new Error('always');
    }
    const { rerender } = render(
      <PanelErrorBoundary panelName="Dashboard" resetKey="k1">
        <AlwaysBoom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    rerender(
      <PanelErrorBoundary panelName="Dashboard" resetKey="k1">
        <AlwaysBoom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });

  it('does NOT auto-clear when resetKey is undefined', () => {
    function AlwaysBoom(): React.ReactElement {
      throw new Error('always');
    }
    const { rerender } = render(
      <PanelErrorBoundary panelName="Dashboard">
        <AlwaysBoom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    rerender(
      <PanelErrorBoundary panelName="Dashboard">
        <AlwaysBoom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });

  it('re-throws if a new error occurs after resetKey cleared the previous one', () => {
    let phase: 'throw' | 'recover' = 'throw';
    function MaybeBoom(): React.ReactElement {
      if (phase === 'throw') throw new Error('panel-boom-marker');
      return <div data-testid="ok">ok</div>;
    }

    const { rerender } = render(
      <PanelErrorBoundary panelName="Dashboard" resetKey="k1">
        <MaybeBoom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    phase = 'recover';
    rerender(
      <PanelErrorBoundary panelName="Dashboard" resetKey="k2">
        <MaybeBoom />
      </PanelErrorBoundary>,
    );
    expect(screen.queryByText('Something went wrong')).toBeNull();
    expect(screen.getByTestId('ok')).toBeInTheDocument();

    phase = 'throw';
    rerender(
      <PanelErrorBoundary panelName="Dashboard" resetKey="k3">
        <MaybeBoom />
      </PanelErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });
});

describe('PanelErrorBoundary — default export', () => {
  it('exports PanelErrorBoundary as default', async () => {
    const mod = await import('@/components/smartbill/PanelErrorBoundary');
    expect(mod.default).toBe(mod.PanelErrorBoundary);
  });
});
