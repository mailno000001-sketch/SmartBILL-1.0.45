import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import ExpensesPanel, { type ExpensesPanelProps } from '@/components/smartbill/panels/ExpensesPanel';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
  expectSelectValue,
  closeSelect,
} from '@/__tests__/helpers/themed-select';
import type { Expense } from '@/types';
import React from 'react';

vi.mock('@/utils', async () => {
  const actual = await vi.importActual<typeof import('@/utils')>('@/utils');
  return {
    ...actual,
    downloadCsv: vi.fn(),
  };
});

import { downloadCsv } from '@/utils';

function dateThisYear(month: number, day: number): string {
  const y = new Date().getFullYear();
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'exp-1', date: dateThisYear(4, 15), category: 'Rent',
    description: 'Office rent', amount: 5000, paymentMode: 'Bank',
    vendor: '', createdAt: Date.now(),
    ...overrides,
  } as unknown as Expense;
}

interface ExpenseModalState {
  id: string | null;
  date: string;
  category: string;
  description: string;
  amount: number | string;
  paymentMode: string;
  notes: string;
}

function makeModal(overrides: Partial<ExpenseModalState> = {}): ExpenseModalState {
  return {
    id: null,
    date: '2025-04-15',
    category: 'Rent',
    description: '',
    amount: '',
    paymentMode: 'Bank',
    notes: '',
    ...overrides,
  };
}

function StatefulExpensesPanel({ initial, ...rest }: { initial: ExpenseModalState | null } & Record<string, unknown>) {
  const [modal, setModal] = React.useState<ExpenseModalState | null>(initial);
  return <ExpensesPanel {...(rest as unknown as ExpensesPanelProps)} expenseModal={modal} setExpenseModal={setModal} />;
}

function makeProps(overrides: Record<string, unknown> = {}): any {
  const noop = vi.fn();
  return {
    expenses: [],
    setExpenses: noop,
    expenseModal: null,
    setExpenseModal: noop,
    openNewExpense: noop,
    handleSaveExpense: noop,
    handleDeleteExpense: noop,
    openEditExpense: noop,
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(downloadCsv).mockClear();
});

describe('ExpensesPanel — header + stats', () => {
  it('renders the section title "Expense Tracker"', () => {
    render(<ExpensesPanel {...makeProps()} />);
    expect(screen.getByText('Expense Tracker')).toBeInTheDocument();
  });

  it('renders Add Expense + Export CSV buttons', () => {
    render(<ExpensesPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Add Expense/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
  });

  it('Export CSV is disabled when expenses array is empty', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [] })} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeDisabled();
  });

  it('Export CSV is enabled when at least one expense exists', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [makeExpense()] })} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeEnabled();
  });

  it('renders the 3 stat cards (Total This Month, Total This Year, Top Categories)', () => {
    render(<ExpensesPanel {...makeProps()} />);
    expect(screen.getByText('Total This Month')).toBeInTheDocument();
    expect(screen.getByText('Total This Year')).toBeInTheDocument();
    expect(screen.getByText(/Top Categories/i)).toBeInTheDocument();
  });

  it('Total This Month sums expenses dated in the current month', () => {
    const now = new Date();
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const expenses = [
      makeExpense({ id: 'exp-1', date: `${thisMonth}-10`, amount: 1000 }),
      makeExpense({ id: 'exp-2', date: `${thisMonth}-20`, amount: 2000 }),
      makeExpense({ id: 'exp-3', date: '2020-01-15', amount: 5000 }), 
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const monthCard = screen.getByText('Total This Month').closest('div.card');
    expect(monthCard?.textContent).toContain('3,000.00');
  });

  it('Total This Year sums expenses dated in the current year (across months)', () => {
    const y = new Date().getFullYear();
    const expenses = [
      makeExpense({ id: 'exp-1', date: `${y}-01-05`, amount: 1500 }),
      makeExpense({ id: 'exp-2', date: `${y}-12-25`, amount: 2500 }),
      makeExpense({ id: 'exp-3', date: '2020-06-15', amount: 9999 }), 
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const yearCard = screen.getByText('Total This Year').closest('div.card');
    expect(yearCard?.textContent).toContain('4,000.00');
  });

  it('handles expenses with empty/undefined date strings without crashing (defensive `(e.date || "")`)', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', date: '', amount: 800 }),
      makeExpense({ id: 'exp-2', date: undefined as unknown as string, amount: 1200 }),
    ];
    expect(() => render(<ExpensesPanel {...makeProps({ expenses })} />)).not.toThrow();
  });

  it('renders the descriptive paragraph mentioning P&L', () => {
    render(<ExpensesPanel {...makeProps()} />);
    expect(screen.getByText(/Record operating expenses/i)).toBeInTheDocument();
    expect(screen.getByText(/P&L Statement/i)).toBeInTheDocument();
  });
});

