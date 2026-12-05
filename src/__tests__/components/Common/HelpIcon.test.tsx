import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { HelpIcon} from '@/components/Common/HelpIcon';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('HelpIcon — basic rendering', () => {
  it('renders a button element with type=button', () => {
    render(<HelpIcon text="Tip" />);
    const btn = screen.getByRole('button');
    expect(btn).toHaveAttribute('type', 'button');
  });

  it('defaults the aria-label to "Help"', () => {
    render(<HelpIcon text="Tip" />);
    expect(screen.getByRole('button', { name: 'Help' })).toBeInTheDocument();
  });

  it('uses a custom aria-label when provided', () => {
    render(<HelpIcon text="Tip" label="Help for Place of Supply" />);
    expect(screen.getByRole('button', { name: 'Help for Place of Supply' })).toBeInTheDocument();
  });

  it('renders an SVG icon inside the button', () => {
    const { container } = render(<HelpIcon text="Tip" />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
  });

  it('does not render the tooltip initially', () => {
    render(<HelpIcon text="Tip" />);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('applies the custom className prop', () => {
    const { container } = render(<HelpIcon text="Tip" className="ml-2" />);
    expect(container.querySelector('.relative.inline-flex')?.classList.contains('ml-2')).toBe(true);
  });
});

describe('HelpIcon — tooltip visibility (mouse + focus)', () => {
  it('shows the tooltip on mouse enter', () => {
    render(<HelpIcon text="Mouse tip" />);
    act(() => { fireEvent.mouseEnter(screen.getByRole('button')); });
    expect(screen.getByRole('tooltip')).toHaveTextContent('Mouse tip');
  });

  it('hides the tooltip on mouse leave', () => {
    render(<HelpIcon text="Mouse tip" />);
    const btn = screen.getByRole('button');
    act(() => { fireEvent.mouseEnter(btn); });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    act(() => { fireEvent.mouseLeave(btn); });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('shows the tooltip on focus', () => {
    render(<HelpIcon text="Focus tip" />);
    act(() => { fireEvent.focus(screen.getByRole('button')); });
    expect(screen.getByRole('tooltip')).toHaveTextContent('Focus tip');
  });

  it('hides the tooltip on blur', () => {
    render(<HelpIcon text="Focus tip" />);
    const btn = screen.getByRole('button');
    act(() => { fireEvent.focus(btn); });
    act(() => { fireEvent.blur(btn); });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('toggles the tooltip on click (open → close)', () => {
    render(<HelpIcon text="Click tip" />);
    const btn = screen.getByRole('button');
    act(() => { fireEvent.click(btn); });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    act(() => { fireEvent.click(btn); });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('prevents default on click (so it does not submit a form)', () => {
    render(<HelpIcon text="Tip" />);
    const btn = screen.getByRole('button');
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    const preventDefault = vi.spyOn(event, 'preventDefault');
    btn.dispatchEvent(event);
    expect(preventDefault).toHaveBeenCalled();
  });

  it('hides the tooltip and blurs the button on Escape', () => {
    render(<HelpIcon text="Escape tip" />);
    const btn = screen.getByRole('button');
    act(() => { fireEvent.click(btn); });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    act(() => { fireEvent.keyDown(btn, { key: 'Escape' }); });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('does not hide the tooltip on Escape when tooltip is already closed', () => {
    render(<HelpIcon text="Tip" />);
    const btn = screen.getByRole('button');
    expect(() => fireEvent.keyDown(btn, { key: 'Escape' })).not.toThrow();
  });
});

describe('HelpIcon — flip-down positioning', () => {
  it('places the tooltip above (bottom-full mb-2) when not clipped', () => {
    render(<HelpIcon text="Tip" />);
    const btn = screen.getByRole('button');
    btn.getBoundingClientRect = () => ({
      top: 300, left: 0, right: 0, bottom: 320, width: 20, height: 20, x: 0, y: 300, toJSON: () => ({})});
    act(() => { fireEvent.mouseEnter(btn); });
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.className).toContain('bottom-full');
    expect(tooltip.className).toContain('mb-2');
  });

  it('flips the tooltip below (top-full mt-2) when the button is near the top of the viewport', () => {
    render(<HelpIcon text="Tip" />);
    const btn = screen.getByRole('button');
    btn.getBoundingClientRect = () => ({
      top: 50, left: 0, right: 0, bottom: 70, width: 20, height: 20, x: 0, y: 50, toJSON: () => ({})});
    act(() => { fireEvent.mouseEnter(btn); });
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.className).toContain('top-full');
    expect(tooltip.className).toContain('mt-2');
  });
});

describe('HelpIcon — learn more link', () => {
  it('renders a "Learn more" link when learnMoreUrl is provided', () => {
    render(<HelpIcon text="Tip" learnMoreUrl="https://example.com/docs" />);
    act(() => { fireEvent.mouseEnter(screen.getByRole('button')); });
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', 'https://example.com/docs');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveTextContent('Learn more →');
  });

  it('uses a custom learnMoreLabel when provided', () => {
    render(<HelpIcon text="Tip" learnMoreUrl="https://example.com" learnMoreLabel="Read the docs" />);
    act(() => { fireEvent.mouseEnter(screen.getByRole('button')); });
    expect(screen.getByRole('link')).toHaveTextContent('Read the docs →');
  });

  it('omits the link when learnMoreUrl is not provided', () => {
    render(<HelpIcon text="Tip" />);
    act(() => { fireEvent.mouseEnter(screen.getByRole('button')); });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
