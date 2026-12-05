import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import RefundTab from '@/components/smartbill/panels/gst/RefundTab';
import {
  getSelect,
  openSelect,
  closeSelect,
  selectOptionByValue,
  expectSelectValue,
} from '@/__tests__/helpers/themed-select';
import type { ShowToast } from '@/components/smartbill/panels/gst/gstReportsTypes';

const showToast: ShowToast = vi.fn();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RefundTab — rendering', () => {
  it('renders the Refund Application heading', () => {
    render(<RefundTab showToast={showToast} />);
    expect(screen.getByText(/Refund Application \(RFD-01\)/)).toBeInTheDocument();
  });

  it('renders the Inverted Duty Refund subheading', () => {
    render(<RefundTab showToast={showToast} />);
    expect(screen.getByText(/Inverted Duty Refund \(Rule 89\(5\)\)/)).toBeInTheDocument();
  });

  it('renders the Export Refund subheading', () => {
    render(<RefundTab showToast={showToast} />);
    expect(screen.getByText(/Export Refund \(LUT \/ IGST\)/)).toBeInTheDocument();
  });

  it('renders all 4 inverted-duty input fields', () => {
    render(<RefundTab showToast={showToast} />);
    expect(screen.getByPlaceholderText('e.g. 100000')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('e.g. 500000')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('e.g. 25000')).toBeInTheDocument();
    expect(screen.getByLabelText('Total Turnover')).toBeInTheDocument();
  });

  it('renders the export-type dropdown with LUT + IGST options', () => {
    render(<RefundTab showToast={showToast} />);
    const trigger = getSelect('Export Type');
    openSelect(trigger);
    expect(screen.getByRole('option', { name: 'Export under LUT (ITC refund)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Export with IGST (IGST refund)' })).toBeInTheDocument();
    closeSelect(trigger);
  });

  it('renders the Calculate Refund + Calculate Export Refund buttons', () => {
    render(<RefundTab showToast={showToast} />);
    expect(screen.getByRole('button', { name: /Calculate Refund/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Calculate Export Refund/ })).toBeInTheDocument();
  });

  it('renders the RFD-01 warning callout', () => {
    render(<RefundTab showToast={showToast} />);
    expect(screen.getByText(/RFD-01 must be filed on the GST portal within 2 years/)).toBeInTheDocument();
  });

  it('renders accessible labels for input fields', () => {
    render(<RefundTab showToast={showToast} />);
    expect(screen.getByLabelText('Net ITC on inputs (CGST+SGST+IGST+CESS)')).toBeInTheDocument();
    expect(screen.getByLabelText('Inverted-rated Turnover')).toBeInTheDocument();
    expect(screen.getByLabelText('Total Turnover')).toBeInTheDocument();
    expect(screen.getByLabelText('Tax Paid on Inverted Supply')).toBeInTheDocument();
  });
});

const fillManualHeadBasis = () => {
  fireEvent.change(screen.getByLabelText('Manual Input CGST'), { target: { value: '50000' } });
  fireEvent.change(screen.getByLabelText('Manual Input SGST'), { target: { value: '0' } });
  fireEvent.change(screen.getByLabelText('Manual Input IGST'), { target: { value: '50000' } });
  fireEvent.change(screen.getByLabelText('Manual Output CGST'), { target: { value: '12500' } });
  fireEvent.change(screen.getByLabelText('Manual Output SGST'), { target: { value: '0' } });
  fireEvent.change(screen.getByLabelText('Manual Output IGST'), { target: { value: '12500' } });
};

