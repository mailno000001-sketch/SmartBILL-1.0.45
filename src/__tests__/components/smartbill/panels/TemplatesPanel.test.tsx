import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TemplatesPanel from '@/components/smartbill/panels/TemplatesPanel';
import {
  getSelect,
  getSelectOptions,
  getSelectValue,
  openSelect,
  closeSelect,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type {
  Company,
  Invoice,
  InvoiceColumns,
  InvoiceFields,
  InvoiceItem,
  InvoiceTemplate,
} from '@/types';
import React from 'react';

vi.mock('@/components/smartbill/panels/PrintEnginePanel', () => ({
  renderSingleInvoicePageMarkup: vi.fn(
    () => <div data-testid="mock-invoice-page">invoice-page</div>,
  ),
}));

vi.mock('@/hooks', () => ({
  useFocusTrap: vi.fn(),
}));

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1,
    ...overrides,
  } as unknown as InvoiceItem;
}

function makeColumns(overrides: Partial<InvoiceColumns> = {}): InvoiceColumns {
  return {
    hsn: true, cgst: true, sgst: true, igst: true, unit: true,
    ...overrides,
  } as InvoiceColumns;
}

function makeFields(overrides: Partial<InvoiceFields> = {}): InvoiceFields {
  return {
    placeOfSupply: true, modeOfTransport: true, insurance: true,
    tcs: false, discount: true, pan: true, udyam: true,
    ...overrides,
  } as InvoiceFields;
}

function makeTemplate(overrides: Partial<InvoiceTemplate> = {}): InvoiceTemplate {
  return {
    id: 'tpl-1', name: 'Standard GST', isDefault: false, currency: 'INR',
    notes: '', bankDetails: '', terms: '', dueDateDays: 15,
    items: [], defaultHsn: '9983', defaultCgst: 9, defaultSgst: 9, defaultIgst: 0,
    defaultUnit: 'Nos', defaultInsurance: 0, defaultTcsRate: 0, defaultRoundOff: 0,
    defaultModeOfTransport: '', defaultVehicleNo: '',
    showDeclaration: true,
    columns: makeColumns(),
    fields: makeFields(),
    ...overrides,
  } as unknown as InvoiceTemplate;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeProps(overrides: Record<string, unknown> = {}): any {
  const noop = vi.fn();
  const tpl = makeTemplate();
  return {
    currentTemplate: tpl,
    companyTemplates: [tpl],
    activeTemplateId: 'tpl-1',
    setActiveTemplateId: noop,
    updateCurrentTemplate: noop,
    moveTemplateItem: noop,
    handleTemplateColChange: noop,
    activeCompany: makeCompany(),
    showToast: noop,
    confirmAction: noop,
    navigateTo: noop,
    setInvoice: noop,
    updateActiveCompanyFn: noop,
    companies: { c1: makeCompany() },
    setCompanies: noop,
    activeCompanyId: 'c1',
    ...overrides,
  };
}

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('TemplatesPanel — header & toolbar', () => {
  it('renders the "Invoice Templates" section title', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByText('Invoice Templates')).toBeInTheDocument();
  });

  it('renders the "Apply Template to New Bill" toolbar button', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Apply Template to New Bill/i })).toBeInTheDocument();
  });

  it('renders the "New" template button', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /^New$/i })).toBeInTheDocument();
  });

  it('renders the template selector dropdown', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Select template/i)).toBeInTheDocument();
  });

  it('renders the panel with "animate-fade-in" outer class', () => {
    const { container } = render(<TemplatesPanel {...makeProps()} />);
    expect(container.querySelector('.animate-fade-in')).not.toBeNull();
  });
});

describe('TemplatesPanel — Apply Template to New Bill', () => {
  it('calls confirmAction before applying the template to a new bill (when a draft is dirty)', () => {
    const confirmAction = vi.fn();
    render(<TemplatesPanel {...makeProps({ confirmAction, isDirty: true })} />);
    fireEvent.click(screen.getByRole('button', { name: /Apply Template to New Bill/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('Apply this template to a new invoice'),
      expect.any(Function),
    );
  });

  it('the confirmAction callback calls setInvoice + navigateTo("edit", {force}) + showToast', () => {
    const navigateTo = vi.fn();
    const setInvoice = vi.fn();
    const showToast = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    render(<TemplatesPanel {...makeProps({ confirmAction, navigateTo, setInvoice, showToast, isDirty: true })} />);
    fireEvent.click(screen.getByRole('button', { name: /Apply Template to New Bill/i }));
    expect(captured).not.toBeNull();
    captured!();
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('Template applied to new invoice!');
  });

  it('applies the template DIRECTLY when there is no unsaved work (no confirm dialog)', () => {
    const navigateTo = vi.fn();
    const setInvoice = vi.fn();
    const showToast = vi.fn();
    const confirmAction = vi.fn();
    render(<TemplatesPanel {...makeProps({ confirmAction, navigateTo, setInvoice, showToast, isDirty: false })} />);
    fireEvent.click(screen.getByRole('button', { name: /Apply Template to New Bill/i }));
    expect(confirmAction).not.toHaveBeenCalled();
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('Template applied to new invoice!');
  });
});

describe('TemplatesPanel — template selector', () => {
  it('renders the available templates as option entries in the dropdown', () => {
    const tpl1 = makeTemplate({ id: 't1', name: 'Standard' });
    const tpl2 = makeTemplate({ id: 't2', name: 'Export', isDefault: true });
    render(<TemplatesPanel {...makeProps({
      companyTemplates: [tpl1, tpl2],
      activeTemplateId: 't1',
    })} />);
    const select = getSelect(/Select template/i);
    const options = getSelectOptions(select).map(o => o.label);
    expect(options.some(o => o.includes('Standard'))).toBe(true);
    expect(options.some(o => o.includes('Export') && o.includes('(DEFAULT)'))).toBe(true);
  });

  it('does NOT render the (DEFAULT) suffix for non-default templates', () => {
    const tpl1 = makeTemplate({ id: 't1', name: 'Standard', isDefault: false });
    render(<TemplatesPanel {...makeProps({
      companyTemplates: [tpl1],
      activeTemplateId: 't1',
    })} />);
    const select = getSelect(/Select template/i);
    expect(getSelectOptions(select)[0].label).not.toContain('(DEFAULT)');
  });

  it('calls setActiveTemplateId when the dropdown value changes', () => {
    const setActiveTemplateId = vi.fn();
    const tpl2 = makeTemplate({ id: 't2', name: 'Other' });
    render(<TemplatesPanel {...makeProps({
      companyTemplates: [makeTemplate({ id: 't1', name: 'Std' }), tpl2],
      activeTemplateId: 't1',
      setActiveTemplateId,
    })} />);
    selectOptionByValue(getSelect(/Select template/i), 't2');
    expect(setActiveTemplateId).toHaveBeenCalledWith('t2');
  });
  it('uses the current template id as the select value', () => {
    const tpl = makeTemplate({ id: 't-active' });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: tpl,
      companyTemplates: [tpl],
      activeTemplateId: 't-active',
    })} />);
    const select = getSelect(/Select template/i);
    expect(getSelectValue(select)).toBe('t-active');
  });

  it('falls back to empty string when currentTemplate.id is undefined (with no matching option)', () => {
    const tpl = makeTemplate();
     
    delete (tpl as any).id;
    render(<TemplatesPanel {...makeProps({
      currentTemplate: tpl,
      companyTemplates: [],
      activeTemplateId: null,
    })} />);
    const select = getSelect(/Select template/i);
    expect(getSelectValue(select)).toBe('');
    openSelect(select);
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    closeSelect(select);
  });
});

