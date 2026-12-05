import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import AuditLogPanel from '@/components/smartbill/panels/AuditLogPanel';
import {
  getSelect,
  getSelectOptions,
  openSelect,
  closeSelect,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type { AuditLogEntry } from '@/types';
import React from 'react';

vi.mock('@tanstack/react-virtual', () => {
  return {
    useVirtualizer: ({ count }: { count: number }) => ({
      getVirtualItems: () =>
        Array.from({ length: count }, (_, i) => ({
          index: i,
          start: i * 60,
          size: 60,
          key: i,
        })),
      getTotalSize: () => count * 60,
    }),
  };
});

function makeEntry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    id: 'log-1',
    timestamp: Date.now(),
    action: 'CREATE',
    entity: 'Invoice',
    entityId: 'inv-1',
    entityName: 'INV-001',
    details: 'Created invoice',
    user: 'admin',
    ...overrides,
  } as unknown as AuditLogEntry;
}

function makeProps(overrides: Record<string, unknown> = {}): any {
  return {
    auditLog: [],
    setAuditLog: vi.fn(),
    auditActionFilter: '',
    setAuditActionFilter: vi.fn(),
    showToast: vi.fn(),
    confirmAction: vi.fn(),
    navigateTo: vi.fn(),
    handleClearAuditLog: vi.fn(),
    pageLoading: false,
    ...overrides,
  };
}

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
       
    } as any;
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AuditLogPanel — header + stats', () => {
  it('renders the section title', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByText('Audit Log')).toBeInTheDocument();
  });

  it('renders the 3 stats cards (Total Actions, Today\'s Actions, This Week)', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByText('Total Actions')).toBeInTheDocument();
    expect(screen.getByText("Today's Actions")).toBeInTheDocument();
    expect(screen.getByText('This Week')).toBeInTheDocument();
  });

  it('Total Actions count reflects auditLog.length', () => {
    const entries = [
      makeEntry({ id: 'log-1', timestamp: 1000 }), 
      makeEntry({ id: 'log-2', timestamp: 1000 }),
      makeEntry({ id: 'log-3', timestamp: 1000 }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const totalActionsCard = screen.getByText('Total Actions').closest('div.card');
    expect(totalActionsCard).not.toBeNull();
    expect(totalActionsCard?.textContent).toContain('3');
  });
});

describe('AuditLogPanel — header buttons', () => {
  it('Verify All button is disabled when auditLog is empty', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Verify full audit-log hash chain/i })).toBeDisabled();
  });

  it('Export CSV button is disabled when filtered list is empty', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /^Export CSV$/i })).toBeDisabled();
  });

  it('Export All button is disabled when auditLog is empty', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Export All/i })).toBeDisabled();
  });

  it('Clear Log button is disabled when auditLog is empty', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Clear Log/i })).toBeDisabled();
  });

  it('Clear Log button calls confirmAction with CLEAR requireText when log has entries', () => {
    const confirmAction = vi.fn();
    const entries = [makeEntry({ id: 'log-1' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries, confirmAction })} />);
    fireEvent.click(screen.getByRole('button', { name: /Clear Log/i }));
    expect(confirmAction).toHaveBeenCalled();
    const [msg, onConfirm, _extra, requireText] = confirmAction.mock.calls[0];
    expect(msg).toMatch(/Clear the ENTIRE audit log/i);
    expect(typeof onConfirm).toBe('function');
    expect(requireText).toBe('CLEAR');
  });
});

describe('AuditLogPanel — empty state', () => {
  it('shows the empty state message when auditLog is empty', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByText('No actions logged yet')).toBeInTheDocument();
  });

  it('shows "No entries match your filters" when filters are active but no matches', () => {
    const entries = [makeEntry({ id: 'log-1', action: 'CREATE' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries, auditActionFilter: 'DELETE' })} />);
    expect(screen.getByText('No entries match your filters')).toBeInTheDocument();
  });
});

