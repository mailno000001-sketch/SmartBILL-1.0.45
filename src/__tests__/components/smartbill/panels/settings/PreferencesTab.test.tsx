import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PreferencesTab from '@/components/smartbill/panels/settings/PreferencesTab';
import {
  getSelect,
  getSelectOptions,
  getSelectLabel,
  selectOptionByValue,
  expectSelectValue,
  openSelect,
  closeSelect,
} from '@/__tests__/helpers/themed-select';
import type React from 'react';

const { shellMock } = vi.hoisted(() => ({
  shellMock: {
    getState: vi.fn(() => ({ startTour: vi.fn() })),
  },
}));

vi.mock('@/components/smartbill/useAppShellStore', () => ({
  useAppShellStore: shellMock,
}));

function makeProps(overrides: Partial<Parameters<typeof PreferencesTab>[0]> = {}) {
  return {
    darkMode: false,
    setDarkMode: vi.fn(),
    animationsEnabled: true,
    setAnimationsEnabled: vi.fn(),
    showToast: vi.fn(),
    fontSize: 'medium' as const,
    setFontSize: vi.fn(),
    smoothScroll: true,
    setSmoothScroll: vi.fn(),
    animationSpeed: '1x',
    setAnimationSpeed: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  document.documentElement.className = '';
  document.documentElement.style.cssText = '';
  try { localStorage.clear(); } catch {  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PreferencesTab — Appearance section', () => {
  it('renders the "Appearance" heading', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Appearance' })).toBeInTheDocument();
  });

  it('renders the Theme selector with 6 theme cards', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText('System')).toBeInTheDocument();
    expect(screen.getByText('Light')).toBeInTheDocument();
    expect(screen.getByText('Dark')).toBeInTheDocument();
    expect(screen.getByText('Grayscale')).toBeInTheDocument();
    expect(screen.getByText('Windows 98')).toBeInTheDocument();
    expect(screen.getByText('Windows XP')).toBeInTheDocument();
  });

  it('persists the retro skin when the Windows 98 card is clicked', () => {
    const showToast = vi.fn();
    render(<PreferencesTab {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /Windows 98/i }));
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('win98');
    expect(showToast).toHaveBeenCalledWith('Theme set to Windows 98.');
  });

  it('persists the retro skin when the Windows XP card is clicked', () => {
    render(<PreferencesTab {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Windows XP/i }));
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('winxp');
  });

  it('hides the Accent Color section for retro skins (fixed authentic palettes)', () => {
    render(<PreferencesTab {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Windows 98/i }));
    expect(screen.queryByText('Accent Color')).not.toBeInTheDocument();
  });

  it('marks the System theme as pressed by default (no stored preference)', () => {
    render(<PreferencesTab {...makeProps()} />);
    const systemBtn = screen.getByRole('button', { name: /System/i });
    expect(systemBtn.getAttribute('aria-pressed')).toBe('true');
  });

  it('switches the active theme when a different theme card is clicked', () => {
    const showToast = vi.fn();
    render(<PreferencesTab {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Dark/i }));
    expect(screen.getByRole('button', { name: /^Dark/i }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /^System/i }).getAttribute('aria-pressed')).toBe('false');
    expect(showToast).toHaveBeenCalledWith('Theme set to Dark.');
  });

  it('calls setDarkMode(true) when Dark theme is selected', () => {
    const setDarkMode = vi.fn();
    render(<PreferencesTab {...makeProps({ setDarkMode })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Dark/i }));
    expect(setDarkMode).toHaveBeenCalledWith(true);
  });

  it('calls setDarkMode(false) when Light theme is selected', () => {
    const setDarkMode = vi.fn();
    render(<PreferencesTab {...makeProps({ setDarkMode })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Light/i }));
    expect(setDarkMode).toHaveBeenCalledWith(false);
  });

  it('persists the theme preference to localStorage', () => {
    render(<PreferencesTab {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Dark/i }));
    expect(localStorage.getItem('smartbill_theme_pref')).toBe('dark');
  });
});