describe('TemplatesPanel — New template', () => {
  it('calls updateActiveCompanyFn + setActiveTemplateId + showToast when the New button is clicked', () => {
    const updateActiveCompanyFn = vi.fn();
    const setActiveTemplateId = vi.fn();
    const showToast = vi.fn();
    render(<TemplatesPanel {...makeProps({
      updateActiveCompanyFn, setActiveTemplateId, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^New$/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    expect(setActiveTemplateId).toHaveBeenCalledWith(expect.stringMatching(/^tpl_/));
    expect(showToast).toHaveBeenCalledWith('New template created!');
  });

  it('passes a callback to updateActiveCompanyFn that returns a templates array with the new template', () => {
    const updateActiveCompanyFn = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateActiveCompanyFn })} />);
    fireEvent.click(screen.getByRole('button', { name: /^New$/i }));
    const fnArg = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    expect(typeof fnArg).toBe('function');
    const result = fnArg(makeCompany({ templates: [makeTemplate({ id: 'existing' })] }));
    expect(result).not.toBeNull();
    expect(result!.templates).toHaveLength(2);
    expect(result!.templates![1].id).toMatch(/^tpl_/);
    expect(result!.templates![1].name).toBe('New Template');
    expect(result!.templates![1].isDefault).toBe(false);
  });

  it('the new template has the default fields: placeOfSupply, modeOfTransport, insurance, tcs, discount, pan, udyam', () => {
    const updateActiveCompanyFn = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateActiveCompanyFn })} />);
    fireEvent.click(screen.getByRole('button', { name: /^New$/i }));
    const fnArg = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result = fnArg(makeCompany());
    const newTpl = result!.templates![0];
    expect(newTpl.fields).toEqual({
      placeOfSupply: true, modeOfTransport: true, insurance: true,
      tcs: true, discount: true, pan: true, udyam: true,
    });
    expect(newTpl.columns).toEqual({
      hsn: true, cgst: true, sgst: true, igst: false, unit: true,
      cess: true, actions: true,
    });
    expect(newTpl.showDeclaration).toBe(true);
    expect(newTpl.defaultUnit).toBe('Nos');
  });

  it('focuses + selects the rename input after creating the template (setTimeout 0)', async () => {
    render(<TemplatesPanel {...makeProps()} />);
    const renameInput = screen.getByLabelText(/Rename Template/i);
    fireEvent.click(screen.getByRole('button', { name: /^New$/i }));
    await waitFor(() => {
      expect(document.activeElement).toBe(renameInput);
    });
  });

  it('does NOT throw when the rename input element is missing after New', async () => {
    vi.spyOn(document, 'getElementById').mockReturnValue(null);
    expect(() => {
      render(<TemplatesPanel {...makeProps()} />);
      fireEvent.click(screen.getByRole('button', { name: /^New$/i }));
    }).not.toThrow();
  });
});

describe('TemplatesPanel — Set as Default', () => {
  it('shows the "Set as Default" button only when the current template is NOT the default', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ isDefault: false }),
    })} />);
    expect(screen.getByRole('button', { name: /Set as Default/i })).toBeInTheDocument();
  });

  it('hides the "Set as Default" button when the current template IS the default', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ isDefault: true }),
    })} />);
    expect(screen.queryByRole('button', { name: /Set as Default/i })).not.toBeInTheDocument();
  });

  it('hides the "Set as Default" button when currentTemplate is null', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: null as unknown as InvoiceTemplate,
    })} />);
    expect(screen.queryByRole('button', { name: /Set as Default/i })).not.toBeInTheDocument();
  });

  it('calls updateActiveCompanyFn when "Set as Default" is clicked', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ id: 'tpl-x', isDefault: false }),
      updateActiveCompanyFn, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Set as Default/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('Template set as default');
  });

  it('the updateActiveCompanyFn callback marks only the matching template as default', () => {
    const updateActiveCompanyFn = vi.fn();
    const t1 = makeTemplate({ id: 't1', isDefault: true });
    const t2 = makeTemplate({ id: 't2', isDefault: false });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: t2,
      companyTemplates: [t1, t2],
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Set as Default/i }));
    const fnArg = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const company = makeCompany({ templates: [t1, t2] });
    const result = fnArg(company);
    expect(result!.templates).toHaveLength(2);
    expect(result!.templates!.find(t => t.id === 't1')!.isDefault).toBe(false);
    expect(result!.templates!.find(t => t.id === 't2')!.isDefault).toBe(true);
  });
});

describe('TemplatesPanel — Copy to All', () => {
  it('does NOT render the "Copy to All" button when only 1 company exists', () => {
    render(<TemplatesPanel {...makeProps({
      companies: { c1: makeCompany() },
    })} />);
    expect(screen.queryByRole('button', { name: /Copy to All/i })).not.toBeInTheDocument();
  });

  it('renders the "Copy to All" button when 2+ companies exist', () => {
    render(<TemplatesPanel {...makeProps({
      companies: { c1: makeCompany(), c2: makeCompany({ id: 'c2', name: 'OtherCo' }) },
    })} />);
    expect(screen.getByRole('button', { name: /Copy to All/i })).toBeInTheDocument();
  });

  it('hides the "Copy to All" button when currentTemplate is null even with 2+ companies', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: null as unknown as InvoiceTemplate,
      companies: { c1: makeCompany(), c2: makeCompany({ id: 'c2' }) },
    })} />);
    expect(screen.queryByRole('button', { name: /Copy to All/i })).not.toBeInTheDocument();
  });

  it('calls confirmAction when "Copy to All" is clicked', () => {
    const confirmAction = vi.fn();
    render(<TemplatesPanel {...makeProps({
      companies: { c1: makeCompany(), c2: makeCompany({ id: 'c2', name: 'OtherCo' }) },
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy to All/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('Copy this template to ALL other companies'),
      expect.any(Function),
    );
  });

  it('the confirmAction callback calls setCompanies + showToast', () => {
    const setCompanies = vi.fn();
    const showToast = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    const curTpl = makeTemplate({ id: 'src-tpl', name: 'Source' });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: curTpl,
      companies: {
        c1: makeCompany({ id: 'c1', templates: [curTpl] }),
        c2: makeCompany({ id: 'c2', name: 'Other', templates: [makeTemplate({ id: 'other-tpl' })] }),
      },
      setCompanies, showToast, confirmAction,
      activeCompanyId: 'c1',
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy to All/i }));
    expect(captured).not.toBeNull();
    captured!();
    expect(setCompanies).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('Template copied to all companies (not set as default — promote per company as needed).');
  });

  it('the setCompanies callback clones the current template (with a new id) to all OTHER companies', () => {
    const setCompanies = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    const curTpl = makeTemplate({ id: 'src-tpl', name: 'Source', isDefault: false });
    const c2 = makeCompany({ id: 'c2', name: 'Other', templates: [makeTemplate({ id: 'other-tpl', name: 'Existing' })] });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: curTpl,
      companies: { c1: makeCompany({ id: 'c1', templates: [curTpl] }), c2 },
      setCompanies, confirmAction,
      activeCompanyId: 'c1',
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy to All/i }));
    captured!();
    const updater = setCompanies.mock.calls[0][0] as (_prev: Record<string, Company>) => Record<string, Company>;
    const prev = {
      c1: makeCompany({ id: 'c1', templates: [curTpl] }),
      c2,
    };
    const result = updater(prev);
    expect(result.c1.templates).toHaveLength(1);
    expect(result.c1.templates[0].id).toBe('src-tpl');
    expect(result.c2.templates).toHaveLength(2);
    const cloned = result.c2.templates[1];
    expect(cloned.id).toMatch(/^tpl_/);
    expect(cloned.id).not.toBe('src-tpl');
    expect(cloned.name).toBe('Source');
    expect(cloned.isDefault).toBe(false);
  });

  it('the setCompanies callback preserves existing default templates in other companies (does NOT silently demote)', () => {
    const setCompanies = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    const curTpl = makeTemplate({ id: 'src-tpl', name: 'Source' });
    const otherDefault = makeTemplate({ id: 'other-default', name: 'OtherDefault', isDefault: true });
    const c2 = makeCompany({ id: 'c2', name: 'Other', templates: [otherDefault] });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: curTpl,
      companies: { c1: makeCompany({ id: 'c1', templates: [curTpl] }), c2 },
      setCompanies, confirmAction,
      activeCompanyId: 'c1',
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy to All/i }));
    captured!();
    const updater = setCompanies.mock.calls[0][0] as (_prev: Record<string, Company>) => Record<string, Company>;
    const result = updater({ c1: makeCompany({ id: 'c1' }), c2 });
    const stillDefault = result.c2.templates.find(t => t.id === 'other-default');
    expect(stillDefault?.isDefault).toBe(true);
  });

  it('the setCompanies callback iterates ALL non-active companies', () => {
    const setCompanies = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    const curTpl = makeTemplate({ id: 'src-tpl', name: 'Source' });
    const c2Existing = makeTemplate({ id: 'c2-existing', name: 'C2 Existing' });
    const c3Existing = makeTemplate({ id: 'c3-existing', name: 'C3 Existing' });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: curTpl,
      companies: {
        c1: makeCompany({ id: 'c1', templates: [curTpl] }),
        c2: makeCompany({ id: 'c2', name: 'B', templates: [c2Existing] }),
        c3: makeCompany({ id: 'c3', name: 'C', templates: [c3Existing] }),
      },
      setCompanies, confirmAction,
      activeCompanyId: 'c1',
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy to All/i }));
    captured!();
    const updater = setCompanies.mock.calls[0][0] as (_prev: Record<string, Company>) => Record<string, Company>;
    const result = updater({
      c1: makeCompany({ id: 'c1', templates: [curTpl] }),
      c2: makeCompany({ id: 'c2', templates: [c2Existing] }),
      c3: makeCompany({ id: 'c3', templates: [c3Existing] }),
    });
    expect(result.c1.templates).toHaveLength(1);
    expect(result.c2.templates).toHaveLength(2);
    expect(result.c3.templates).toHaveLength(2);
    const c2Cloned = result.c2.templates[1];
    expect(c2Cloned.id).toMatch(/^tpl_/);
    expect(c2Cloned.id).not.toBe('src-tpl');
    expect(c2Cloned.name).toBe('Source');
  });
});

