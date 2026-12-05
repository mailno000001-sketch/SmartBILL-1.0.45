import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import Toaster from '@/components/smartbill/Toaster';
import type { Toast } from '@/types';

function makeToast(overrides: Partial<Toast> = {}): Toast {
  return {
    id: Math.floor(Math.random() * 1e9),
    message: 'Saved successfully',
    type: 'success',
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('Toaster — empty state', () => {
  it('always mounts the aria-live region (even when queue is empty) for SR subscription', () => {
    const { container } = render(
      <Toaster toastQueue={[]} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />,
    );
    expect(container.firstChild).not.toBeNull();
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper).toHaveAttribute('aria-live', 'polite');
    expect(wrapper).toHaveAttribute('aria-atomic', 'true');
    expect(wrapper.children).toHaveLength(0);
  });
});

describe('Toaster — basic rendering', () => {
  it('renders one toast div per queue entry', () => {
    const queue: Toast[] = [
      makeToast({ id: 1, message: 'one' }),
      makeToast({ id: 2, message: 'two' }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    expect(screen.getByText('one')).toBeInTheDocument();
    expect(screen.getByText('two')).toBeInTheDocument();
  });

  it('the container has aria-live=polite + aria-atomic=true', () => {
    const queue: Toast[] = [makeToast()];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    const live = screen.getByText('Saved successfully').closest('.toast-overlay');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveAttribute('aria-atomic', 'true');
  });

  it('renders the toast message in a span', () => {
    const queue: Toast[] = [makeToast({ message: 'specific toast text' })];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    const span = screen.getByText('specific toast text');
    expect(span.tagName).toBe('SPAN');
  });
});

describe('Toaster — toast type → role + class', () => {
  it('uses role=alert for error toasts', () => {
    const queue: Toast[] = [makeToast({ type: 'error', message: 'boom' })];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    const alert = screen.getByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(alert.className).toContain('bg-[var(--sb-danger)]');
  });

  it('uses role=status for non-error toasts (severity CSS + SR announcement)', () => {
    const queue: Toast[] = [makeToast({ type: 'success', message: 'ok' })];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    expect(screen.queryByRole('alert')).toBeNull();
    const status = screen.getByRole('status');
    expect(status).toBeInTheDocument();
    expect(status.className).toContain('bg-[var(--sb-success)]');
    expect(screen.getByText('ok')).toBeInTheDocument();
  });

  it('applies the warning palette to warning toasts', () => {
    const queue: Toast[] = [makeToast({ type: 'warning', message: 'warn' })];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    const toastDiv = screen.getByText('warn').parentElement;
    expect(toastDiv).not.toBeNull();
    expect(toastDiv!.className).toContain('bg-[var(--sb-warning)]');
  });

  it('applies the info palette to info toasts', () => {
    const queue: Toast[] = [makeToast({ type: 'info', message: 'info-msg' })];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    const toastDiv = screen.getByText('info-msg').parentElement;
    expect(toastDiv!.className).toContain('bg-[var(--sb-info)]');
  });

  it('applies the default secondary palette for unknown types', () => {
    const queue: Toast[] = [makeToast({ type: 'unknown' as unknown as Toast['type'] })];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    const toastDiv = screen.getByText('Saved successfully').parentElement;
    expect(toastDiv!.className).toContain('bg-[var(--secondary)]');
  });
});

describe('Toaster — dismiss all button', () => {
  it('does not render the "Dismiss all" button when there is only one toast', () => {
    const queue: Toast[] = [makeToast()];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Dismiss all/i })).toBeNull();
  });

  it('renders the "Dismiss all" button with the toast count when queue > 1', () => {
    const queue: Toast[] = [
      makeToast({ id: 1 }),
      makeToast({ id: 2 }),
      makeToast({ id: 3 }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /Dismiss all/i });
    expect(btn.textContent).toContain('3');
  });

  it('calls dismissAllToasts when "Dismiss all" is clicked', () => {
    const dismissAllToasts = vi.fn();
    const queue: Toast[] = [makeToast({ id: 1 }), makeToast({ id: 2 })];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={dismissAllToasts} />);
    fireEvent.click(screen.getByRole('button', { name: /Dismiss all/i }));
    expect(dismissAllToasts).toHaveBeenCalledTimes(1);
  });
});

