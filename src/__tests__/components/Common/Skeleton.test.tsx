import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import { Skeleton } from '@/components/Common/Skeleton';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Skeleton — default rendering', () => {
  it('renders 5 rows by default', () => {
    const { container } = render(<Skeleton />);
    const rows = container.querySelectorAll('.gap-px');
    expect(rows).toHaveLength(5);
  });

  it('renders 6 columns per row by default', () => {
    const { container } = render(<Skeleton />);
    const firstRow = container.querySelector('.gap-px') as HTMLElement;
    expect(firstRow.querySelectorAll('.flex-1')).toHaveLength(6);
  });

  it('renders a header row separate from the body rows', () => {
    const { container } = render(<Skeleton />);
    const header = container.querySelector('.h-10');
    expect(header).not.toBeNull();
    const root = container.querySelector('.card') as HTMLElement;
    expect(root.firstChild).toBe(header);
  });

  it('renders the root container with animate-pulse', () => {
    const { container } = render(<Skeleton />);
    expect(container.querySelector('.card')?.classList.contains('animate-pulse')).toBe(true);
  });

  it('marks the root container with aria-hidden=true (decorative)', () => {
    const { container } = render(<Skeleton />);
    expect(container.querySelector('.card')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('uses the card utility classes on the root', () => {
    const { container } = render(<Skeleton />);
    const root = container.querySelector('.card');
    expect(root?.classList.contains('card')).toBe(true);
    expect(root?.classList.contains('p-0')).toBe(true);
    expect(root?.classList.contains('overflow-hidden')).toBe(true);
  });
});

describe('Skeleton — custom rows + cols', () => {
  it('renders the given number of rows when rows is provided', () => {
    const { container } = render(<Skeleton rows={3} />);
    expect(container.querySelectorAll('.gap-px')).toHaveLength(3);
  });

  it('renders 0 body rows when rows=0', () => {
    const { container } = render(<Skeleton rows={0} />);
    expect(container.querySelectorAll('.gap-px')).toHaveLength(0);
    expect(container.querySelector('.h-10')).not.toBeNull();
  });

  it('renders the given number of cols when cols is provided', () => {
    const { container } = render(<Skeleton cols={4} />);
    const firstRow = container.querySelector('.gap-px') as HTMLElement;
    expect(firstRow.querySelectorAll('.flex-1')).toHaveLength(4);
  });

  it('renders 0 cells per row when cols=0', () => {
    const { container } = render(<Skeleton cols={0} />);
    const firstRow = container.querySelector('.gap-px') as HTMLElement;
    expect(firstRow.querySelectorAll('.flex-1')).toHaveLength(0);
  });

  it('renders a large grid (10 rows x 8 cols)', () => {
    const { container } = render(<Skeleton rows={10} cols={8} />);
    expect(container.querySelectorAll('.gap-px')).toHaveLength(10);
    const firstRow = container.querySelector('.gap-px') as HTMLElement;
    expect(firstRow.querySelectorAll('.flex-1')).toHaveLength(8);
  });

  it('renders 1 row and 1 column', () => {
    const { container } = render(<Skeleton rows={1} cols={1} />);
    const rows = container.querySelectorAll('.gap-px');
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelectorAll('.flex-1')).toHaveLength(1);
  });
});

describe('Skeleton — cell classes', () => {
  it('applies bg-muted + rounded + h-12 + flex-1 to each cell', () => {
    const { container } = render(<Skeleton rows={1} cols={1} />);
    const cell = container.querySelector('.flex-1') as HTMLElement;
    expect(cell.classList.contains('bg-muted')).toBe(true);
    expect(cell.classList.contains('rounded')).toBe(true);
    expect(cell.classList.contains('h-12')).toBe(true);
    expect(cell.classList.contains('flex-1')).toBe(true);
  });

  it('renders each row with the gap-px class (parent gap, not per-cell margin)', () => {
    const { container } = render(<Skeleton rows={1} cols={2} />);
    const row = container.querySelector('.gap-px') as HTMLElement;
    expect(row.classList.contains('gap-px')).toBe(true);
  });

  it('renders each row with border-b + border-muted', () => {
    const { container } = render(<Skeleton rows={2} cols={2} />);
    const rows = container.querySelectorAll('.gap-px');
    rows.forEach(row => {
      expect(row.classList.contains('border-b')).toBe(true);
      expect(row.classList.contains('border-muted')).toBe(true);
    });
  });
});

describe('Skeleton — header', () => {
  it('renders the header with h-10 + bg-muted + border-b', () => {
    const { container } = render(<Skeleton />);
    const header = container.querySelector('.h-10') as HTMLElement;
    expect(header.classList.contains('h-10')).toBe(true);
    expect(header.classList.contains('bg-muted')).toBe(true);
    expect(header.classList.contains('border-b')).toBe(true);
    expect(header.classList.contains('border-muted')).toBe(true);
  });

  it('renders the header even when rows=0', () => {
    const { container } = render(<Skeleton rows={0} cols={0} />);
    expect(container.querySelector('.h-10')).not.toBeNull();
  });
});

describe('Skeleton — keys', () => {
  it('uses index-based keys for rows (no duplicate key warnings)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Skeleton rows={5} cols={6} />);
    const keyWarnings = spy.mock.calls.filter(call =>
      typeof call[0] === 'string' && call[0].includes('unique "key"')
    );
    expect(keyWarnings).toHaveLength(0);
    spy.mockRestore();
  });

  it('uses index-based keys for cells within rows (no duplicate key warnings)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Skeleton rows={3} cols={4} />);
    const keyWarnings = spy.mock.calls.filter(call =>
      typeof call[0] === 'string' && call[0].includes('unique "key"')
    );
    expect(keyWarnings).toHaveLength(0);
    spy.mockRestore();
  });
});

describe('Skeleton — composition', () => {
  it('renders the full structure: card > [header, rows...] > cells', () => {
    const { container } = render(<Skeleton rows={2} cols={3} />);
    const root = container.querySelector('.card') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.children[0].classList.contains('h-10')).toBe(true);
    expect(root.children).toHaveLength(3); 
    for (let i = 1; i < 3; i++) {
      expect(root.children[i].querySelectorAll('.flex-1')).toHaveLength(3);
    }
  });

  it('renders nothing in the header (it is purely decorative)', () => {
    const { container } = render(<Skeleton />);
    const header = container.querySelector('.h-10') as HTMLElement;
    expect(header.children).toHaveLength(0);
  });
});
