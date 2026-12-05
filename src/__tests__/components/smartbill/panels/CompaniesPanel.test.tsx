import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CompaniesPanel from '@/components/smartbill/panels/CompaniesPanel';
import {
  getSelect,
  getSelectOptions,
  getSelectValue,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type { Company } from '@/types';
import React from 'react';

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme Corp', gstNo: '27AAACA1234A1ZK', panNo: 'AAACA1234A', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: 'HDFC Bank\nA/C: 12345', defaultNotes: 'Thank you', terms: 'Terms apply',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeProps(overrides: Record<string, unknown> = {}): any {
  const noop = vi.fn();
  return {
    companies: { c1: makeCompany() },
    setCompanies: noop,
    activeCompanyId: 'c1',
    setActiveCompanyId: noop,
    editingCompanyId: null,
    setEditingCompanyId: noop,
    editingCompanyData: {},
    setEditingCompanyData: noop,
    newCompanyName: '',
    setNewCompanyName: noop,
    handleSaveCompanyEdit: noop,
    handleAddCompany: noop,
    handleDeleteCompany: noop,
    handleLogoUpload: noop,
    showToast: noop,
    confirmAction: noop,
    navigateTo: noop,
    logAction: noop,
    activeCompany: makeCompany(),
    pageLoading: false,
    handleCompanySwitch: noop,
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CompaniesPanel — header + add company', () => {
  it('renders the section title "Company Management"', () => {
    render(<CompaniesPanel {...makeProps()} />);
    expect(screen.getByText('Company Management')).toBeInTheDocument();
  });

  it('renders the New Company Name input + Add Company button', () => {
    render(<CompaniesPanel {...makeProps()} />);
    expect(screen.getByPlaceholderText('New Company Name...')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Company/i })).toBeInTheDocument();
  });

  it('Add Company button calls handleAddCompany', () => {
    const handleAddCompany = vi.fn();
    render(<CompaniesPanel {...makeProps({ handleAddCompany })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Company/i }));
    expect(handleAddCompany).toHaveBeenCalled();
  });

  it('Enter key in the New Company Name input triggers handleAddCompany', () => {
    const handleAddCompany = vi.fn();
    render(<CompaniesPanel {...makeProps({ handleAddCompany })} />);
    const input = screen.getByPlaceholderText('New Company Name...');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(handleAddCompany).toHaveBeenCalled();
  });

  it('Non-Enter key in the New Company Name input does NOT trigger handleAddCompany', () => {
    const handleAddCompany = vi.fn();
    render(<CompaniesPanel {...makeProps({ handleAddCompany })} />);
    const input = screen.getByPlaceholderText('New Company Name...');
    fireEvent.keyDown(input, { key: 'Escape' });
    fireEvent.keyDown(input, { key: 'Tab' });
    fireEvent.keyDown(input, { key: 'a' });
    expect(handleAddCompany).not.toHaveBeenCalled();
  });

  it('New Company Name input value reflects newCompanyName prop', () => {
    render(<CompaniesPanel {...makeProps({ newCompanyName: 'Beta LLC' })} />);
    const input = screen.getByPlaceholderText('New Company Name...') as HTMLInputElement;
    expect(input.value).toBe('Beta LLC');
  });

  it('New Company Name input value falls back to "" when newCompanyName is falsy', () => {
    render(<CompaniesPanel {...makeProps({ newCompanyName: '' })} />);
    const input = screen.getByPlaceholderText('New Company Name...') as HTMLInputElement;
    expect(input.value).toBe('');
  });

  it('New Company Name onChange calls setNewCompanyName with the typed value', () => {
    const setNewCompanyName = vi.fn();
    render(<CompaniesPanel {...makeProps({ setNewCompanyName })} />);
    fireEvent.change(screen.getByPlaceholderText('New Company Name...'), { target: { value: 'Gamma Inc' } });
    expect(setNewCompanyName).toHaveBeenCalledWith('Gamma Inc');
  });

  it('renders no company cards when companies is empty', () => {
    const { container } = render(<CompaniesPanel {...makeProps({ companies: {} })} />);
    expect(container.querySelectorAll('.sb-elevate').length).toBe(0);
  });
});

