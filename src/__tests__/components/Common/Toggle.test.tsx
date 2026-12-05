import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { Toggle } from '@/components/Common/Toggle';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Toggle — switch semantics', () => {
  it('renders an ARIA switch input', () => {
    render(<Toggle checked={false} onChange={() => {}} aria-label="Test switch" />);
    expect(screen.getByRole('switch', { name: 'Test switch' })).toBeInTheDocument();
  });

  it('exposes explicit aria-checked (true when checked)', () => {
    render(<Toggle checked={true} onChange={() => {}} aria-label="On switch" />);
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  });

  it('exposes explicit aria-checked (false when unchecked)', () => {
    render(<Toggle checked={false} onChange={() => {}} aria-label="Off switch" />);
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  });

  it('invokes onChange with the next state on click', () => {
    const onChange = vi.fn();
    render(<Toggle checked={false} onChange={onChange} aria-label="Click switch" />);
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('invokes onChange(false) when clicked while checked', () => {
    const onChange = vi.fn();
    render(<Toggle checked={true} onChange={onChange} aria-label="Unclick switch" />);
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

describe('Toggle — visual track + states', () => {
  it('hides the visual track from assistive tech (aria-hidden)', () => {
    const { container } = render(<Toggle checked={false} onChange={() => {}} />);
    const track = container.querySelector('div[aria-hidden="true"]');
    expect(track).not.toBeNull();
  });

  it('applies the visible focus treatment classes (2px theme ring)', () => {
    const { container } = render(<Toggle checked={false} onChange={() => {}} />);
    const track = container.querySelector('div[aria-hidden="true"]');
    expect(track?.className).toContain('peer-focus-visible:ring-2');
    expect(track?.className).toContain('peer-focus-visible:ring-ring');
  });

  it('applies the disabled state (opacity + cursor)', () => {
    const { container } = render(<Toggle checked={false} onChange={() => {}} disabled />);
    const track = container.querySelector('div[aria-hidden="true"]');
    expect(track?.className).toContain('peer-disabled:opacity-50');
    expect(track?.className).toContain('peer-disabled:cursor-not-allowed');
    expect(screen.getByRole('switch')).toBeDisabled();
  });

  it('reflects the checked track state', () => {
    const { container } = render(<Toggle checked={true} onChange={() => {}} />);
    const track = container.querySelector('div[aria-hidden="true"]');
    expect(track?.className).toContain('peer-checked:bg-primary');
  });
});
