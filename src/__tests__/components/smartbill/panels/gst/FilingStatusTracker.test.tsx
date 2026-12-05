import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FilingStatusTracker from '@/components/smartbill/panels/gst/FilingStatusTracker';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
  expectSelectValue,
} from '@/__tests__/helpers/themed-select';
import { FILING_KEY, MONTH_LABELS } from '@/components/smartbill/panels/gst/gstReportsConstants';

const showToast = vi.fn();
const logAction = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
  localStorage.clear();
  showToast.mockClear();
  logAction.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('FilingStatusTracker — rendering', () => {
  it('renders the "Filing Status" heading', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    expect(screen.getByText(/Filing Status — FY/)).toBeInTheDocument();
  });

  it('renders a financial-year dropdown', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const select = getSelect('Select financial year');
    expect(select.tagName).toBe('BUTTON');
    expect(select).toHaveAttribute('role', 'combobox');
  });

  it('renders the 5 table column headers', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    expect(screen.getByText('Month')).toBeInTheDocument();
    expect(screen.getByText('Due Date')).toBeInTheDocument();
    expect(screen.getByText('GSTR-1')).toBeInTheDocument();
    expect(screen.getByText('GSTR-3B')).toBeInTheDocument();
    expect(screen.getByText('Actions')).toBeInTheDocument();
  });

  it('renders 12 month rows (April → March)', () => {
    const { container } = render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const tbody = container.querySelector('tbody');
    expect(tbody?.querySelectorAll('tr').length).toBe(12);
  });

  it('labels months April → March using MONTH_LABELS', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    MONTH_LABELS.forEach(label => {
      const matches = screen.getAllByText(new RegExp(`^${label} `));
      expect(matches.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('renders the late-fee note paragraph', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    expect(screen.getByText(/GSTR-1 is due on the 11th and GSTR-3B on the 20th/)).toBeInTheDocument();
    expect(screen.getByText(/Section 47 CGST Act/)).toBeInTheDocument();
  });
});

describe('FilingStatusTracker — filing state', () => {
  it('shows neutral "No Data" chips (never Not Filed/Overdue) when the ledger is empty', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const noData = screen.getAllByText('No Data');
    expect(noData.length).toBeGreaterThanOrEqual(12);
    expect(screen.queryByText('Not Filed')).toBeNull();
    expect(screen.queryByText('Overdue')).toBeNull();
  });

  it('marks GSTR-1 overdue from the 11th but GSTR-3B only from the 20th (per-return due dates)', () => {
    vi.setSystemTime(new Date(2026, 10, 15, 12, 0, 0));
    const ledger = [{ id: 'inv-1', date: '2026-10-05' }] as unknown as Parameters<typeof FilingStatusTracker>[0]['ledger'];
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} ledger={ledger} />);
    expect(screen.getAllByText('Overdue').length).toBe(1);
    expect(screen.getAllByText('Not Filed').length).toBe(1);
    expect(screen.getByText('11/11/2026')).toBeInTheDocument();
  });

  it('marks months with transactions Overdue and transaction-free months neutral (data-aware statuses)', () => {
    const ledger = [{ id: 'inv-1', date: '2026-04-10' }] as unknown as Parameters<typeof FilingStatusTracker>[0]['ledger'];
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} ledger={ledger} />);
    expect(screen.getAllByText('Overdue').length).toBe(2);
    expect(screen.getAllByText('No Transactions').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('Not Filed')).toBeNull();
    expect(screen.queryByText('No Data')).toBeNull();
  });

  it('persistently marks GSTR-1 as filed when "Mark GSTR-1" clicked', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const gstr1Buttons = screen.getAllByLabelText('Mark GSTR-1 as filed');
    expect(gstr1Buttons.length).toBe(12);
    fireEvent.click(gstr1Buttons[0]);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('GSTR1 marked as filed'), 'success');
    const stored = JSON.parse(localStorage.getItem(FILING_KEY) || '{}');
    const keys = Object.keys(stored);
    expect(keys.length).toBe(1);
    expect(stored[keys[0]].gstr1).toBeTruthy();
  });

  it('calls logAction with FILE when marking filed', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const gstr3bBtn = screen.getAllByLabelText('Mark GSTR-3B as filed')[0];
    fireEvent.click(gstr3bBtn);
    expect(logAction).toHaveBeenCalledWith(
      'FILE',
      'GSTR3B',
      expect.any(String),
      expect.stringContaining('GSTR3B filed'),
      expect.stringContaining('Filed on'),
    );
  });

  it('shows "Filed" badge with date after marking GSTR-1', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const btn = screen.getAllByLabelText('Mark GSTR-1 as filed')[0];
    fireEvent.click(btn);
    const filedBadges = screen.getAllByText(/Filed \d{4}-\d{2}-\d{2}/);
    expect(filedBadges.length).toBeGreaterThanOrEqual(1);
  });

  it('switches GSTR-1 button to "Unmark" (rotate-left icon) after filing', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const btn = screen.getAllByLabelText('Mark GSTR-1 as filed')[0];
    fireEvent.click(btn);
    const unmark = screen.getAllByLabelText('Unmark GSTR-1 as filed');
    expect(unmark.length).toBe(1);
  });

  it('unmarks filed GSTR-3B and shows warning toast', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const mark = screen.getAllByLabelText('Mark GSTR-3B as filed')[0];
    fireEvent.click(mark);
    const unmark = screen.getAllByLabelText('Unmark GSTR-3B as filed')[0];
    fireEvent.click(unmark);
    expect(showToast).toHaveBeenLastCalledWith(expect.stringContaining('GSTR3B unfiled'), 'warning');
    const stored = JSON.parse(localStorage.getItem(FILING_KEY) || '{}');
    expect(Object.keys(stored).length).toBe(0);
  });

  it('calls logAction with UNFILE when unmarking', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const mark = screen.getAllByLabelText('Mark GSTR-3B as filed')[0];
    fireEvent.click(mark);
    const unmark = screen.getAllByLabelText('Unmark GSTR-3B as filed')[0];
    fireEvent.click(unmark);
    expect(logAction).toHaveBeenCalledWith(
      'UNFILE',
      'GSTR3B',
      expect.any(String),
      expect.stringContaining('GSTR3B unfiled'),
      'Filing status removed',
    );
  });

  it('renders without logAction (no crash)', () => {
    render(<FilingStatusTracker showToast={showToast} />);
    fireEvent.click(screen.getAllByLabelText('Mark GSTR-1 as filed')[0]);
    expect(showToast).toHaveBeenCalled();
  });

  it('changes FY when the dropdown is changed', () => {
    render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const select = getSelect('Select financial year');
    const opts = getSelectOptions(select).map(o => o.value);
    expect(opts.length).toBe(5);
    selectOptionByValue(select, opts[1]);
    expectSelectValue(select, opts[1]);
  });

  it('renders the calendar-check icon', () => {
    const { container } = render(<FilingStatusTracker showToast={showToast} logAction={logAction} />);
    const icon = container.querySelector('.fa-calendar-check');
    expect(icon).not.toBeNull();
  });
});