describe('CompaniesPanel — company cards', () => {
  it('renders a card for each company in `companies`', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }),
      c2: makeCompany({ id: 'c2', name: 'Beta Corp' }),
    };
    render(<CompaniesPanel {...makeProps({ companies, activeCompanyId: 'c1' })} />);
    expect(screen.getByText('Alpha Corp')).toBeInTheDocument();
    expect(screen.getByText('Beta Corp')).toBeInTheDocument();
  });

  it('shows the "Active" badge on the active company card', () => {
    const companies = { c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }) };
    render(<CompaniesPanel {...makeProps({ companies, activeCompanyId: 'c1' })} />);
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('does NOT show the "Active" badge on non-active company cards', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }),
      c2: makeCompany({ id: 'c2', name: 'Beta Corp' }),
    };
    render(<CompaniesPanel {...makeProps({ companies, activeCompanyId: 'c1' })} />);
    expect(screen.getAllByText('Active').length).toBe(1);
  });

  it('shows "Switch Context" button on non-active company cards', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }),
      c2: makeCompany({ id: 'c2', name: 'Beta Corp' }),
    };
    render(<CompaniesPanel {...makeProps({ companies, activeCompanyId: 'c1' })} />);
    expect(screen.getByRole('button', { name: /Switch Context/i })).toBeInTheDocument();
  });

  it('does NOT show the "Switch Context" button on the active company card', () => {
    const companies = { c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }) };
    render(<CompaniesPanel {...makeProps({ companies, activeCompanyId: 'c1' })} />);
    expect(screen.queryByRole('button', { name: /Switch Context/i })).not.toBeInTheDocument();
  });

  it('Switch Context button calls handleCompanySwitch with the company id', () => {
    const handleCompanySwitch = vi.fn();
    const companies = {
      c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }),
      c2: makeCompany({ id: 'c2', name: 'Beta Corp' }),
    };
    render(<CompaniesPanel {...makeProps({ companies, activeCompanyId: 'c1', handleCompanySwitch })} />);
    fireEvent.click(screen.getByRole('button', { name: /Switch Context/i }));
    expect(handleCompanySwitch).toHaveBeenCalledWith('c2');
  });

  it('shows GSTIN/PAN/Udyam Aadhaar fields when present', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', gstNo: '27AAACA1234A1ZK', panNo: 'AAACA1234A', udyogAadhaar: 'UDYAM-1234' }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    expect(screen.getByText('27AAACA1234A1ZK')).toBeInTheDocument();
    expect(screen.getByText('AAACA1234A')).toBeInTheDocument();
    expect(screen.getByText('UDYAM-1234')).toBeInTheDocument();
  });

  it('does NOT render GSTIN/PAN/Udyam labels when those fields are empty', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', gstNo: '', panNo: '', udyogAadhaar: '' }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    expect(screen.queryByText('GSTIN:')).not.toBeInTheDocument();
    expect(screen.queryByText('PAN:')).not.toBeInTheDocument();
    expect(screen.queryByText('Udyam Aadhaar:')).not.toBeInTheDocument();
  });

  it('shows the company address when set', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', address: '456 Oak Avenue' }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    expect(screen.getByText('456 Oak Avenue')).toBeInTheDocument();
  });

  it('shows Bank Details block when bankDetails is set', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', bankDetails: 'HDFC Bank\nA/C: 99999' }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    expect(screen.getByText('Bank Details:')).toBeInTheDocument();
    expect(screen.getByText(/HDFC Bank/)).toBeInTheDocument();
  });

  it('shows Default Notes/Terms block when defaultNotes is set', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', defaultNotes: 'Goods once sold not returnable' }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    expect(screen.getByText('Default Notes/Terms:')).toBeInTheDocument();
    expect(screen.getByText('Goods once sold not returnable')).toBeInTheDocument();
  });

  it('does NOT render Bank Details / Default Notes blocks when those fields are empty', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', bankDetails: '', defaultNotes: '' }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    expect(screen.queryByText('Bank Details:')).not.toBeInTheDocument();
    expect(screen.queryByText('Default Notes/Terms:')).not.toBeInTheDocument();
  });

  it('renders the company logo image when c.logo is set', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', logo: 'data:image/png;base64,abc' }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    const img = screen.getByAltText('Acme Corp logo') as HTMLImageElement;
    expect(img.src).toBe('data:image/png;base64,abc');
  });

  it('falls back to the Invoice Templates logo when c.logo is null (1.0.35, owner request)', () => {
    const tpl = { id: 't1', name: 'Default', isDefault: true, logo: 'data:image/png;base64,tpl' } as unknown as Company['templates'][number];
    const companies = {
      c1: makeCompany({ id: 'c1', logo: null, templates: [tpl] }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    const img = screen.getByAltText('Acme Corp logo') as HTMLImageElement;
    expect(img.src).toBe('data:image/png;base64,tpl');
  });

  it('prefers the company logo over the Invoice Templates logo', () => {
    const tpl = { id: 't1', name: 'Default', isDefault: true, logo: 'data:image/png;base64,tpl' } as unknown as Company['templates'][number];
    const companies = {
      c1: makeCompany({ id: 'c1', logo: 'data:image/png;base64,own', templates: [tpl] }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    const img = screen.getByAltText('Acme Corp logo') as HTMLImageElement;
    expect(img.src).toBe('data:image/png;base64,own');
  });

  it('does NOT render a logo image when c.logo is null and no template has one', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', logo: null }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    expect(screen.queryByAltText(/logo/i)).not.toBeInTheDocument();
  });

  it('shows "Composition Dealer" badge when isCompositionDealer is true', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', isCompositionDealer: true, compositionRate: 1 }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    expect(screen.getByText(/Composition Dealer/i)).toBeInTheDocument();
  });

  it('does NOT show "Composition Dealer" badge when isCompositionDealer is false', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', isCompositionDealer: false }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    expect(screen.queryByText(/Composition Dealer/i)).not.toBeInTheDocument();
  });

  it('Composition Dealer badge title shows the composition rate', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', isCompositionDealer: true, compositionRate: 5 }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    const badge = screen.getByText(/Composition Dealer/i).closest('[title]');
    expect(badge?.getAttribute('title')).toBe('Composition Rate: 5%');
  });

  it('Composition Dealer badge falls back to 1% rate when compositionRate is missing', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', isCompositionDealer: true, compositionRate: undefined as unknown as number }),
    };
    render(<CompaniesPanel {...makeProps({ companies })} />);
    const badge = screen.getByText(/Composition Dealer/i).closest('[title]');
    expect(badge?.getAttribute('title')).toBe('Composition Rate: 1%');
  });
});