describe('PreferencesTab — Accent color picker (v23 dropdown)', () => {
  it('renders the Accent Color section when the theme supports accents (light)', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText('Accent Color')).toBeInTheDocument();
  });

  it('renders the accent picker as a compact dropdown (not a swatch grid)', () => {
    render(<PreferencesTab {...makeProps()} />);
    const trigger = getSelect('Accent color');
    expect(trigger).toBeInTheDocument();
    expect(document.querySelectorAll('button[aria-pressed]')).toHaveLength(6);
  });

  it('lists all 20 accent colors as dropdown options', () => {
    render(<PreferencesTab {...makeProps()} />);
    const opts = getSelectOptions(getSelect('Accent color'));
    expect(opts.length).toBe(20);
    const labels = opts.map((o) => o.label);
    expect(labels).toContain('Emerald');
    expect(labels).toContain('Blue');
    expect(labels).toContain('Yellow');
  });

  it('marks the default emerald accent as the selected value when no preference is stored', () => {
    render(<PreferencesTab {...makeProps()} />);
    const trigger = getSelect('Accent color');
    expectSelectValue(trigger, 'emerald');
    expect(getSelectLabel(trigger)).toBe('Emerald');
  });

  it('renders a swatch dot on every accent option (visual affordance kept)', () => {
    render(<PreferencesTab {...makeProps()} />);
    const trigger = getSelect('Accent color');
    openSelect(trigger);
    const opts = screen.getAllByRole('option');
    for (const opt of opts) {
      const dot = opt.querySelector('.tselect-swatch');
      expect(dot, `option ${opt.getAttribute('data-value')} has no swatch dot`).not.toBeNull();
      expect((dot as HTMLElement).getAttribute('style')).toMatch(/background-color/i);
    }
    closeSelect(trigger);
  });

  it('shows the selected accent\'s swatch dot on the closed trigger', () => {
    render(<PreferencesTab {...makeProps()} />);
    const trigger = getSelect('Accent color');
    const dot = trigger.querySelector('.tselect-value .tselect-swatch');
    expect(dot).not.toBeNull();
    expect((dot as HTMLElement).getAttribute('style')).toMatch(/background-color/i);
  });

  it('switches the accent when a different color is selected', () => {
    const showToast = vi.fn();
    render(<PreferencesTab {...makeProps({ showToast })} />);
    selectOptionByValue(getSelect('Accent color'), 'blue');
    expect(showToast).toHaveBeenCalledWith('Accent color set to Blue.');
    expect(localStorage.getItem('smartbill_accent')).toBe('blue');
    expectSelectValue(getSelect('Accent color'), 'blue');
  });
});

describe('PreferencesTab — Warm/Cool slider', () => {
  it('renders the Warm/Cool Tone slider for light themes', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText('Warm / Cool Tone')).toBeInTheDocument();
    expect(screen.getByText('Cool · 10000K')).toBeInTheDocument();
    expect(screen.getByText('Neutral · 6500K')).toBeInTheDocument();
    expect(screen.getByText('Warm · 2700K')).toBeInTheDocument();
  });

  it('defaults to 50% warmth (neutral 6500K)', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText('6500K')).toBeInTheDocument();
  });

  it('sets the warmth CSS custom properties on the document root', async () => {
    render(<PreferencesTab {...makeProps()} />);
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue('--sb-warmth-hue')).not.toBe('');
      expect(document.documentElement.style.getPropertyValue('--sb-warmth-chroma')).not.toBe('');
    });
  });

  it('v10 realism: warm extreme uses the Planckian-locus amber hue (~60), not red-orange (~40)', async () => {
    render(<PreferencesTab {...makeProps()} />);
    const slider = screen.getByLabelText('Warm to cool tone slider') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '100' } });
    await waitFor(() => {
      const hue = parseFloat(document.documentElement.style.getPropertyValue('--sb-warmth-hue'));
      const chroma = parseFloat(document.documentElement.style.getPropertyValue('--sb-warmth-chroma'));
      expect(hue).toBeGreaterThan(55);
      expect(hue).toBeLessThan(65);
      expect(chroma).toBeGreaterThan(0.015);
      expect(chroma).toBeLessThan(0.035);
    });
  });

  it('v10 realism: cool extreme uses the sky-blue locus hue (~266) with gentle chroma', async () => {
    render(<PreferencesTab {...makeProps()} />);
    const slider = screen.getByLabelText('Warm to cool tone slider') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '0' } });
    await waitFor(() => {
      const hue = parseFloat(document.documentElement.style.getPropertyValue('--sb-warmth-hue'));
      const chroma = parseFloat(document.documentElement.style.getPropertyValue('--sb-warmth-chroma'));
      expect(hue).toBeGreaterThan(258);
      expect(hue).toBeLessThan(275);
      expect(chroma).toBeGreaterThan(0.012);
      expect(chroma).toBeLessThan(0.03);
    });
  });

  it('changes the warmth value when the slider is moved', () => {
    render(<PreferencesTab {...makeProps()} />);
    const slider = screen.getByLabelText('Warm to cool tone slider') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '80' } });
    expect(screen.getByText('4220K')).toBeInTheDocument();
  });
});