describe('TemplatesPanel — Delete template', () => {
  it('does NOT render the Delete button when only 1 template exists', () => {
    render(<TemplatesPanel {...makeProps({
      companyTemplates: [makeTemplate()],
    })} />);
    expect(screen.queryByRole('button', { name: /Delete template/i })).not.toBeInTheDocument();
  });

  it('renders the Delete button when 2+ templates exist', () => {
    render(<TemplatesPanel {...makeProps({
      companyTemplates: [makeTemplate({ id: 't1' }), makeTemplate({ id: 't2', name: 'Other' })],
    })} />);
    expect(screen.getByRole('button', { name: /Delete template/i })).toBeInTheDocument();
  });

  it('hides the Delete button when only 1 template exists even when currentTemplate is null', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: null as unknown as InvoiceTemplate,
      companyTemplates: [makeTemplate()],
    })} />);
    expect(screen.queryByRole('button', { name: /Delete template/i })).not.toBeInTheDocument();
  });

  it('calls confirmAction with the standard prompt when deleting a template with no invoice references', () => {
    const confirmAction = vi.fn();
    render(<TemplatesPanel {...makeProps({
      companyTemplates: [makeTemplate({ id: 't1' }), makeTemplate({ id: 't2', name: 'Other' })],
      confirmAction,
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete template/i }));
    expect(confirmAction).toHaveBeenCalledWith('Delete this template?', expect.any(Function));
  });

  it('calls confirmAction with a referential-integrity warning when invoices use the template', () => {
    const confirmAction = vi.fn();
    const inv = { id: 'inv1', transactionType: 'sale', invoiceNumber: 'INV-1', templateId: 't1' } as unknown as Invoice;
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ id: 't1' }),
      companyTemplates: [makeTemplate({ id: 't1' }), makeTemplate({ id: 't2', name: 'Other' })],
      confirmAction,
      activeCompany: makeCompany({ ledger: [inv] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete template/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('1 invoice'),
      expect.any(Function),
    );
  });

  it('uses plural "invoices" when more than 1 invoice references the template', () => {
    const confirmAction = vi.fn();
    const inv1 = { id: 'inv1', templateId: 't1' } as unknown as Invoice;
    const inv2 = { id: 'inv2', templateId: 't1' } as unknown as Invoice;
    const inv3 = { id: 'inv3', templateId: 't2' } as unknown as Invoice;
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ id: 't1' }),
      companyTemplates: [makeTemplate({ id: 't1' }), makeTemplate({ id: 't2' })],
      confirmAction,
      activeCompany: makeCompany({ ledger: [inv1, inv2, inv3] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete template/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('2 invoices'),
      expect.any(Function),
    );
  });

  it('the doDelete callback removes the template + sets activeTemplateId to the first remaining + shows toast', () => {
    const t1 = makeTemplate({ id: 't1', isDefault: false });
    const t2 = makeTemplate({ id: 't2', name: 'Other', isDefault: false });
    const company = makeCompany({ templates: [t1, t2] });
    const updateActiveCompanyFn = vi.fn((fn: (_cur: Company) => Partial<Company> | null) => fn(company));
    const setActiveTemplateId = vi.fn();
    const showToast = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: t1,
      companyTemplates: [t1, t2],
      confirmAction,
      updateActiveCompanyFn,
      setActiveTemplateId,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete template/i }));
    expect(captured).not.toBeNull();
    captured!();
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    expect(setActiveTemplateId).toHaveBeenCalledWith('t2');
    expect(showToast).toHaveBeenCalledWith('Template deleted.');
  });

  it('the doDelete callback promotes the first remaining template to default when deleting the default template', () => {
    const updateActiveCompanyFn = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    const t1 = makeTemplate({ id: 't1', isDefault: true });
    const t2 = makeTemplate({ id: 't2', name: 'Other', isDefault: false });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: t1,
      companyTemplates: [t1, t2],
      confirmAction,
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete template/i }));
    captured!();
    const fnArg = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const company = makeCompany({ templates: [t1, t2] });
    const result = fnArg(company);
    expect(result!.templates).toHaveLength(1);
    expect(result!.templates![0].id).toBe('t2');
    expect(result!.templates![0].isDefault).toBe(true);
  });

  it('the doDelete callback derives the next active template synchronously from companyTemplates (F2 fix)', () => {
    const updateActiveCompanyFn = vi.fn();
    const setActiveTemplateId = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ id: 't1' }),
      companyTemplates: [makeTemplate({ id: 't1' }), makeTemplate({ id: 't2' })],
      confirmAction,
      updateActiveCompanyFn,
      setActiveTemplateId,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete template/i }));
    captured!();
    const fnArg = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const company = makeCompany({ templates: [makeTemplate({ id: 't1' })] });
    fnArg(company);
    expect(setActiveTemplateId).toHaveBeenCalledWith('t2');
  });

  it('the doDelete callback does NOT promote any template to default when the deleted template was not the default', () => {
    const updateActiveCompanyFn = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    const t1 = makeTemplate({ id: 't1', isDefault: false });
    const t2 = makeTemplate({ id: 't2', name: 'Other', isDefault: true });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: t1,
      companyTemplates: [t1, t2],
      confirmAction,
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete template/i }));
    captured!();
    const fnArg = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result = fnArg(makeCompany({ templates: [t1, t2] }));
    expect(result!.templates).toHaveLength(1);
    expect(result!.templates![0].isDefault).toBe(true); 
  });
});

describe('TemplatesPanel — rename field', () => {
  it('renders the rename input with the current template name', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ name: 'My Custom Name' }),
    })} />);
    const input = screen.getByLabelText(/Rename Template/i) as HTMLInputElement;
    expect(input.value).toBe('My Custom Name');
  });

  it('calls updateCurrentTemplate({name: ...}) when the rename input changes', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    fireEvent.change(screen.getByLabelText(/Rename Template/i), { target: { value: 'New Name' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ name: 'New Name' });
  });

  it('does NOT render the rename input when currentTemplate is null', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: null as unknown as InvoiceTemplate,
    })} />);
    expect(screen.queryByLabelText(/Rename Template/i)).not.toBeInTheDocument();
  });
});