describe('CompaniesPanel — xl responsive action-cluster grid (Task 8 layout rebuild)', () => {

  it('card with registration meta uses the 3-ZONE xl grid (identity | meta | actions)', () => {
    const { container } = render(<CompaniesPanel {...makeProps()} />);
    const card = container.querySelector<HTMLElement>('.sb-elevate');
    expect(card).not.toBeNull();
    expect(card!.className).toContain('xl:grid');
    expect(card!.className).toContain('xl:grid-cols-[minmax(0,1fr)_minmax(210px,0.7fr)_auto]');
  });

  it('card WITHOUT registration meta collapses to the 2-zone grid (no dead middle cell)', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', gstNo: '', panNo: '', udyogAadhaar: '' }),
    };
    const { container } = render(<CompaniesPanel {...makeProps({ companies })} />);
    const card = container.querySelector<HTMLElement>('.sb-elevate');
    expect(card).not.toBeNull();
    expect(card!.className).toContain('xl:grid-cols-[minmax(0,1fr)_auto]');
    expect(card!.className).not.toContain('minmax(210px,0.7fr)');
  });

  it('the card is a flex-column stack BELOW xl (mobile/tablet) and a grid AT xl', () => {
    const { container } = render(<CompaniesPanel {...makeProps()} />);
    const card = container.querySelector<HTMLElement>('.sb-elevate');
    expect(card!.className).toContain('flex flex-col');
    expect(card!.className).toContain('xl:grid');
  });

  it('the action cluster is an .eq-row sibling group (equal button boxes)', () => {
    const { container } = render(<CompaniesPanel {...makeProps()} />);
    const card = container.querySelector<HTMLElement>('.sb-elevate');
    const actionRow = card!.querySelector<HTMLElement>('.eq-row');
    expect(actionRow).not.toBeNull();
    expect(actionRow!.textContent).toContain('Edit Details');
  });

  it('Bank Details + Default Notes are xl:col-span-full rows under the zones', () => {
    const { container } = render(<CompaniesPanel {...makeProps()} />);
    const bank = [...container.querySelectorAll('p')].find((p) =>
      p.textContent?.startsWith('Bank Details:'),
    );
    const notes = [...container.querySelectorAll('p')].find((p) =>
      p.textContent?.startsWith('Default Notes/Terms:'),
    );
    expect(bank).toBeDefined();
    expect(notes).toBeDefined();
    expect(bank!.classList.contains('xl:col-span-full')).toBe(true);
    expect(notes!.classList.contains('xl:col-span-full')).toBe(true);
  });

  it('the registration meta renders as its OWN zone (sibling of identity, not inside it)', () => {
    const { container } = render(<CompaniesPanel {...makeProps()} />);
    const card = container.querySelector<HTMLElement>('.sb-elevate');
    const nameHeading = card!.querySelector('h3');
    expect(nameHeading?.textContent).toContain('Acme Corp');
    const metaZone = [...container.querySelectorAll('p')].find((p) =>
      p.textContent?.includes('GSTIN:'),
    );
    expect(metaZone).toBeDefined();
    expect(metaZone!.closest('.sb-elevate')).toBe(card);
    expect(metaZone!.parentElement!.contains(nameHeading!)).toBe(false);
  });

  it('the address line lives in the identity zone under the company name', () => {
    const { container } = render(<CompaniesPanel {...makeProps()} />);
    const card = container.querySelector<HTMLElement>('.sb-elevate');
    const nameHeading = card!.querySelector('h3');
    const address = [...container.querySelectorAll('p')].find((p) =>
      p.textContent === '123 Business Rd',
    );
    expect(address).toBeDefined();
    expect(address!.closest('.sb-elevate')).toBe(card);
    expect(nameHeading!.parentElement).toBe(address!.parentElement);
  });

  it('opening the edit form turns the grid OFF (form spans the full card width)', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    const { container } = render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1', editingCompanyData: { name: 'Acme Corp' },
    })} />);
    const card = container.querySelector<HTMLElement>('.sb-elevate');
    expect(card).not.toBeNull();
    expect(card!.className).toContain('flex flex-col');
    expect(card!.className).not.toContain('xl:grid');
    expect(screen.getByLabelText('Company Name')).toBeInTheDocument();
  });
});