describe('PreferencesTab — Accessibility section', () => {
  it('renders the "Accessibility" heading', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Accessibility' })).toBeInTheDocument();
  });

  it('renders the "Enable Animations" toggle', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText('Enable Animations')).toBeInTheDocument();
  });

  it('toggles animations via the switch', () => {
    const setAnimationsEnabled = vi.fn();
    const showToast = vi.fn();
    render(<PreferencesTab {...makeProps({ setAnimationsEnabled, showToast })} />);
    const toggles = screen.getAllByRole('switch');
    fireEvent.click(toggles[0]);
    expect(setAnimationsEnabled).toHaveBeenCalledWith(false);
    expect(showToast).toHaveBeenCalledWith('Animations disabled.');
  });

  it('renders the "Animation Speed" select with 10 options', () => {
    render(<PreferencesTab {...makeProps()} />);
    const select = getSelect('Animation speed');
    expect(getSelectOptions(select).length).toBe(10);
  });

  it('changes the animation speed via the select', () => {
    const setAnimationSpeed = vi.fn();
    const showToast = vi.fn();
    render(<PreferencesTab {...makeProps({ setAnimationSpeed, showToast })} />);
    selectOptionByValue(getSelect('Animation speed'), '2x');
    expect(setAnimationSpeed).toHaveBeenCalledWith('2x');
    expect(showToast).toHaveBeenCalledWith('Animation speed set to 2x.');
  });

  it('renders the "Smooth Scrolling" toggle', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText('Smooth Scrolling')).toBeInTheDocument();
  });

  it('toggles smooth scrolling via the second switch', () => {
    const setSmoothScroll = vi.fn();
    const showToast = vi.fn();
    render(<PreferencesTab {...makeProps({ setSmoothScroll, showToast })} />);
    const toggles = screen.getAllByRole('switch');
    fireEvent.click(toggles[1]);
    expect(setSmoothScroll).toHaveBeenCalledWith(false);
    expect(showToast).toHaveBeenCalledWith('Smooth scrolling disabled.');
  });

  it('renders the "Font Size" select with 4 options', () => {
    render(<PreferencesTab {...makeProps()} />);
    const select = getSelect('Font size');
    expect(getSelectOptions(select).length).toBe(4);
  });

  it('changes the font size via the select', () => {
    const setFontSize = vi.fn();
    const showToast = vi.fn();
    render(<PreferencesTab {...makeProps({ setFontSize, showToast })} />);
    selectOptionByValue(getSelect('Font size'), 'large');
    expect(setFontSize).toHaveBeenCalledWith('large');
    expect(showToast).toHaveBeenCalledWith('Font size set to 18px.');
  });

  it('sets the documentElement.fontSize via setFontScale (overrides the px value)', () => {
    render(<PreferencesTab {...makeProps()} />);
    selectOptionByValue(getSelect('Font size'), 'xl');
    expect(document.documentElement.style.fontSize).toBe('125%');
  });

  it('persists the font size preference to localStorage', () => {
    render(<PreferencesTab {...makeProps()} />);
    selectOptionByValue(getSelect('Font size'), 'small');
    expect(localStorage.getItem('smartbill_a11y_font_size')).toBe('small');
  });
});