describe('Toaster — Retry/action button (any type + retryAction)', () => {
  it('renders a Retry button when type=error and retryAction is provided', () => {
    const retryAction = vi.fn();
    const queue: Toast[] = [
      makeToast({ type: 'error', message: 'failed', retryAction }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('renders the action button for ANY toast type with a retryAction (UX-REVIEW FIX: the SW update prompt is an info toast and MUST show its Reload button)', () => {
    const retryAction = vi.fn();
    const queue: Toast[] = [
      makeToast({ type: 'info', message: 'A new version is ready', retryAction, retryLabel: 'Reload' }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('does NOT render a Retry button when retryAction is missing (even for errors)', () => {
    const queue: Toast[] = [makeToast({ type: 'error', message: 'no-retry' })];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('calls dismissToast + retryAction when Retry is clicked', () => {
    const retryAction = vi.fn();
    const dismissToast = vi.fn();
    const queue: Toast[] = [
      makeToast({ id: 42, type: 'error', message: 'fail', retryAction }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={dismissToast} dismissAllToasts={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(dismissToast).toHaveBeenCalledWith(42);
    expect(retryAction).toHaveBeenCalledTimes(1);
  });

  it('swallows errors thrown by retryAction (does not crash)', () => {
    const retryAction = vi.fn(() => {
      throw new Error('retry-boom');
    });
    const dismissToast = vi.fn();
    const queue: Toast[] = [
      makeToast({ id: 42, type: 'error', message: 'fail', retryAction }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={dismissToast} dismissAllToasts={vi.fn()} />);
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Retry' }))).not.toThrow();
    expect(retryAction).toHaveBeenCalledTimes(1);
    expect(dismissToast).toHaveBeenCalledWith(42);
  });
});

describe('Toaster — Dismiss button (persistent only)', () => {
  it('renders a Dismiss button when persistent=true', () => {
    const queue: Toast[] = [
      makeToast({ type: 'info', message: 'persistent', persistent: true }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
  });

  it('does NOT render a Dismiss button when persistent=false (default)', () => {
    const queue: Toast[] = [makeToast({ type: 'info', persistent: false })];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('calls dismissToast with the toast id when Dismiss is clicked', () => {
    const dismissToast = vi.fn();
    const queue: Toast[] = [
      makeToast({ id: 99, type: 'info', persistent: true }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={dismissToast} dismissAllToasts={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(dismissToast).toHaveBeenCalledWith(99);
  });
});

describe('Toaster — Undo button (undoAction only)', () => {
  it('renders an Undo button when undoAction is provided', () => {
    const undoAction = vi.fn();
    const queue: Toast[] = [
      makeToast({ type: 'info', message: 'deleted', undoAction }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('uses undoLabel as the button text + aria-label when provided', () => {
    const undoAction = vi.fn();
    const queue: Toast[] = [
      makeToast({ type: 'info', message: 'deleted', undoAction, undoLabel: 'Restore' }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />);
    const btn = screen.getByRole('button', { name: 'Restore' });
    expect(btn.textContent).toBe('Restore');
  });

  it('calls dismissToast + undoAction when Undo is clicked', () => {
    const undoAction = vi.fn();
    const dismissToast = vi.fn();
    const queue: Toast[] = [
      makeToast({ id: 7, type: 'info', message: 'deleted', undoAction }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={dismissToast} dismissAllToasts={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(dismissToast).toHaveBeenCalledWith(7);
    expect(undoAction).toHaveBeenCalledTimes(1);
  });

  it('swallows errors thrown by undoAction (does not crash)', () => {
    const undoAction = vi.fn(() => {
      throw new Error('undo-boom');
    });
    const dismissToast = vi.fn();
    const queue: Toast[] = [
      makeToast({ id: 7, type: 'info', message: 'deleted', undoAction }),
    ];
    render(<Toaster toastQueue={queue} dismissToast={dismissToast} dismissAllToasts={vi.fn()} />);
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Undo' }))).not.toThrow();
    expect(undoAction).toHaveBeenCalledTimes(1);
    expect(dismissToast).toHaveBeenCalledWith(7);
  });
});

describe('Toaster — pause/resume wiring (hover + focus events)', () => {
  function renderWithPause(queue: Toast[]) {
    const pauseToast = vi.fn();
    const resumeToast = vi.fn();
    render(
      <Toaster
        toastQueue={queue}
        dismissToast={vi.fn()}
        dismissAllToasts={vi.fn()}
        pauseToast={pauseToast}
        resumeToast={resumeToast}
      />,
    );
    return { pauseToast, resumeToast };
  }

  function toastDivFor(message: string): HTMLElement {
    const span = screen.getByText(message);
    const div = span.parentElement;
    expect(div).not.toBeNull();
    return div as HTMLElement;
  }

  it('mouseEnter on a toast calls pauseToast with that toast id', () => {
    const { pauseToast } = renderWithPause([makeToast({ id: 11, message: 'hoverable' })]);
    fireEvent.mouseEnter(toastDivFor('hoverable'));
    expect(pauseToast).toHaveBeenCalledTimes(1);
    expect(pauseToast).toHaveBeenCalledWith(11);
  });

  it('mouseLeave on a toast calls resumeToast with that toast id', () => {
    const { resumeToast } = renderWithPause([makeToast({ id: 12, message: 'leaveable' })]);
    fireEvent.mouseLeave(toastDivFor('leaveable'));
    expect(resumeToast).toHaveBeenCalledTimes(1);
    expect(resumeToast).toHaveBeenCalledWith(12);
  });

  it('focus on a toast calls pauseToast (keyboard users reading the toast)', () => {
    const { pauseToast } = renderWithPause([makeToast({ id: 13, message: 'focusable' })]);
    fireEvent.focus(toastDivFor('focusable'));
    expect(pauseToast).toHaveBeenCalledWith(13);
  });

  it('blur on a toast calls resumeToast', () => {
    const { resumeToast } = renderWithPause([makeToast({ id: 14, message: 'blurable' })]);
    fireEvent.blur(toastDivFor('blurable'));
    expect(resumeToast).toHaveBeenCalledWith(14);
  });

  it('pause/resume fire for the exact toast hovered when several are queued', () => {
    const { pauseToast } = renderWithPause([
      makeToast({ id: 21, message: 'first' }),
      makeToast({ id: 22, message: 'second' }),
    ]);
    fireEvent.mouseEnter(toastDivFor('second'));
    expect(pauseToast).toHaveBeenCalledTimes(1);
    expect(pauseToast).toHaveBeenCalledWith(22);
  });
});

describe('Toaster — pause-on-window-blur / resume-on-focus', () => {
  it('window blur pauses EVERY toast in the queue', () => {
    const pauseToast = vi.fn();
    render(
      <Toaster
        toastQueue={[makeToast({ id: 31, message: 'a' }), makeToast({ id: 32, message: 'b' })]}
        dismissToast={vi.fn()}
        dismissAllToasts={vi.fn()}
        pauseToast={pauseToast}
        resumeToast={vi.fn()}
      />,
    );
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(pauseToast).toHaveBeenCalledTimes(2);
    expect(pauseToast).toHaveBeenCalledWith(31);
    expect(pauseToast).toHaveBeenCalledWith(32);
  });

  it('window focus resumes EVERY toast in the queue', () => {
    const resumeToast = vi.fn();
    render(
      <Toaster
        toastQueue={[makeToast({ id: 41, message: 'a' }), makeToast({ id: 42, message: 'b' })]}
        dismissToast={vi.fn()}
        dismissAllToasts={vi.fn()}
        pauseToast={vi.fn()}
        resumeToast={resumeToast}
      />,
    );
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(resumeToast).toHaveBeenCalledTimes(2);
    expect(resumeToast).toHaveBeenCalledWith(41);
    expect(resumeToast).toHaveBeenCalledWith(42);
  });

  it('the blur/focus listeners are removed on unmount (no late pause calls)', () => {
    const pauseToast = vi.fn();
    const { unmount } = render(
      <Toaster
        toastQueue={[makeToast({ id: 51, message: 'gone' })]}
        dismissToast={vi.fn()}
        dismissAllToasts={vi.fn()}
        pauseToast={pauseToast}
        resumeToast={vi.fn()}
      />,
    );
    unmount();
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(pauseToast).not.toHaveBeenCalled();
  });
});

describe('Toaster — graceful degradation without pause/resume props', () => {
  it('renders toasts and ignores window blur/focus (props are optional)', () => {
    const { container } = render(
      <Toaster toastQueue={[makeToast({ id: 61, message: 'plain' })]} dismissToast={vi.fn()} dismissAllToasts={vi.fn()} />,
    );
    expect(screen.getByText('plain')).toBeInTheDocument();
    expect(() => {
      act(() => {
        window.dispatchEvent(new Event('blur'));
        window.dispatchEvent(new Event('focus'));
      });
    }).not.toThrow();
    expect(container.firstChild).not.toBeNull();
  });
});