describe('CompaniesPanel — edit form (open + fields)', () => {
  it('Edit Details button opens the edit form (calls setEditingCompanyId + setEditingCompanyData)', () => {
    const setEditingCompanyId = vi.fn();
    const setEditingCompanyData = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }) };
    render(<CompaniesPanel {...makeProps({
      companies,
      setEditingCompanyId,
      setEditingCompanyData,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit Details/i }));
    expect(setEditingCompanyId).toHaveBeenCalledWith('c1');
    expect(setEditingCompanyData).toHaveBeenCalled();
  });

  it('Edit Details button seeds editingCompanyData with all company fields', () => {
    const setEditingCompanyData = vi.fn();
    const companies = {
      c1: makeCompany({
        id: 'c1', name: 'Alpha Corp', address: '123 St', gstNo: '27AAACA1234A1ZK',
        panNo: 'AAACA1234A', udyogAadhaar: 'UDYAM-1', bankDetails: 'HDFC',
        defaultNotes: 'Thanks', logo: 'data:image/png;base64,xyz',
        isCompositionDealer: true, compositionRate: 5,
      }),
    };
    render(<CompaniesPanel {...makeProps({ companies, setEditingCompanyData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit Details/i }));
    const data = setEditingCompanyData.mock.calls[0][0];
    expect(data).toEqual({
      name: 'Alpha Corp', address: '123 St', gstNo: '27AAACA1234A1ZK',
      panNo: 'AAACA1234A', udyogAadhaar: 'UDYAM-1', bankDetails: 'HDFC',
      defaultNotes: 'Thanks', logo: 'data:image/png;base64,xyz',
      isCompositionDealer: true, compositionRate: 5,
    });
  });

  it('Edit Details button falls back compositionRate to 1 when missing on company', () => {
    const setEditingCompanyData = vi.fn();
    const companies = {
      c1: makeCompany({ id: 'c1', compositionRate: undefined as unknown as number }),
    };
    render(<CompaniesPanel {...makeProps({ companies, setEditingCompanyData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit Details/i }));
    const data = setEditingCompanyData.mock.calls[0][0];
    expect(data.compositionRate).toBe(1);
  });

  it('Edit Details button falls back logo to null when c.logo is missing', () => {
    const setEditingCompanyData = vi.fn();
    const companies = {
      c1: makeCompany({ id: 'c1', logo: undefined as unknown as string }),
    };
    render(<CompaniesPanel {...makeProps({ companies, setEditingCompanyData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit Details/i }));
    const data = setEditingCompanyData.mock.calls[0][0];
    expect(data.logo).toBeNull();
  });

  it('Edit Details button falls back all empty/falsy company fields to defaults', () => {
    const setEditingCompanyData = vi.fn();
    const companies = {
      c1: makeCompany({
        id: 'c1', name: 'Empty Co',
        address: '', gstNo: '', panNo: '', udyogAadhaar: '',
        bankDetails: '', defaultNotes: '',
        logo: undefined as unknown as string,
        isCompositionDealer: false,
        compositionRate: undefined as unknown as number,
      }),
    };
    render(<CompaniesPanel {...makeProps({ companies, setEditingCompanyData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit Details/i }));
    const data = setEditingCompanyData.mock.calls[0][0];
    expect(data).toEqual({
      name: 'Empty Co', address: '', gstNo: '', panNo: '', udyogAadhaar: '',
      bankDetails: '', defaultNotes: '', logo: null,
      isCompositionDealer: false, compositionRate: 1,
    });
  });

  it('renders the edit form fields when editingCompanyId matches a company', () => {
    const companies = { c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }) };
    render(<CompaniesPanel {...makeProps({
      companies,
      editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha Corp', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '', defaultNotes: '', logo: null },
    })} />);
    expect(screen.getByLabelText('Company Name')).toBeInTheDocument();
    expect(screen.getByLabelText(/GSTIN/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/PAN No/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Udyog Aadhaar/i)).toBeInTheDocument();
  });

  it('renders the Address / Bank Details / Default Notes textarea fields', () => {
    const companies = { c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }) };
    render(<CompaniesPanel {...makeProps({
      companies,
      editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha Corp', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '', defaultNotes: '', logo: null },
    })} />);
    expect(screen.getByLabelText('Address')).toBeInTheDocument();
    expect(screen.getByLabelText('Bank Details')).toBeInTheDocument();
    expect(screen.getByLabelText('Default Notes/Terms')).toBeInTheDocument();
  });

  it('Company Name input reflects editingCompanyData.name', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Acme Co' },
    })} />);
    expect((screen.getByLabelText('Company Name') as HTMLInputElement).value).toBe('Acme Co');
  });

  it('Company Name input onChange calls setEditingCompanyData with a functional updater', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ name: '' }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: '' },
      setEditingCompanyData,
    })} />);
    fireEvent.change(screen.getByLabelText('Company Name'), { target: { value: 'New Name' } });
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ name: 'New Name' });
  });

  it('GSTIN input onChange uppercases the typed value', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ gstNo: '' }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', gstNo: '' },
      setEditingCompanyData,
    })} />);
    fireEvent.change(screen.getByLabelText(/GSTIN/i), { target: { value: '27aaaca1234a1zk' } });
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ gstNo: '27AAACA1234A1ZK' });
  });

  it('PAN input onChange uppercases the typed value', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ panNo: '' }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', panNo: '' },
      setEditingCompanyData,
    })} />);
    fireEvent.change(screen.getByLabelText(/PAN No/i), { target: { value: 'aaaca1234a' } });
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ panNo: 'AAACA1234A' });
  });

  it('Udyog Aadhaar input onChange calls setEditingCompanyData', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ udyogAadhaar: '' }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', udyogAadhaar: '' },
      setEditingCompanyData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Udyog Aadhaar/i), { target: { value: 'UDYAM-9999' } });
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ udyogAadhaar: 'UDYAM-9999' });
  });

  it('Address textarea onChange calls setEditingCompanyData', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ address: '' }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', address: '' },
      setEditingCompanyData,
    })} />);
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'New Addr' } });
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ address: 'New Addr' });
  });

  it('Bank Details textarea onChange calls setEditingCompanyData', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ bankDetails: '' }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', bankDetails: '' },
      setEditingCompanyData,
    })} />);
    fireEvent.change(screen.getByLabelText('Bank Details'), { target: { value: 'ICICI' } });
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ bankDetails: 'ICICI' });
  });

  it('Default Notes/Terms textarea onChange calls setEditingCompanyData', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ defaultNotes: '' }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', defaultNotes: '' },
      setEditingCompanyData,
    })} />);
    fireEvent.change(screen.getByLabelText('Default Notes/Terms'), { target: { value: 'T&C apply' } });
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ defaultNotes: 'T&C apply' });
  });

  it('GSTIN input onBlur sets touched.gstNo = true', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', gstNo: '27AAACA1234A1ZK' },
    })} />);
    expect(screen.queryByText(/Invalid GSTIN format/i)).not.toBeInTheDocument();
    fireEvent.blur(screen.getByLabelText(/GSTIN/i));
    expect(screen.queryByText(/Invalid GSTIN format/i)).not.toBeInTheDocument();
  });

  it('PAN input onBlur sets touched.panNo = true', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', panNo: 'AAACA1234A' },
    })} />);
    fireEvent.blur(screen.getByLabelText(/PAN No/i));
    expect(screen.queryByText(/Invalid PAN format/i)).not.toBeInTheDocument();
  });
});

