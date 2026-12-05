import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Gstr4Tab from '@/components/smartbill/panels/gst/Gstr4Tab';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type { Company } from '@/types';
import type { ShowToast } from '@/components/smartbill/panels/gst/gstReportsTypes';
import type { Gstr4Result } from '@/utils';

function makeGstr4Result(overrides: Partial<Gstr4Result> = {}): Gstr4Result {
  return {
    partI: { gstin: '27AAACA1234A1Z5', fy: '2024-25', legalName: 'Acme', compositionRate: 1 },
    partII: {
      outwardSupplies: {
        turnover: 100000,
        taxable: 100000,
        compositionRate: 1,
        taxPayable: 1000,
        details: [
          { inum: 'INV-001', idt: '2024-05-01', txval: 50000, rate: 1, taxable: 50000, tax: 500, total: 50500 },
          { inum: 'INV-002', idt: '2024-06-01', txval: 50000, rate: 1, taxable: 50000, tax: 500, total: 50500 },
        ],
      },
    },
    partIII: { inwardSuppliesRcm: { taxable: 0, tax: 0 } },
    partIV: { taxPayable: { compositionTax: 1000, rcmTax: 0, total: 1000 } },
    partV: { interest: 0, lateFee: 0 },
    summary: { totalTurnover: 100000, compositionTaxPayable: 1000, rcmTaxPayable: 0, totalTaxPayable: 1000 },
    ...overrides,
  } as unknown as Gstr4Result;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    isCompositionDealer: true,
    compositionRate: 1,
    ...overrides,
  } as unknown as Company;
}

const showToast: ShowToast = vi.fn();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Gstr4Tab — non-composition company', () => {
  it('renders the "Not Applicable" warning when company is not a composition dealer', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25', '2023-24']}
        gstr4CompRate={1}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        showToast={showToast}
      />,
    );
    expect(screen.getByText('Not Applicable')).toBeInTheDocument();
  });

  it('renders the explanatory message about Composition Scheme', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        showToast={showToast}
      />,
    );
    expect(screen.getByText(/GSTR-4 is only applicable to composition dealers/)).toBeInTheDocument();
  });
});

describe('Gstr4Tab — composition dealer', () => {
  it('renders the GSTR-4 heading with FY', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25', '2023-24']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText(/GSTR-4 — FY 2024-25/)).toBeInTheDocument();
  });

  it('renders the 4 summary cards', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText('Total Turnover')).toBeInTheDocument();
    expect(screen.getByText('Composition Tax Payable')).toBeInTheDocument();
    expect(screen.getByText('RCM Tax Payable')).toBeInTheDocument();
    expect(screen.getByText('Total Tax Payable')).toBeInTheDocument();
  });

  it('renders the FY dropdown', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25', '2023-24']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    const select = getSelect('Select financial year');
    expect(select.tagName).toBe('BUTTON');
    expect(select).toHaveAttribute('role', 'combobox');
    expect(getSelectOptions(select).length).toBe(2);
  });

  it('calls setGstr4Fy when FY dropdown changes', () => {
    const setGstr4Fy = vi.fn();
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={setGstr4Fy}
        gstr4FyOptions={['2024-25', '2023-24']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    selectOptionByValue(getSelect('Select financial year'), '2023-24');
    expect(setGstr4Fy).toHaveBeenCalledWith('2023-24');
  });

  it('renders the Export GSTR-4 JSON button', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByRole('button', { name: /Export GSTR-4 JSON/ })).toBeInTheDocument();
  });

  it('calls showToast with success message when Export clicked', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Export GSTR-4 JSON/ }));
    expect(showToast).toHaveBeenCalledWith('GSTR-4 JSON exported for FY 2024-25', 'success');
  });

  it('renders the outward-supplies table header row', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText('Invoice No')).toBeInTheDocument();
    expect(screen.getByText('Date')).toBeInTheDocument();
    expect(screen.getByText('Taxable Value')).toBeInTheDocument();
    expect(screen.getByText('Rate (%)')).toBeInTheDocument();
    expect(screen.getByText('Tax')).toBeInTheDocument();
  });

  it('renders the outward-supplies details rows', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText('INV-001')).toBeInTheDocument();
    expect(screen.getByText('INV-002')).toBeInTheDocument();
  });

  it('renders the TOTAL row when details are present', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText('TOTAL')).toBeInTheDocument();
  });

  it('renders the empty-state row when details are empty', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result({
          partII: {
            outwardSupplies: { turnover: 0, taxable: 0, compositionRate: 1, taxPayable: 0, details: [] },
          },
        })}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText(/No outward supplies in FY 2024-25/)).toBeInTheDocument();
  });

  it('renders the info banner at the top with Section 39(2) reference', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText(/GSTR-4 — Annual Return for Composition Dealers \(Section 39\(2\) CGST Act\)/)).toBeInTheDocument();
  });

  it('renders the composition rate in the Composition Tax card caption', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result()}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={6}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText('At 6% composition rate')).toBeInTheDocument();
  });

  it('renders em-dash for missing invoice number in detail rows', () => {
    render(
      <Gstr4Tab
        gstr4Result={makeGstr4Result({
          partII: {
            outwardSupplies: {
              turnover: 50000, taxable: 50000, compositionRate: 1, taxPayable: 500,
              details: [{ inum: '', idt: '', txval: 50000, rate: 1, taxable: 50000, tax: 500, total: 50500 }],
            },
          },
        })}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
  });
});

describe('Gstr4Tab — null result', () => {
  it('renders "Not Applicable" when gstr4Result is null but company is not composition dealer', () => {
    render(
      <Gstr4Tab
        gstr4Result={null}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        showToast={showToast}
      />,
    );
    expect(screen.getByText('Not Applicable')).toBeInTheDocument();
  });

  it('renders a lightweight placeholder (not a crash) when gstr4Result is null but the company IS a composition dealer', () => {
    render(
      <Gstr4Tab
        gstr4Result={null}
        gstr4Fy="2024-25"
        setGstr4Fy={vi.fn()}
        gstr4FyOptions={['2024-25']}
        gstr4CompRate={1}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText(/No GSTR-4 result available for FY 2024-25/)).toBeInTheDocument();
  });
});