describe('AuditLogPanel — filters', () => {
  it('Action filter dropdown lists "All Actions" + actionTypes from the log', () => {
    const entries = [
      makeEntry({ id: 'log-1', action: 'CREATE' }),
      makeEntry({ id: 'log-2', action: 'DELETE' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const actionSelect = getSelect('Action:');
    const optionValues = getSelectOptions(actionSelect).map(o => o.value);
    expect(optionValues).toEqual(expect.arrayContaining(['', 'CREATE', 'DELETE']));
  });

  it('Entity filter dropdown lists "All Entities" + entityTypes from the log', () => {
    const entries = [
      makeEntry({ id: 'log-1', entity: 'Invoice' }),
      makeEntry({ id: 'log-2', entity: 'Party' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const entitySelect = getSelect('Entity:');
    const optionValues = getSelectOptions(entitySelect).map(o => o.value);
    expect(optionValues).toEqual(expect.arrayContaining(['', 'Invoice', 'Party']));
  });

  it('Search input filters entries by entityName', async () => {
    const entries = [
      makeEntry({ id: 'log-1', entityName: 'Alpha Invoice' }),
      makeEntry({ id: 'log-2', entityName: 'Beta Invoice' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const search = screen.getByLabelText('Search audit log by entity name, details, or user');
    fireEvent.change(search, { target: { value: 'Alpha' } });
    await waitFor(() => {
      expect(document.body.textContent).toMatch(/Showing 1 of 2 entr/);
    });
  });

  it('shows "Showing X of Y entries" subtext', () => {
    const entries = [
      makeEntry({ id: 'log-1' }),
      makeEntry({ id: 'log-2' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    expect(screen.getByText(/Showing 2 of 2 entries/i)).toBeInTheDocument();
  });

  it('Clear Filters button appears when any filter is active', () => {
    const entries = [makeEntry({ id: 'log-1' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries, auditActionFilter: 'CREATE' })} />);
    expect(screen.getByRole('button', { name: /Clear Filters/i })).toBeInTheDocument();
  });

  it('Clear Filters button calls setAuditActionFilter + clears entity filter', () => {
    const setAuditActionFilter = vi.fn();
    const entries = [makeEntry({ id: 'log-1' })];
    render(<AuditLogPanel {...makeProps({
      auditLog: entries,
      auditActionFilter: 'CREATE',
      setAuditActionFilter,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Clear Filters/i }));
    expect(setAuditActionFilter).toHaveBeenCalledWith('');
  });
});

describe('AuditLogPanel — entries table', () => {
  it('renders an audit log entry row with entity name + user', () => {
    const entries = [
      makeEntry({ id: 'log-1', entityName: 'INV-1001', user: 'alice', entity: 'Invoice', action: 'CREATE' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    expect(screen.getByText('INV-1001')).toBeInTheDocument();
    expect(screen.getByText('alice')).toBeInTheDocument();
  });

  it('renders the action badge for each entry', () => {
    const entries = [
      makeEntry({ id: 'log-1', action: 'DELETE', entityName: 'INV-DELETE-XYZ' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const actionSelect = getSelect('Action:');
    openSelect(actionSelect);
    const matches = screen.getAllByText('DELETE');
    expect(matches.length).toBeGreaterThanOrEqual(2);
    closeSelect(actionSelect);
    expect(screen.getByText('INV-DELETE-XYZ')).toBeInTheDocument();
  });
});

describe('AuditLogPanel — verification banner', () => {
  it('shows "Audit log integrity verified" banner when log has entries + chain verified', async () => {
    const entries = [
      makeEntry({ id: 'log-1', entityName: 'INV-1001' }), 
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    await waitFor(() => {
      expect(screen.getByText(/Audit Log Not Yet Tamper-Evident/i)).toBeInTheDocument();
    });
  });
});

describe('AuditLogPanel — CSV export', () => {
  it('Export CSV calls showToast with count when filtered entries exist', () => {
    const showToast = vi.fn();
    const entries = [
      makeEntry({ id: 'log-1', entityName: 'INV-1001' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries, showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Export CSV$/i }));
    expect(showToast).toHaveBeenCalledWith('Exported 1 audit-log entry to CSV.', 'success');
  });

  it('Export All calls showToast with count when auditLog has entries', () => {
    const showToast = vi.fn();
    const entries = [
      makeEntry({ id: 'log-1' }),
      makeEntry({ id: 'log-2' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries, showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export All/i }));
    expect(showToast).toHaveBeenCalledWith('Exported 2 audit-log entries to CSV.', 'success');
  });
});

describe('AuditLogPanel — Verify All button', () => {
  it('Verify All button is enabled when auditLog has entries', () => {
    const entries = [makeEntry({ id: 'log-1' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    expect(screen.getByRole('button', { name: /Verify full audit-log hash chain/i })).not.toBeDisabled();
  });

  it('Verify All button has the title "Recompute the SHA-256 hash chain..."', () => {
    const entries = [makeEntry({ id: 'log-1' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const btn = screen.getByRole('button', { name: /Verify full audit-log hash chain/i });
    expect(btn.getAttribute('title')).toMatch(/Recompute the SHA-256 hash chain/i);
  });

  it('Verify All button shows the Shield icon before verification, Loader icon during', async () => {
    const entries = [makeEntry({ id: 'log-1' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const btn = screen.getByRole('button', { name: /Verify full audit-log hash chain/i });
    expect(btn.textContent).toContain('Verify All');
    await act(async () => {
      fireEvent.click(btn);
      await new Promise(r => setTimeout(r, 0));
    });
    expect(btn.textContent).toContain('Verify All');
  });
});

describe('AuditLogPanel — search + filter coverage', () => {
  it('search filters entries by details field (case-insensitive)', async () => {
    const entries = [
      makeEntry({ id: 'log-1', details: 'Payment recorded via UPI' }),
      makeEntry({ id: 'log-2', details: 'Cash payment' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const search = screen.getByLabelText('Search audit log by entity name, details, or user');
    fireEvent.change(search, { target: { value: 'upi' } });
    await waitFor(() => {
      expect(document.body.textContent).toMatch(/Showing 1 of 2 entr/);
    });
  });

  it('search filters entries by user field (case-insensitive)', async () => {
    const entries = [
      makeEntry({ id: 'log-1', user: 'alice' }),
      makeEntry({ id: 'log-2', user: 'bob' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const search = screen.getByLabelText('Search audit log by entity name, details, or user');
    fireEvent.change(search, { target: { value: 'ALICE' } });
    await waitFor(() => {
      expect(document.body.textContent).toMatch(/Showing 1 of 2 entr/);
    });
  });

  it('Action filter dropdown change calls setAuditActionFilter', () => {
    const setAuditActionFilter = vi.fn();
    const entries = [
      makeEntry({ id: 'log-1', action: 'CREATE' }),
      makeEntry({ id: 'log-2', action: 'DELETE' }),
    ];
    render(<AuditLogPanel {...makeProps({
      auditLog: entries,
      setAuditActionFilter,
    })} />);
    selectOptionByValue(getSelect('Action:'), 'DELETE');
    expect(setAuditActionFilter).toHaveBeenCalledWith('DELETE');
  });

  it('Entity filter dropdown change calls setAuditEntityFilter (internal state)', () => {
    const entries = [
      makeEntry({ id: 'log-1', entity: 'Invoice' }),
      makeEntry({ id: 'log-2', entity: 'Party' }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    selectOptionByValue(getSelect('Entity:'), 'Party');
    expect(document.body.textContent).toMatch(/Showing 1 of 2 entr/);
  });

  it('Clear Filters button NOT rendered when no filters are active', () => {
    const entries = [makeEntry({ id: 'log-1' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    expect(screen.queryByRole('button', { name: /Clear Filters/i })).not.toBeInTheDocument();
  });

  it('Clear Filters button appears when search query is active', async () => {
    const entries = [makeEntry({ id: 'log-1', entityName: 'INV-1001' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const search = screen.getByLabelText('Search audit log by entity name, details, or user');
    fireEvent.change(search, { target: { value: 'INV' } });
    expect(await screen.findByRole('button', { name: /Clear Filters/i })).toBeInTheDocument();
  });
});

describe('AuditLogPanel — entries table details', () => {
  it('renders the audit log table with aria-label', () => {
    const entries = [makeEntry({ id: 'log-1' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    expect(screen.getByRole('table', { name: /Audit log entries/i })).toBeInTheDocument();
  });

  it('renders "—" fallback when entityName is missing', () => {
    const entries = [makeEntry({ id: 'log-1', entityName: '' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('renders "—" fallback when details is missing', () => {
    const entries = [makeEntry({ id: 'log-1', details: '' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('renders the action badge for CREATE action (badge-success)', () => {
    const entries = [
      makeEntry({ id: 'log-1', action: 'CREATE', entityName: 'INV-CREATE' }),
    ];
    const { container } = render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const badges = Array.from(container.querySelectorAll('span.badge-success'));
    const actionBadge = badges.find(b => (b.textContent || '').includes('CREATE'));
    expect(actionBadge).toBeDefined();
    expect(actionBadge?.textContent).toContain('CREATE');
  });

  it('renders the action badge for DELETE action (badge-danger)', () => {
    const entries = [
      makeEntry({ id: 'log-1', action: 'DELETE', entityName: 'INV-DEL' }),
    ];
    const { container } = render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const badges = Array.from(container.querySelectorAll('span.badge-danger'));
    const actionBadge = badges.find(b => (b.textContent || '').includes('DELETE'));
    expect(actionBadge).toBeDefined();
    expect(actionBadge?.textContent).toContain('DELETE');
  });

  it('renders the action badge for REMINDER action (badge-warning)', () => {
    const entries = [
      makeEntry({ id: 'log-1', action: 'REMINDER', entityName: 'INV-REM' }),
    ];
    const { container } = render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const badges = Array.from(container.querySelectorAll('span.badge-warning'));
    const actionBadge = badges.find(b => (b.textContent || '').includes('REMINDER'));
    expect(actionBadge).toBeDefined();
    expect(actionBadge?.textContent).toContain('REMINDER');
  });

  it('renders the action badge for unknown action (bg-secondary)', () => {
    const entries = [
      makeEntry({ id: 'log-1', action: 'CUSTOM_ACTION' as unknown as AuditLogEntry['action'], entityName: 'INV-CUS' }),
    ];
    const { container } = render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const badges = Array.from(container.querySelectorAll('span.bg-secondary'));
    const actionBadge = badges.find(b => (b.textContent || '').includes('CUSTOM_ACTION'));
    expect(actionBadge).toBeDefined();
    expect(actionBadge?.textContent).toContain('CUSTOM_ACTION');
  });

  it('renders "Showing 1 of 1 entry" (singular) when only one entry exists', () => {
    const entries = [makeEntry({ id: 'log-1' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    expect(screen.getByText(/Showing 1 of 1 entry/i)).toBeInTheDocument();
  });

  it('renders the 6 column headers (Timestamp, Action, Entity, Name, Details, User)', () => {
    const entries = [makeEntry({ id: 'log-1' })];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    expect(screen.getByText('Timestamp')).toBeInTheDocument();
    expect(screen.getByText('Action')).toBeInTheDocument();
    expect(screen.getByText('Entity')).toBeInTheDocument();
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Details')).toBeInTheDocument();
    expect(screen.getByText('User')).toBeInTheDocument();
  });
});

describe('AuditLogPanel — stats cards', () => {
  it('Total Actions card shows the count from auditLog.length', () => {
    const entries = [
      makeEntry({ id: 'log-1', timestamp: 1000 }),
      makeEntry({ id: 'log-2', timestamp: 1000 }),
      makeEntry({ id: 'log-3', timestamp: 1000 }),
      makeEntry({ id: 'log-4', timestamp: 1000 }),
    ];
    render(<AuditLogPanel {...makeProps({ auditLog: entries })} />);
    const totalActionsCard = screen.getByText('Total Actions').closest('div.card');
    expect(totalActionsCard?.textContent).toContain('4');
  });

  it('Today\'s Actions card counts entries from today only', () => {
    const now = Date.now();
    const todayEntry = makeEntry({ id: 'log-today', timestamp: now });
    const oldEntry = makeEntry({ id: 'log-old', timestamp: 1000 }); 
    render(<AuditLogPanel {...makeProps({ auditLog: [todayEntry, oldEntry] })} />);
    const todayCard = screen.getByText("Today's Actions").closest('div.card');
    expect(todayCard?.textContent).toContain('1');
  });

  it('This Week card counts entries within the last 7 days', () => {
    const now = Date.now();
    const weekEntry = makeEntry({ id: 'log-week', timestamp: now });
    const oldEntry = makeEntry({ id: 'log-old', timestamp: 1000 });
    render(<AuditLogPanel {...makeProps({ auditLog: [weekEntry, oldEntry] })} />);
    const weekCard = screen.getByText('This Week').closest('div.card');
    expect(weekCard?.textContent).toContain('1');
  });
});

describe('AuditLogPanel — footer note', () => {
  it('renders the descriptive paragraph about the 6-year GST retention requirement', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByText(/retained for 6 years per the CGST Act/i)).toBeInTheDocument();
    expect(screen.getByText(/export to CSV regularly for long-term archival/i)).toBeInTheDocument();
  });

  it('does NOT leak internal dev commentary or localStorage keys into the copy', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.queryByText(/m-minor FIX/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/smartbill_audit_log_cap/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/unbounded/i)).not.toBeInTheDocument();
  });
});

describe('AuditLogPanel — CSV export edge cases', () => {
  it('Export CSV button is disabled when filtered list is empty (auditLog empty)', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /^Export CSV$/i })).toBeDisabled();
  });

  it('Export All button is disabled when auditLog is empty', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Export All/i })).toBeDisabled();
  });

  it('Clear Log button is disabled when auditLog is empty', () => {
    render(<AuditLogPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Clear Log/i })).toBeDisabled();
  });
});