describe('CompaniesPanel — edit form (inline validation)', () => {
  it('shows "Invalid GSTIN format (should be 15 chars)" after blur when GSTIN is malformed', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', gstNo: 'INVALID' },
    })} />);
    expect(screen.queryByText(/Invalid GSTIN format/i)).not.toBeInTheDocument();
    fireEvent.blur(screen.getByLabelText(/GSTIN/i));
    expect(screen.getByText(/Invalid GSTIN format \(should be 15 chars\)/i)).toBeInTheDocument();
  });

  it('shows "Wrong GSTIN checksum" after blur when GSTIN format is valid but checksum is wrong', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', gstNo: '27AAACA1234A1Z9' },
    })} />);
    fireEvent.blur(screen.getByLabelText(/GSTIN/i));
    expect(screen.getByText(/Wrong GSTIN checksum/i)).toBeInTheDocument();
  });

  it('does NOT show GSTIN error before blur (touched.gstNo is false)', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', gstNo: 'INVALID' },
    })} />);
    expect(screen.queryByText(/Invalid GSTIN format/i)).not.toBeInTheDocument();
  });

  it('does NOT show GSTIN error after blur when GSTIN is empty', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', gstNo: '' },
    })} />);
    fireEvent.blur(screen.getByLabelText(/GSTIN/i));
    expect(screen.queryByText(/Invalid GSTIN/i)).not.toBeInTheDocument();
  });

  it('does NOT show GSTIN error after blur when GSTIN is valid', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', gstNo: '27AAACA1234A1ZK' },
    })} />);
    fireEvent.blur(screen.getByLabelText(/GSTIN/i));
    expect(screen.queryByText(/Invalid GSTIN/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Wrong GSTIN/i)).not.toBeInTheDocument();
  });

  it('shows "Invalid PAN format" after blur when PAN is malformed', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', panNo: 'INVALID-PAN' },
    })} />);
    expect(screen.queryByText(/Invalid PAN format/i)).not.toBeInTheDocument();
    fireEvent.blur(screen.getByLabelText(/PAN No/i));
    expect(screen.getByText(/Invalid PAN format/i)).toBeInTheDocument();
  });

  it('does NOT show PAN error after blur when PAN is empty', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', panNo: '' },
    })} />);
    fireEvent.blur(screen.getByLabelText(/PAN No/i));
    expect(screen.queryByText(/Invalid PAN/i)).not.toBeInTheDocument();
  });

  it('sets aria-invalid on GSTIN input when there is an error', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', gstNo: 'INVALID' },
    })} />);
    const gstinInput = screen.getByLabelText(/GSTIN/i);
    expect(gstinInput.getAttribute('aria-invalid')).toBe('false');
    fireEvent.blur(gstinInput);
    expect(gstinInput.getAttribute('aria-invalid')).toBe('true');
  });

  it('sets aria-invalid on PAN input when there is an error', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', panNo: 'INVALID' },
    })} />);
    const panInput = screen.getByLabelText(/PAN No/i);
    expect(panInput.getAttribute('aria-invalid')).toBe('false');
    fireEvent.blur(panInput);
    expect(panInput.getAttribute('aria-invalid')).toBe('true');
  });

  it('links GSTIN input to its error via aria-describedby', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', gstNo: 'INVALID' },
    })} />);
    const gstinInput = screen.getByLabelText(/GSTIN/i);
    expect(gstinInput.getAttribute('aria-describedby')).toBeNull();
    fireEvent.blur(gstinInput);
    expect(gstinInput.getAttribute('aria-describedby')).toBe('company-gst-error');
  });

  it('links PAN input to its error via aria-describedby', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'X', panNo: 'INVALID' },
    })} />);
    const panInput = screen.getByLabelText(/PAN No/i);
    expect(panInput.getAttribute('aria-describedby')).toBeNull();
    fireEvent.blur(panInput);
    expect(panInput.getAttribute('aria-describedby')).toBe('company-pan-error');
  });
});

