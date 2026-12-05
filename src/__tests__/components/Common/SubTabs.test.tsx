import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { SubTabs, type SubTabItem } from '@/components/Common/SubTabs';

afterEach(() => {
  vi.restoreAllMocks();
});

const basicTabs: SubTabItem[] = [
  { id: 'a', label: 'Alpha' },
  { id: 'b', label: 'Beta' },
  { id: 'c', label: 'Gamma' },
];

describe('SubTabs — rendering', () => {
  it('renders all tab buttons with their labels', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Alpha' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Beta' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Gamma' })).toBeInTheDocument();
  });

  it('renders a tablist with role=tablist', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });

  it('renders each tab with role=tab', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getAllByRole('tab')).toHaveLength(3);
  });

  it('renders no tabpanel when children are omitted', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
  });

  it('renders a tabpanel when children are provided', () => {
    render(
      <SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}}>
        <div>Panel content</div>
      </SubTabs>
    );
    expect(screen.getByRole('tabpanel')).toBeInTheDocument();
    expect(screen.getByText('Panel content')).toBeInTheDocument();
  });

  it('renders an empty list when tabs is empty', () => {
    render(<SubTabs tabs={[]} activeTab="x" onChange={() => {}} />);
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('renders a single tab when tabs has one entry', () => {
    render(<SubTabs tabs={[{ id: 'only', label: 'Only' }]} activeTab="only" onChange={() => {}} />);
    expect(screen.getAllByRole('tab')).toHaveLength(1);
  });
});

describe('SubTabs — aria-label', () => {
  it('defaults the tablist aria-label to "Sub-navigation"', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByRole('tablist').getAttribute('aria-label')).toBe('Sub-navigation');
  });

  it('uses the provided ariaLabel when set', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} ariaLabel="Reports section" />);
    expect(screen.getByRole('tablist').getAttribute('aria-label')).toBe('Reports section');
  });
});

describe('SubTabs — active state + aria', () => {
  it('marks the active tab with aria-selected=true', () => {
    render(<SubTabs tabs={basicTabs} activeTab="b" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Alpha' }).getAttribute('aria-selected')).toBe('false');
    expect(screen.getByRole('tab', { name: 'Beta' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Gamma' }).getAttribute('aria-selected')).toBe('false');
  });

  it('sets tabIndex=0 on the active tab and -1 on inactive tabs (roving tabindex)', () => {
    render(<SubTabs tabs={basicTabs} activeTab="b" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Alpha' }).tabIndex).toBe(-1);
    expect(screen.getByRole('tab', { name: 'Beta' }).tabIndex).toBe(0);
    expect(screen.getByRole('tab', { name: 'Gamma' }).tabIndex).toBe(-1);
  });

  it('sets aria-controls on each tab pointing to its tabpanel id', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    const alpha = screen.getByRole('tab', { name: 'Alpha' });
    expect(alpha.getAttribute('aria-controls')).toBe('tabpanel-a');
    expect(screen.getByRole('tab', { name: 'Beta' }).getAttribute('aria-controls')).toBe('tabpanel-b');
  });

  it('sets id="tab-<id>" on each tab button', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Alpha' }).id).toBe('tab-a');
    expect(screen.getByRole('tab', { name: 'Beta' }).id).toBe('tab-b');
  });

  it('sets id="tabpanel-<activeTab>" and aria-labelledby on the tabpanel', () => {
    render(
      <SubTabs tabs={basicTabs} activeTab="b" onChange={() => {}}>
        <div>content</div>
      </SubTabs>
    );
    const panel = screen.getByRole('tabpanel');
    expect(panel.id).toBe('tabpanel-b');
    expect(panel.getAttribute('aria-labelledby')).toBe('tab-b');
  });

  it('updates the tabpanel id when the activeTab changes', () => {
    const { rerender } = render(
      <SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}}>
        <div>content</div>
      </SubTabs>
    );
    expect(screen.getByRole('tabpanel').id).toBe('tabpanel-a');
    rerender(
      <SubTabs tabs={basicTabs} activeTab="c" onChange={() => {}}>
        <div>content</div>
      </SubTabs>
    );
    expect(screen.getByRole('tabpanel').id).toBe('tabpanel-c');
  });

  it('initializes the focusedIndex to the activeTab index on first render', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={basicTabs} activeTab="c" onChange={onChange} />);
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Enter' }); });
    expect(onChange).toHaveBeenCalledWith('c');
  });
});

describe('SubTabs — click interactions', () => {
  it('calls onChange with the clicked tab id', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={onChange} />);
    act(() => { fireEvent.click(screen.getByRole('tab', { name: 'Gamma' })); });
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('updates focusedIndex on click so a subsequent Enter activates the clicked tab', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={onChange} />);
    act(() => { fireEvent.click(screen.getByRole('tab', { name: 'Gamma' })); });
    onChange.mockClear(); 
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Enter' }); });
    expect(onChange).toHaveBeenCalledWith('c');
  });
});

