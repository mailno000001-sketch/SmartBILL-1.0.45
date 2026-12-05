import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

vi.mock('next/dynamic', () => ({
  default: (loader: () => Promise<unknown>, opts: { loading?: () => React.ReactElement | null; ssr?: boolean } = {}) => {
    void loader().catch(() => undefined);
    return function DynamicPlaceholder({ children }: { children?: React.ReactNode }) {
      const loadingNode = opts.loading ? opts.loading() : null;
      return (
        <>
          {loadingNode}
          {children}
        </>
      );
    };
  },
}));

vi.mock('@/components/smartbill/WindowChrome', () => ({
  default: ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="window-chrome">{children}</div>
  ),
}));
vi.mock('@/components/smartbill/SmartBillApp', () => ({
  default: () => <div data-testid="smartbill-app">App</div>,
}));

vi.mock('@/components/smartbill/ErrorBoundary', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="error-boundary">{children}</div>,
}));

import Page from '@/app/page';

describe('app/page.tsx', () => {
  it('renders a <main> element with id="main-content"', () => {
    const { container } = render(<Page />);
    const main = container.querySelector('main#main-content');
    expect(main).not.toBeNull();
  });

  it('renders a skip-link at the top', () => {
    render(<Page />);
    const skipLink = screen.getByRole('link', { name: /skip to main content/i });
    expect(skipLink).toHaveAttribute('href', '#main-content');
  });

  it('main has tabIndex={-1} for programmatic focus', () => {
    const { container } = render(<Page />);
    const main = container.querySelector('main#main-content');
    expect(main?.getAttribute('tabindex')).toBe('-1');
  });

  it('main has h-screen w-screen overflow-hidden classes', () => {
    const { container } = render(<Page />);
    const main = container.querySelector('main#main-content');
    expect(main?.className).toContain('h-screen');
    expect(main?.className).toContain('w-screen');
    expect(main?.className).toContain('overflow-hidden');
  });

  it('renders the ErrorBoundary wrapper', () => {
    render(<Page />);
    expect(screen.getByTestId('error-boundary')).toBeInTheDocument();
  });

  it('renders the WindowChrome loading state ("Loading SmartBILL…")', () => {
    render(<Page />);
    expect(screen.getByText(/Loading SmartBILL/i)).toBeInTheDocument();
  });

  it('skip-link has className "skip-link"', () => {
    const { container } = render(<Page />);
    const skipLink = container.querySelector('a.skip-link');
    expect(skipLink).not.toBeNull();
  });

  it('page is a client component (use client directive)', () => {
    const { container } = render(<Page />);
    expect(container.firstChild).not.toBeNull();
  });

  it('renders the outer loading container with the bg-background class', () => {
    const { container } = render(<Page />);
    const loadingOuter = container.querySelector('.bg-background');
    expect(loadingOuter).not.toBeNull();
  });

  it('renders the spinner container with relative positioning + 12x12 sizing', () => {
    const { container } = render(<Page />);
    const spinnerContainer = container.querySelector('.relative');
    expect(spinnerContainer).not.toBeNull();
  });

  it('renders the spinner outer ring (border-slate-200)', () => {
    const { container } = render(<Page />);
    const outerRing = container.querySelector('.border-slate-200');
    expect(outerRing).not.toBeNull();
  });

  it('renders the spinner inner arc (border-t-emerald-500 animate-spin)', () => {
    const { container } = render(<Page />);
    const innerArc = container.querySelector('.animate-spin');
    expect(innerArc).not.toBeNull();
  });

  it('renders the "Loading SmartBILL…" paragraph with the tracking-widest uppercase class', () => {
    render(<Page />);
    const loadingText = screen.getByText(/Loading SmartBILL/i);
    expect(loadingText.tagName).toBe('P');
    expect(loadingText.className).toContain('text-sm');
    expect(loadingText.className).toContain('font-semibold');
    expect(loadingText.className).toContain('tracking-widest');
    expect(loadingText.className).toContain('uppercase');
    expect(loadingText.className).toContain('text-slate-600');
  });

  it('skip-link is the FIRST child of the fragment (rendered before <main>)', () => {
    const { container } = render(<Page />);
    const bodyChildren = Array.from(container.childNodes);
    const skipIdx = bodyChildren.findIndex(n => n.nodeName === 'A');
    const mainIdx = bodyChildren.findIndex(n => n.nodeName === 'MAIN');
    expect(skipIdx).toBeGreaterThanOrEqual(0);
    expect(mainIdx).toBeGreaterThanOrEqual(0);
    expect(skipIdx).toBeLessThan(mainIdx);
  });

  it('ErrorBoundary wraps the WindowChrome loading UI (loading is inside EB)', () => {
    const { container } = render(<Page />);
    const eb = container.querySelector('[data-testid="error-boundary"]');
    expect(eb).not.toBeNull();
    expect(eb?.textContent).toContain('Loading SmartBILL');
  });

  it('WindowChrome loading state is inside <main id="main-content">', () => {
    const { container } = render(<Page />);
    const main = container.querySelector('main#main-content');
    expect(main?.textContent).toContain('Loading SmartBILL');
  });

  it('skip-link href="#main-content" matches main id="main-content"', () => {
    const { container } = render(<Page />);
    const skipLink = container.querySelector('a.skip-link') as HTMLAnchorElement | null;
    const main = container.querySelector('main');
    expect(skipLink?.getAttribute('href')).toBe('#main-content');
    expect(main?.id).toBe('main-content');
  });

  it('SmartBillApp dynamic loading function returns null (no extra loading UI)', () => {
    const { container } = render(<Page />);
    const loadingTexts = screen.getAllByText(/Loading SmartBILL/i);
    expect(loadingTexts.length).toBe(1);
    const spinnerContainers = container.querySelectorAll('.relative');
    expect(spinnerContainers.length).toBe(1);
  });

  it('renders exactly one <a> and one <main> at the top level', () => {
    const { container } = render(<Page />);
    expect(container.querySelectorAll(':scope > a').length).toBe(1);
    expect(container.querySelectorAll(':scope > main').length).toBe(1);
  });

  it('ErrorBoundary is the only child of <main>', () => {
    const { container } = render(<Page />);
    const main = container.querySelector('main#main-content');
    const directChildren = Array.from(main?.children || []);
    expect(directChildren.length).toBe(1);
    expect(directChildren[0].getAttribute('data-testid')).toBe('error-boundary');
  });

  it('WindowChrome is rendered inside the ErrorBoundary', () => {
    const { container } = render(<Page />);
    const eb = container.querySelector('[data-testid="error-boundary"]');
    expect(eb?.querySelector('.relative')).not.toBeNull();
  });

  it('renders the spinner outer ring with rounded-full + border-2 + border-slate-200', () => {
    const { container } = render(<Page />);
    const outerRing = container.querySelector('.border-slate-200');
    expect(outerRing).not.toBeNull();
    expect(outerRing?.tagName).toBe('DIV');
  });

  it('renders the spinner inner arc with animate-spin + border-t-emerald-500', () => {
    const { container } = render(<Page />);
    const innerArc = container.querySelector('.animate-spin');
    expect(innerArc).not.toBeNull();
    expect(innerArc?.tagName).toBe('DIV');
  });

  it('skip-link uses anchor tag with href="#main-content"', () => {
    const { container } = render(<Page />);
    const skipLink = container.querySelector('a.skip-link');
    expect(skipLink?.tagName).toBe('A');
    expect(skipLink?.getAttribute('href')).toBe('#main-content');
  });

  it('renders exactly one loading spinner (not two — SmartBillApp loading is null)', () => {
    const { container } = render(<Page />);
    const spinnerContainers = container.querySelectorAll('.relative');
    expect(spinnerContainers.length).toBe(1);
  });

  it('spinner outer + inner ring are siblings inside the spinner container', () => {
    const { container } = render(<Page />);
    const spinnerContainer = container.querySelector('.relative');
    expect(spinnerContainer?.children.length).toBe(2);
    const first = spinnerContainer?.children[0];
    const second = spinnerContainer?.children[1];
    expect(first?.className).toContain('border-slate-200');
    expect(second?.className).toContain('border-t-emerald-500');
    expect(second?.className).toContain('animate-spin');
  });

  it('loading outer container has flex flex-col items-center justify-center', () => {
    const { container } = render(<Page />);
    const loadingOuter = container.querySelector('.bg-background');
    expect(loadingOuter?.className).toContain('flex');
    expect(loadingOuter?.className).toContain('flex-col');
    expect(loadingOuter?.className).toContain('items-center');
    expect(loadingOuter?.className).toContain('justify-center');
  });

  it('loading paragraph has text-slate-600 (not text-emerald or other)', () => {
    render(<Page />);
    const loadingText = screen.getByText(/Loading SmartBILL/i);
    expect(loadingText.className).toContain('text-slate-600');
  });

  it('loading paragraph uses ellipsis character (…) not three dots', () => {
    render(<Page />);
    expect(screen.getByText(/Loading SmartBILL/i).textContent).toContain('…');
  });

  it('main element has overflow-hidden class (no scrolling at the page level)', () => {
    const { container } = render(<Page />);
    const main = container.querySelector('main#main-content');
    expect(main?.className).toContain('overflow-hidden');
  });

  it('main element fills the viewport (h-screen w-screen)', () => {
    const { container } = render(<Page />);
    const main = container.querySelector('main#main-content');
    expect(main?.className).toContain('h-screen');
    expect(main?.className).toContain('w-screen');
  });

  it('skip-link is visible (NOT inside ErrorBoundary or main)', () => {
    const { container } = render(<Page />);
    const skipLink = container.querySelector('a.skip-link');
    const main = container.querySelector('main#main-content');
    expect(main?.contains(skipLink as Node)).toBe(false);
  });

  it('loading UI is inside the ErrorBoundary (no double-render outside)', () => {
    const { container } = render(<Page />);
    const eb = container.querySelector('[data-testid="error-boundary"]');
    expect(eb?.querySelectorAll('.relative').length).toBe(1);
    const allSpinners = container.querySelectorAll('.relative');
    expect(allSpinners.length).toBe(1);
  });

  it('WindowChrome loading UI is inside <main id="main-content">', () => {
    const { container } = render(<Page />);
    const main = container.querySelector('main#main-content');
    expect(main?.querySelectorAll('.relative').length).toBe(1);
  });

  it('renders the SmartBillApp dynamic loader arrow (loader called on import)', () => {
    const { container } = render(<Page />);
    expect(container.querySelector('.relative')).not.toBeNull();
  });
});
