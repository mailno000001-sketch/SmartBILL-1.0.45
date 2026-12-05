import { describe, it, expect, beforeEach } from 'vitest';
import {
  verifyInvoiceShape,
  verifyInvoiceReferences,
  verifyFyArchives,
  verifyAuditLog,
} from '@/engines/diagnostics';
import { __resetStoreForTests } from '@/engines/diagnostics';
import { makeInvoice, makeCompany } from './fixtures';
import type { Invoice } from '@/types';

beforeEach(() => {
  __resetStoreForTests();
});

describe('verifyInvoiceShape', () => {
  it('returns no issues for a well-formed invoice', () => {
    expect(verifyInvoiceShape(makeInvoice(), 'comp-1')).toEqual([]);
  });

  it('flags a non-array items field as critical + repairable', () => {
    const inv = makeInvoice({ items: 'oops' as unknown as Invoice['items'] });
    const issues = verifyInvoiceShape(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('SHAPE_INVALID_ITEMS');
    expect(issues[0].severity).toBe('critical');
    expect(issues[0].repairable).toBe(true);
  });

  it('flags a missing record id as critical + non-repairable', () => {
    const inv = makeInvoice({ id: '' });
    const issues = verifyInvoiceShape(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('SHAPE_MISSING_ID');
    expect(issues[0].repairable).toBe(false);
  });

  it('flags an unknown transaction type', () => {
    const inv = makeInvoice({ transactionType: 'proforma' as unknown as Invoice['transactionType'] });
    const issues = verifyInvoiceShape(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('SHAPE_INVALID_TX_TYPE');
  });

  it('flags an invalid date', () => {
    const inv = makeInvoice({ date: '2025-13-45' });
    const issues = verifyInvoiceShape(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('DATE_INVALID');
  });

  it('flags a due date before the invoice date', () => {
    const inv = makeInvoice({ dueDate: '2024-12-01' });
    const issues = verifyInvoiceShape(inv, 'comp-1');
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('DUE_BEFORE_DATE');
  });
});

describe('verifyInvoiceReferences', () => {
  it('returns no issues when numbers are unique and party refs resolve', () => {
    const company = makeCompany({ parties: [{ id: 'party-1', name: 'Buyer' } as never] });
    const invoices = [makeInvoice({ partyId: 'party-1' }), makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-002' })];
    expect(verifyInvoiceReferences(invoices, 'comp-1', company)).toEqual([]);
  });

  it('flags BOTH records sharing a duplicate invoice number', () => {
    const invoices = [
      makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' }),
      makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-001' }),
    ];
    const issues = verifyInvoiceReferences(invoices, 'comp-1', makeCompany());
    expect(issues).toHaveLength(2);
    expect(issues.every((i) => i.code === 'DUP_INVOICE_NUMBER')).toBe(true);
    expect(new Set(issues.map((i) => i.id)).size).toBe(2); 
  });

  it('treats the same number under different transaction types as unique', () => {
    const invoices = [
      makeInvoice({ id: 'inv-1', invoiceNumber: 'DOC-1' }),
      makeInvoice({ id: 'inv-2', invoiceNumber: 'DOC-1', transactionType: 'quotation' }),
    ];
    expect(verifyInvoiceReferences(invoices, 'comp-1', makeCompany())).toEqual([]);
  });

  it('flags an invoice whose partyId is not in the company parties', () => {
    const company = makeCompany({ parties: [{ id: 'party-1', name: 'Buyer' } as never] });
    const invoices = [makeInvoice({ partyId: 'party-gone' })];
    const issues = verifyInvoiceReferences(invoices, 'comp-1', company);
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('ORPHAN_PARTY_REF');
    expect(issues[0].repairable).toBe(true);
  });

  it('skips the orphan check when the company has no parties at all', () => {
    const invoices = [makeInvoice({ partyId: 'party-gone' })];
    expect(verifyInvoiceReferences(invoices, 'comp-1', makeCompany({ parties: [] }))).toEqual([]);
  });
});

describe('verifyFyArchives', () => {
  it('returns no issues when counts match the ledger length', () => {
    const archives = [{ year: '2023-24', ledger: makeInvoice() ? [makeInvoice()] : [], counts: { invoices: 1, expenses: 0 } }];
    expect(verifyFyArchives(archives)).toEqual([]);
  });

  it('flags a count mismatch', () => {
    const archives = [{ year: '2023-24', ledger: [], counts: { invoices: 5, expenses: 0 } }];
    const issues = verifyFyArchives(archives);
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('FY_COUNT_MISMATCH');
    expect(issues[0].entityRef?.kind).toBe('fy-archive');
    expect(issues[0].entityRef?.id).toBe('2023-24');
  });

  it('skips archives without recorded counts', () => {
    expect(verifyFyArchives([{ year: '2023-24', ledger: [] }])).toEqual([]);
  });
});

describe('verifyAuditLog', () => {
  it('counts pre-chain (legacy) entries as a single info issue', () => {
    const auditLog = [
      { id: 'a1', timestamp: 1, hash: 'x', prevHash: 'y' },
      { id: 'a2', timestamp: 2 }, 
    ];
    const issues = verifyAuditLog(auditLog);
    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('AUDIT_LEGACY_ENTRIES');
    expect(issues[0].severity).toBe('info');
    expect(issues[0].repairable).toBe(false);
    expect(issues[0].detail).toContain('1 audit-log entry');
  });

  it('returns nothing when every entry is chained', () => {
    const auditLog = [{ id: 'a1', timestamp: 1, hash: 'x', prevHash: 'y' }];
    expect(verifyAuditLog(auditLog)).toEqual([]);
  });
});