describe('CompaniesPanel — edit form (save flow)', () => {
  it('Save Changes calls handleSaveCompanyEdit when GSTIN/PAN formats are valid', () => {
    const handleSaveCompanyEdit = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies,
      editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', gstNo: '27AAACA1234A1ZK', panNo: 'AAACA1234A' },
      handleSaveCompanyEdit,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(handleSaveCompanyEdit).toHaveBeenCalledWith('c1');
  });

  it('Save Changes calls handleSaveCompanyEdit when GSTIN and PAN are both empty', () => {
    const handleSaveCompanyEdit = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', gstNo: '', panNo: '' },
      handleSaveCompanyEdit,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(handleSaveCompanyEdit).toHaveBeenCalledWith('c1');
  });

  it('Save Changes calls handleSaveCompanyEdit when GSTIN/PAN are whitespace-only', () => {
    const handleSaveCompanyEdit = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', gstNo: '   ', panNo: '   ' },
      handleSaveCompanyEdit,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(handleSaveCompanyEdit).toHaveBeenCalledWith('c1');
  });

  it('Save Changes blocks + shows error toast when GSTIN format is invalid', () => {
    const handleSaveCompanyEdit = vi.fn();
    const showToast = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies,
      editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', gstNo: 'INVALID', panNo: '' },
      handleSaveCompanyEdit,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(showToast).toHaveBeenCalledWith('Company GSTIN format is invalid (should be 15 chars).', 'error');
    expect(handleSaveCompanyEdit).not.toHaveBeenCalled();
  });

  it('Save Changes blocks + shows error toast when GSTIN checksum is wrong', () => {
    const handleSaveCompanyEdit = vi.fn();
    const showToast = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', gstNo: '27AAACA1234A1Z9', panNo: '' },
      handleSaveCompanyEdit, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(showToast).toHaveBeenCalledWith('Company GSTIN checksum digit is wrong.', 'error');
    expect(handleSaveCompanyEdit).not.toHaveBeenCalled();
  });

  it('Save Changes blocks + shows error toast when PAN format is invalid', () => {
    const handleSaveCompanyEdit = vi.fn();
    const showToast = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', gstNo: '', panNo: 'INVALID-PAN' },
      handleSaveCompanyEdit, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(showToast).toHaveBeenCalledWith('Company PAN format is invalid (5 letters + 4 digits + 1 letter).', 'error');
    expect(handleSaveCompanyEdit).not.toHaveBeenCalled();
  });

  it('Save Changes blocks + shows GSTIN error first when both GSTIN and PAN are invalid', () => {
    const handleSaveCompanyEdit = vi.fn();
    const showToast = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', gstNo: 'INVALID', panNo: 'INVALID-PAN' },
      handleSaveCompanyEdit, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(showToast).toHaveBeenCalledWith('Company GSTIN format is invalid (should be 15 chars).', 'error');
    expect(handleSaveCompanyEdit).not.toHaveBeenCalled();
  });
});

describe('CompaniesPanel — edit form (cancel + reset)', () => {
  it('Cancel button closes the edit form (setEditingCompanyId(null))', () => {
    const setEditingCompanyId = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies,
      editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha' },
      setEditingCompanyId,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(setEditingCompanyId).toHaveBeenCalledWith(null);
  });

  it('Cancel button resets touched state (verified via setEditingCompanyId(null) call)', () => {
    const setEditingCompanyId = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', gstNo: 'INVALID' },
      setEditingCompanyId,
    })} />);
    fireEvent.blur(screen.getByLabelText(/GSTIN/i));
    expect(screen.getByText(/Invalid GSTIN format/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(setEditingCompanyId).toHaveBeenCalledWith(null);
  });
});

describe('CompaniesPanel — edit form (logo upload)', () => {
  it('Remove logo button is rendered when editingCompanyData.logo is set', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies,
      editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', logo: 'data:image/png;base64,abc' },
    })} />);
    expect(screen.getByRole('button', { name: /^Remove$/i })).toBeInTheDocument();
  });

  it('Remove logo button is NOT rendered when editingCompanyData.logo is null', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', logo: null },
    })} />);
    expect(screen.queryByRole('button', { name: /^Remove$/i })).not.toBeInTheDocument();
  });

  it('Remove logo button calls setEditingCompanyData with logo: null', () => {
    const setEditingCompanyData = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', logo: 'data:image/png;base64,abc' },
      setEditingCompanyData,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Remove$/i }));
    expect(setEditingCompanyData).toHaveBeenCalled();
    const updater = setEditingCompanyData.mock.calls[0][0] as (_prev: Partial<Company>) => Partial<Company>;
    expect(updater({ logo: 'data:image/png;base64,abc' })).toEqual({ logo: null });
  });

  it('renders the logo preview <img> when editingCompanyData.logo is set', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', logo: 'data:image/png;base64,xyz' },
    })} />);
    const imgs = screen.getAllByAltText('Logo');
    const matching = imgs.filter(img => (img as HTMLImageElement).src === 'data:image/png;base64,xyz');
    expect(matching.length).toBeGreaterThan(0);
  });

  it('Upload Logo input is hidden + accepts image/*', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies,
      editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha' },
    })} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();
    expect(fileInput.accept).toBe('image/*');
  });

  it('Upload Logo input onChange calls handleLogoUpload', () => {
    const handleLogoUpload = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha' },
      handleLogoUpload,
    })} />);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [] } });
    expect(handleLogoUpload).toHaveBeenCalled();
  });
});