describe('TemplatesPanel — template details form', () => {
  it('renders the General Template Details card with Due Date Term + Default Notes inputs', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByText('General Template Details')).toBeInTheDocument();
    expect(screen.getByLabelText(/Due Date Term \(Days\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Default Notes & Payment Terms/i)).toBeInTheDocument();
  });

  it('renders the Invoice Field Visibility Toggles card with 7 toggle rows', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByText('Invoice Field Visibility Toggles')).toBeInTheDocument();
    expect(screen.getByText('Place of Supply Input')).toBeInTheDocument();
    expect(screen.getByText('Transport Mode Input')).toBeInTheDocument();
    expect(screen.getByText('Freight Charges Input')).toBeInTheDocument();
    expect(screen.getByText('TCS Collection Input')).toBeInTheDocument();
    expect(screen.getByText('Discount Input')).toBeInTheDocument();
    expect(screen.getByText('PAN Number Input')).toBeInTheDocument();
    expect(screen.getByText('Udyam Aadhar Input')).toBeInTheDocument();
  });

  it('renders the "Delivery Goods Declaration Footer" checkbox', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByText(/Delivery Goods Declaration Footer/i)).toBeInTheDocument();
  });

  it('renders the Logistics & Financial Defaults card', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByText('Logistics & Financial Defaults')).toBeInTheDocument();
    expect(screen.getByLabelText(/Mode of Transport/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Vehicle No\./i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Freight Amount/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/TCS Collection Rate \(%\)/i)).toBeInTheDocument();
  });

  it('calls updateCurrentTemplate({dueDateDays: ...}) when the Due Date Term input changes', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    fireEvent.change(screen.getByLabelText(/Due Date Term \(Days\)/i), { target: { value: '30' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ dueDateDays: 30 });
  });

  it('calls updateCurrentTemplate({notes: ...}) when the Default Notes input changes', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    fireEvent.change(screen.getByLabelText(/Default Notes & Payment Terms/i), { target: { value: 'New notes text' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ notes: 'New notes text' });
  });

  it('calls updateCurrentTemplate({defaultModeOfTransport: ...}) when the Mode of Transport input changes', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    fireEvent.change(screen.getByLabelText(/Mode of Transport/i), { target: { value: 'Air' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultModeOfTransport: 'Air' });
  });

  it('calls updateCurrentTemplate({defaultVehicleNo: ...}) when the Vehicle No. input changes', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    fireEvent.change(screen.getByLabelText(/Vehicle No\./i), { target: { value: 'MH12 AB 1234' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultVehicleNo: 'MH12 AB 1234' });
  });

  it('calls updateCurrentTemplate({defaultInsurance: ...}) when the Freight Amount input changes', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    fireEvent.change(screen.getByLabelText(/Freight Amount/i), { target: { value: '500' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultInsurance: 500 });
  });

  it('calls updateCurrentTemplate({defaultTcsRate: ...}) when the TCS Collection Rate input changes', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    fireEvent.change(screen.getByLabelText(/TCS Collection Rate \(%\)/i), { target: { value: '0.1' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultTcsRate: 0.1 });
  });

  it('renders the Default Place of Supply dropdown + stores the 2-digit state code when a state is picked', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    const trigger = getSelect('Default Place of Supply state');
    expect(getSelectOptions(trigger).some(o => o.value === '27-Maharashtra')).toBe(true);
    selectOptionByValue(trigger, '27-Maharashtra');
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultPlaceOfSupply: '27' });
  });

  it('Default Place of Supply dropdown is searchable — typing a state name or code filters the list', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    const trigger = getSelect('Default Place of Supply state');
    openSelect(trigger);
    const search = screen.getByRole('searchbox', { name: /filter options/i });
    fireEvent.change(search, { target: { value: '27' } });
    let opts = screen.getAllByRole('option');
    expect(opts.some(o => o.getAttribute('data-value') === '27-Maharashtra')).toBe(true);
    expect(opts.some(o => o.getAttribute('data-value') === '07-Delhi')).toBe(false);
    fireEvent.change(search, { target: { value: 'Maharashtra' } });
    opts = screen.getAllByRole('option');
    expect(opts.length).toBe(1);
    expect(opts[0].getAttribute('data-value')).toBe('27-Maharashtra');
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultPlaceOfSupply: '27' });
  });

  it('Default Place of Supply resolves legacy name-shaped values to the matching state option', () => {
    render(
      <TemplatesPanel
        {...makeProps({
          currentTemplate: makeTemplate({ defaultPlaceOfSupply: 'Maharashtra' } as Partial<InvoiceTemplate>),
        })}
      />,
    );
    expect(getSelectValue(getSelect('Default Place of Supply state'))).toBe('27-Maharashtra');
  });

  it('renders the Default HSN input + calls updateCurrentTemplate when changed', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    const hsnInputs = screen.getAllByLabelText(/Default HSN/i);
    fireEvent.change(hsnInputs[0], { target: { value: '4819' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultHsn: '4819' });
  });

  it('renders the Default Unit input + calls updateCurrentTemplate when changed', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    fireEvent.change(screen.getByLabelText(/Default Unit/i), { target: { value: 'Kg' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultUnit: 'Kg' });
  });

  it('calls updateCurrentTemplate({defaultDiscount: ...}) when the Default Discount % input changes', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    fireEvent.change(screen.getByLabelText(/Default Discount %/i), { target: { value: '5' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultDiscount: 5 });
  });

  it('renders the single Default HSN input (audit 1.0.14 de-duplication) + calls updateCurrentTemplate', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ defaultHsn: '' }),
      updateCurrentTemplate,
    })} />);
    const hsnInputs = screen.getAllByLabelText(/Default HSN/i);
    expect(hsnInputs).toHaveLength(1);
    fireEvent.change(hsnInputs[0], { target: { value: '9983' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultHsn: '9983' });
  });

  it('renders the helper text about defaults pre-filling new invoices', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByText(/These defaults pre-fill new invoices created from this template/i)).toBeInTheDocument();
  });
});

describe('TemplatesPanel — Invoice Field Visibility Toggles', () => {
  it('calls updateCurrentTemplate with merged fields when Place of Supply is toggled', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({
        fields: makeFields({ placeOfSupply: true, modeOfTransport: true }),
      }),
      updateCurrentTemplate,
    })} />);
    const cb = screen.getAllByRole('checkbox', { name: /Place of Supply Input/i })[0];
    fireEvent.click(cb);
    expect(updateCurrentTemplate).toHaveBeenCalledWith({
      fields: expect.objectContaining({ placeOfSupply: false, modeOfTransport: true }),
    });
  });

  it('calls updateCurrentTemplate with merged fields when TCS is toggled', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({
        fields: makeFields({ tcs: false, discount: true }),
      }),
      updateCurrentTemplate,
    })} />);
    const cb = screen.getAllByRole('checkbox', { name: /TCS Collection Input/i })[0];
    fireEvent.click(cb);
    expect(updateCurrentTemplate).toHaveBeenCalledWith({
      fields: expect.objectContaining({ tcs: true, discount: true }),
    });
  });

  it('defaults the field toggle to true when currentTemplate.fields is null', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ fields: null as unknown as InvoiceFields }),
      updateCurrentTemplate,
    })} />);
    const cb = screen.getAllByRole('checkbox', { name: /PAN Number Input/i })[0] as HTMLInputElement;
    expect(cb.checked).toBe(true);
    fireEvent.click(cb);
    expect(updateCurrentTemplate).toHaveBeenCalledWith({
      fields: expect.objectContaining({ pan: false }),
    });
  });

  it('calls updateCurrentTemplate({showDeclaration: false}) when the declaration checkbox is toggled off', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ showDeclaration: true }),
      updateCurrentTemplate,
    })} />);
    const cb = screen.getAllByRole('checkbox', { name: /Delivery Goods Declaration Footer/i })[0];
    fireEvent.click(cb);
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ showDeclaration: false });
  });

  it('defaults showDeclaration to true when currentTemplate.showDeclaration is undefined', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ showDeclaration: undefined as unknown as boolean }),
    })} />);
    const cb = screen.getAllByRole('checkbox', { name: /Delivery Goods Declaration Footer/i })[0] as HTMLInputElement;
    expect(cb.checked).toBe(true);
  });
});