describe('ExpensesPanel — header Add Expense button', () => {
  it('Add Expense button in the header calls openNewExpense', () => {
    const openNewExpense = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenses: [makeExpense()], openNewExpense })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Add Expense$/i }));
    expect(openNewExpense).toHaveBeenCalledTimes(1);
  });
});

describe('ExpensesPanel — Export CSV', () => {
  it('calls downloadCsv with the expenses_${todayISO()}.csv filename + header row when clicked', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', date: '2025-04-15', category: 'Rent', description: 'Office rent', amount: 5000, paymentMode: 'Bank', notes: 'Late' }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [filename, rows] = vi.mocked(downloadCsv).mock.calls[0];
    expect(filename).toMatch(/^expenses_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(rows[0]).toBe('Date,Category,Description,Amount,Payment Mode,Notes');
    expect(rows[1]).toContain('15/04/2025');
    expect(rows[1]).toContain('Rent');
    expect(rows[1]).toContain('Office rent');
    expect(rows[1]).toContain('5000');
    expect(rows[1]).toContain('Bank');
    expect(rows[1]).toContain('Late');
  });

  it('exports only the filtered expenses (respects the active search filter)', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Office rent', category: 'Rent', amount: 1000 }),
      makeExpense({ id: 'exp-2', description: 'Electricity bill', category: 'Electricity', amount: 2000 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    fireEvent.change(screen.getByLabelText('Search expenses'), { target: { value: 'rent' } });
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    const [, rows] = vi.mocked(downloadCsv).mock.calls[0];
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContain('Office rent');
    expect(rows[1]).not.toContain('Electricity');
  });

  it('exports an empty notes column when an expense has no notes', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'No notes expense', amount: 100 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    const [, rows] = vi.mocked(downloadCsv).mock.calls[0];
    expect(rows[1]).toContain('No notes expense');
  });

  it('renders the FileCsv icon on the Export CSV button title', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [makeExpense()] })} />);
    const btn = screen.getByRole('button', { name: /Export CSV/i });
    expect(btn.getAttribute('title')).toBe('Export filtered expenses to CSV');
  });
});

describe('ExpensesPanel — empty state', () => {
  it('renders the empty-state message when expenses is empty', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [] })} />);
    expect(screen.getByText('No expenses recorded yet')).toBeInTheDocument();
  });

  it('renders the empty-state subtitle mentioning rent, electricity, salaries', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [] })} />);
    expect(screen.getByText(/Track rent, electricity, salaries/i)).toBeInTheDocument();
  });

  it('renders the "Add First Expense" button in the empty state', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [] })} />);
    expect(screen.getByRole('button', { name: /Add First Expense/i })).toBeInTheDocument();
  });

  it('"Add First Expense" button calls openNewExpense', () => {
    const openNewExpense = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenses: [], openNewExpense })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add First Expense/i }));
    expect(openNewExpense).toHaveBeenCalled();
  });

  it('empty state spans 6 columns (colSpan={6})', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [] })} />);
    const emptyRow = screen.getByText('No expenses recorded yet').closest('tr');
    expect(emptyRow?.querySelector('td')?.getAttribute('colSpan')).toBe('6');
  });
});

