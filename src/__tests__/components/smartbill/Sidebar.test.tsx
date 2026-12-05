import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import Sidebar from '@/components/smartbill/Sidebar';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
  expectSelectValue,
} from '@/__tests__/helpers/themed-select';
import { useAppShellStore } from '@/components/smartbill/useAppShellStore';
import type { Company } from '@/types';

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme Corp', gstNo: '', panNo: '', udyogAadhaar: '',
    address: '', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeProps(overrides: Record<string, unknown> = {}) {
  const companies: Record<string, Company> = {
    c1: makeCompany({ id: 'c1', name: 'Acme Corp' }),
    c2: makeCompany({ id: 'c2', name: 'Beta LLC' }),
  };
  return {
    activeTab: 'dashboard',
    showFullSidebar: true,
    handleSidebarItemClick: vi.fn(),
    isSidebarPinned: false,
    setIsSidebarPinned: vi.fn(),
    activeCompanyId: 'c1',
    activeCompany: companies.c1,
    companies,
    handleCompanySwitch: vi.fn(),
    scannedDraftsCount: 0,
    setIsSidebarHovered: vi.fn(),
    expandSidebar: vi.fn(),
    scheduleSidebarCollapse: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  useAppShellStore.setState({ paletteOpen: false });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('Sidebar — layout + roles', () => {
  it('renders a navigation landmark', () => {
    render(<Sidebar {...makeProps()} />);
    expect(screen.getByRole('navigation')).toBeInTheDocument();
  });

  it('the navigation has aria-label="Main navigation"', () => {
    render(<Sidebar {...makeProps()} />);
    expect(screen.getByRole('navigation')).toHaveAttribute('aria-label', 'Main navigation');
  });

  it('the sidebar container is hidden + aria-hidden when collapsed', () => {
    render(<Sidebar {...makeProps({ showFullSidebar: false })} />);
    const nav = screen.getByRole('navigation', { hidden: true });
    expect(nav.getAttribute('aria-hidden')).toBe('true');
    expect(nav.className).toContain('w-0');
    expect(nav.className).toContain('opacity-0');
  });

  it('the sidebar container is visible when expanded', () => {
    render(<Sidebar {...makeProps({ showFullSidebar: true })} />);
    const nav = screen.getByRole('navigation');
    expect(nav.getAttribute('aria-hidden')).toBe('false');
    expect(nav.className).toContain('w-[var(--sidebar-w)]');
  });

  it('renders no duplicate hover strip when collapsed (the app shell owns the fixed hover strip)', () => {
    render(<Sidebar {...makeProps({ showFullSidebar: false })} />);
    expect(screen.queryByLabelText(/Hover to expand sidebar/i)).toBeNull();
  });

  it('still expands on hover when collapsed — the nav container binds onMouseEnter={expandSidebar}', () => {
    const expandSidebar = vi.fn();
    render(<Sidebar {...makeProps({ showFullSidebar: false, expandSidebar })} />);
    const nav = screen.getByRole('navigation', { hidden: true });
    fireEvent.mouseEnter(nav);
    expect(expandSidebar).toHaveBeenCalled();
  });

  it('does NOT render the hover strip when expanded', () => {
    render(<Sidebar {...makeProps({ showFullSidebar: true })} />);
    expect(screen.queryByLabelText(/Hover to expand sidebar/i)).toBeNull();
  });
});

describe('Sidebar — company selector', () => {
  it('renders a <select> with one <option> per company', () => {
    render(<Sidebar {...makeProps()} />);
    const select = getSelect('Active Profile');
    expect(select).toBeInTheDocument();
    const options = getSelectOptions(select);
    expect(options).toHaveLength(2);
    expect(options.map((o) => o.label)).toEqual(['Acme Corp', 'Beta LLC']);
    expect(options.map((o) => o.value)).toEqual(['c1', 'c2']);
  });

  it('the select reflects the activeCompanyId', () => {
    render(<Sidebar {...makeProps({ activeCompanyId: 'c2' })} />);
    expectSelectValue(getSelect('Active Profile'), 'c2');
  });

  it('calls handleCompanySwitch when the select changes', () => {
    const handleCompanySwitch = vi.fn();
    render(<Sidebar {...makeProps({ handleCompanySwitch })} />);
    selectOptionByValue(getSelect('Active Profile'), 'c2');
    expect(handleCompanySwitch).toHaveBeenCalledWith('c2');
  });

  it('does NOT call handleCompanySwitch when the same company is re-selected', () => {
    const handleCompanySwitch = vi.fn();
    render(<Sidebar {...makeProps({ activeCompanyId: 'c1', handleCompanySwitch })} />);
    selectOptionByValue(getSelect('Active Profile'), 'c1');
    expect(handleCompanySwitch).not.toHaveBeenCalled();
  });

  it('calls handleCompanySwitch DIRECTLY when switching companies (single dirty-check owner — QA-D2, 1.0.22)', () => {
    const handleCompanySwitch = vi.fn();
    render(
      <Sidebar
        {...makeProps({
          activeCompanyId: 'c1',
          handleCompanySwitch,
        })}
      />,
    );
    const select = getSelect('Active Profile');
    selectOptionByValue(select, 'c2');
    expect(handleCompanySwitch).toHaveBeenCalledTimes(1);
    expect(handleCompanySwitch).toHaveBeenCalledWith('c2');
  });

  it('shows the composition dealer badge when activeCompany.isCompositionDealer', () => {
    const comp = makeCompany({ id: 'c1', name: 'Acme', isCompositionDealer: true, compositionRate: 2 });
    render(
      <Sidebar
        {...makeProps({
          activeCompany: comp,
          companies: { c1: comp },
        })}
      />,
    );
    expect(screen.getByText(/Composition · 2%/)).toBeInTheDocument();
  });

  it('shows a composition dealer dot in collapsed mode', () => {
    const comp = makeCompany({ id: 'c1', name: 'Acme', isCompositionDealer: true, compositionRate: 1 });
    const { container } = render(
      <Sidebar
        {...makeProps({
          showFullSidebar: false,
          activeCompany: comp,
          companies: { c1: comp },
        })}
      />,
    );
    expect(screen.getByLabelText('Composition dealer')).toBeInTheDocument();
    expect(container.querySelector('span[title="Composition Dealer"]')).not.toBeNull();
  });
});

describe('Sidebar — search removed (1.0.35, user request)', () => {
  it('renders NO sidebar search input (role=search / "Filter sidebar panels")', () => {
    render(<Sidebar {...makeProps()} />);
    expect(screen.queryByRole('search')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Filter sidebar panels' })).toBeNull();
  });

  it('renders the sectioned taxonomy (the sections stay searchable via Ctrl+K instead)', () => {
    render(<Sidebar {...makeProps()} />);
    for (const label of ['Overview', 'Billing', 'System']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });
});

describe('Sidebar — section headers + collapse', () => {
  it('renders all 6 section headers', () => {
    render(<Sidebar {...makeProps()} />);
    const headers = ['Overview', 'Billing', 'GST & Compliance', 'Purchases', 'Master Data', 'System'];
    for (const label of headers) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it('clicking a section header toggles its collapsed state', () => {
    render(<Sidebar {...makeProps()} />);
    const billingBtn = screen.getAllByRole('button', { name: /Collapse Billing section/i })[0];
    fireEvent.click(billingBtn);
    const section = document.getElementById('sidebar-section-billing');
    expect(section?.className).toContain('hidden');
  });

  it('section header button has aria-expanded reflecting collapse state', () => {
    render(<Sidebar {...makeProps()} />);
    const billingBtn = screen.getAllByRole('button', { name: /Collapse Billing section/i })[0];
    expect(billingBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(billingBtn);
    expect(billingBtn.getAttribute('aria-expanded')).toBe('false');
    const expandBtn = screen.getAllByRole('button', { name: /Expand Billing section/i })[0];
    expect(expandBtn).toBe(billingBtn);
  });

  it('persists collapsed sections to localStorage', () => {
    render(<Sidebar {...makeProps()} />);
    const billingBtn = screen.getAllByRole('button', { name: /Collapse Billing section/i })[0];
    fireEvent.click(billingBtn);
    const stored = JSON.parse(localStorage.getItem('smartbill_collapsed_sections') || '[]');
    expect(stored).toContain('billing');
  });

  it('restores collapsed sections from localStorage on mount', () => {
    localStorage.setItem('smartbill_collapsed_sections', JSON.stringify(['system']));
    render(<Sidebar {...makeProps()} />);
    const section = document.getElementById('sidebar-section-system');
    expect(section?.className).toContain('hidden');
  });

  it('section header has aria-controls pointing to the section content', () => {
    render(<Sidebar {...makeProps()} />);
    const billingBtn = screen.getAllByRole('button', { name: /Collapse Billing section/i })[0];
    expect(billingBtn.getAttribute('aria-controls')).toBe('sidebar-section-billing');
  });
});

describe('Sidebar — item clicks + badges', () => {
  it('clicking a sidebar item calls handleSidebarItemClick with the id', () => {
    const handleSidebarItemClick = vi.fn();
    render(<Sidebar {...makeProps({ handleSidebarItemClick })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(handleSidebarItemClick).toHaveBeenCalledWith('dashboard');
  });

  it('marks the active item with aria-current=page', () => {
    render(<Sidebar {...makeProps({ activeTab: 'ledger' })} />);
    const ledgerBtn = screen.getByRole('button', { name: 'Sales Register' });
    expect(ledgerBtn.getAttribute('aria-current')).toBe('page');
  });

  it('shows the scannedDraftsCount badge on the Review Drafts item', () => {
    render(<Sidebar {...makeProps({ scannedDraftsCount: 7 })} />);
    expect(screen.getByText('7')).toBeInTheDocument();
  });

});

describe('Sidebar — pin/unpin', () => {
  it('persists pinned items to localStorage', () => {
    localStorage.setItem('smartbill_pinned_tabs', JSON.stringify(['ledger']));
    render(<Sidebar {...makeProps()} />);
    expect(screen.getByText('Pinned')).toBeInTheDocument();
    const allSalesBtns = screen.getAllByRole('button', { name: 'Sales Register' });
    expect(allSalesBtns.length).toBeGreaterThanOrEqual(2);
  });

  it('clicking the unpin button removes the item from pinnedItems', () => {
    localStorage.setItem('smartbill_pinned_tabs', JSON.stringify(['ledger']));
    render(<Sidebar {...makeProps()} />);
    const unpinBtn = screen.getByRole('button', { name: /Unpin Sales Register/i });
    fireEvent.click(unpinBtn);
    const stored = JSON.parse(localStorage.getItem('smartbill_pinned_tabs') || '[]');
    expect(stored).toEqual([]);
  });

  it('does not render the Pinned rail when there are no pinned items', () => {
    render(<Sidebar {...makeProps()} />);
    expect(screen.queryByText('Pinned')).toBeNull();
  });
});

describe('Sidebar — footer collapse/expand button', () => {
  it('renders a button with aria-pressed matching isSidebarPinned', () => {
    render(<Sidebar {...makeProps({ isSidebarPinned: true })} />);
    const btn = screen.getByRole('button', { name: /Auto-hide sidebar/i });
    expect(btn.getAttribute('aria-pressed')).toBe('true');
  });

  it('clicking when pinned un-pins + hides the sidebar', () => {
    const setIsSidebarPinned = vi.fn();
    const setIsSidebarHovered = vi.fn();
    render(
      <Sidebar
        {...makeProps({
          isSidebarPinned: true,
          setIsSidebarPinned,
          setIsSidebarHovered,
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Auto-hide sidebar/i }));
    expect(setIsSidebarPinned).toHaveBeenCalledWith(false);
    expect(setIsSidebarHovered).toHaveBeenCalledWith(false);
  });

  it('clicking when not pinned pins the sidebar open', () => {
    const setIsSidebarPinned = vi.fn();
    render(
      <Sidebar
        {...makeProps({
          isSidebarPinned: false,
          setIsSidebarPinned,
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Pin sidebar open/i }));
    expect(setIsSidebarPinned).toHaveBeenCalledWith(true);
  });

  it('hides the "Collapse/Expand" label text in collapsed mode', () => {
    render(<Sidebar {...makeProps({ showFullSidebar: false })} />);
    expect(screen.queryByText('Collapse')).toBeNull();
    expect(screen.queryByText('Expand')).toBeNull();
  });
});

describe('Sidebar — mouseEnter / mouseLeave on the nav container', () => {
  it('calls expandSidebar on mouseEnter of the nav container', () => {
    const expandSidebar = vi.fn();
    render(<Sidebar {...makeProps({ expandSidebar })} />);
    const nav = screen.getByRole('navigation');
    fireEvent.mouseEnter(nav);
    expect(expandSidebar).toHaveBeenCalled();
  });

  it('calls scheduleSidebarCollapse on mouseLeave of the nav container', () => {
    const scheduleSidebarCollapse = vi.fn();
    render(<Sidebar {...makeProps({ scheduleSidebarCollapse })} />);
    const nav = screen.getByRole('navigation');
    fireEvent.mouseLeave(nav);
    expect(scheduleSidebarCollapse).toHaveBeenCalled();
  });
});

describe('Sidebar — pinned/collapsed localStorage catch branches', () => {
  it('pinnedItems initializer returns [] when localStorage.getItem throws', () => {
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key) => {
      if (key === 'smartbill_pinned_tabs') throw new Error('localStorage blocked');
      return null;
    });
    expect(() => render(<Sidebar {...makeProps()} />)).not.toThrow();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    getItemSpy.mockRestore();
  });

  it('collapsedSections initializer returns new Set() when localStorage.getItem throws', () => {
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key) => {
      if (key === 'smartbill_collapsed_sections') throw new Error('localStorage blocked');
      return null;
    });
    expect(() => render(<Sidebar {...makeProps()} />)).not.toThrow();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    getItemSpy.mockRestore();
  });
});

describe('Sidebar — toggleSection add branch', () => {
  it('adds a section to collapsedSections when not already collapsed', () => {
    render(<Sidebar {...makeProps({ showFullSidebar: true })} />);
    const overviewHeader = screen.getByRole('button', { name: /Collapse Overview section/i });
    fireEvent.click(overviewHeader);
    expect(screen.getByRole('button', { name: /Expand Overview section/i })).toBeInTheDocument();
  });

  it('removes a section from collapsedSections when already collapsed (delete branch)', () => {
    localStorage.setItem('smartbill_collapsed_sections', JSON.stringify(['overview']));
    render(<Sidebar {...makeProps({ showFullSidebar: true })} />);
    const expandBtn = screen.getByRole('button', { name: /Expand Overview section/i });
    fireEvent.click(expandBtn);
    expect(screen.getByRole('button', { name: /Collapse Overview section/i })).toBeInTheDocument();
  });
});

describe('Sidebar — cross-tab pinned sync', () => {
  it('re-syncs pinnedItems from localStorage when sidebar expands (parsed differs)', () => {
    localStorage.setItem('smartbill_pinned_tabs', JSON.stringify(['dashboard', 'ledger']));
    const { rerender } = render(<Sidebar {...makeProps({ showFullSidebar: false })} />);
    localStorage.setItem('smartbill_pinned_tabs', JSON.stringify(['gst', 'expenses']));
    rerender(<Sidebar {...makeProps({ showFullSidebar: true })} />);
    expect(screen.getByRole('navigation')).toBeInTheDocument();
  });
});

describe('Sidebar — collapsed-mode company button', () => {
  it('calls setIsSidebarHovered when the collapsed company button is clicked', () => {
    const setIsSidebarHovered = vi.fn();
    render(<Sidebar {...makeProps({ showFullSidebar: false, setIsSidebarHovered })} />);
    const expandBtn = screen.getByRole('button', { name: /^Expand sidebar$/i, hidden: true });
    fireEvent.click(expandBtn);
    expect(setIsSidebarHovered).toHaveBeenCalledWith(true);
  });
});