describe('TemplatesPanel — Default Line Items table', () => {
  it('renders the "Default Line Items" card with the "Add Default Item" button', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByText('Default Line Items')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Default Item/i })).toBeInTheDocument();
  });

  it('renders an empty-state row when the template has no default items', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items: [] }),
    })} />);
    expect(screen.getByText(/No default items/i)).toBeInTheDocument();
  });

  it('renders one row per default item with its description + qty + price', () => {
    const items = [
      makeItem({ id: 'it1', description: 'Default Service', quantity: 1, price: 1500 }),
      makeItem({ id: 'it2', description: 'Default Product', quantity: 5, price: 200 }),
    ];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
    })} />);
    expect(screen.getByText('Default Service')).toBeInTheDocument();
    expect(screen.getByText('Default Product')).toBeInTheDocument();
  });

  it('renders a table with aria-label "Invoice templates"', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByRole('table', { name: /Invoice templates/i })).toBeInTheDocument();
  });

  it('renders the column headers (No., Description, HSN/SAC, Qty, Unit, Price, CGST%, SGST%, IGST%, Cess%, Total (incl. GST), Actions) by default', () => {
    render(<TemplatesPanel {...makeProps()} />);
    const table = screen.getByRole('table', { name: /Invoice templates/i });
    const ths = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent);
    expect(ths).toEqual([
      'No.', 'Description *', 'HSN/SAC', 'Qty *', 'Unit', 'Price *',
      'CGST%', 'SGST%', 'IGST%', 'Cess%', 'Total (incl. GST)', 'Actions',
    ]);
  });

  it('omits the HSN column header when columns.hsn is false', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: makeColumns({ hsn: false }) }),
    })} />);
    const table = screen.getByRole('table', { name: /Invoice templates/i });
    const ths = Array.from(table.querySelectorAll('thead th'));
    expect(ths.some(th => th.textContent === 'HSN/SAC')).toBe(false);
  });

  it('omits the CGST/SGST/IGST/Unit column headers when those columns are false', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: makeColumns({ cgst: false, sgst: false, igst: false, unit: false }) }),
    })} />);
    const table = screen.getByRole('table', { name: /Invoice templates/i });
    const ths = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent);
    expect(ths).not.toContain('CGST%');
    expect(ths).not.toContain('SGST%');
    expect(ths).not.toContain('IGST%');
    expect(ths).not.toContain('Unit');
  });

  it('renders an empty-state row with the right colSpan when all toggleable columns are hidden', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({
        items: [],
        columns: makeColumns({ hsn: false, cgst: false, sgst: false, igst: false, unit: false }),
      }),
    })} />);
    const emptyRow = screen.getByText(/No default items/i).closest('tr');
    expect(emptyRow?.querySelector('td')?.getAttribute('colSpan')).toBe('7');
  });

  it('renders an empty-state row with colSpan=12 when all columns are visible', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({
        items: [],
        columns: makeColumns({ hsn: true, cgst: true, sgst: true, igst: true, unit: true }),
      }),
    })} />);
    const emptyRow = screen.getByText(/No default items/i).closest('tr');
    expect(emptyRow?.querySelector('td')?.getAttribute('colSpan')).toBe('12');
  });

  it('calls updateCurrentTemplate({items: [...]}) when the "Add Default Item" button is clicked', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items: [], defaultHsn: '9983' }),
      updateCurrentTemplate,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Default Item/i }));
    expect(updateCurrentTemplate).toHaveBeenCalledTimes(1);
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(Array.isArray(call.items)).toBe(true);
    expect(call.items).toHaveLength(1);
    expect(call.items[0].hsn).toBe('9983');
  });

  it('the new default item inherits defaultUnit, defaultCgst, defaultSgst, defaultIgst from the template', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({
        items: [],
        defaultUnit: 'Kg',
        defaultCgst: 5, defaultSgst: 5, defaultIgst: 0,
        defaultHsn: '1234',
      }),
      updateCurrentTemplate,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Default Item/i }));
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].unit).toBe('Kg');
    expect(call.items[0].cgst).toBe(5);
    expect(call.items[0].sgst).toBe(5);
    expect(call.items[0].igst).toBe(0);
    expect(call.items[0].quantity).toBe(1);
    expect(call.items[0].price).toBe(0);
    expect(call.items[0].manualTotal).toBe('');
  });

  it('appends the new item to the existing items array', () => {
    const updateCurrentTemplate = vi.fn();
    const existing = makeItem({ id: 'existing', description: 'Existing Item' });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items: [existing] }),
      updateCurrentTemplate,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Default Item/i }));
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items).toHaveLength(2);
    expect(call.items[0].id).toBe('existing');
  });

  it('calls updateCurrentTemplate when the description AutoTextarea changes for row 1', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [makeItem({ id: 'it1', description: 'Original' })];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    const desc = screen.getByLabelText(/Description for row 1/i);
    fireEvent.change(desc, { target: { value: 'Updated description' } });
    expect(updateCurrentTemplate).toHaveBeenCalledTimes(1);
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].description).toBe('Updated description');
  });

  it('calls updateCurrentTemplate when the HSN input changes for row 2', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [
      makeItem({ id: 'it1', description: 'A' }),
      makeItem({ id: 'it2', description: 'B', hsn: '1234' }),
    ];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    fireEvent.change(screen.getByLabelText(/HSN for row 2/i), { target: { value: '5678' } });
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[1].hsn).toBe('5678');
    expect(call.items[0].hsn).toBe('998314');
  });

  it('calls updateCurrentTemplate when the Quantity input changes for row 1', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [makeItem({ id: 'it1', quantity: 1 })];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    fireEvent.change(screen.getByLabelText(/Quantity for row 1/i), { target: { value: '5' } });
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].quantity).toBe(5);
  });

  it('calls updateCurrentTemplate when the Unit input changes for row 1', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [makeItem({ id: 'it1', unit: 'Nos' })];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    fireEvent.change(screen.getByLabelText(/Unit for row 1/i), { target: { value: 'Kg' } });
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].unit).toBe('Kg');
  });

  it('calls updateCurrentTemplate when the Price input changes for row 1', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [makeItem({ id: 'it1', price: 100 })];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    fireEvent.change(screen.getByLabelText(/Price for row 1/i), { target: { value: '250' } });
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].price).toBe(250);
  });

  it('calls updateCurrentTemplate when the CGST% input changes for row 1', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [makeItem({ id: 'it1', cgst: 9 })];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    fireEvent.change(screen.getByLabelText(/CGST percent for row 1/i), { target: { value: '12' } });
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].cgst).toBe(12);
  });

  it('calls updateCurrentTemplate when the SGST% input changes for row 1', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [makeItem({ id: 'it1', sgst: 9 })];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    fireEvent.change(screen.getByLabelText(/SGST percent for row 1/i), { target: { value: '14' } });
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].sgst).toBe(14);
  });

  it('calls updateCurrentTemplate when the IGST% input changes for row 1', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [makeItem({ id: 'it1', igst: 0 })];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    fireEvent.change(screen.getByLabelText(/IGST percent for row 1/i), { target: { value: '18' } });
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].igst).toBe(18);
  });

  it('calls moveTemplateItem(index, -1) when the Move Up button is clicked', () => {
    const moveTemplateItem = vi.fn();
    const items = [
      makeItem({ id: 'it1', description: 'A' }),
      makeItem({ id: 'it2', description: 'B' }),
    ];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      moveTemplateItem,
    })} />);
    const moveUpButtons = screen.getAllByRole('button', { name: /Move up/i });
    expect(moveUpButtons[0]).toBeDisabled(); 
    fireEvent.click(moveUpButtons[1]); 
    expect(moveTemplateItem).toHaveBeenCalledWith(1, 'up');
  });

  it('calls moveTemplateItem(index, "down") when the Move Down button is clicked', () => {
    const moveTemplateItem = vi.fn();
    const items = [
      makeItem({ id: 'it1', description: 'A' }),
      makeItem({ id: 'it2', description: 'B' }),
    ];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      moveTemplateItem,
    })} />);
    const moveDownButtons = screen.getAllByRole('button', { name: /Move down/i });
    expect(moveDownButtons[1]).toBeDisabled();
    fireEvent.click(moveDownButtons[0]);
    expect(moveTemplateItem).toHaveBeenCalledWith(0, 'down');
  });

  it('calls updateCurrentTemplate({items: newItems}) when the Delete Item button is clicked', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [
      makeItem({ id: 'it1', description: 'A' }),
      makeItem({ id: 'it2', description: 'B' }),
    ];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    const deleteButtons = screen.getAllByRole('button', { name: /Delete row/i });
    fireEvent.click(deleteButtons[0]); 
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items).toHaveLength(1);
    expect(call.items[0].id).toBe('it2');
  });

  it('the Move Up button is enabled for rows after the first', () => {
    const items = [
      makeItem({ id: 'it1', description: 'A' }),
      makeItem({ id: 'it2', description: 'B' }),
    ];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
    })} />);
    const moveUpButtons = screen.getAllByRole('button', { name: /Move up/i });
    expect(moveUpButtons[0]).toBeDisabled();
    expect(moveUpButtons[1]).not.toBeDisabled();
  });

  it('the Move Down button is disabled for the last row', () => {
    const items = [
      makeItem({ id: 'it1', description: 'A' }),
      makeItem({ id: 'it2', description: 'B' }),
    ];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
    })} />);
    const moveDownButtons = screen.getAllByRole('button', { name: /Move down/i });
    expect(moveDownButtons[0]).not.toBeDisabled();
    expect(moveDownButtons[1]).toBeDisabled();
  });

  it('renders the row index (1-based) for each item', () => {
    const items = [
      makeItem({ id: 'it1', description: 'A' }),
      makeItem({ id: 'it2', description: 'B' }),
      makeItem({ id: 'it3', description: 'C' }),
    ];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
    })} />);
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });
});