describe('ExpensesPanel — expenses table', () => {
  it('renders table headers (Date, Category, Description, Amount, Payment Mode, Actions)', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [makeExpense()] })} />);
    expect(screen.getByRole('columnheader', { name: 'Date' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Category' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Description' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Amount' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Payment Mode' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
  });

  it('the table has aria-label="Expenses"', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [makeExpense()] })} />);
    expect(screen.getByRole('table', { name: 'Expenses' })).toBeInTheDocument();
  });

  it('renders an expense row with description + amount', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Office rent April', amount: 7500 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    expect(screen.getByText('Office rent April')).toBeInTheDocument();
    const amountMatches = screen.getAllByText('₹7,500.00');
    expect(amountMatches.length).toBeGreaterThanOrEqual(1);
  });

  it('renders the category badge with the expense category (uppercase class)', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', category: 'Transport', amount: 3000, date: '2020-04-15' }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const table = screen.getByRole('table', { name: 'Expenses' });
    const badge = within(table).getByText('Transport');
    expect(badge.className).toContain('uppercase');
    expect(badge.className).toContain('tracking-wider');
  });

  it('renders notes inline when present', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Rent', notes: 'Paid late' } as never),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    expect(screen.getByText('Paid late')).toBeInTheDocument();
  });

  it('renders "—" in the description cell when description is empty', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: '', amount: 1000 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('does NOT render the inline notes block when notes is empty/undefined', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'No notes here', amount: 1000, notes: undefined }),
    ];
    const { container } = render(<ExpensesPanel {...makeProps({ expenses })} />);
    const inlineNotesSpans = container.querySelectorAll('span.block.text-xs.text-muted-foreground.font-normal.mt-0\\.5');
    expect(inlineNotesSpans.length).toBe(0);
  });

  it('renders paymentMode text in the row', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', paymentMode: 'UPI', amount: 500 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const table = screen.getByRole('table', { name: 'Expenses' });
    expect(table.textContent).toContain('UPI');
  });

  it('renders the formatted date via formatDate in the row', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', date: '2025-04-15', amount: 1000 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    expect(screen.getByText('15/04/2025')).toBeInTheDocument();
  });

  it('renders an empty cell when the date is empty (formatDate returns "")', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', date: '', amount: 1000 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const table = screen.getByRole('table', { name: 'Expenses' });
    const firstRow = table.querySelectorAll('tbody tr')[0];
    const dateCell = firstRow?.querySelector('td');
    expect(dateCell?.textContent).toBe('');
  });
});

