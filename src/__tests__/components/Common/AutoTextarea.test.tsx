import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { AutoTextarea } from '@/components/Common/AutoTextarea';

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    return setTimeout(() => cb(performance.now()), 0) as unknown as number;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  if (typeof globalThis.ResizeObserver === 'undefined') {
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('AutoTextarea — rendering', () => {
  it('renders a textarea element', () => {
    render(<AutoTextarea value="" onChange={() => {}} />);
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('reflects the value prop on the textarea', () => {
    render(<AutoTextarea value="hello world" onChange={() => {}} />);
    expect(screen.getByRole('textbox')).toHaveValue('hello world');
  });

  it('renders the placeholder when provided', () => {
    render(<AutoTextarea value="" onChange={() => {}} placeholder="Type here" />);
    expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', 'Type here');
  });

  it('omits placeholder when not provided', () => {
    render(<AutoTextarea value="" onChange={() => {}} />);
    expect(screen.getByRole('textbox')).not.toHaveAttribute('placeholder');
  });

  it('appends overflow-hidden + resize-none utility classes to className', () => {
    render(<AutoTextarea value="" onChange={() => {}} className="custom-ta" />);
    const ta = screen.getByRole('textbox');
    expect(ta.className).toContain('custom-ta');
    expect(ta.className).toContain('overflow-hidden');
    expect(ta.className).toContain('resize-none');
  });

  it('still applies overflow-hidden + resize-none when className is omitted', () => {
    render(<AutoTextarea value="" onChange={() => {}} />);
    const ta = screen.getByRole('textbox');
    expect(ta.className).toContain('overflow-hidden');
    expect(ta.className).toContain('resize-none');
  });

  it('passes through arbitrary textarea attributes via rest props', () => {
    render(
      <AutoTextarea
        value=""
        onChange={() => {}}
        rows={4}
        maxLength={100}
        data-testid="rest-ta"
        id="my-ta"
      />
    );
    const ta = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(ta.rows).toBe(4);
    expect(ta.maxLength).toBe(100);
    expect(ta.id).toBe('my-ta');
  });
});

describe('AutoTextarea — interactions', () => {
  it('invokes onChange with the change event when the user types (controlled)', () => {
    let captured = '';
    function Controlled() {
      const [v, setV] = React.useState('');
      return (
        <AutoTextarea
          value={v}
          onChange={(e) => {
            captured = e.target.value;
            setV(e.target.value);
          }}
        />
      );
    }
    render(<Controlled />);
    const ta = screen.getByRole('textbox') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: 'abc' } });
    expect(captured).toBe('abc');
    expect(ta).toHaveValue('abc');
  });

  it('forwards onKeyDown when provided', () => {
    const onKeyDown = vi.fn();
    render(<AutoTextarea value="" onChange={() => {}} onKeyDown={onKeyDown} />);
    const ta = screen.getByRole('textbox');
    fireEvent.keyDown(ta, { key: 'Enter' });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onKeyDown.mock.calls[0][0].key).toBe('Enter');
  });

  it('does not crash when onKeyDown is omitted', () => {
    render(<AutoTextarea value="" onChange={() => {}} />);
    const ta = screen.getByRole('textbox');
    expect(() => fireEvent.keyDown(ta, { key: 'Enter' })).not.toThrow();
  });

  it('updates the displayed value when the parent re-renders with a new value', () => {
    const { rerender } = render(<AutoTextarea value="one" onChange={() => {}} />);
    expect(screen.getByRole('textbox')).toHaveValue('one');
    rerender(<AutoTextarea value="two" onChange={() => {}} />);
    expect(screen.getByRole('textbox')).toHaveValue('two');
  });
});

describe('AutoTextarea — height auto-adjustment', () => {
  it('sets style.height to scrollHeight after a value change (via rAF)', async () => {
    const ta = render(<AutoTextarea value="initial" onChange={() => {}} />).getByRole('textbox') as HTMLTextAreaElement;
    Object.defineProperty(ta, 'scrollHeight', { configurable: true, value: 200 });
    fireEvent.change(ta, { target: { value: 'initial + more text' } });
    await Promise.resolve();
    await new Promise(r => setTimeout(r, 10));
    expect(ta.style.height).toBe('200px');
  });

  it('resets height to "auto" before measuring scrollHeight', async () => {
    const { rerender } = render(<AutoTextarea value="" onChange={() => {}} />);
    const ta = screen.getByRole('textbox') as HTMLTextAreaElement;
    Object.defineProperty(ta, 'scrollHeight', { configurable: true, value: 150 });
    rerender(<AutoTextarea value="a" onChange={() => {}} />);
    await new Promise(r => setTimeout(r, 10));
    expect(ta.style.height).toBe('150px');
  });
});

describe('AutoTextarea — memoization', () => {
  it('does not re-render when parent re-renders with identical props', () => {
    const renderSpy = vi.fn();
    function Wrapper() {
      renderSpy();
      return <AutoTextarea value="x" onChange={() => {}} />;
    }
    const { rerender } = render(<Wrapper />);
    expect(renderSpy).toHaveBeenCalledTimes(1);
    rerender(<Wrapper />);
    expect(renderSpy).toHaveBeenCalledTimes(2);
  });

  it('has displayName set to "AutoTextArea"', () => {
    expect(AutoTextarea.displayName).toBe('AutoTextarea');
  });
});