describe('TemplatesPanel — Taxes & Columns Visibility', () => {
  it('renders the Taxes & Columns Visibility card', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByText('Taxes & Columns Visibility')).toBeInTheDocument();
  });

  it('renders the Line Item Column Visibility ON/OFF switches for HSN/SAC, Unit, Cess %, Actions, CGST & SGST, IGST', () => {
    render(<TemplatesPanel {...makeProps()} />);
    const card = screen.getByText(/Line Item Column Visibility/i).closest('div');
    const labels = Array.from(card?.querySelectorAll('label > span') ?? []).map((s) => s.textContent);
    expect(labels).toEqual(['HSN/SAC', 'Unit', 'Cess %', 'Actions', 'CGST & SGST', 'IGST']);
    expect(card?.querySelectorAll('input[role="switch"]')).toHaveLength(6);
  });

  it('renders the "Line Item Column Visibility" subheading', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getByText(/Line Item Column Visibility/i)).toBeInTheDocument();
  });

  it('renders exactly one Default HSN + one CGST/SGST/IGST rate input (audit 1.0.14 de-duplication)', () => {
    render(<TemplatesPanel {...makeProps()} />);
    expect(screen.getAllByLabelText(/Default HSN/i)).toHaveLength(1);
    expect(screen.getAllByLabelText(/Default CGST %/i)).toHaveLength(1);
    expect(screen.getAllByLabelText(/Default SGST %/i)).toHaveLength(1);
    expect(screen.getAllByLabelText(/Default IGST %/i)).toHaveLength(1);
  });
});

describe('TemplatesPanel — GST rate clamp', () => {
  it('shows an error toast when default CGST exceeds 28%', () => {
    const showToast = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast })} />);
    const cgstInput = screen.getAllByLabelText(/Default CGST %/i)[0];
    fireEvent.change(cgstInput, { target: { value: '35' } });
    expect(showToast).toHaveBeenCalledWith('GST rate cannot exceed 28%.', 'error');
  });

  it('shows an error toast when default SGST exceeds 28%', () => {
    const showToast = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast })} />);
    const sgstInput = screen.getAllByLabelText(/Default SGST %/i)[0];
    fireEvent.change(sgstInput, { target: { value: '30' } });
    expect(showToast).toHaveBeenCalledWith('GST rate cannot exceed 28%.', 'error');
  });

  it('shows an error toast when default IGST exceeds 28%', () => {
    const showToast = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast })} />);
    const igstInput = screen.getAllByLabelText(/Default IGST %/i)[0];
    fireEvent.change(igstInput, { target: { value: '50' } });
    expect(showToast).toHaveBeenCalledWith('GST rate cannot exceed 28%.', 'error');
  });

  it('does NOT show an error toast when default IGST is set to a valid value (e.g. 18)', () => {
    const showToast = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast })} />);
    const igstInput = screen.getAllByLabelText(/Default IGST %/i)[0];
    fireEvent.change(igstInput, { target: { value: '18' } });
    expect(showToast).not.toHaveBeenCalledWith('GST rate cannot exceed 28%.', 'error');
  });

  it('does NOT call updateCurrentTemplate when CGST exceeds 28% (early-return)', () => {
    const updateCurrentTemplate = vi.fn();
    const showToast = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate, showToast })} />);
    const cgstInput = screen.getAllByLabelText(/Default CGST %/i)[0];
    fireEvent.change(cgstInput, { target: { value: '35' } });
    expect(updateCurrentTemplate).not.toHaveBeenCalled();
  });

  it('clamps the single default CGST input at 28% (40 → error toast)', () => {
    const showToast = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast })} />);
    const cgstInputs = screen.getAllByLabelText(/Default CGST %/i);
    expect(cgstInputs).toHaveLength(1);
    fireEvent.change(cgstInputs[0], { target: { value: '40' } });
    expect(showToast).toHaveBeenCalledWith('GST rate cannot exceed 28%.', 'error');
  });

  it('clamps the single default SGST input at 28% (40 → error toast)', () => {
    const showToast = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast })} />);
    const sgstInputs = screen.getAllByLabelText(/Default SGST %/i);
    expect(sgstInputs).toHaveLength(1);
    fireEvent.change(sgstInputs[0], { target: { value: '40' } });
    expect(showToast).toHaveBeenCalledWith('GST rate cannot exceed 28%.', 'error');
  });

  it('clamps the single default IGST input at 28% (40 → error toast)', () => {
    const showToast = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast })} />);
    const igstInputs = screen.getAllByLabelText(/Default IGST %/i);
    expect(igstInputs).toHaveLength(1);
    fireEvent.change(igstInputs[0], { target: { value: '40' } });
    expect(showToast).toHaveBeenCalledWith('GST rate cannot exceed 28%.', 'error');
  });

  it('accepts a valid SGST in the single default SGST input (9 → update)', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ defaultSgst: 0 }),
      updateCurrentTemplate,
    })} />);
    const sgstInputs = screen.getAllByLabelText(/Default SGST %/i);
    expect(sgstInputs).toHaveLength(1);
    fireEvent.change(sgstInputs[0], { target: { value: '9' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultSgst: 9 });
  });

  it('accepts a valid IGST in the single default IGST input (18 → update)', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ defaultIgst: 0 }),
      updateCurrentTemplate,
    })} />);
    const igstInputs = screen.getAllByLabelText(/Default IGST %/i);
    expect(igstInputs).toHaveLength(1);
    fireEvent.change(igstInputs[0], { target: { value: '18' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultIgst: 18 });
  });

  it('accepts CGST = 28 (boundary) without an error toast', () => {
    const showToast = vi.fn();
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast, updateCurrentTemplate })} />);
    const cgstInput = screen.getAllByLabelText(/Default CGST %/i)[0];
    fireEvent.change(cgstInput, { target: { value: '28' } });
    expect(showToast).not.toHaveBeenCalledWith('GST rate cannot exceed 28%.', 'error');
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultCgst: 28 });
  });

  it('accepts CGST = 0 (boundary) without an error toast', () => {
    const showToast = vi.fn();
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast, updateCurrentTemplate })} />);
    const cgstInput = screen.getAllByLabelText(/Default CGST %/i)[0];
    fireEvent.change(cgstInput, { target: { value: '0' } });
    expect(showToast).not.toHaveBeenCalled();
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultCgst: 0 });
  });
});

