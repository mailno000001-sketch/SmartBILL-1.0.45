import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  EmptyState,
  Skeleton,
  SubTabs,
  HelpIcon,
  Modal,
  Icons,
} from '@/components/Common';
import { Icon } from '@/components/Common/Icon';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EmptyState', () => {
  it('renders the title', () => {
    render(<EmptyState title="No products yet" />);
    expect(screen.getByText('No products yet')).toBeInTheDocument();
  });

  it('renders the description when provided', () => {
    render(<EmptyState title="No data" description="Add your first record." />);
    expect(screen.getByText('Add your first record.')).toBeInTheDocument();
  });

  it('does not render a description when not provided', () => {
    render(<EmptyState title="Just a title" />);
    expect(screen.queryByText('Add your first record.')).not.toBeInTheDocument();
  });

  it('renders the icon when provided', () => {
    render(<EmptyState title="Empty" icon={<span data-testid="ic">X</span>} />);
    expect(screen.getByTestId('ic')).toBeInTheDocument();
  });

  it('does not render the icon slot when not provided', () => {
    const { container } = render(<EmptyState title="No icon" />);
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it('renders the action when provided', () => {
    render(<EmptyState title="t" action={<button>Add</button>} />);
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it('applies the className prop', () => {
    const { container } = render(<EmptyState title="t" className="custom-class" />);
    expect(container.querySelector('.empty-state')?.classList.contains('custom-class')).toBe(true);
  });
});

describe('Skeleton', () => {
  it('renders the default 5 rows × 6 cols', () => {
    const { container } = render(<Skeleton />);
    const rows = container.querySelectorAll('.flex.border-b.border-muted.gap-px');
    expect(rows).toHaveLength(5);
    expect(rows[0].querySelectorAll('.flex-1.h-12').length).toBe(6);
  });

  it('renders the custom rows × cols', () => {
    const { container } = render(<Skeleton rows={3} cols={4} />);
    const rows = container.querySelectorAll('.flex.border-b.border-muted.gap-px');
    expect(rows).toHaveLength(3);
    expect(rows[0].querySelectorAll('.flex-1.h-12').length).toBe(4);
  });

  it('renders a header row', () => {
    const { container } = render(<Skeleton />);
    expect(container.querySelector('.h-10.bg-muted.border-b')).not.toBeNull();
  });

  it('has aria-hidden=true for accessibility', () => {
    const { container } = render(<Skeleton />);
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('SubTabs', () => {
  const tabs = [
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' },
    { id: 'c', label: 'Gamma' },
  ];

  it('renders all tab buttons', () => {
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Alpha' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Beta' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Gamma' })).toBeInTheDocument();
  });

  it('marks the active tab with aria-selected=true', () => {
    render(<SubTabs tabs={tabs} activeTab="b" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Alpha' }).getAttribute('aria-selected')).toBe('false');
    expect(screen.getByRole('tab', { name: 'Beta' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Gamma' }).getAttribute('aria-selected')).toBe('false');
  });

  it('calls onChange with the tab id on click', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={tabs} activeTab="a" onChange={onChange} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Gamma' }));
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('renders the tabpanel when children are provided', () => {
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}}><div>panel content</div></SubTabs>);
    expect(screen.getByRole('tabpanel')).toBeInTheDocument();
    expect(screen.getByText('panel content')).toBeInTheDocument();
  });

  it('does not render a tabpanel when children are omitted', () => {
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
  });

  it('sets aria-label on the tablist when provided', () => {
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} ariaLabel="Custom label" />);
    expect(screen.getByRole('tablist').getAttribute('aria-label')).toBe('Custom label');
  });

  it('defaults the aria-label to "Sub-navigation"', () => {
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByRole('tablist').getAttribute('aria-label')).toBe('Sub-navigation');
  });

  it('activates the focused tab on Enter', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={tabs} activeTab="a" onChange={onChange} />);
    const beta = screen.getByRole('tab', { name: 'Beta' });
    fireEvent.click(beta);
    onChange.mockClear();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('activates the focused tab on Space', () => {
    const onChange = vi.fn();
    render(<SubTabs tabs={tabs} activeTab="a" onChange={onChange} />);
    const beta = screen.getByRole('tab', { name: 'Beta' });
    fireEvent.click(beta);
    onChange.mockClear();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: ' ' });
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('moves focus right on ArrowRight', () => {
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    const alpha = screen.getByRole('tab', { name: 'Alpha' });
    alpha.focus();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Beta' }));
  });

  it('moves focus left on ArrowLeft', () => {
    render(<SubTabs tabs={tabs} activeTab="b" onChange={() => {}} />);
    const beta = screen.getByRole('tab', { name: 'Beta' });
    beta.focus();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Alpha' }));
  });

  it('wraps from last to first on ArrowRight', () => {
    render(<SubTabs tabs={tabs} activeTab="c" onChange={() => {}} />);
    const gamma = screen.getByRole('tab', { name: 'Gamma' });
    gamma.focus();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Alpha' }));
  });

  it('wraps from first to last on ArrowLeft', () => {
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    const alpha = screen.getByRole('tab', { name: 'Alpha' });
    alpha.focus();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Gamma' }));
  });

  it('moves focus to the first tab on Home', () => {
    render(<SubTabs tabs={tabs} activeTab="c" onChange={() => {}} />);
    const gamma = screen.getByRole('tab', { name: 'Gamma' });
    gamma.focus();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Home' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Alpha' }));
  });

  it('moves focus to the last tab on End', () => {
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    const alpha = screen.getByRole('tab', { name: 'Alpha' });
    alpha.focus();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'End' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Gamma' }));
  });

  it('renders the count badge when count is provided', () => {
    const tabs = [{ id: 'a', label: 'Alpha', count: 5 }];
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('renders the icon when provided', () => {
    const tabs = [{ id: 'a', label: 'Alpha', icon: <span data-testid="tic">★</span> }];
    render(<SubTabs tabs={tabs} activeTab="a" onChange={() => {}} />);
    expect(screen.getByTestId('tic')).toBeInTheDocument();
  });
});

describe('HelpIcon', () => {
  it('renders a button with the help label', () => {
    render(<HelpIcon text="A helpful tip" />);
    expect(screen.getByRole('button', { name: 'Help' })).toBeInTheDocument();
  });

  it('uses the provided label', () => {
    render(<HelpIcon text="A tip" label="Custom help" />);
    expect(screen.getByRole('button', { name: 'Custom help' })).toBeInTheDocument();
  });

  it('does not show the tooltip on initial render', () => {
    render(<HelpIcon text="A tip" />);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('shows the tooltip text on mouse enter', () => {
    render(<HelpIcon text="Hover tip text" />);
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Help' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Hover tip text');
  });

  it('hides the tooltip on mouse leave', () => {
    render(<HelpIcon text="Hover tip text" />);
    const btn = screen.getByRole('button', { name: 'Help' });
    fireEvent.mouseEnter(btn);
    fireEvent.mouseLeave(btn);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('shows the tooltip on focus', () => {
    render(<HelpIcon text="Focus tip" />);
    fireEvent.focus(screen.getByRole('button', { name: 'Help' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Focus tip');
  });

  it('hides the tooltip on blur', () => {
    render(<HelpIcon text="Focus tip" />);
    const btn = screen.getByRole('button', { name: 'Help' });
    fireEvent.focus(btn);
    fireEvent.blur(btn);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('toggles the tooltip on click', () => {
    render(<HelpIcon text="Click tip" />);
    const btn = screen.getByRole('button', { name: 'Help' });
    fireEvent.click(btn);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.click(btn);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('renders a "Learn more" link when learnMoreUrl is provided', () => {
    render(<HelpIcon text="Tip" learnMoreUrl="https://example.com" />);
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Help' }));
    const link = screen.getByRole('link', { name: /Learn more/ });
    expect(link.getAttribute('href')).toBe('https://example.com');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('uses the custom learnMoreLabel when provided', () => {
    render(<HelpIcon text="Tip" learnMoreUrl="https://example.com" learnMoreLabel="Read docs" />);
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Help' }));
    expect(screen.getByRole('link', { name: /Read docs/ })).toBeInTheDocument();
  });

  it('hides the tooltip on Escape key', () => {
    render(<HelpIcon text="Tip" />);
    const btn = screen.getByRole('button', { name: 'Help' });
    fireEvent.click(btn);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.keyDown(btn, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});

describe('Modal', () => {
  it('renders null when open=false (default)', () => {
    const { container } = render(<Modal onClose={() => {}} title="Test">Body</Modal>);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('renders the dialog when open=true', () => {
    render(<Modal open onClose={() => {}} title="My Modal">Body content</Modal>);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('My Modal')).toBeInTheDocument();
    expect(screen.getByText('Body content')).toBeInTheDocument();
  });

  it('renders the dialog when isOpen=true (legacy prop)', () => {
    render(<Modal isOpen onClose={() => {}} title="Legacy">Body</Modal>);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('prefers `open` over `isOpen` when both are set', () => {
    const { rerender } = render(<Modal open={false} isOpen onClose={() => {}} title="T">B</Modal>);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(<Modal open isOpen={false} onClose={() => {}} title="T">B</Modal>);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('calls onClose when the close button is clicked', () => {
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T">B</Modal>);
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when Escape is pressed', () => {
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T">B</Modal>);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when the backdrop is clicked (closeOnBackdrop=true)', () => {
    const onClose = vi.fn();
    render(<Modal open onClose={onClose} title="T">B</Modal>);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does NOT call onClose on backdrop click when closeOnBackdrop=false', () => {
    const onClose = vi.fn();
    render(<Modal open closeOnBackdrop={false} onClose={onClose} title="T">B</Modal>);
    const backdrop = document.body.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('locks body scroll while open and restores on close', () => {
    document.body.style.overflow = '';
    const { unmount } = render(<Modal open onClose={() => {}} title="T">B</Modal>);
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('');
  });

  it('uses the maxWidth class for the chosen preset', () => {
    const { rerender } = render(<Modal open onClose={() => {}} title="T" maxWidth="sm">B</Modal>);
    let panel = document.body.querySelector('.bg-card') as HTMLElement;
    expect(panel.className).toContain('max-w-sm');
    rerender(<Modal open onClose={() => {}} title="T" maxWidth="2xl">B</Modal>);
    panel = document.body.querySelector('.bg-card') as HTMLElement;
    expect(panel.className).toContain('max-w-2xl');
  });

  it('uses a stable title id derived from useId', () => {
    render(<Modal open onClose={() => {}} title="My Title">B</Modal>);
    const dialog = screen.getByRole('dialog');
    const labelledBy = dialog.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)).toHaveTextContent('My Title');
  });

  it('uses the explicit titleId when provided', () => {
    render(<Modal open onClose={() => {}} title="T" titleId="custom-title">B</Modal>);
    expect(screen.getByRole('dialog').getAttribute('aria-labelledby')).toBe('custom-title');
    expect(document.getElementById('custom-title')).toHaveTextContent('T');
  });
});

describe('Icon', () => {
  it('renders the Font Awesome icon class', () => {
    const { container } = render(<Icon name="upload" />);
    const i = container.querySelector('i');
    expect(i?.className).toContain('fa-solid');
    expect(i?.className).toContain('fa-upload');
  });

  it('hides the icon from screen readers by default (aria-hidden=true)', () => {
    const { container } = render(<Icon name="upload" />);
    expect(container.querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('exposes the icon to screen readers when ariaLabel is provided', () => {
    const { container } = render(<Icon name="upload" ariaLabel="Upload a file" />);
    const i = container.querySelector('i');
    expect(i?.getAttribute('aria-hidden')).toBeNull();
    expect(i?.getAttribute('aria-label')).toBe('Upload a file');
    expect(i?.getAttribute('role')).toBe('img');
  });

  it('applies the spin class when spin=true', () => {
    const { container } = render(<Icon name="spinner" spin />);
    expect(container.querySelector('i')?.className).toContain('fa-spin');
  });

  it('applies the custom className', () => {
    const { container } = render(<Icon name="upload" className="text-blue-500" />);
    expect(container.querySelector('i')?.className).toContain('text-blue-500');
  });

  it('applies the fontSize style when size is provided', () => {
    const { container } = render(<Icon name="upload" size={24} />);
    expect(container.querySelector('i')?.style.fontSize).toBe('24px');
  });

  it('renders Icons.Upload as the upload icon', () => {
    const { container } = render(<Icons.Upload />);
    expect(container.querySelector('i')?.className).toContain('fa-upload');
  });

  it('renders Icons.Loader with fa-spin class', () => {
    const { container } = render(<Icons.Loader />);
    expect(container.querySelector('i')?.className).toContain('fa-spin');
    expect(container.querySelector('i')?.className).toContain('fa-spinner');
  });

  it('renders Icons.Plus as the plus icon', () => {
    const { container } = render(<Icons.Plus />);
    expect(container.querySelector('i')?.className).toContain('fa-plus');
  });

  it('renders Icons.Trash as the trash icon', () => {
    const { container } = render(<Icons.Trash />);
    expect(container.querySelector('i')?.className).toContain('fa-trash');
  });
});
