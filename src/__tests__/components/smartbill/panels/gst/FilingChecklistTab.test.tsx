import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FilingChecklistTab from '@/components/smartbill/panels/gst/FilingChecklistTab';
import type { GstSummary, GstFilter, ShowToast } from '@/components/smartbill/panels/gst/gstReportsTypes';

function makeSummary(overrides: Partial<GstSummary> = {}): GstSummary {
  return {
    totalCgst: 100,
    totalSgst: 100,
    totalIgst: 50,
    totalTax: 250,
    totalTaxable: 1000,
    totalGrand: 1250,
    totalPaid: 800,
    totalOutstanding: 450,
    monthlyArr: [],
    invoiceCount: 3,
    ...overrides,
  };
}

function makeFilter(overrides: Partial<GstFilter> = {}): GstFilter {
  return {
    year: '2025',
    quarter: '',
    month: '2025-04',
    ...overrides,
  };
}

const showToast: ShowToast = vi.fn();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('FilingChecklistTab — rendering', () => {
  it('renders the panel heading', () => {
    render(
      <FilingChecklistTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    expect(screen.getByText('GST Filing Checklist')).toBeInTheDocument();
  });

  it('renders "Ready to file" status when invoices exist', () => {
    render(
      <FilingChecklistTab
        summary={makeSummary({ invoiceCount: 5 })}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    expect(screen.getByText('Ready to file')).toBeInTheDocument();
  });

  it('renders "No filings yet" status when invoiceCount is 0', () => {
    render(
      <FilingChecklistTab
        summary={makeSummary({ invoiceCount: 0 })}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    expect(screen.getByText('No filings yet')).toBeInTheDocument();
  });

  it('renders all 5 checklist step labels', () => {
    render(
      <FilingChecklistTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    expect(screen.getByText('Verify tax liability')).toBeInTheDocument();
    expect(screen.getByText('Export GST CSV report')).toBeInTheDocument();
    expect(screen.getByText('Reconcile with ledger')).toBeInTheDocument();
    expect(screen.getByText('Upload to GST portal')).toBeInTheDocument();
    expect(screen.getByText('Mark returns as filed')).toBeInTheDocument();
  });

  it('renders the Tip callout', () => {
    render(
      <FilingChecklistTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    expect(screen.getByText(/Tip: GST returns are due on the 20th/)).toBeInTheDocument();
  });
});

describe('FilingChecklistTab — done state', () => {
  it('shows "Done" badge on the Verify step when invoiceCount > 0', () => {
    render(
      <FilingChecklistTab
        summary={makeSummary({ invoiceCount: 2 })}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    expect(screen.getByText('Done')).toBeInTheDocument();
  });

  it('shows the check icon on the done Verify step', () => {
    const { container } = render(
      <FilingChecklistTab
        summary={makeSummary({ invoiceCount: 1 })}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    const checkIcon = container.querySelector('.fa-check');
    expect(checkIcon).not.toBeNull();
  });

  it('uses the step-specific icon when step is not done', () => {
    const { container } = render(
      <FilingChecklistTab
        summary={makeSummary({ invoiceCount: 0 })}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    const icon = container.querySelector('.fa-circle-check');
    expect(icon).not.toBeNull();
  });
});

describe('FilingChecklistTab — interactions', () => {
  it('shows the "Export" action button when invoiceCount > 0', () => {
    render(
      <FilingChecklistTab
        summary={makeSummary({ invoiceCount: 3 })}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
  });

  it('does NOT render the Export button when invoiceCount === 0', () => {
    render(
      <FilingChecklistTab
        summary={makeSummary({ invoiceCount: 0 })}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
  });

  it('calls showToast when Export is clicked (with invoiceCount > 0)', () => {
    const toast = vi.fn();
    render(
      <FilingChecklistTab
        summary={makeSummary({ invoiceCount: 3 })}
        gstFilter={makeFilter()}
        showToast={toast}
        navigateTo={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(toast).toHaveBeenCalledWith('GST report exported to CSV.');
  });

  it('navigates to "ledger" when Open Ledger clicked', () => {
    const navigateTo = vi.fn();
    render(
      <FilingChecklistTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={navigateTo}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open Ledger' }));
    expect(navigateTo).toHaveBeenCalledWith('ledger');
  });

  it('navigates to "ledger" when Record Payments clicked', () => {
    const navigateTo = vi.fn();
    render(
      <FilingChecklistTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={navigateTo}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Record Payments' }));
    expect(navigateTo).toHaveBeenCalledWith('ledger');
  });

  it('renders the external GST portal link with target=_blank', () => {
    render(
      <FilingChecklistTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        showToast={showToast}
        navigateTo={vi.fn()}
      />,
    );
    const link = screen.getByText('Visit Portal').closest('a');
    expect(link).not.toBeNull();
    expect(link?.getAttribute('href')).toBe('https://www.gst.gov.in');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