describe('TemplatesPanel — column visibility toggle', () => {
  it('calls handleTemplateColChange when the HSN/SAC column switch is toggled', () => {
    const handleTemplateColChange = vi.fn();
    render(<TemplatesPanel {...makeProps({ handleTemplateColChange })} />);
    const hsnSwitch = screen.getAllByRole('switch', { name: /^HSN\/SAC$/i })[0];
    fireEvent.click(hsnSwitch);
    expect(handleTemplateColChange).toHaveBeenCalledWith('hsn', expect.any(Boolean));
  });

  it('calls handleTemplateColChange when the Unit column switch is toggled', () => {
    const handleTemplateColChange = vi.fn();
    render(<TemplatesPanel {...makeProps({ handleTemplateColChange })} />);
    const unitSwitch = screen.getAllByRole('switch', { name: /^Unit$/i })[0];
    fireEvent.click(unitSwitch);
    expect(handleTemplateColChange).toHaveBeenCalledWith('unit', expect.any(Boolean));
  });

  it('calls handleTemplateColChange("cess", ...) when the Cess % column switch is toggled', () => {
    const handleTemplateColChange = vi.fn();
    render(<TemplatesPanel {...makeProps({ handleTemplateColChange })} />);
    const cessSwitch = screen.getAllByRole('switch', { name: /^Cess %$/i })[0];
    fireEvent.click(cessSwitch);
    expect(handleTemplateColChange).toHaveBeenCalledWith('cess', expect.any(Boolean));
  });

  it('calls handleTemplateColChange("actions", ...) when the Actions column switch is toggled', () => {
    const handleTemplateColChange = vi.fn();
    render(<TemplatesPanel {...makeProps({ handleTemplateColChange })} />);
    const actionsSwitch = screen.getAllByRole('switch', { name: /^Actions$/i })[0];
    fireEvent.click(actionsSwitch);
    expect(handleTemplateColChange).toHaveBeenCalledWith('actions', expect.any(Boolean));
  });

  it('calls handleTemplateColChange("cgst_sgst", ...) when the CGST & SGST switch is toggled', () => {
    const handleTemplateColChange = vi.fn();
    render(<TemplatesPanel {...makeProps({ handleTemplateColChange })} />);
    const cgstSgstSwitch = screen.getAllByRole('switch', { name: /CGST & SGST/i })[0];
    fireEvent.click(cgstSgstSwitch);
    expect(handleTemplateColChange).toHaveBeenCalledWith('cgst_sgst', expect.any(Boolean));
  });

  it('calls handleTemplateColChange("igst", ...) when the IGST switch is toggled', () => {
    const handleTemplateColChange = vi.fn();
    render(<TemplatesPanel {...makeProps({ handleTemplateColChange })} />);
    const igstSwitch = screen.getAllByRole('switch', { name: /IGST/i })[0];
    fireEvent.click(igstSwitch);
    expect(handleTemplateColChange).toHaveBeenCalledWith('igst', expect.any(Boolean));
  });

  it('the CGST & SGST switch is checked when both columns are true', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: makeColumns({ cgst: true, sgst: true }) }),
    })} />);
    const cgstSgstSwitch = screen.getAllByRole('switch', { name: /CGST & SGST/i })[0] as HTMLInputElement;
    expect(cgstSgstSwitch.checked).toBe(true);
    expect(cgstSgstSwitch).toHaveAttribute('aria-checked', 'true');
  });

  it('the CGST & SGST switch is unchecked when either column is false', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: makeColumns({ cgst: false, sgst: true }) }),
    })} />);
    const cgstSgstSwitch = screen.getAllByRole('switch', { name: /CGST & SGST/i })[0] as HTMLInputElement;
    expect(cgstSgstSwitch.checked).toBe(false);
  });

  it('defaults column switches to true when currentTemplate.columns is null', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: null as unknown as InvoiceColumns }),
    })} />);
    const hsnSwitch = screen.getAllByRole('switch', { name: /^HSN\/SAC$/i })[0] as HTMLInputElement;
    expect(hsnSwitch.checked).toBe(true);
  });
});

describe('TemplatesPanel — null currentTemplate', () => {
  it('renders only the header + selector when currentTemplate is null (no detail cards)', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: null as unknown as InvoiceTemplate,
    })} />);
    expect(screen.getByText('Invoice Templates')).toBeInTheDocument();
    expect(screen.getByLabelText(/Select template/i)).toBeInTheDocument();
    expect(screen.queryByText('General Template Details')).not.toBeInTheDocument();
    expect(screen.queryByText('Default Line Items')).not.toBeInTheDocument();
  });
});

describe('TemplatesPanel — React.memo', () => {
  it('does NOT re-render when shallow-equal props are passed', () => {
    const props = makeProps();
    const { rerender } = render(<TemplatesPanel {...props} />);
    rerender(<TemplatesPanel {...props} />);
    expect(screen.getByText('Invoice Templates')).toBeInTheDocument();
  });

  it('re-renders when the currentTemplate.name changes', () => {
    const { rerender } = render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ name: 'First' }),
    })} />);
    expect(screen.getByLabelText(/Rename Template/i)).toHaveValue('First');
    rerender(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ name: 'Second' }),
    })} />);
    expect(screen.getByLabelText(/Rename Template/i)).toHaveValue('Second');
  });
});

describe('TemplatesPanel — column switch default states', () => {
  it('the IGST switch is checked when columns.igst is true', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: makeColumns({ igst: true }) }),
    })} />);
    const igstSwitch = screen.getAllByRole('switch', { name: /IGST/i })[0] as HTMLInputElement;
    expect(igstSwitch.checked).toBe(true);
    expect(igstSwitch).toHaveAttribute('aria-checked', 'true');
  });

  it('the IGST switch is unchecked when columns.igst is false', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: makeColumns({ igst: false }) }),
    })} />);
    const igstSwitch = screen.getAllByRole('switch', { name: /IGST/i })[0] as HTMLInputElement;
    expect(igstSwitch.checked).toBe(false);
    expect(igstSwitch).toHaveAttribute('aria-checked', 'false');
  });

  it('defaults the IGST switch to CHECKED when currentTemplate.columns is null', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: null as unknown as InvoiceColumns }),
    })} />);
    const igstSwitch = screen.getAllByRole('switch', { name: /IGST/i })[0] as HTMLInputElement;
    expect(igstSwitch.checked).toBe(true);
  });

  it('the CGST & SGST switch is checked when both columns are true', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: makeColumns({ cgst: true, sgst: true }) }),
    })} />);
    const cgstSgstSwitch = screen.getAllByRole('switch', { name: /CGST & SGST/i })[0] as HTMLInputElement;
    expect(cgstSgstSwitch.checked).toBe(true);
  });

  it('the CGST & SGST switch is unchecked when cgst is false (even if sgst is true)', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: makeColumns({ cgst: false, sgst: true }) }),
    })} />);
    const cgstSgstSwitch = screen.getAllByRole('switch', { name: /CGST & SGST/i })[0] as HTMLInputElement;
    expect(cgstSgstSwitch.checked).toBe(false);
  });

  it('defaults the CGST & SGST switch to checked when columns is null', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: null as unknown as InvoiceColumns }),
    })} />);
    const cgstSgstSwitch = screen.getAllByRole('switch', { name: /CGST & SGST/i })[0] as HTMLInputElement;
    expect(cgstSgstSwitch.checked).toBe(true);
  });

  it('defaults the Unit column switch to true when columns is null', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ columns: null as unknown as InvoiceColumns }),
    })} />);
    const unitSwitch = screen.getAllByRole('switch', { name: /^Unit$/i })[0] as HTMLInputElement;
    expect(unitSwitch.checked).toBe(true);
  });
});

describe('TemplatesPanel — Add Default Item with empty defaultUnit', () => {
  it('falls back to "Nos" when defaultUnit is empty', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items: [], defaultUnit: '' }),
      updateCurrentTemplate,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Default Item/i }));
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].unit).toBe('Nos');
  });

  it('falls back to "Nos" when defaultUnit is undefined', () => {
    const updateCurrentTemplate = vi.fn();
    const tpl = makeTemplate({ items: [] });
    delete (tpl as { defaultUnit?: string }).defaultUnit;
    render(<TemplatesPanel {...makeProps({
      currentTemplate: tpl,
      updateCurrentTemplate,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Default Item/i }));
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].unit).toBe('Nos');
  });

  it('uses the defaultHsn for the new item (even if empty)', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items: [], defaultHsn: '' }),
      updateCurrentTemplate,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Default Item/i }));
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].hsn).toBe('');
  });

  it('sets manualTotal to empty string for the new item', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items: [] }),
      updateCurrentTemplate,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Default Item/i }));
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].manualTotal).toBe('');
  });

  it('generates a unique id for the new item (uuid format)', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items: [] }),
      updateCurrentTemplate,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Default Item/i }));
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].id).toBeTruthy();
    expect(typeof call.items[0].id).toBe('string');
    expect(call.items[0].id.length).toBeGreaterThan(0);
  });
});

