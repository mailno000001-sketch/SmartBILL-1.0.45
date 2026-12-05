import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ShortcutsHelp from '@/components/smartbill/ShortcutsHelp';
import { KEYBOARD_SHORTCUTS } from '@/components/smartbill/useAppShellStore';

afterEach(() => {
  vi.restoreAllMocks();
});

const openHelp = () => render(<ShortcutsHelp onClose={vi.fn()} />);

describe('ShortcutsHelp — rendering', () => {
  it('renders a dialog labelled "Keyboard Shortcuts"', () => {
    openHelp();
    expect(screen.getByRole('dialog', { name: /keyboard shortcuts/i })).toBeInTheDocument();
  });

  it('renders every section from KEYBOARD_SHORTCUTS (single source of truth)', () => {
    openHelp();
    for (const section of KEYBOARD_SHORTCUTS) {
      expect(screen.getByText(section.group)).toBeInTheDocument();
      expect(section.items.length).toBeGreaterThan(0);
      const sample = section.items[0];
      expect(screen.getAllByText(sample.label).length).toBeGreaterThan(0);
    }
  });

  it('marks shortcut keys as <kbd> elements (non-interactive, readable)', () => {
    const { container } = openHelp();
    const kbds = container.querySelectorAll('kbd');
    const totalShortcuts = KEYBOARD_SHORTCUTS.reduce((n, s) => n + s.items.length, 0);
    expect(kbds.length).toBeGreaterThanOrEqual(totalShortcuts);
  });
});

describe('ShortcutsHelp — dismissal', () => {
  it('Escape requests close', () => {
    const onClose = vi.fn();
    render(<ShortcutsHelp onClose={onClose} />);
    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the Close button requests close (aria-labelled)', () => {
    const onClose = vi.fn();
    render(<ShortcutsHelp onClose={onClose} />);
    const btn = screen.getByRole('button', { name: /close shortcuts/i });
    act(() => {
      fireEvent.click(btn);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
