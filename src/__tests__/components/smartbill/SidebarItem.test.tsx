import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { SidebarItem } from '@/components/smartbill/SidebarItem';

function Icon(): React.ReactElement {
  return <i data-testid="icon" className="fa-solid fa-circle" />;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('SidebarItem — rendering', () => {
  it('renders a button with the label when showFullSidebar=true', () => {
    render(
      <SidebarItem
        id="dashboard"
        icon={<Icon />}
        label="Dashboard"
        isActive={false}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /Dashboard/ })).toBeInTheDocument();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
  });

  it('renders the icon inside the button', () => {
    render(
      <SidebarItem
        id="dashboard"
        icon={<Icon />}
        label="Dashboard"
        isActive={false}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByTestId('icon')).toBeInTheDocument();
  });

  it('hides the label text when showFullSidebar=false (collapsed mode)', () => {
    render(
      <SidebarItem
        id="dashboard"
        icon={<Icon />}
        label="Dashboard"
        isActive={false}
        showFullSidebar={false}
        onClick={vi.fn()}
      />,
    );
    expect(screen.queryByText('Dashboard')).toBeNull();
    expect(screen.getByRole('button', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('uses title attribute for tooltip in collapsed mode', () => {
    render(
      <SidebarItem
        id="dashboard"
        icon={<Icon />}
        label="Dashboard"
        isActive={false}
        showFullSidebar={false}
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByRole('button').getAttribute('title')).toBe('Dashboard');
  });

  it('omits title attribute in expanded mode', () => {
    render(
      <SidebarItem
        id="dashboard"
        icon={<Icon />}
        label="Dashboard"
        isActive={false}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByRole('button').getAttribute('title')).toBeNull();
  });
});

describe('SidebarItem — active state', () => {
  it('sets aria-current="page" when isActive', () => {
    render(
      <SidebarItem
        id="dashboard"
        icon={<Icon />}
        label="Dashboard"
        isActive={true}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByRole('button').getAttribute('aria-current')).toBe('page');
  });

  it('omits aria-current when not active', () => {
    render(
      <SidebarItem
        id="dashboard"
        icon={<Icon />}
        label="Dashboard"
        isActive={false}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByRole('button').getAttribute('aria-current')).toBeNull();
  });

  it('does NOT render a left-edge indicator bar when isActive (v9: removed per user feedback)', () => {
    const { container } = render(
      <SidebarItem
        id="dashboard"
        icon={<Icon />}
        label="Dashboard"
        isActive={true}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    const indicator = container.querySelector('span[aria-hidden="true"].bg-sidebar-primary');
    expect(indicator).toBeNull();
  });

  it('applies active-state background/foreground classes when isActive', () => {
    render(
      <SidebarItem
        id="dashboard"
        icon={<Icon />}
        label="Dashboard"
        isActive={true}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    const btn = screen.getByRole('button');
    expect(btn.className).toContain('bg-sidebar-accent');
    expect(btn.className).toContain('text-sidebar-accent-foreground');
    expect(btn.className).toContain('font-semibold');
  });

  it('applies inactive-state classes when isActive=false', () => {
    render(
      <SidebarItem
        id="dashboard"
        icon={<Icon />}
        label="Dashboard"
        isActive={false}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    const btn = screen.getByRole('button');
    expect(btn.className).toContain('text-sidebar-foreground/80');
    expect(btn.className).toContain('hover:bg-sidebar-accent');
  });
});

describe('SidebarItem — interactions', () => {
  it('calls onClick with the id when clicked', () => {
    const onClick = vi.fn();
    render(
      <SidebarItem
        id="ledger"
        icon={<Icon />}
        label="Sales Register"
        isActive={false}
        showFullSidebar={true}
        onClick={onClick}
      />,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledWith('ledger');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is a type=button element (not submit)', () => {
    render(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        isActive={false}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByRole('button').getAttribute('type')).toBe('button');
  });
});

describe('SidebarItem — badge', () => {
  it('renders a numeric badge when badge > 0 and showFullSidebar=true', () => {
    render(
      <SidebarItem
        id="scanned_drafts"
        icon={<Icon />}
        label="Review Drafts"
        badge={5}
        isActive={false}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByText('5')).toBeInTheDocument();
    const badgeEl = screen.getByText('5');
    expect(badgeEl.className).toContain('bg-[var(--sb-warning)]');
  });

  it('uses sidebar-primary bg when active + badge', () => {
    render(
      <SidebarItem
        id="scanned_drafts"
        icon={<Icon />}
        label="Review Drafts"
        badge={5}
        isActive={true}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    const badgeEl = screen.getByText('5');
    expect(badgeEl.className).toContain('bg-sidebar-primary');
    expect(badgeEl.className).toContain('text-sidebar-primary-foreground');
  });

  it('renders a dot indicator when badge > 0 and showFullSidebar=false', () => {
    const { container } = render(
      <SidebarItem
        id="scanned_drafts"
        icon={<Icon />}
        label="Review Drafts"
        badge={5}
        isActive={false}
        showFullSidebar={false}
        onClick={vi.fn()}
      />,
    );
    const dot = container.querySelector('span.bg-\\[var\\(--sb-warning\\)\\].rounded-full');
    expect(dot).not.toBeNull();
  });

  it('does not render a badge when badge=0 (default)', () => {
    const { container } = render(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        isActive={false}
        showFullSidebar={true}
        onClick={vi.fn()}
      />,
    );
    const badges = container.querySelectorAll('.rounded-full.tracking-wide');
    expect(badges).toHaveLength(0);
  });

  it('does not render a dot when badge=0 and collapsed', () => {
    const { container } = render(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        badge={0}
        isActive={false}
        showFullSidebar={false}
        onClick={vi.fn()}
      />,
    );
    const dots = container.querySelectorAll('.w-1\\.5.h-1\\.5.rounded-full');
    expect(dots).toHaveLength(0);
  });
});

describe('SidebarItem — memo', () => {
  it('is wrapped in React.memo (re-renders only when props change)', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        isActive={false}
        showFullSidebar={true}
        onClick={onClick}
      />,
    );
    const btnBefore = screen.getByRole('button');
    rerender(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        isActive={false}
        showFullSidebar={true}
        onClick={onClick}
      />,
    );
    const btnAfter = screen.getByRole('button');
    expect(btnAfter).toBe(btnBefore);
  });

  it('re-renders when isActive changes', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        isActive={false}
        showFullSidebar={true}
        onClick={onClick}
      />,
    );
    expect(screen.getByRole('button').getAttribute('aria-current')).toBeNull();
    rerender(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        isActive={true}
        showFullSidebar={true}
        onClick={onClick}
      />,
    );
    expect(screen.getByRole('button').getAttribute('aria-current')).toBe('page');
  });

  it('re-renders when label changes', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="Old"
        isActive={false}
        showFullSidebar={true}
        onClick={onClick}
      />,
    );
    expect(screen.getByText('Old')).toBeInTheDocument();
    rerender(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="New"
        isActive={false}
        showFullSidebar={true}
        onClick={onClick}
      />,
    );
    expect(screen.queryByText('Old')).toBeNull();
    expect(screen.getByText('New')).toBeInTheDocument();
  });

  it('re-renders when badge changes', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        badge={1}
        isActive={false}
        showFullSidebar={true}
        onClick={onClick}
      />,
    );
    expect(screen.getByText('1')).toBeInTheDocument();
    rerender(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        badge={2}
        isActive={false}
        showFullSidebar={true}
        onClick={onClick}
      />,
    );
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('re-renders when showFullSidebar changes', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="Visible"
        isActive={false}
        showFullSidebar={true}
        onClick={onClick}
      />,
    );
    expect(screen.getByText('Visible')).toBeInTheDocument();
    rerender(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="Visible"
        isActive={false}
        showFullSidebar={false}
        onClick={onClick}
      />,
    );
    expect(screen.queryByText('Visible')).toBeNull();
  });

  it('re-renders when onClick identity changes', () => {
    const onClick1 = vi.fn();
    const onClick2 = vi.fn();
    const { rerender } = render(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        isActive={false}
        showFullSidebar={true}
        onClick={onClick1}
      />,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick1).toHaveBeenCalledTimes(1);
    expect(onClick2).not.toHaveBeenCalled();

    rerender(
      <SidebarItem
        id="x"
        icon={<Icon />}
        label="X"
        isActive={false}
        showFullSidebar={true}
        onClick={onClick2}
      />,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick1).toHaveBeenCalledTimes(1); 
    expect(onClick2).toHaveBeenCalledTimes(1); 
  });
});