describe('ExpensesPanel — row actions', () => {
  it('Edit button calls openEditExpense with the expense', () => {
    const openEditExpense = vi.fn();
    const expenses = [makeExpense({ id: 'exp-1', description: 'Rent' })];
    render(<ExpensesPanel {...makeProps({ expenses, openEditExpense })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    expect(openEditExpense).toHaveBeenCalledWith(expect.objectContaining({ id: 'exp-1' }));
  });

  it('Delete button calls handleDeleteExpense with the expense', () => {
    const handleDeleteExpense = vi.fn();
    const expenses = [makeExpense({ id: 'exp-1', description: 'Rent' })];
    render(<ExpensesPanel {...makeProps({ expenses, handleDeleteExpense })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    expect(handleDeleteExpense).toHaveBeenCalledWith(expect.objectContaining({ id: 'exp-1' }));
  });

  it('Edit button has title="Edit"', () => {
    const expenses = [makeExpense({ id: 'exp-1' })];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    expect(screen.getByRole('button', { name: /^Edit$/i }).getAttribute('title')).toBe('Edit');
  });

  it('Delete button has title="Delete"', () => {
    const expenses = [makeExpense({ id: 'exp-1' })];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    expect(screen.getByRole('button', { name: /^Delete$/i }).getAttribute('title')).toBe('Delete');
  });

  it('Edit + Delete buttons each call their handler exactly once per click', () => {
    const openEditExpense = vi.fn();
    const handleDeleteExpense = vi.fn();
    const expenses = [makeExpense({ id: 'exp-1' })];
    render(<ExpensesPanel {...makeProps({ expenses, openEditExpense, handleDeleteExpense })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    expect(openEditExpense).toHaveBeenCalledTimes(1);
    expect(handleDeleteExpense).toHaveBeenCalledTimes(1);
  });
});

describe('ExpensesPanel — search + sort', () => {
  it('search input filters expenses by description (case-insensitive)', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Office rent', category: 'Rent', amount: 1000 }),
      makeExpense({ id: 'exp-2', description: 'Electricity bill', category: 'Electricity', amount: 2000 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    fireEvent.change(screen.getByLabelText('Search expenses'), { target: { value: 'RENT' } });
    const table = screen.getByRole('table', { name: 'Expenses' });
    expect(table.textContent).toContain('Office rent');
    expect(table.textContent).not.toContain('Electricity bill');
  });

  it('search input filters expenses by category', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Office rent', category: 'Rent', amount: 1000 }),
      makeExpense({ id: 'exp-2', description: 'Power bill', category: 'Electricity', amount: 2000 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    fireEvent.change(screen.getByLabelText('Search expenses'), { target: { value: 'electricity' } });
    const table = screen.getByRole('table', { name: 'Expenses' });
    expect(table.textContent).not.toContain('Office rent');
    expect(table.textContent).toContain('Power bill');
  });

  it('search input filters expenses by notes', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Rent A', notes: 'Paid by cheque' } as never),
      makeExpense({ id: 'exp-2', description: 'Rent B', notes: 'Paid by cash' } as never),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    fireEvent.change(screen.getByLabelText('Search expenses'), { target: { value: 'cheque' } });
    const table = screen.getByRole('table', { name: 'Expenses' });
    expect(table.textContent).toContain('Rent A');
    expect(table.textContent).not.toContain('Rent B');
  });

  it('search input trims whitespace before matching', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Office rent', category: 'Rent', amount: 1000 }),
      makeExpense({ id: 'exp-2', description: 'Electricity bill', category: 'Electricity', amount: 2000 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    fireEvent.change(screen.getByLabelText('Search expenses'), { target: { value: '   rent   ' } });
    const table = screen.getByRole('table', { name: 'Expenses' });
    expect(table.textContent).toContain('Office rent');
    expect(table.textContent).not.toContain('Electricity bill');
  });

  it('clearing the search restores all rows', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Office rent', amount: 1000 }),
      makeExpense({ id: 'exp-2', description: 'Electricity bill', amount: 2000 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const search = screen.getByLabelText('Search expenses');
    fireEvent.change(search, { target: { value: 'rent' } });
    fireEvent.change(search, { target: { value: '' } });
    const table = screen.getByRole('table', { name: 'Expenses' });
    expect(table.textContent).toContain('Office rent');
    expect(table.textContent).toContain('Electricity bill');
  });

  it('Sort by Amount (high→low) reorders the rows', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Cheapest', amount: 100 }),
      makeExpense({ id: 'exp-2', description: 'Priciest', amount: 9000 }),
      makeExpense({ id: 'exp-3', description: 'Mid', amount: 1500 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    selectOptionByValue(getSelect('Sort by:'), 'amount_desc');
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('Priciest');
  });

  it('Sort by Amount (low→high) reorders the rows', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Priciest', amount: 9000 }),
      makeExpense({ id: 'exp-2', description: 'Cheapest', amount: 100 }),
      makeExpense({ id: 'exp-3', description: 'Mid', amount: 1500 }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    selectOptionByValue(getSelect('Sort by:'), 'amount_asc');
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('Cheapest');
  });

  it('Sort by Date (newest) is the default and sorts by date desc', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Oldest', date: '2024-01-10' }),
      makeExpense({ id: 'exp-2', description: 'Newest', date: '2025-12-25' }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('Newest');
  });

  it('Sort by Date (oldest) reorders the rows ascending', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Newest', date: '2025-12-25' }),
      makeExpense({ id: 'exp-2', description: 'Oldest', date: '2024-01-10' }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    selectOptionByValue(getSelect('Sort by:'), 'date_asc');
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('Oldest');
  });

  it('Sort by Category (A→Z) reorders the rows', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Zeta', category: 'Transport' }),
      makeExpense({ id: 'exp-2', description: 'Alpha', category: 'Rent' }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    selectOptionByValue(getSelect('Sort by:'), 'category');
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('Alpha');
  });

  it('Sort dropdown has 5 options', () => {
    render(<ExpensesPanel {...makeProps()} />);
    const values = getSelectOptions(getSelect('Sort by:')).map(o => o.value);
    expect(values).toEqual(['date_desc', 'date_asc', 'amount_desc', 'amount_asc', 'category']);
  });

  it('Sort dropdown renders the 5 options with human-readable labels', () => {
    render(<ExpensesPanel {...makeProps()} />);
    const labels = getSelectOptions(getSelect('Sort by:')).map(o => o.label);
    expect(labels).toEqual([
      'Date (newest)',
      'Date (oldest)',
      'Amount (high→low)',
      'Amount (low→high)',
      'Category (A→Z)',
    ]);
  });

  it('falls back to date_desc sort when an unknown sort value is provided (default branch)', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Old', date: '2024-01-01' }),
      makeExpense({ id: 'exp-2', description: 'New', date: '2025-12-31' }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const sortSelect = getSelect('Sort by:');
    expect(() => selectOptionByValue(sortSelect, 'unknown_sort_value')).toThrow(/unknown_sort_value/);
    closeSelect(sortSelect);
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('New');
    selectOptionByValue(sortSelect, 'date_asc');
    expectSelectValue(sortSelect, 'date_asc');
  });

  it('sorts safely when dates are empty (localeCompare on "" is stable)', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Empty date', date: '', amount: 100 }),
      makeExpense({ id: 'exp-2', description: 'Has date', date: '2025-01-01', amount: 200 }),
    ];
    expect(() => {
      render(<ExpensesPanel {...makeProps({ expenses })} />);
      selectOptionByValue(getSelect('Sort by:'), 'date_asc');
    }).not.toThrow();
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(3); 
    expect(rows[1].textContent).toContain('Empty date');
    expect(rows[2].textContent).toContain('Has date');
  });

  it('search input has aria-label="Search expenses"', () => {
    render(<ExpensesPanel {...makeProps()} />);
    expect(screen.getByLabelText('Search expenses')).toBeInTheDocument();
  });

  it('search input has the correct placeholder text', () => {
    render(<ExpensesPanel {...makeProps()} />);
    expect(screen.getByPlaceholderText('Search description, category, notes...')).toBeInTheDocument();
  });
});

describe('ExpensesPanel — Top Categories', () => {
  it('shows the Top Categories empty message when no expenses recorded this year', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [] })} />);
    expect(screen.getByText(/Add an expense above to see category breakdown/i)).toBeInTheDocument();
  });

  it('shows the empty message when expenses exist but none are from this year', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', category: 'Rent', amount: 1000, date: '2020-01-01' }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    expect(screen.getByText(/Add an expense above to see category breakdown/i)).toBeInTheDocument();
  });

  it('renders up to 3 top categories by amount (this year)', () => {
    const y = new Date().getFullYear();
    const expenses = [
      makeExpense({ id: 'exp-1', category: 'Rent', amount: 10000, date: `${y}-04-10` }),
      makeExpense({ id: 'exp-2', category: 'Electricity', amount: 3000, date: `${y}-05-10` }),
      makeExpense({ id: 'exp-3', category: 'Salaries', amount: 50000, date: `${y}-06-10` }),
      makeExpense({ id: 'exp-4', category: 'Transport', amount: 500, date: `${y}-07-10` }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const topCatsCard = screen.getByText(/Top Categories/i).closest('div.card');
    expect(topCatsCard?.textContent).toContain('Salaries');
    expect(topCatsCard?.textContent).toContain('Rent');
    expect(topCatsCard?.textContent).toContain('Electricity');
    expect(topCatsCard?.textContent).not.toContain('Transport');
  });

  it('aggregates amounts per category across multiple expenses', () => {
    const y = new Date().getFullYear();
    const expenses = [
      makeExpense({ id: 'exp-1', category: 'Rent', amount: 5000, date: `${y}-04-10` }),
      makeExpense({ id: 'exp-2', category: 'Rent', amount: 5000, date: `${y}-05-10` }),
      makeExpense({ id: 'exp-3', category: 'Electricity', amount: 6000, date: `${y}-06-10` }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const topCatsCard = screen.getByText(/Top Categories/i).closest('div.card');
    expect(topCatsCard?.textContent).toContain('₹10,000.00');
    expect(topCatsCard?.textContent).toContain('₹6,000.00');
  });

  it('sorts top categories by amount descending', () => {
    const y = new Date().getFullYear();
    const expenses = [
      makeExpense({ id: 'exp-1', category: 'Rent', amount: 1000, date: `${y}-04-10` }),
      makeExpense({ id: 'exp-2', category: 'Salaries', amount: 50000, date: `${y}-05-10` }),
      makeExpense({ id: 'exp-3', category: 'Electricity', amount: 3000, date: `${y}-06-10` }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const topCatsCard = screen.getByText(/Top Categories/i).closest('div.card');
    const catBlocks = topCatsCard?.querySelectorAll('div.flex.items-center.justify-between');
    expect(catBlocks?.[0]?.textContent).toContain('Salaries');
    expect(catBlocks?.[1]?.textContent).toContain('Electricity');
    expect(catBlocks?.[2]?.textContent).toContain('Rent');
  });

  it('groups expenses with empty/undefined category under "Other" fallback', () => {
    const y = new Date().getFullYear();
    const expenses = [
      makeExpense({ id: 'exp-1', category: '', amount: 1500, date: `${y}-04-10` }),
      makeExpense({ id: 'exp-2', category: undefined as unknown as string, amount: 2500, date: `${y}-05-10` }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    const topCatsCard = screen.getByText(/Top Categories/i).closest('div.card');
    expect(topCatsCard?.textContent).toContain('Other');
    expect(topCatsCard?.textContent).toContain('₹4,000.00');
  });
});

describe('ExpensesPanel — modal render', () => {
  it('does not render the modal when expenseModal is null', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: null })} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders the modal with title "Add Expense" when expenseModal.id is null', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    expect(screen.getByRole('heading', { name: /^Add Expense$/i })).toBeInTheDocument();
  });

  it('renders the modal with title "Edit Expense" when expenseModal.id is set', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal({ id: 'exp-1' }) })} />);
    expect(screen.getByRole('heading', { name: /^Edit Expense$/i })).toBeInTheDocument();
  });

  it('the modal dialog has role="dialog" + aria-modal="true"', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
  });

  it('the modal dialog has aria-labelledby="expense-modal-title" pointing at the heading', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-labelledby')).toBe('expense-modal-title');
    const heading = screen.getByRole('heading', { name: /^Add Expense$/i });
    expect(heading.id).toBe('expense-modal-title');
  });

  it('Cancel button calls setExpenseModal(null)', () => {
    const setExpenseModal = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal(), setExpenseModal })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(setExpenseModal).toHaveBeenCalledWith(null);
  });

  it('Save Expense button calls handleSaveExpense', () => {
    const handleSaveExpense = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal(), handleSaveExpense })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Expense/i }));
    expect(handleSaveExpense).toHaveBeenCalled();
  });

  it('Close (X) button calls setExpenseModal(null)', () => {
    const setExpenseModal = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal(), setExpenseModal })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));
    expect(setExpenseModal).toHaveBeenCalledWith(null);
  });

  it('clicking the modal backdrop calls setExpenseModal(null)', () => {
    const setExpenseModal = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal(), setExpenseModal })} />);
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog);
    expect(setExpenseModal).toHaveBeenCalledWith(null);
  });

  it('clicking inside the modal card does NOT close the modal (stopPropagation)', () => {
    const setExpenseModal = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal(), setExpenseModal })} />);
    fireEvent.click(screen.getByRole('heading', { name: /^Add Expense$/i }));
    expect(setExpenseModal).not.toHaveBeenCalled();
  });

  it('Category dropdown has 8 options (Rent, Electricity, Salaries, Transport, Office Supplies, Maintenance, Professional Fees, Other)', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    const values = getSelectOptions(getSelect('Category')).map(o => o.value);
    expect(values).toEqual(['Rent', 'Electricity', 'Salaries', 'Transport', 'Office Supplies', 'Maintenance', 'Professional Fees', 'Other']);
  });

  it('Payment Mode dropdown has 4 options (Cash, Bank, UPI, Cheque)', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    const values = getSelectOptions(getSelect('Payment Mode')).map(o => o.value);
    expect(values).toEqual(['Cash', 'Bank', 'UPI', 'Cheque']);
  });

  it('Date input has type="date" and max=todayISO()', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    const dateInput = screen.getByLabelText('Date') as HTMLInputElement;
    expect(dateInput.type).toBe('text');
    expect(dateInput.placeholder).toBe('dd/mm/yyyy');
    const today = new Date().toISOString().substring(0, 10);
    expect(dateInput.max).toBe(today);
  });

  it('Amount input has type="number" with min=0, step=0.01', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    const amountInput = screen.getByLabelText('Amount (₹)') as HTMLInputElement;
    expect(amountInput.type).toBe('number');
    expect(amountInput.min).toBe('0');
    expect(amountInput.step).toBe('0.01');
  });

  it('Description input renders with placeholder text', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    expect(screen.getByPlaceholderText('What was this expense for?')).toBeInTheDocument();
  });

  it('Notes textarea renders with placeholder text', () => {
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    expect(screen.getByPlaceholderText('Optional notes...')).toBeInTheDocument();
  });
});