describe('SubTabs — keyboard navigation', () => {
  it('moves focus right on ArrowRight', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    screen.getByRole('tab', { name: 'Alpha' }).focus();
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' }); });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Beta' }));
  });

  it('moves focus right on ArrowDown (alias for ArrowRight)', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    screen.getByRole('tab', { name: 'Alpha' }).focus();
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowDown' }); });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Beta' }));
  });

  it('moves focus left on ArrowLeft', () => {
    render(<SubTabs tabs={basicTabs} activeTab="b" onChange={() => {}} />);
    screen.getByRole('tab', { name: 'Beta' }).focus();
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' }); });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Alpha' }));
  });

  it('moves focus left on ArrowUp (alias for ArrowLeft)', () => {
    render(<SubTabs tabs={basicTabs} activeTab="b" onChange={() => {}} />);
    screen.getByRole('tab', { name: 'Beta' }).focus();
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowUp' }); });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Alpha' }));
  });

  it('wraps from last to first on ArrowRight', () => {
    render(<SubTabs tabs={basicTabs} activeTab="c" onChange={() => {}} />);
    screen.getByRole('tab', { name: 'Gamma' }).focus();
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' }); });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Alpha' }));
  });

  it('wraps from first to last on ArrowLeft', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    screen.getByRole('tab', { name: 'Alpha' }).focus();
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' }); });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Gamma' }));
  });

  it('moves focus to the first tab on Home', () => {
    render(<SubTabs tabs={basicTabs} activeTab="c" onChange={() => {}} />);
    screen.getByRole('tab', { name: 'Gamma' }).focus();
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Home' }); });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Alpha' }));
  });

  it('moves focus to the last tab on End', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    screen.getByRole('tab', { name: 'Alpha' }).focus();
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'End' }); });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Gamma' }));
  });

  it('activates the focused tab on Enter (after a click sets focus)', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={onChange} />);
    act(() => { fireEvent.click(screen.getByRole('tab', { name: 'Beta' })); });
    onChange.mockClear(); 
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Enter' }); });
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('activates the focused tab on Enter (after a focus event sets focusedIndex)', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={onChange} />);
    act(() => { fireEvent.focus(screen.getByRole('tab', { name: 'Beta' })); });
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Enter' }); });
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('activates the focused tab on Space (after a click sets focus)', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={onChange} />);
    act(() => { fireEvent.click(screen.getByRole('tab', { name: 'Gamma' })); });
    onChange.mockClear(); 
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: ' ' }); });
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('does nothing on unhandled keys (e.g. Tab)', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={onChange} />);
    screen.getByRole('tab', { name: 'Beta' }).focus();
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Tab' }); });
    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Beta' }));
  });

  it('prevents the default behavior on all handled keys', () => {
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    const tablist = screen.getByRole('tablist');
    const prevented: boolean[] = [];
    const events = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '];
    for (const key of events) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      Object.defineProperty(event, 'defaultPrevented', { get: () => true });
      const spy = vi.spyOn(event, 'preventDefault').mockImplementation(() => { prevented.push(true); });
      tablist.dispatchEvent(event);
      spy.mockRestore();
    }
    expect(prevented).toHaveLength(events.length);
  });
});

describe('SubTabs — count + icon slots', () => {
  it('renders the count badge when count is provided', () => {
    const tabs: SubTabItem[] = [{ id: 'a', label: 'Alpha', count: 5 }];
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('omits the count badge when count is undefined', () => {
    const tabs: SubTabItem[] = [{ id: 'a', label: 'Alpha' }];
    const { container } = render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    expect(container.querySelector('.rounded-full.tabular-nums')).toBeNull();
  });

  it('renders count=0 when explicitly provided', () => {
    const tabs: SubTabItem[] = [{ id: 'a', label: 'Alpha', count: 0 }];
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('uses a different background class on the count badge for active vs inactive tabs', () => {
    const tabs: SubTabItem[] = [
      { id: 'a', label: 'Alpha', count: 5 },
      { id: 'b', label: 'Beta', count: 6 },
    ];
    const { container } = render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    const badges = container.querySelectorAll('.rounded-full.tabular-nums');
    expect(badges).toHaveLength(2);
    expect(badges[0].classList.contains('bg-primary-foreground/20')).toBe(true);
    expect(badges[1].classList.contains('bg-muted')).toBe(true);
  });

  it('renders the icon when provided', () => {
    const tabs: SubTabItem[] = [{ id: 'a', label: 'Alpha', icon: <span data-testid="ic">★</span> }];
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByTestId('ic')).toBeInTheDocument();
  });

  it('renders icon, label, and count together', () => {
    const tabs: SubTabItem[] = [
      { id: 'a', label: 'Alpha', icon: <span data-testid="ic">★</span>, count: 9 },
    ];
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByTestId('ic')).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
  });
});

describe('SubTabs — className + composition', () => {
  it('applies the className to the outermost div', () => {
    const { container } = render(
      <SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} className="my-wrapper" />
    );
    expect(container.firstChild).toHaveClass('my-wrapper');
  });

  it('applies different styling to the active tab vs inactive tabs', () => {
    const { container } = render(<SubTabs tabs={basicTabs} activeTab="b" onChange={() => {}} />);
    const tabs = container.querySelectorAll('[role="tab"]');
    expect(tabs[1].classList.contains('bg-primary')).toBe(true);
    expect(tabs[1].classList.contains('text-primary-foreground')).toBe(true);
    expect(tabs[0].classList.contains('text-muted-foreground')).toBe(true);
    expect(tabs[0].classList.contains('border-transparent')).toBe(true);
  });

  it('updates aria-selected when activeTab changes', () => {
    const { rerender } = render(<SubTabs tabs={basicTabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Alpha' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Beta' }).getAttribute('aria-selected')).toBe('false');
    rerender(<SubTabs tabs={basicTabs} activeTab="b" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Alpha' }).getAttribute('aria-selected')).toBe('false');
    expect(screen.getByRole('tab', { name: 'Beta' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('SubTabs — focus handler updates focusedIndex', () => {
  it('updates focusedIndex when a tab receives focus (verified via Enter)', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={basicTabs} activeTab="a" onChange={onChange} />);
    act(() => { fireEvent.focus(screen.getByRole('tab', { name: 'Beta' })); });
    act(() => { fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Enter' }); });
    expect(onChange).toHaveBeenCalledWith('b');
  });
});
