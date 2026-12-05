import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ComingSoonTab from '@/components/smartbill/panels/gst/ComingSoonTab';

const defaultProps = {
  iconBoxGradient: 'from-emerald-50 to-slate-50',
  iconBoxRing: 'ring-emerald-100',
  iconName: 'file-invoice',
  iconColor: 'text-emerald-500',
  title: 'GSTR-1A',
  description: 'Amendment return for GSTR-1.',
  footnote: 'Will be available in a future release.',
};

describe('ComingSoonTab — rendering', () => {
  it('renders the title text', () => {
    render(<ComingSoonTab {...defaultProps} />);
    expect(screen.getByText('GSTR-1A')).toBeInTheDocument();
  });

  it('renders the description text', () => {
    render(<ComingSoonTab {...defaultProps} />);
    expect(screen.getByText('Amendment return for GSTR-1.')).toBeInTheDocument();
  });

  it('renders the footnote text', () => {
    render(<ComingSoonTab {...defaultProps} />);
    expect(screen.getByText('Will be available in a future release.')).toBeInTheDocument();
  });

  it('renders the "Coming soon" badge text', () => {
    render(<ComingSoonTab {...defaultProps} />);
    expect(screen.getByText('Coming soon')).toBeInTheDocument();
  });

  it('renders the FontAwesome icon with the configured name', () => {
    const { container } = render(<ComingSoonTab {...defaultProps} />);
    const icon = container.querySelector('.fa-file-invoice');
    expect(icon).not.toBeNull();
  });

  it('applies the configured icon-box gradient class', () => {
    const { container } = render(<ComingSoonTab {...defaultProps} />);
    const box = container.querySelector('.bg-gradient-to-br');
    expect(box?.className).toContain('from-emerald-50');
    expect(box?.className).toContain('to-slate-50');
  });

  it('applies the configured icon-box ring class', () => {
    const { container } = render(<ComingSoonTab {...defaultProps} />);
    const box = container.querySelector('.bg-gradient-to-br');
    expect(box?.className).toContain('ring-emerald-100');
  });

  it('applies the configured icon color class', () => {
    const { container } = render(<ComingSoonTab {...defaultProps} />);
    const icon = container.querySelector('.fa-file-invoice');
    expect(icon?.className).toContain('text-emerald-500');
  });

  it('honours overridden title/description/footnote', () => {
    render(
      <ComingSoonTab
        {...defaultProps}
        title="GSTR-6"
        description="Input Service Distributor return."
        footnote="Expected Q3 2025."
      />,
    );
    expect(screen.getByText('GSTR-6')).toBeInTheDocument();
    expect(screen.getByText('Input Service Distributor return.')).toBeInTheDocument();
    expect(screen.getByText('Expected Q3 2025.')).toBeInTheDocument();
  });

  it('honours overridden icon name + color', () => {
    const { container } = render(
      <ComingSoonTab
        {...defaultProps}
        iconName="truck-fast"
        iconColor="text-sky-500"
      />,
    );
    const icon = container.querySelector('.fa-truck-fast');
    expect(icon).not.toBeNull();
    expect(icon?.className).toContain('text-sky-500');
  });

  it('renders the clock icon inside the Coming soon badge', () => {
    const { container } = render(<ComingSoonTab {...defaultProps} />);
    const clockIcon = container.querySelector('.fa-clock');
    expect(clockIcon).not.toBeNull();
  });

  it('renders the heading with text-lg font-bold', () => {
    render(<ComingSoonTab {...defaultProps} />);
    const heading = screen.getByText('GSTR-1A');
    expect(heading.tagName).toBe('H3');
    expect(heading.className).toContain('text-lg');
    expect(heading.className).toContain('font-bold');
  });

  it('renders the section as a centered card', () => {
    const { container } = render(<ComingSoonTab {...defaultProps} />);
    const card = container.firstChild as HTMLElement;
    expect(card.className).toContain('text-center');
    expect(card.className).toContain('rounded-2xl');
  });

  it('marks the main icon as aria-hidden', () => {
    const { container } = render(<ComingSoonTab {...defaultProps} />);
    const icon = container.querySelector('.fa-file-invoice');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
  });
});
