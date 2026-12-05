import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Modal from '@/components/Common/Modal';

beforeEach(() => {
  document.body.style.overflow = '';
  document.body.style.paddingRight = '';
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.style.overflow = '';
  document.body.style.paddingRight = '';
});

describe('Modal — open/close state', () => {
  it('renders null by default when no open prop is provided', () => {
    const { container } = render(<Modal onClose={() => {}} title="T">Body</Modal>);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  it('renders the dialog when open=true', () => {
    render(<Modal open onClose={() => {}} title="Hello">Body</Modal>);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('renders the dialog when the legacy isOpen=true prop is used', () => {
    render(<Modal isOpen onClose={() => {}} title="Legacy">Body</Modal>);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('prefers `open` over `isOpen` when both are provided (open=false wins)', () => {
    render(<Modal open={false} isOpen onClose={() => {}} title="T">B</Modal>);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('prefers `open` over `isOpen` when both are provided (open=true wins)', () => {
    render(<Modal open isOpen={false} onClose={() => {}} title="T">B</Modal>);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('treats both open=false and isOpen=false as closed', () => {
    render(<Modal open={false} isOpen={false} onClose={() => {}} title="T">B</Modal>);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Modal — content rendering', () => {
  it('renders the title in the header', () => {
    render(<Modal open onClose={() => {}} title="My Modal Title">Body</Modal>);
    expect(screen.getByText('My Modal Title')).toBeInTheDocument();
  });

  it('renders the children inside the modal body', () => {
    render(<Modal open onClose={() => {}} title="T"><div data-testid="b">Body content</div></Modal>);
    expect(screen.getByTestId('b')).toHaveTextContent('Body content');
  });

  it('renders the close button with an accessible label', () => {
    render(<Modal open onClose={() => {}} title="T">B</Modal>);
    expect(screen.getByRole('button', { name: 'Close dialog' })).toBeInTheDocument();
  });

  it('renders an xmark icon inside the close button', () => {
    render(<Modal open onClose={() => {}} title="T">B</Modal>);
    const btn = screen.getByRole('button', { name: 'Close dialog' });
    expect(btn.querySelector('i.fa-xmark')).not.toBeNull();
  });
});

describe('Modal — onClose triggers', () => {
  it('calls onClose when the close button is clicked', () => {
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T">B</Modal>);
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when the Escape key is pressed (capture phase)', () => {
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T">B</Modal>);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does NOT call onClose when a non-Escape key is pressed', () => {
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T">B</Modal>);
    fireEvent.keyDown(document, { key: 'Enter' });
    fireEvent.keyDown(document, { key: 'Tab' });
    fireEvent.keyDown(document, { key: 'a' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does NOT call onClose on Escape when the modal is closed', () => {
    const onClose = vi.fn();
    render(<Modal open={false} onClose={onClose} title="T">B</Modal>);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('calls onClose when the backdrop is clicked (closeOnBackdrop=true, default)', () => {
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T">B</Modal>);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does NOT call onClose on backdrop click when closeOnBackdrop=false', () => {
    const onClose = vi.fn();
    render(<Modal open closeOnBackdrop={false} onClose={onClose} title="T">B</Modal>);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does NOT call onClose when clicking inside the modal panel', () => {
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T"><div data-testid="inner">Content</div></Modal>);
    fireEvent.click(screen.getByTestId('inner'));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Modal — body scroll lock', () => {
  it('locks body scroll (overflow=hidden) while open', () => {
    document.body.style.overflow = '';
    render(<Modal open onClose={() => {}} title="T">B</Modal>);
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('restores the previous body overflow on unmount', () => {
    document.body.style.overflow = 'scroll';
    const { unmount } = render(<Modal open onClose={() => {}} title="T">B</Modal>);
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('scroll');
  });

  it('does not modify body overflow when closed (open=false, unmountOnClose=true)', () => {
    document.body.style.overflow = '';
    render(<Modal open={false} onClose={() => {}} title="T">B</Modal>);
    expect(document.body.style.overflow).toBe('');
  });

  it('compensates for scrollbar width when one exists', () => {
    const originalInner = window.innerWidth;
    const originalClient = document.documentElement.clientWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1150 });
    try {
      render(<Modal open onClose={() => {}} title="T">B</Modal>);
      expect(document.body.style.paddingRight).toBe('50px');
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInner });
      Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: originalClient });
    }
  });

  it('does not set paddingRight when scrollbarWidth is 0', () => {
    const originalInner = window.innerWidth;
    const originalClient = document.documentElement.clientWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1000 });
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1000 });
    try {
      render(<Modal open onClose={() => {}} title="T">B</Modal>);
      expect(document.body.style.paddingRight).toBe('');
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInner });
      Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: originalClient });
    }
  });
});

describe('Modal — maxWidth presets', () => {
  it.each([
    ['sm', 'max-w-sm'],
    ['md', 'max-w-md'],
    ['lg', 'max-w-lg'],
    ['xl', 'max-w-xl'],
    ['2xl', 'max-w-2xl'],
    ['3xl', 'max-w-3xl'],
    ['4xl', 'max-w-4xl'],
  ] as const)('applies the %s preset class %s', (preset, expected) => {
    render(<Modal open onClose={() => {}} title="T" maxWidth={preset}>B</Modal>);
    const panel = document.body.querySelector('.bg-card') as HTMLElement;
    expect(panel.className).toContain(expected);
  });

  it('defaults to md when maxWidth is omitted', () => {
    render(<Modal open onClose={() => {}} title="T">B</Modal>);
    expect((document.body.querySelector('.bg-card') as HTMLElement).className).toContain('max-w-md');
  });
});

describe('Modal — accessibility', () => {
  it('sets role=dialog on the backdrop container', () => {
    render(<Modal open onClose={() => {}} title="T">B</Modal>);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('sets aria-modal=true on the dialog', () => {
    render(<Modal open onClose={() => {}} title="T">B</Modal>);
    expect(screen.getByRole('dialog').getAttribute('aria-modal')).toBe('true');
  });

  it('sets aria-labelledby pointing to the title element', () => {
    render(<Modal open onClose={() => {}} title="My Title">B</Modal>);
    const dialog = screen.getByRole('dialog');
    const labelledBy = dialog.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)).toHaveTextContent('My Title');
  });

  it('uses the explicit titleId when provided', () => {
    render(<Modal open onClose={() => {}} title="T" titleId="my-title">B</Modal>);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-labelledby')).toBe('my-title');
    expect(document.getElementById('my-title')).toHaveTextContent('T');
  });

  it('generates a stable useId-derived titleId when titleId is omitted', () => {
    render(<Modal open onClose={() => {}} title="T">B</Modal>);
    const labelledBy = screen.getByRole('dialog').getAttribute('aria-labelledby');
    expect(labelledBy).toMatch(/^modal-title-/);
  });

  it('sets aria-hidden=false on the dialog when open', () => {
    render(<Modal open onClose={() => {}} title="T">B</Modal>);
    expect(screen.getByRole('dialog').getAttribute('aria-hidden')).toBe('false');
  });
});

describe('Modal — unmountOnClose=false (preserve state)', () => {
  it('keeps the portal in the DOM (hidden) when unmountOnClose=false and open=false', () => {
    render(<Modal open={false} unmountOnClose={false} onClose={() => {}} title="T">B</Modal>);
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders null when open=false and unmountOnClose=true (default)', () => {
    render(<Modal open={false} onClose={() => {}} title="T">B</Modal>);
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
  });

  it('preserves children state across open/close cycles when unmountOnClose=false', () => {
    function Inner() {
      return <input data-testid="inner-input" defaultValue="saved" />;
    }
    const { rerender } = render(
      <Modal open unmountOnClose={false} onClose={() => {}} title="T"><Inner /></Modal>
    );
    const input = screen.getByTestId('inner-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'edited' } });
    expect(input.value).toBe('edited');
    rerender(
      <Modal open={false} unmountOnClose={false} onClose={() => {}} title="T"><Inner /></Modal>
    );
    rerender(
      <Modal open unmountOnClose={false} onClose={() => {}} title="T"><Inner /></Modal>
    );
    expect((screen.getByTestId('inner-input') as HTMLInputElement).value).toBe('edited');
  });
});

describe('Modal — custom classNames', () => {
  it('applies the className to the modal panel', () => {
    render(<Modal open onClose={() => {}} title="T" className="custom-panel">B</Modal>);
    const panel = document.body.querySelector('.bg-card') as HTMLElement;
    expect(panel.className).toContain('custom-panel');
  });

  it('applies the backdropClassName to the backdrop overlay', () => {
    render(<Modal open onClose={() => {}} title="T" backdropClassName="custom-backdrop">B</Modal>);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    expect(backdrop.className).toContain('custom-backdrop');
  });
});

describe('Modal — portal rendering', () => {
  it('renders the dialog at document.body (not in the render container)', () => {
    const { container } = render(<Modal open onClose={() => {}} title="T">B</Modal>);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