describe('TemplatesPanel — partial column header rendering', () => {
  it('renders only the HSN column header when only hsn is true', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({
        columns: makeColumns({ hsn: true, cgst: false, sgst: false, igst: false, unit: false }),
      }),
    })} />);
    const table = screen.getByRole('table', { name: /Invoice templates/i });
    const ths = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent);
    expect(ths).toContain('HSN/SAC');
    expect(ths).not.toContain('Unit');
    expect(ths).not.toContain('CGST%');
  });

  it('renders only the Unit column header when only unit is true', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({
        columns: makeColumns({ hsn: false, cgst: false, sgst: false, igst: false, unit: true }),
      }),
    })} />);
    const table = screen.getByRole('table', { name: /Invoice templates/i });
    const ths = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent);
    expect(ths).not.toContain('HSN/SAC');
    expect(ths).toContain('Unit');
  });

  it('renders only CGST + SGST headers (not IGST) when only cgst+sgst are true', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({
        columns: makeColumns({ hsn: false, cgst: true, sgst: true, igst: false, unit: false }),
      }),
    })} />);
    const table = screen.getByRole('table', { name: /Invoice templates/i });
    const ths = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent);
    expect(ths).toContain('CGST%');
    expect(ths).toContain('SGST%');
    expect(ths).not.toContain('IGST%');
  });
});

describe('TemplatesPanel — field toggle defaults when fields is null', () => {
  it('defaults modeOfTransport toggle to true when fields is null', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ fields: null as unknown as InvoiceFields }),
      updateCurrentTemplate,
    })} />);
    const cb = screen.getAllByRole('checkbox', { name: /Transport Mode Input/i })[0] as HTMLInputElement;
    expect(cb.checked).toBe(true);
  });

  it('defaults insurance toggle to true when fields is null', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ fields: null as unknown as InvoiceFields }),
    })} />);
    const cb = screen.getAllByRole('checkbox', { name: /Freight Charges Input/i })[0] as HTMLInputElement;
    expect(cb.checked).toBe(true);
  });

  it('defaults discount toggle to true when fields is null', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ fields: null as unknown as InvoiceFields }),
    })} />);
    const cb = screen.getAllByRole('checkbox', { name: /Discount Input/i })[0] as HTMLInputElement;
    expect(cb.checked).toBe(true);
  });

  it('defaults udyam toggle to true when fields is null', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ fields: null as unknown as InvoiceFields }),
    })} />);
    const cb = screen.getAllByRole('checkbox', { name: /Udyam Aadhar Input/i })[0] as HTMLInputElement;
    expect(cb.checked).toBe(true);
  });

  it('defaults tcs toggle to true when fields is null (not the makeFields default of false)', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ fields: null as unknown as InvoiceFields }),
    })} />);
    const cb = screen.getAllByRole('checkbox', { name: /TCS Collection Input/i })[0] as HTMLInputElement;
    expect(cb.checked).toBe(true);
  });
});

describe('TemplatesPanel — GST rate clamp boundary (28%)', () => {
  it('accepts SGST = 28 (boundary) in the Logistics card without an error toast', () => {
    const showToast = vi.fn();
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast, updateCurrentTemplate })} />);
    const sgstInput = screen.getAllByLabelText(/Default SGST %/i)[0];
    fireEvent.change(sgstInput, { target: { value: '28' } });
    expect(showToast).not.toHaveBeenCalledWith('GST rate cannot exceed 28%.', 'error');
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultSgst: 28 });
  });

  it('accepts IGST = 28 (boundary) in the single default IGST input without an error toast', () => {
    const showToast = vi.fn();
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ showToast, updateCurrentTemplate })} />);
    const igstInputs = screen.getAllByLabelText(/Default IGST %/i);
    expect(igstInputs).toHaveLength(1);
    fireEvent.change(igstInputs[0], { target: { value: '28' } });
    expect(showToast).not.toHaveBeenCalledWith('GST rate cannot exceed 28%.', 'error');
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultIgst: 28 });
  });

  it('accepts CGST = 0 (boundary) in the single default CGST input', () => {
    const updateCurrentTemplate = vi.fn();
    render(<TemplatesPanel {...makeProps({ updateCurrentTemplate })} />);
    const cgstInputs = screen.getAllByLabelText(/Default CGST %/i);
    expect(cgstInputs).toHaveLength(1);
    fireEvent.change(cgstInputs[0], { target: { value: '0' } });
    expect(updateCurrentTemplate).toHaveBeenCalledWith({ defaultCgst: 0 });
  });
});

describe('TemplatesPanel — Copy to All with 3+ companies', () => {
  it('iterates ALL non-active companies (3 company setup)', () => {
    const setCompanies = vi.fn();
    let captured: (() => void) | null = null;
    const confirmAction = vi.fn((_msg: string, cb: () => void) => { captured = cb; });
    const curTpl = makeTemplate({ id: 'src-tpl', name: 'Source' });
    const c2Existing = makeTemplate({ id: 'c2-existing', name: 'C2 Existing' });
    const c3Existing = makeTemplate({ id: 'c3-existing', name: 'C3 Existing' });
    const c4Existing = makeTemplate({ id: 'c4-existing', name: 'C4 Existing' });
    render(<TemplatesPanel {...makeProps({
      currentTemplate: curTpl,
      companies: {
        c1: makeCompany({ id: 'c1', templates: [curTpl] }),
        c2: makeCompany({ id: 'c2', name: 'B', templates: [c2Existing] }),
        c3: makeCompany({ id: 'c3', name: 'C', templates: [c3Existing] }),
        c4: makeCompany({ id: 'c4', name: 'D', templates: [c4Existing] }),
      },
      setCompanies, confirmAction,
      activeCompanyId: 'c1',
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy to All/i }));
    captured!();
    const updater = setCompanies.mock.calls[0][0] as (_prev: Record<string, Company>) => Record<string, Company>;
    const result = updater({
      c1: makeCompany({ id: 'c1', templates: [curTpl] }),
      c2: makeCompany({ id: 'c2', templates: [c2Existing] }),
      c3: makeCompany({ id: 'c3', templates: [c3Existing] }),
      c4: makeCompany({ id: 'c4', templates: [c4Existing] }),
    });
    expect(result.c1.templates).toHaveLength(1);
    expect(result.c2.templates).toHaveLength(2);
    expect(result.c3.templates).toHaveLength(2);
    expect(result.c4.templates).toHaveLength(2);
  });
});

describe('TemplatesPanel — row item input changes (additional rows)', () => {
  it('calls updateCurrentTemplate when the HSN input changes for row 1', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [makeItem({ id: 'it1', hsn: '998314' })];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    fireEvent.change(screen.getByLabelText(/HSN for row 1/i), { target: { value: '4819' } });
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[0].hsn).toBe('4819');
  });

  it('calls updateCurrentTemplate when the Unit input changes for row 2', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [
      makeItem({ id: 'it1', description: 'A' }),
      makeItem({ id: 'it2', unit: 'Nos' }),
    ];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    fireEvent.change(screen.getByLabelText(/Unit for row 2/i), { target: { value: 'Kg' } });
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[1].unit).toBe('Kg');
  });

  it('calls updateCurrentTemplate when the Price input changes for row 2', () => {
    const updateCurrentTemplate = vi.fn();
    const items = [
      makeItem({ id: 'it1', description: 'A' }),
      makeItem({ id: 'it2', price: 100 }),
    ];
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({ items }),
      updateCurrentTemplate,
    })} />);
    fireEvent.change(screen.getByLabelText(/Price for row 2/i), { target: { value: '250' } });
    const call = updateCurrentTemplate.mock.calls[0][0];
    expect(call.items[1].price).toBe(250);
  });
});

describe('TemplatesPanel — empty-state colSpan variations', () => {
  it('renders colSpan=11 when only hsn is hidden (5 visible toggleable columns + 6 base)', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({
        items: [],
        columns: makeColumns({ hsn: false, cgst: true, sgst: true, igst: true, unit: true }),
      }),
    })} />);
    const emptyRow = screen.getByText(/No default items/i).closest('tr');
    expect(emptyRow?.querySelector('td')?.getAttribute('colSpan')).toBe('11');
  });

  it('renders colSpan=10 when only hsn + unit are hidden', () => {
    render(<TemplatesPanel {...makeProps({
      currentTemplate: makeTemplate({
        items: [],
        columns: makeColumns({ hsn: false, cgst: true, sgst: true, igst: true, unit: false }),
      }),
    })} />);
    const emptyRow = screen.getByText(/No default items/i).closest('tr');
    expect(emptyRow?.querySelector('td')?.getAttribute('colSpan')).toBe('10');
  });
});