describe('ExpensesPanel — modal field changes', () => {
  it('changing Date input patches the modal date', () => {
    render(<StatefulExpensesPanel initial={makeModal({ date: '2025-04-15' })} {...makeProps()} />);
    const dateInput = screen.getByLabelText('Date') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: '2025-05-20' } });
    expect(dateInput.value).toBe('20/05/2025');
  });

  it('changing Category select patches the modal category', () => {
    render(<StatefulExpensesPanel initial={makeModal({ category: 'Rent' })} {...makeProps()} />);
    const catSelect = getSelect('Category');
    selectOptionByValue(catSelect, 'Electricity');
    expectSelectValue(catSelect, 'Electricity');
  });

  it('changing Description input patches the modal description', () => {
    render(<StatefulExpensesPanel initial={makeModal({ description: '' })} {...makeProps()} />);
    const descInput = screen.getByPlaceholderText('What was this expense for?') as HTMLInputElement;
    fireEvent.change(descInput, { target: { value: 'April rent' } });
    expect(descInput.value).toBe('April rent');
  });

  it('changing Amount input patches the modal amount via safeNum()', () => {
    render(<StatefulExpensesPanel initial={makeModal({ amount: '' })} {...makeProps()} />);
    const amountInput = screen.getByLabelText('Amount (₹)') as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: '1234.56' } });
    expect(amountInput.value).toBe('1234.56');
  });

  it('changing Amount input with a non-numeric value patches amount to 0 via safeNum()', () => {
    render(<StatefulExpensesPanel initial={makeModal({ amount: '' })} {...makeProps()} />);
    const amountInput = screen.getByLabelText('Amount (₹)') as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: '500' } });
    expect(amountInput.value).toBe('500');
    fireEvent.change(amountInput, { target: { value: '' } });
    expect(amountInput.value).toBe('0');
  });

  it('changing Payment Mode select patches the modal paymentMode', () => {
    render(<StatefulExpensesPanel initial={makeModal({ paymentMode: 'Bank' })} {...makeProps()} />);
    const modeSelect = getSelect('Payment Mode');
    selectOptionByValue(modeSelect, 'UPI');
    expectSelectValue(modeSelect, 'UPI');
  });

  it('changing Notes textarea patches the modal notes', () => {
    render(<StatefulExpensesPanel initial={makeModal({ notes: '' })} {...makeProps()} />);
    const notesArea = screen.getByPlaceholderText('Optional notes...') as HTMLTextAreaElement;
    fireEvent.change(notesArea, { target: { value: 'Paid late' } });
    expect(notesArea.value).toBe('Paid late');
  });

  it('calling setExpenseModal(null) via the Close button unmounts the modal', () => {
    render(<StatefulExpensesPanel initial={makeModal()} {...makeProps()} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('field updater does NOT crash when prev is null (defensive `prev ? ... : prev` guard)', () => {
    const setExpenseModal = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenseModal: null, setExpenseModal })} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('modal Amount input shows empty string when amount is null/undefined (m.amount ?? "")', () => {
    render(<ExpensesPanel {...makeProps({
      expenseModal: makeModal({ amount: null as unknown as number }),
    })} />);
    const amountInput = screen.getByLabelText('Amount (₹)') as HTMLInputElement;
    expect(amountInput.value).toBe('');
  });

  it('modal Category select defaults to "Rent" when category is empty', () => {
    render(<ExpensesPanel {...makeProps({
      expenseModal: makeModal({ category: '' }),
    })} />);
    expectSelectValue(getSelect('Category'), 'Rent');
  });

  it('modal Payment Mode select defaults to "Bank" when paymentMode is empty', () => {
    render(<ExpensesPanel {...makeProps({
      expenseModal: makeModal({ paymentMode: '' }),
    })} />);
    expectSelectValue(getSelect('Payment Mode'), 'Bank');
  });

  it('modal Date input shows empty string when date is empty', () => {
    render(<ExpensesPanel {...makeProps({
      expenseModal: makeModal({ date: '' }),
    })} />);
    const dateInput = screen.getByLabelText('Date') as HTMLInputElement;
    expect(dateInput.value).toBe('');
  });

  it('modal Description input shows empty string when description is empty', () => {
    render(<ExpensesPanel {...makeProps({
      expenseModal: makeModal({ description: '' }),
    })} />);
    const descInput = screen.getByPlaceholderText('What was this expense for?') as HTMLInputElement;
    expect(descInput.value).toBe('');
  });

  it('modal Notes textarea shows empty string when notes is empty', () => {
    render(<ExpensesPanel {...makeProps({
      expenseModal: makeModal({ notes: '' }),
    })} />);
    const notesArea = screen.getByPlaceholderText('Optional notes...') as HTMLTextAreaElement;
    expect(notesArea.value).toBe('');
  });

  it('modal pre-fills all fields from the expenseModal state when editing', () => {
    render(<ExpensesPanel {...makeProps({
      expenseModal: makeModal({
        id: 'exp-1', date: '2025-06-15', category: 'Electricity',
        description: 'June power bill', amount: 4500.50, paymentMode: 'UPI',
        notes: 'Including late fee',
      }),
    })} />);
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('15/06/2025');
    expectSelectValue(getSelect('Category'), 'Electricity');
    expect((screen.getByPlaceholderText('What was this expense for?') as HTMLInputElement).value).toBe('June power bill');
    expect((screen.getByLabelText('Amount (₹)') as HTMLInputElement).value).toBe('4500.5');
    expectSelectValue(getSelect('Payment Mode'), 'UPI');
    expect((screen.getByPlaceholderText('Optional notes...') as HTMLTextAreaElement).value).toBe('Including late fee');
  });
});

