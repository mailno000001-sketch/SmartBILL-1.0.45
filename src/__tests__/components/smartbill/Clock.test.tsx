import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import Clock from '@/components/smartbill/Clock';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Clock', () => {
  it('renders a non-empty time string on first paint', () => {
    render(<Clock />);
    const el = screen.getByText(/\d{1,2}:\d{2}/);
    expect(el).toBeInTheDocument();
  });

  it('renders the clock icon with aria-hidden (decorative, not read by SRs)', () => {
    const { container } = render(<Clock />);
    const icon = container.querySelector('i[aria-hidden="true"]');
    expect(icon).toBeTruthy();
    expect(container.textContent).toMatch(/\d{1,2}:\d{2}/);
  });

  it('updates the displayed time when the 30s interval fires', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 11, 11, 58, 30));
    render(<Clock />);
    const first = screen.getByText(/\d{1,2}:\d{2}/).textContent;
    act(() => {
      vi.advanceTimersByTime(90_000); 
    });
    const second = screen.getByText(/\d{1,2}:\d{2}/).textContent;
    expect(first).toMatch(/11:58/);
    expect(second).toMatch(/12:00/);
    expect(second).not.toBe(first);
  });

  it('re-ticks immediately when the tab becomes visible again (suspend/resume recovery)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 11, 9, 0, 0));
    render(<Clock />);
    vi.setSystemTime(new Date(2026, 10, 11, 9, 10, 0));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByText(/9:10/)).toBeInTheDocument();
  });

  it('clears its interval + listener on unmount (no leaked timers)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 11, 10, 0, 0));
    const { unmount } = render(<Clock />);
    unmount();
    act(() => {
      vi.advanceTimersByTime(120_000);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(vi.getTimerCount()).toBe(0);
  });
});
