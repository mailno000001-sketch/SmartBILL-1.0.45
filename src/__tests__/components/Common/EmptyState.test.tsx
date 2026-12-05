import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EmptyState } from '@/components/Common/EmptyState';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EmptyState — title', () => {
  it('renders the title as an h3 heading', () => {
    render(<EmptyState title="No invoices yet" />);
    const heading = screen.getByRole('heading', { level: 3 });
    expect(heading).toHaveTextContent('No invoices yet');
  });

  it('renders the title text exactly as passed', () => {
    render(<EmptyState title="Welcome aboard!" />);
    expect(screen.getByText('Welcome aboard!')).toBeInTheDocument();
  });

  it('renders even when title is an empty string (no crash)', () => {
    const { container } = render(<EmptyState title="" />);
    expect(container.querySelector('.empty-state')).not.toBeNull();
  });
});

describe('EmptyState — description', () => {
  it('renders the description in a paragraph when provided', () => {
    render(<EmptyState title="t" description="Add your first product to begin." />);
    expect(screen.getByText('Add your first product to begin.').tagName).toBe('P');
  });

  it('omits the description block when not provided', () => {
    const { container } = render(<EmptyState title="t" />);
    expect(container.querySelector('.empty-state p')).toBeNull();
  });

  it('omits the description block when description is empty string', () => {
    const { container } = render(<EmptyState title="t" description="" />);
    expect(container.querySelector('.empty-state p')).toBeNull();
  });
});

describe('EmptyState — icon', () => {
  it('renders the icon inside an aria-hidden wrapper when provided', () => {
    render(<EmptyState title="t" icon={<span data-testid="ic">★</span>} />);
    const wrapper = screen.getByTestId('ic').parentElement;
    expect(wrapper).not.toBeNull();
    expect(wrapper?.getAttribute('aria-hidden')).toBe('true');
  });

  it('omits the icon wrapper when not provided', () => {
    const { container } = render(<EmptyState title="t" />);
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it('renders arbitrary React nodes in the icon slot', () => {
    render(
      <EmptyState
        title="t"
        icon={
          <>
            <span data-testid="a">A</span>
            <span data-testid="b">B</span>
          </>
        }
      />
    );
    expect(screen.getByTestId('a')).toBeInTheDocument();
    expect(screen.getByTestId('b')).toBeInTheDocument();
  });
});

describe('EmptyState — action', () => {
  it('renders the action element when provided', () => {
    render(<EmptyState title="t" action={<button>Add Product</button>} />);
    expect(screen.getByRole('button', { name: 'Add Product' })).toBeInTheDocument();
  });

  it('clicking the action triggers the onClick handler', () => {
    const onClick = vi.fn();
    render(<EmptyState title="t" action={<button onClick={onClick}>Click me</button>} />);
    fireEvent.click(screen.getByRole('button', { name: 'Click me' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('omits the action slot when not provided', () => {
    const { container } = render(<EmptyState title="t" />);
    expect(container.querySelector('.empty-state .mt-2')).toBeNull();
  });
});

describe('EmptyState — className + composition', () => {
  it('applies the className prop in addition to defaults', () => {
    const { container } = render(<EmptyState title="t" className="my-custom" />);
    const root = container.querySelector('.empty-state');
    expect(root?.classList.contains('my-custom')).toBe(true);
    expect(root?.classList.contains('flex')).toBe(true);
    expect(root?.classList.contains('flex-col')).toBe(true);
    expect(root?.classList.contains('items-center')).toBe(true);
    expect(root?.classList.contains('justify-center')).toBe(true);
    expect(root?.classList.contains('text-center')).toBe(true);
  });

  it('merges className correctly (tailwind-merge: conflicting classes override defaults)', () => {
    const { container } = render(<EmptyState title="t" className="py-20" />);
    const root = container.querySelector('.empty-state');
    expect(root?.classList.contains('py-20')).toBe(true);
    expect(root?.classList.contains('py-12')).toBe(false);
  });

  it('renders the root with the empty-state sentinel class', () => {
    const { container } = render(<EmptyState title="t" />);
    expect(container.querySelector('.empty-state')).not.toBeNull();
  });

  it('renders icon, title, description, and action together', () => {
    render(
      <EmptyState
        title="No products yet"
        description="Add your first product to start creating invoices."
        icon={<span data-testid="ic">📦</span>}
        action={<button>Add Product</button>}
      />
    );
    expect(screen.getByTestId('ic')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('No products yet');
    expect(screen.getByText(/Add your first product/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Product' })).toBeInTheDocument();
  });
});