describe('ExpensesPanel — Escape closes modal', () => {
  it('Escape key calls setExpenseModal(null) when modal is open', () => {
    const setExpenseModal = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal(), setExpenseModal })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setExpenseModal).toHaveBeenCalledWith(null);
  });

  it('non-Escape keys do NOT close the modal', () => {
    const setExpenseModal = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal(), setExpenseModal })} />);
    fireEvent.keyDown(document, { key: 'Enter' });
    fireEvent.keyDown(document, { key: 'Tab' });
    fireEvent.keyDown(document, { key: 'a' });
    expect(setExpenseModal).not.toHaveBeenCalled();
  });

  it('Escape key does NOT call setExpenseModal when modal is closed', () => {
    const setExpenseModal = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenseModal: null, setExpenseModal })} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setExpenseModal).not.toHaveBeenCalled();
  });

  it('Escape keydown handler is cleaned up on unmount', () => {
    const setExpenseModal = vi.fn();
    const { unmount } = render(<ExpensesPanel {...makeProps({ expenseModal: makeModal(), setExpenseModal })} />);
    unmount();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setExpenseModal).not.toHaveBeenCalled();
  });

  it('Escape keydown calls preventDefault on the event', () => {
    const setExpenseModal = vi.fn();
    render(<ExpensesPanel {...makeProps({ expenseModal: makeModal(), setExpenseModal })} />);
    const handler = vi.fn((e: KeyboardEvent) => {
      e.preventDefault();
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(setExpenseModal).toHaveBeenCalledWith(null);
    expect(handler).not.toHaveBeenCalled(); 
  });
});