describe('PreferencesTab — Replay Welcome Tour', () => {
  it('renders the "Replay Welcome Tour" section', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText('Replay Welcome Tour')).toBeInTheDocument();
  });

  it('renders the Replay button', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Replay/i })).toBeInTheDocument();
  });

  it('calls startTour when the Replay button is clicked', () => {
    const startTour = vi.fn();
    shellMock.getState.mockReturnValue({ startTour });
    render(<PreferencesTab {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Replay/i }));
    expect(startTour).toHaveBeenCalledTimes(1);
  });
});

describe('PreferencesTab — About SmartBILL card', () => {
  it('renders the SmartBILL logo image', () => {
    render(<PreferencesTab {...makeProps()} />);
    const logo = screen.getByRole('img', { name: /SmartBILL logo/i });
    expect(logo.getAttribute('src')).toBe('/smartbill-logo.png');
  });

  it('renders the SmartBILL app name', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 3, name: 'SmartBILL' })).toBeInTheDocument();
  });

  it('renders 6 feature badges', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText('Sales/Purchase')).toBeInTheDocument();
    expect(screen.getByText('GST Compliance')).toBeInTheDocument();
    expect(screen.getByText('AI Scanner')).toBeInTheDocument();
    expect(screen.getByText('Production Orders')).toBeInTheDocument();
    expect(screen.getByText('Stock')).toBeInTheDocument();
    expect(screen.getByText('P&L')).toBeInTheDocument();
  });

  it('renders the tech stack summary', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText(/Next\.js 16/i)).toBeInTheDocument();
  });

  it('renders the copyright line', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText(/© 2026 SmartBILL/i)).toBeInTheDocument();
  });
});

describe('PreferencesTab — stored preferences', () => {
  it('initializes the theme from localStorage when present', () => {
    localStorage.setItem('smartbill_theme_pref', 'dark');
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByRole('button', { name: /^Dark/i }).getAttribute('aria-pressed')).toBe('true');
  });

  it('initializes the accent from localStorage when present', () => {
    localStorage.setItem('smartbill_accent', 'blue');
    render(<PreferencesTab {...makeProps()} />);
    expectSelectValue(getSelect('Accent color'), 'blue');
  });

  it('initializes the warmth slider from localStorage when present', () => {
    localStorage.setItem('smartbill_warmth', '75');
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText('4600K')).toBeInTheDocument();
  });
});