describe('CompaniesPanel — composition scheme (edit form)', () => {
  it('renders Composition Scheme toggle in the edit form', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies,
      editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: false },
    })} />);
    expect(screen.getByText('Composition Scheme Dealer')).toBeInTheDocument();
  });

  it('renders the Composition Scheme description text', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: false },
    })} />);
    expect(screen.getByText(/Opted in under Section 10 of CGST Act/i)).toBeInTheDocument();
  });

  it('renders the composition toggle checkbox with aria-checked reflecting state (off)', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: false },
    })} />);
    const checkbox = screen.getByRole('switch');
    expect(checkbox.getAttribute('aria-checked')).toBe('false');
    expect(checkbox).not.toBeChecked();
  });

  it('renders the composition toggle checkbox with aria-checked reflecting state (on)', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: true },
    })} />);
    const checkbox = screen.getByRole('switch');
    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    expect(checkbox).toBeChecked();
  });

  it('toggling the composition switch on calls setEditingCompanyData with isCompositionDealer: true', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ isCompositionDealer: false }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: false },
      setEditingCompanyData,
    })} />);
    fireEvent.click(screen.getByRole('switch'));
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ isCompositionDealer: true });
  });

  it('toggling the composition switch off calls setEditingCompanyData with isCompositionDealer: false', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ isCompositionDealer: true }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: true },
      setEditingCompanyData,
    })} />);
    fireEvent.click(screen.getByRole('switch'));
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ isCompositionDealer: false });
  });

  it('renders Composition Rate dropdown when isCompositionDealer is enabled', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies,
      editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: true, compositionRate: 1 },
    })} />);
    expect(screen.getByLabelText('Composition Rate')).toBeInTheDocument();
    const rateSelect = getSelect('Composition Rate');
    const values = getSelectOptions(rateSelect).map(o => o.value);
    expect(values).toEqual(['1', '0.5', '5']);
  });

  it('does NOT render Composition Rate dropdown when isCompositionDealer is disabled', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: false },
    })} />);
    expect(screen.queryByLabelText('Composition Rate')).not.toBeInTheDocument();
  });

  it('renders the composition-rate help text when enabled', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: true, compositionRate: 1 },
    })} />);
    expect(screen.getByText(/When this is enabled, invoices for this company will display/i)).toBeInTheDocument();
    expect(screen.getByText(/Composition Tax Invoice/)).toBeInTheDocument();
  });

  it('Composition Rate dropdown defaults to value 1 when compositionRate is undefined', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: true, compositionRate: undefined as unknown as number },
    })} />);
    const rateSelect = getSelect('Composition Rate');
    expect(getSelectValue(rateSelect)).toBe('1');
  });

  it('Composition Rate dropdown value reflects editingCompanyData.compositionRate', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: true, compositionRate: 5 },
    })} />);
    const rateSelect = getSelect('Composition Rate');
    expect(getSelectValue(rateSelect)).toBe('5');
  });

  it('Composition Rate onChange calls setEditingCompanyData with safeNum(value)', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ compositionRate: 1 }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: true, compositionRate: 1 },
      setEditingCompanyData,
    })} />);
    selectOptionByValue(getSelect('Composition Rate'), '0.5');
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ compositionRate: 0.5 });
  });

  it('Composition Rate onChange accepts the value 5 (Restaurant)', () => {
    const captured: unknown[] = [];
    const setEditingCompanyData = vi.fn((updater: (_prev: Partial<Company>) => Partial<Company>) => {
      captured.push(updater({ compositionRate: 1 }));
    });
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: true, compositionRate: 1 },
      setEditingCompanyData,
    })} />);
    selectOptionByValue(getSelect('Composition Rate'), '5');
    expect(setEditingCompanyData).toHaveBeenCalledTimes(1);
    expect(captured[0]).toEqual({ compositionRate: 5 });
  });

  it('renders 3 composition rate option labels (Manufacturer / Special Category / Restaurant)', () => {
    const companies = { c1: makeCompany({ id: 'c1' }) };
    render(<CompaniesPanel {...makeProps({
      companies, editingCompanyId: 'c1',
      editingCompanyData: { name: 'Alpha', isCompositionDealer: true, compositionRate: 1 },
    })} />);
    const rateSelect = getSelect('Composition Rate');
    const labels = getSelectOptions(rateSelect).map(o => o.label);
    expect(labels).toEqual([
      '1% — Manufacturer',
      '0.5% — Special Category (small businesses)',
      '5% — Restaurant / catering services',
    ]);
  });
});

