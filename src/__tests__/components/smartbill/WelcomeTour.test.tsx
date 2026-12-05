import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import WelcomeTour, { isTourDismissed } from '@/components/smartbill/WelcomeTour';
import { useAppShellStore } from '@/components/smartbill/useAppShellStore';
import { THEME_ORDER, ACCENT_OPTIONS } from '@/utils/theme';

const TOUR_KEY = 'smartbill_tour_dismissed';

beforeEach(() => {
  localStorage.clear();
  useAppShellStore.setState({
    tourOpen: false,
    navigate: null,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('WelcomeTour — render + dialog role', () => {
  it('renders a dialog with aria-modal=true', () => {
    render(<WelcomeTour />);
    const dlg = screen.getByRole('dialog');
    expect(dlg).toHaveAttribute('aria-modal', 'true');
  });

  it('renders a title linked via aria-labelledby', () => {
    render(<WelcomeTour />);
    const dlg = screen.getByRole('dialog');
    const titleId = dlg.getAttribute('aria-labelledby');
    expect(titleId).toBe('welcome-tour-title');
    expect(document.getElementById('welcome-tour-title')).not.toBeNull();
  });

  it('renders the first step title + body on mount', () => {
    render(<WelcomeTour />);
    expect(screen.getByText('Welcome to SmartBILL')).toBeInTheDocument();
    expect(screen.getByText(/Your intelligent, desktop-style invoice manager/)).toBeInTheDocument();
  });

  it('shows the step indicator "1 / 6"', () => {
    render(<WelcomeTour />);
    expect(screen.getByText('1 / 6')).toBeInTheDocument();
  });

  it('renders a Skip button with aria-label="Skip tour"', () => {
    render(<WelcomeTour />);
    expect(screen.getByRole('button', { name: /Skip tour/i })).toBeInTheDocument();
  });

  it('renders a Back button (disabled on the first step)', () => {
    render(<WelcomeTour />);
    const back = screen.getByRole('button', { name: /Back/i });
    expect(back).toBeDisabled();
  });

  it('renders a Next button', () => {
    render(<WelcomeTour />);
    expect(screen.getByText('Next')).toBeInTheDocument();
  });

  it('renders 6 progress-dot buttons', () => {
    render(<WelcomeTour />);
    const dots = screen.getAllByRole('button', { name: /Go to step \d/i });
    expect(dots).toHaveLength(6);
  });
});

describe('WelcomeTour — step navigation', () => {
  it('clicking Next advances to step 2', () => {
    render(<WelcomeTour />);
    fireEvent.click(screen.getByText('Next'));
    expect(screen.getByText('2 / 6')).toBeInTheDocument();
    expect(screen.getByText('Create invoices in seconds')).toBeInTheDocument();
  });

  it('clicking a progress dot jumps to that step', () => {
    render(<WelcomeTour />);
    fireEvent.click(screen.getByRole('button', { name: 'Go to step 4' }));
    expect(screen.getByText('4 / 6')).toBeInTheDocument();
    expect(screen.getByText('AI Smart Scanner')).toBeInTheDocument();
  });

  it('Back button becomes enabled after advancing past step 1', () => {
    render(<WelcomeTour />);
    fireEvent.click(screen.getByText('Next'));
    expect(screen.getByRole('button', { name: /Back/i })).not.toBeDisabled();
  });

  it('Back button returns to the previous step', () => {
    render(<WelcomeTour />);
    fireEvent.click(screen.getByText('Next')); 
    fireEvent.click(screen.getByText('Next')); 
    fireEvent.click(screen.getByRole('button', { name: /Back/i })); 
    expect(screen.getByText('2 / 6')).toBeInTheDocument();
  });

  it('Back is disabled again when returning to step 1', () => {
    render(<WelcomeTour />);
    fireEvent.click(screen.getByText('Next')); 
    fireEvent.click(screen.getByRole('button', { name: /Back/i })); 
    expect(screen.getByRole('button', { name: /Back/i })).toBeDisabled();
  });

  it('does NOT advance past the last step via Next (calls close instead)', async () => {
    const setTourOpenSpy = vi.fn();
    useAppShellStore.setState({ setTourOpen: setTourOpenSpy });
    render(<WelcomeTour />);
    fireEvent.click(screen.getByRole('button', { name: 'Go to step 6' }));
    expect(screen.getByText('6 / 6')).toBeInTheDocument();
    expect(screen.getByText('Get started')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Get started'));
    await vi.waitFor(() => {
      expect(setTourOpenSpy).toHaveBeenCalledWith(false);
    });
  });

  it('a rapid DOUBLE-CLICK on Next never crashes the tour (step capped at the array end)', () => {
    render(<WelcomeTour />);
    fireEvent.click(screen.getByRole('button', { name: 'Go to step 5' }));
    expect(screen.getByText('5 / 6')).toBeInTheDocument();
    const next = screen.getByText('Next');
    act(() => {
      next.click();
      next.click();
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('6 / 6')).toBeInTheDocument();
  });

  it('shows the "Try Scanner" + "New Invoice" quick actions on the last step', () => {
    render(<WelcomeTour />);
    fireEvent.click(screen.getByRole('button', { name: 'Go to step 6' }));
    expect(screen.getByText('Try Scanner')).toBeInTheDocument();
    expect(screen.getByText('New Invoice')).toBeInTheDocument();
  });

  it('Back cannot go below step 1 (clamps)', () => {
    render(<WelcomeTour />);
    expect(screen.getByText('1 / 6')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Back/i }));
    expect(screen.getByText('1 / 6')).toBeInTheDocument();
  });
});

describe('WelcomeTour — close behavior', () => {
  it('clicking Skip calls setTourOpen(false) + persists to localStorage', async () => {
    const setTourOpenSpy = vi.fn();
    useAppShellStore.setState({ setTourOpen: setTourOpenSpy });
    render(<WelcomeTour />);
    fireEvent.click(screen.getByRole('button', { name: /Skip tour/i }));
    await vi.waitFor(() => {
      expect(setTourOpenSpy).toHaveBeenCalledWith(false);
    });
    expect(localStorage.getItem(TOUR_KEY)).toBe('1');
  });

  it('clicking the overlay backdrop closes the tour', async () => {
    const setTourOpenSpy = vi.fn();
    useAppShellStore.setState({ setTourOpen: setTourOpenSpy });
    render(<WelcomeTour />);
    const dlg = screen.getByRole('dialog');
    fireEvent.click(dlg);
    await vi.waitFor(() => {
      expect(setTourOpenSpy).toHaveBeenCalledWith(false);
    });
  });

  it('clicking inside the inner card does NOT close the tour', () => {
    const setTourOpenSpy = vi.fn();
    useAppShellStore.setState({ setTourOpen: setTourOpenSpy });
    render(<WelcomeTour />);
    fireEvent.click(screen.getByText('Next'));
    expect(setTourOpenSpy).not.toHaveBeenCalled();
  });

  it('handleFinishAndGo("scan") calls navigate("scan") after a short delay', () => {
    vi.useFakeTimers();
    try {
      const navigate = vi.fn();
      useAppShellStore.getState().registerNavigator(navigate, () => {}, () => {}, () => {});
      render(<WelcomeTour />);
      fireEvent.click(screen.getByRole('button', { name: 'Go to step 6' }));
      fireEvent.click(screen.getByText('Try Scanner'));
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(navigate).toHaveBeenCalledWith('scan');
    } finally {
      vi.useRealTimers();
    }
  });

  it('handleFinishAndGo("edit") calls navigate("edit") after a short delay', () => {
    vi.useFakeTimers();
    try {
      const navigate = vi.fn();
      useAppShellStore.getState().registerNavigator(navigate, () => {}, () => {}, () => {});
      render(<WelcomeTour />);
      fireEvent.click(screen.getByRole('button', { name: 'Go to step 6' }));
      fireEvent.click(screen.getByText('New Invoice'));
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(navigate).toHaveBeenCalledWith('edit');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('WelcomeTour — keyboard navigation', () => {
  it('ArrowRight advances to the next step', () => {
    render(<WelcomeTour />);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('2 / 6')).toBeInTheDocument();
  });

  it('ArrowLeft returns to the previous step', () => {
    render(<WelcomeTour />);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('2 / 6')).toBeInTheDocument();
  });

  it('ArrowLeft is clamped at step 1', () => {
    render(<WelcomeTour />);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('1 / 6')).toBeInTheDocument();
  });

  it('ArrowRight is clamped at the last step', () => {
    render(<WelcomeTour />);
    fireEvent.click(screen.getByRole('button', { name: 'Go to step 6' }));
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('6 / 6')).toBeInTheDocument();
  });

  it('Escape closes the tour + persists dismissed flag', async () => {
    const setTourOpenSpy = vi.fn();
    useAppShellStore.setState({ setTourOpen: setTourOpenSpy });
    render(<WelcomeTour />);
    fireEvent.keyDown(window, { key: 'Escape' });
    await vi.waitFor(() => {
      expect(setTourOpenSpy).toHaveBeenCalledWith(false);
    });
    expect(localStorage.getItem(TOUR_KEY)).toBe('1');
  });
});

describe('WelcomeTour — isTourDismissed helper', () => {
  it('returns true when localStorage has the dismissed flag', () => {
    localStorage.setItem(TOUR_KEY, '1');
    expect(isTourDismissed()).toBe(true);
  });

  it('returns false when localStorage does NOT have the flag', () => {
    localStorage.removeItem(TOUR_KEY);
    expect(isTourDismissed()).toBe(false);
  });

  it('returns true when localStorage throws (e.g. privacy mode)', () => {
    const getter = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(isTourDismissed()).toBe(true);
    getter.mockRestore();
  });
});

describe('WelcomeTour — unmount cleanup', () => {
  it('clears pending close timeout on unmount (no setState after unmount)', () => {
    vi.useFakeTimers();
    try {
      const setTourOpenSpy = vi.fn();
      useAppShellStore.setState({ setTourOpen: setTourOpenSpy });
      const { unmount } = render(<WelcomeTour />);
      fireEvent.click(screen.getByRole('button', { name: /Skip tour/i }));
      unmount();
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(setTourOpenSpy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('WelcomeTour — close() clears existing closeTimeout (double-close)', () => {
  it('clicking Skip twice clears the first close timeout', () => {
    vi.useFakeTimers();
    const setTourOpen = vi.fn();
    useAppShellStore.setState({ tourOpen: true, setTourOpen });
    try {
      render(<WelcomeTour />);
      const skipBtn = screen.getByRole('button', { name: /Skip tour/i });
      act(() => { fireEvent.click(skipBtn); });
      const skipBtn2 = screen.queryByRole('button', { name: /Skip tour/i });
      if (skipBtn2) {
        act(() => { fireEvent.click(skipBtn2); });
      }
      act(() => { vi.advanceTimersByTime(200); });
      expect(setTourOpen).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('WelcomeTour — handleFinishAndGo with navigate', () => {
  it('clears existing navTimeout when handleFinishAndGo is called twice', () => {
    vi.useFakeTimers();
    const navigate = vi.fn();
    const setTourOpen = vi.fn();
    useAppShellStore.setState({ tourOpen: true, setTourOpen, navigate });
    try {
      render(<WelcomeTour />);
      for (let i = 0; i < 5; i++) {
        const nextBtn = screen.getByRole('button', { name: /Next/i });
        act(() => { fireEvent.click(nextBtn); });
      }
      const newInvBtn = screen.getByRole('button', { name: /New Invoice/i });
      act(() => { fireEvent.click(newInvBtn); });
      const newInvBtn2 = screen.queryByRole('button', { name: /New Invoice/i });
      if (newInvBtn2) {
        act(() => { fireEvent.click(newInvBtn2); });
      }
      act(() => { vi.advanceTimersByTime(250); });
      expect(navigate).toHaveBeenCalledWith('edit');
    } finally {
      vi.useRealTimers();
    }
  });

  it('navigates to scan when "Try Scanner" is clicked', () => {
    vi.useFakeTimers();
    const navigate = vi.fn();
    const setTourOpen = vi.fn();
    useAppShellStore.setState({ tourOpen: true, setTourOpen, navigate });
    try {
      render(<WelcomeTour />);
      for (let i = 0; i < 5; i++) {
        const nextBtn = screen.getByRole('button', { name: /Next/i });
        act(() => { fireEvent.click(nextBtn); });
      }
      const scanBtn = screen.getByRole('button', { name: /Try Scanner/i });
      act(() => { fireEvent.click(scanBtn); });
      act(() => { vi.advanceTimersByTime(250); });
      expect(navigate).toHaveBeenCalledWith('scan');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('WelcomeTour — isTourDismissed SSR guard', () => {
  it('returns true when window is undefined (SSR)', async () => {
    const origDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { get: () => undefined, configurable: true });
    try {
      const result = isTourDismissed();
      expect(result).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'window', origDescriptor as PropertyDescriptor);
    }
  });
});

describe('WelcomeTour — truthful themes copy (step 6)', () => {
  it('step 6 mentions ALL 6 themes including the retro Windows 98 and XP skins', () => {
    render(<WelcomeTour />);
    fireEvent.click(screen.getByRole('button', { name: 'Go to step 6' }));
    const body = screen.getByText(/Choose from/);
    expect(body.textContent).toContain('6 themes');
    expect(body.textContent).toContain('Light');
    expect(body.textContent).toContain('Dark');
    expect(body.textContent).toContain('Grayscale');
    expect(body.textContent).toContain('System');
    expect(body.textContent).toContain('Windows 98');
    expect(body.textContent).toContain('Windows XP');
    expect(body.textContent).not.toContain('4 themes');
  });

  it('the advertised theme count stays tied to THEME_ORDER (a 7th theme forces a copy update)', () => {
    expect(THEME_ORDER.length).toBe(6);
    expect(THEME_ORDER).toContain('win98');
    expect(THEME_ORDER).toContain('winxp');
  });

  it('the advertised accent count matches ACCENT_OPTIONS (20)', () => {
    render(<WelcomeTour />);
    fireEvent.click(screen.getByRole('button', { name: 'Go to step 6' }));
    const body = screen.getByText(/Choose from/);
    expect(body.textContent).toContain('20 accent colors');
    expect(ACCENT_OPTIONS.length).toBe(20);
  });
});

describe('WelcomeTour — retro-skin hook classes (§26j contract)', () => {
  it('the hero band exposes the tour-hero skin hook', () => {
    render(<WelcomeTour />);
    expect(document.querySelector('.tour-hero')).not.toBeNull();
  });

  it('the icon plate exposes the tour-hero-plate skin hook', () => {
    render(<WelcomeTour />);
    expect(document.querySelector('.tour-hero-plate')).not.toBeNull();
  });

  it('the step chip exposes the tour-step-chip skin hook', () => {
    render(<WelcomeTour />);
    expect(document.querySelector('.tour-step-chip')).not.toBeNull();
  });

  it('the Skip button exposes the tour-skip skin hook', () => {
    render(<WelcomeTour />);
    expect(document.querySelector('.tour-skip')).not.toBeNull();
  });
});