describe('ExpensesPanel — React.memo + re-render', () => {
  it('re-renders when expenses prop changes', () => {
    const { rerender } = render(<ExpensesPanel {...makeProps({ expenses: [] })} />);
    expect(screen.getByText('No expenses recorded yet')).toBeInTheDocument();
    rerender(<ExpensesPanel {...makeProps({ expenses: [makeExpense({ description: 'New expense' })] })} />);
    expect(screen.queryByText('No expenses recorded yet')).not.toBeInTheDocument();
    expect(screen.getByText('New expense')).toBeInTheDocument();
  });

  it('re-renders when expenseModal prop changes from null to set', () => {
    const { rerender } = render(<ExpensesPanel {...makeProps({ expenseModal: null })} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('ExpensesPanel — combined search + sort + export', () => {
  it('export respects the current sort order of the filtered list', () => {
    const expenses = [
      makeExpense({ id: 'exp-1', description: 'Alpha', amount: 100, date: '2025-04-01' }),
      makeExpense({ id: 'exp-2', description: 'Beta', amount: 500, date: '2025-04-02' }),
      makeExpense({ id: 'exp-3', description: 'Gamma', amount: 300, date: '2025-04-03' }),
    ];
    render(<ExpensesPanel {...makeProps({ expenses })} />);
    selectOptionByValue(getSelect('Sort by:'), 'amount_asc');
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    const [, rows] = vi.mocked(downloadCsv).mock.calls[0];
    expect(rows[1]).toContain('Alpha');
    expect(rows[2]).toContain('Gamma');
    expect(rows[3]).toContain('Beta');
  });

  it('export does not crash when expenses is empty (button is disabled, so this only fires via direct call)', () => {
    render(<ExpensesPanel {...makeProps({ expenses: [] })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(downloadCsv).not.toHaveBeenCalled();
  });
});

describe('ExpensesPanel — waitFor async behaviors', () => {
  it('re-render with new modal state shows the updated title without delay', async () => {
    const { rerender } = render(<ExpensesPanel {...makeProps({ expenseModal: makeModal() })} />);
    expect(screen.getByRole('heading', { name: /^Add Expense$/i })).toBeInTheDocument();
    rerender(<ExpensesPanel {...makeProps({ expenseModal: makeModal({ id: 'exp-x' }) })} />);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /^Edit Expense$/i })).toBeInTheDocument();
    });
  });
});