describe('CompaniesPanel — delete flow', () => {
  it('Delete button calls confirmAction with summary text + DELETE requireText', () => {
    const confirmAction = vi.fn();
    const companies = {
      c1: makeCompany({ id: 'c1', name: 'Alpha Corp', ledger: [], parties: [], products: [], templates: [] }),
    };
    render(<CompaniesPanel {...makeProps({ companies, confirmAction })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    expect(confirmAction).toHaveBeenCalled();
    const [msg, onConfirm, _extra, requireText] = confirmAction.mock.calls[0];
    expect(msg).toMatch(/Delete "Alpha Corp"\?/);
    expect(msg).toMatch(/This cannot be undone\./);
    expect(typeof onConfirm).toBe('function');
    expect(requireText).toBe('DELETE');
  });

  it('Delete confirmation summary includes invoice/party/product/template counts', () => {
    const confirmAction = vi.fn();
    const companies = {
      c1: makeCompany({
        id: 'c1', name: 'Alpha Corp',
        ledger: [{ id: 'inv-1' } as never, { id: 'inv-2' } as never],
        parties: [{ id: 'p1' } as never],
        products: [{ id: 'pr1' } as never, { id: 'pr2' } as never, { id: 'pr3' } as never],
        templates: [{ id: 't1' } as never],
      }),
    };
    render(<CompaniesPanel {...makeProps({ companies, confirmAction })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    const msg = confirmAction.mock.calls[0][0] as string;
    expect(msg).toMatch(/2 invoices/);
    expect(msg).toMatch(/1 party/);
    expect(msg).toMatch(/3 products/);
    expect(msg).toMatch(/1 template/);
  });

  it('Delete confirmation summary uses plural "parties" when partyCount > 1', () => {
    const confirmAction = vi.fn();
    const companies = {
      c1: makeCompany({
        id: 'c1', name: 'Alpha Corp',
        parties: [{ id: 'p1' } as never, { id: 'p2' } as never],
      }),
    };
    render(<CompaniesPanel {...makeProps({ companies, confirmAction })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    const msg = confirmAction.mock.calls[0][0] as string;
    expect(msg).toMatch(/2 parties/);
    expect(msg).not.toMatch(/2 partys/);
  });

  it('Delete confirmation summary uses singular "invoice/party/product/template" when count is 1', () => {
    const confirmAction = vi.fn();
    const companies = {
      c1: makeCompany({
        id: 'c1', name: 'Alpha Corp',
        ledger: [{ id: 'inv-1' } as never],
        parties: [{ id: 'p1' } as never],
        products: [{ id: 'pr1' } as never],
        templates: [{ id: 't1' } as never],
      }),
    };
    render(<CompaniesPanel {...makeProps({ companies, confirmAction })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    const msg = confirmAction.mock.calls[0][0] as string;
    expect(msg).toMatch(/1 invoice\b/);
    expect(msg).toMatch(/1 party\b/);
    expect(msg).toMatch(/1 product\b/);
    expect(msg).toMatch(/1 template\b/);
  });

  it('Delete confirmation summary uses plurals when count is 0 (e.g. "0 invoices, 0 parties, 0 products, 0 templates")', () => {
    const confirmAction = vi.fn();
    const companies = {
      c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }),
    };
    render(<CompaniesPanel {...makeProps({ companies, confirmAction })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    const msg = confirmAction.mock.calls[0][0] as string;
    expect(msg).toMatch(/0 invoices/);
    expect(msg).toMatch(/0 parties/);
    expect(msg).toMatch(/0 products/);
    expect(msg).toMatch(/0 templates/);
  });

  it('Delete confirmation handles missing ledger/parties/products/templates on company (|| [] fallback)', () => {
    const confirmAction = vi.fn();
    const companies = {
      c1: {
        ...makeCompany({ id: 'c1', name: 'Sparse Co' }),
        ledger: undefined as unknown as never[],
        parties: undefined as unknown as never[],
        products: undefined as unknown as never[],
        templates: undefined as unknown as never[],
      },
    };
    render(<CompaniesPanel {...makeProps({ companies, confirmAction })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    const msg = confirmAction.mock.calls[0][0] as string;
    expect(msg).toMatch(/0 invoices/);
    expect(msg).toMatch(/0 parties/);
    expect(msg).toMatch(/0 products/);
    expect(msg).toMatch(/0 templates/);
  });

  it('Delete confirmation onConfirm callback calls handleDeleteCompany(id, name)', () => {
    const confirmAction = vi.fn();
    const handleDeleteCompany = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }) };
    render(<CompaniesPanel {...makeProps({ companies, confirmAction, handleDeleteCompany })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    onConfirm();
    expect(handleDeleteCompany).toHaveBeenCalledWith('c1', 'Alpha Corp');
  });

  it('Delete confirmation extraData is null', () => {
    const confirmAction = vi.fn();
    const companies = { c1: makeCompany({ id: 'c1', name: 'Alpha Corp' }) };
    render(<CompaniesPanel {...makeProps({ companies, confirmAction })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    const extraData = confirmAction.mock.calls[0][2];
    expect(extraData).toBeNull();
  });
});

describe('CompaniesPanel — multi-company rendering', () => {
  it('renders Switch Context + Edit Details + Delete buttons for each non-active company', () => {
    const companies = {
      c1: makeCompany({ id: 'c1', name: 'Alpha' }),
      c2: makeCompany({ id: 'c2', name: 'Beta' }),
      c3: makeCompany({ id: 'c3', name: 'Gamma' }),
    };
    render(<CompaniesPanel {...makeProps({ companies, activeCompanyId: 'c1' })} />);
    expect(screen.getAllByRole('button', { name: /Switch Context/i }).length).toBe(2);
    expect(screen.getAllByRole('button', { name: /Edit Details/i }).length).toBe(3);
    expect(screen.getAllByRole('button', { name: /Delete/i }).length).toBe(3);
  });

  it('renders only Edit Details + Delete (no Switch Context) for the active company', () => {
    const companies = { c1: makeCompany({ id: 'c1', name: 'Alpha' }) };
    render(<CompaniesPanel {...makeProps({ companies, activeCompanyId: 'c1' })} />);
    expect(screen.queryByRole('button', { name: /Switch Context/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit Details/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete/i })).toBeInTheDocument();
  });
});