describe('PreferencesTab — Text Style picker (v23: dropdown, 23 styles)', () => {
  it('renders the "Text Style" section heading', () => {
    render(<PreferencesTab {...makeProps()} />);
    expect(screen.getByText('Text Style')).toBeInTheDocument();
  });

  it('renders the picker as a compact dropdown (not a card grid)', () => {
    render(<PreferencesTab {...makeProps()} />);
    const trigger = getSelect('Text style');
    expect(trigger).toBeInTheDocument();
    expect(document.querySelectorAll('[data-text-style]')).toHaveLength(0);
  });

  it('lists one option per style (23 styles ≥ standing requirement of 10)', () => {
    render(<PreferencesTab {...makeProps()} />);
    const opts = getSelectOptions(getSelect('Text style'));
    expect(opts.length).toBe(23);
  });

  it('includes the retro Windows-era and coding styles in the dropdown', () => {
    render(<PreferencesTab {...makeProps()} />);
    const opts = getSelectOptions(getSelect('Text style'));
    const values = opts.map((o) => o.value);
    for (const key of ['win95', 'win98', 'win2000', 'winxp', 'vt323', 'fira-code', 'source-code-pro', 'ibm-plex-mono', 'cascadia-code', 'ubuntu-mono', 'space-mono']) {
      expect(values, `dropdown missing style '${key}'`).toContain(key);
    }
  });

  it('marks Inter as the selected value by default (no stored preference)', () => {
    render(<PreferencesTab {...makeProps()} />);
    const trigger = getSelect('Text style');
    expectSelectValue(trigger, 'inter');
    expect(getSelectLabel(trigger)).toMatch(/^Inter —/);
  });

  it('typesets every dropdown option label in its OWN font (menu = specimen sheet)', () => {
    render(<PreferencesTab {...makeProps()} />);
    const trigger = getSelect('Text style');
    openSelect(trigger);
    const opts = screen.getAllByRole('option');
    expect(opts.length).toBe(23);
    for (const opt of opts) {
      const label = opt.querySelector('.tselect-option-label') as HTMLElement | null;
      expect(label, `option ${opt.getAttribute('data-value')} label missing`).not.toBeNull();
      expect(label!.getAttribute('style')).toMatch(/font-family/i);
    }
    const win95 = opts.find((o) => o.getAttribute('data-value') === 'win95');
    expect(win95!.querySelector('.tselect-option-label')!.getAttribute('style')).toContain('MS Sans Serif');
    const fira = opts.find((o) => o.getAttribute('data-value') === 'fira-code');
    expect(fira!.querySelector('.tselect-option-label')!.getAttribute('style')).toContain('Fira Code');
    closeSelect(trigger);
  });

  it('typesets the closed trigger in the SELECTED style\'s font', () => {
    render(<PreferencesTab {...makeProps()} />);
    const trigger = getSelect('Text style');
    const value = trigger.querySelector('.tselect-value') as HTMLElement;
    expect(value.style.fontFamily).toContain('Inter');
  });

  it('applies a style instantly: sets <html data-font> + updates the trigger + toasts', () => {
    const showToast = vi.fn();
    render(<PreferencesTab {...makeProps({ showToast })} />);
    selectOptionByValue(getSelect('Text style'), 'poppins');
    expect(document.documentElement.getAttribute('data-font')).toBe('poppins');
    expectSelectValue(getSelect('Text style'), 'poppins');
    expect(showToast).toHaveBeenCalledWith('Text style set to Poppins.');
  });

  it('applies the retro Windows 95 style end-to-end', () => {
    render(<PreferencesTab {...makeProps()} />);
    selectOptionByValue(getSelect('Text style'), 'win95');
    expect(document.documentElement.getAttribute('data-font')).toBe('win95');
    expect(localStorage.getItem('smartbill_text_style')).toBe('win95');
  });

  it('applies a coding style end-to-end (Fira Code)', () => {
    const showToast = vi.fn();
    render(<PreferencesTab {...makeProps({ showToast })} />);
    selectOptionByValue(getSelect('Text style'), 'fira-code');
    expect(document.documentElement.getAttribute('data-font')).toBe('fira-code');
    expect(showToast).toHaveBeenCalledWith('Text style set to Fira Code.');
  });

  it('persists the selection to localStorage under smartbill_text_style', () => {
    render(<PreferencesTab {...makeProps()} />);
    selectOptionByValue(getSelect('Text style'), 'merriweather');
    expect(localStorage.getItem('smartbill_text_style')).toBe('merriweather');
  });

  it('switches styles repeatedly (last selection wins)', () => {
    render(<PreferencesTab {...makeProps()} />);
    selectOptionByValue(getSelect('Text style'), 'roboto');
    selectOptionByValue(getSelect('Text style'), 'lora');
    expect(document.documentElement.getAttribute('data-font')).toBe('lora');
    expect(localStorage.getItem('smartbill_text_style')).toBe('lora');
  });

  it('initializes the selection from localStorage when present', () => {
    localStorage.setItem('smartbill_text_style', 'playfair-display');
    render(<PreferencesTab {...makeProps()} />);
    expectSelectValue(getSelect('Text style'), 'playfair-display');
  });
});