describe('RefundTab — inverted duty calc', () => {
  it('shows success toast with refund amount when inputs are valid', () => {
    const toast = vi.fn();
    render(<RefundTab showToast={toast} />);
    fireEvent.change(screen.getByLabelText('Net ITC on inputs (CGST+SGST+IGST+CESS)'), { target: { value: '100000' } });
    fireEvent.change(screen.getByLabelText('Inverted-rated Turnover'), { target: { value: '500000' } });
    fireEvent.change(screen.getByLabelText('Total Turnover'), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText('Tax Paid on Inverted Supply'), { target: { value: '25000' } });
    fillManualHeadBasis();
    fireEvent.click(screen.getByRole('button', { name: /Calculate Refund/ }));
    expect(toast).toHaveBeenCalledWith(
      expect.stringContaining('Refund amount: ₹'),
      'success',
    );
  });

  it('shows the Refund Amount result box after calculation', () => {
    render(<RefundTab showToast={showToast} />);
    fireEvent.change(screen.getByLabelText('Net ITC on inputs (CGST+SGST+IGST+CESS)'), { target: { value: '100000' } });
    fireEvent.change(screen.getByLabelText('Inverted-rated Turnover'), { target: { value: '500000' } });
    fireEvent.change(screen.getByLabelText('Total Turnover'), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText('Tax Paid on Inverted Supply'), { target: { value: '25000' } });
    fillManualHeadBasis();
    fireEvent.click(screen.getByRole('button', { name: /Calculate Refund/ }));
    expect(screen.getByText('Refund Amount (Rule 89(5))')).toBeInTheDocument();
  });

  it('REFUSES to calculate when no head basis exists (v1.0.41 Fix 3 — no 50/50 fallback)', () => {
    const toast = vi.fn();
    render(<RefundTab showToast={toast} />);
    fireEvent.click(screen.getByRole('button', { name: /Calculate Refund/ }));
    expect(toast).toHaveBeenCalledWith(
      expect.stringContaining('Cannot compute the head split'),
      'error',
    );
  });

  it('returns 0 refund when totalTurnover is 0', () => {
    const toast = vi.fn();
    render(<RefundTab showToast={toast} />);
    fireEvent.change(screen.getByLabelText('Net ITC on inputs (CGST+SGST+IGST+CESS)'), { target: { value: '100000' } });
    fireEvent.change(screen.getByLabelText('Inverted-rated Turnover'), { target: { value: '500000' } });
    fireEvent.change(screen.getByLabelText('Total Turnover'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Tax Paid on Inverted Supply'), { target: { value: '25000' } });
    fillManualHeadBasis();
    fireEvent.click(screen.getByRole('button', { name: /Calculate Refund/ }));
    expect(toast).toHaveBeenCalledWith(
      expect.stringContaining('Refund amount: ₹0'),
      'success',
    );
  });
});

describe('RefundTab — export refund calc (LUT)', () => {
  it('shows toast with refund when export LUT inputs are valid', () => {
    const toast = vi.fn();
    render(<RefundTab showToast={toast} />);
    fireEvent.change(screen.getByLabelText('Net ITC (for LUT) / IGST Paid (for IGST)'), { target: { value: '50000' } });
    fireEvent.change(screen.getByLabelText('Export Turnover (for LUT)'), { target: { value: '200000' } });
    fireEvent.change(screen.getByLabelText('Total Turnover (for LUT)'), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText('Manual Input CGST'), { target: { value: '25000' } });
    fireEvent.change(screen.getByLabelText('Manual Input IGST'), { target: { value: '25000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate Export Refund/ }));
    expect(toast).toHaveBeenCalledWith(
      expect.stringContaining('Refund amount: ₹'),
      'success',
    );
  });

  it('shows the Refund Amount box after LUT calc', () => {
    render(<RefundTab showToast={showToast} />);
    fireEvent.change(screen.getByLabelText('Net ITC (for LUT) / IGST Paid (for IGST)'), { target: { value: '50000' } });
    fireEvent.change(screen.getByLabelText('Export Turnover (for LUT)'), { target: { value: '200000' } });
    fireEvent.change(screen.getByLabelText('Total Turnover (for LUT)'), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText('Manual Input CGST'), { target: { value: '25000' } });
    fireEvent.change(screen.getByLabelText('Manual Input IGST'), { target: { value: '25000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate Export Refund/ }));
    expect(screen.getAllByText('Refund Amount').length).toBeGreaterThanOrEqual(1);
  });
});

describe('RefundTab — export refund calc (IGST)', () => {
  it('defaults to export_lut option', () => {
    render(<RefundTab showToast={showToast} />);
    expectSelectValue(getSelect('Export Type'), 'export_lut');
  });

  it('switches to export_igst and calculates full IGST refund', () => {
    const toast = vi.fn();
    render(<RefundTab showToast={toast} />);
    selectOptionByValue(getSelect('Export Type'), 'export_igst');
    fireEvent.change(screen.getByLabelText('Net ITC (for LUT) / IGST Paid (for IGST)'), { target: { value: '50000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate Export Refund/ }));
    expect(toast).toHaveBeenCalledWith(
      expect.stringContaining('Refund amount: ₹50,000'),
      'success',
    );
  });
});

describe('RefundTab — Section 54 legal basis', () => {
  it('mentions Section 54 CGST Act in the descriptive intro', () => {
    render(<RefundTab showToast={showToast} />);
    expect(screen.getByText(/Section 54 CGST Act/)).toBeInTheDocument();
  });

  it('mentions Rule 89(5) in the Inverted Duty heading', () => {
    render(<RefundTab showToast={showToast} />);
    expect(screen.getByText(/Inverted Duty Refund \(Rule 89\(5\)\)/)).toBeInTheDocument();
  });
});
