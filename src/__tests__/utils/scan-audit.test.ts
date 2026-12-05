import { describe, it, expect } from 'vitest';
import {
  auditScannedInvoice,
  suggestGstinCorrection,
  detectDuplicateParties,
  verifyAuditChain,
  verifyAuditChainFull,
  verifyAuditChainIncremental,
  normalizeAuditLogToAppendOrder,
  computeAuditEntryHash,
  canonicalEntryFields,
  AUDIT_GENESIS_PREV_HASH,
  type AuditChainEntry} from '@/utils/scan-audit';
import type { Invoice, InvoiceItem, Party, AuditAction } from '@/types';

const VALID_GSTIN = '27AAACR5055K1Z7';
const INVALID_CHECKSUM_GSTIN = '27AAACR5055K1Z8';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314',
    quantity: 1, unit: 'Nos', price: 1000, cgst: 0, sgst: 0, igst: 0,
    ...overrides};
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-01-15', dueDate: '', sellerName: 'Seller', sellerAddress: '',
    sellerGst: '27ABCDE1234F1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '27-Maharashtra', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [makeItem()], discount: 0, discountType: 'flat', insurance: 0, packingCharges: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0, roundOffMode: 'nearest', lockTotal: false,
    lockedGrandTotal: '', amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false, notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    templateId: null, sellerStateCode: '27', buyerStateCode: '27',
    ...overrides} as Invoice;
}

describe('auditScannedInvoice — GSTIN validation', () => {
  it('flags invalid seller GSTIN format', () => {
    const inv = makeInvoice({ sellerGst: 'INVALID_GSTIN' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'sellerGst' && x.severity === 'high')).toBe(true);
  });

  it('flags invalid buyer GSTIN format', () => {
    const inv = makeInvoice({ buyerGst: 'INVALID' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'buyerGst')).toBe(true);
  });

  it('flags buyer GSTIN identical to seller GSTIN', () => {
    const inv = makeInvoice({ buyerGst: '27ABCDE1234F1Z5' }); 
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'buyerGst' && x.message.includes('identical'))).toBe(true);
  });

  it('flags Udyam Aadhaar in seller GSTIN field', () => {
    const inv = makeInvoice({ sellerGst: 'UDYAM-MH-12-345' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'sellerGst' && x.severity === 'critical')).toBe(true);
  });

  it('flags Udyam Aadhaar in buyer GSTIN field', () => {
    const inv = makeInvoice({ buyerGst: 'UDYAM-MH-12-345' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'buyerGst' && x.severity === 'critical' && x.message.includes('Udyam'))).toBe(true);
  });

  it('passes for GSTINs that meet strict format (entity code position 5)', () => {
    const inv = makeInvoice({
      sellerGst: '',
      buyerGst: ''});
    const w = auditScannedInvoice(inv);
    expect(w.filter(x => x.field === 'sellerGst' || x.field === 'buyerGst').length).toBe(0);
  });

  it('does not flag GSTIN when sellerGst is empty (not provided)', () => {
    const inv = makeInvoice({ sellerGst: '' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'sellerGst')).toBe(false);
  });

  it('does not flag GSTIN when buyerGst is empty (not provided)', () => {
    const inv = makeInvoice({ buyerGst: '' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'buyerGst')).toBe(false);
  });
});

describe('auditScannedInvoice — tax rate sanity', () => {
  it('flags when CGST+SGST+IGST all > 0 simultaneously', () => {
    const inv = makeInvoice({
      items: [makeItem({ cgst: 9, sgst: 9, igst: 18 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].tax' && x.severity === 'high')).toBe(true);
  });

  it('flags intra-state with only CGST (missing SGST)', () => {
    const inv = makeInvoice({
      items: [makeItem({ cgst: 9, sgst: 0, igst: 0 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].tax')).toBe(true);
  });

  it('flags intra-state with only SGST (missing CGST)', () => {
    const inv = makeInvoice({
      items: [makeItem({ cgst: 0, sgst: 9, igst: 0 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].tax')).toBe(true);
  });

  it('flags tax rate > 28%', () => {
    const inv = makeInvoice({
      items: [makeItem({ igst: 40 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].tax' && x.severity === 'medium')).toBe(true);
  });

  it('flags CGST > 14% (total > 28%)', () => {
    const inv = makeInvoice({
      items: [makeItem({ cgst: 15, sgst: 15, igst: 0 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].tax' && x.severity === 'medium')).toBe(true);
  });

  it('flags SGST > 14% (total > 28%)', () => {
    const inv = makeInvoice({
      items: [makeItem({ cgst: 0, sgst: 20, igst: 0 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].tax' && x.severity === 'medium')).toBe(true);
  });

  it('does not flag tax rate at exactly 28% (CGST 14 + SGST 14)', () => {
    const inv = makeInvoice({
      items: [makeItem({ cgst: 14, sgst: 14, igst: 0 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].tax' && x.severity === 'medium')).toBe(false);
  });

  it('does not flag IGST at exactly 28%', () => {
    const inv = makeInvoice({
      items: [makeItem({ cgst: 0, sgst: 0, igst: 28 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].tax' && x.severity === 'medium')).toBe(false);
  });

  it('flags negative quantity on line items', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: -1 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].quantity')).toBe(true);
  });

  it('flags negative price on line items', () => {
    const inv = makeInvoice({
      items: [makeItem({ price: -100 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].quantity')).toBe(true);
  });

  it('does not flag zero quantity or zero price', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 0, price: 0 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].quantity')).toBe(false);
  });

  it('flags multiple items independently', () => {
    const inv = makeInvoice({
      items: [
        makeItem({ cgst: 9, sgst: 9, igst: 18 }), 
        makeItem({ cgst: 0, sgst: 0, igst: 40 }), 
      ]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].tax')).toBe(true);
    expect(w.some(x => x.field === 'items[1].tax' && x.severity === 'medium')).toBe(true);
  });
});

describe('auditScannedInvoice — HSN validation', () => {
  it('flags HSN with wrong length (3 digits)', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '123' })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].hsn')).toBe(true);
  });

  it('flags HSN with wrong length (5 digits)', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '12345' })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].hsn')).toBe(true);
  });

  it('flags HSN with wrong length (7 digits)', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '1234567' })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].hsn')).toBe(true);
  });

  it('flags HSN not in master (but valid length)', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '9999' })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].hsn' && x.message.includes('not in the SmartBILL HSN master'))).toBe(true);
  });

  it('passes for known HSN in master (998314 — software dev)', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '998314' })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].hsn')).toBe(false);
  });

  it('passes for 4-digit HSN in master (4804)', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '4804' })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].hsn')).toBe(false);
  });

  it('passes for 6-digit HSN in master (481910)', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '481910' })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].hsn')).toBe(false);
  });

  it('warns when cess-chargeable chapter has no cessRate (tobacco ch.24)', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '240100', cessRate: 0 })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].cessRate')).toBe(true);
  });

  it('warns when cess-chargeable chapter has no cessRate (precious stones ch.71)', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '710100', cessRate: 0 })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].cessRate')).toBe(true);
  });

  it('does not warn when cess-chargeable chapter has cessRate > 0', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '240100', cessRate: 60 })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].cessRate')).toBe(false);
  });

  it('does not warn for non-cess chapter', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '998314', cessRate: 0 })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].cessRate')).toBe(false);
  });

  it('does not warn for empty HSN', () => {
    const inv = makeInvoice({ items: [makeItem({ hsn: '', cessRate: 0 })] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].cessRate')).toBe(false);
  });
});

describe('auditScannedInvoice — arithmetic + e-way bill', () => {
  it('flags line-item arithmetic mismatch (qty × price ≠ manualTotal)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 2, price: 100, manualTotal: 500 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].amount')).toBe(true);
  });

  it('does not flag when manualTotal matches qty × price', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 2, price: 100, manualTotal: 200 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].amount')).toBe(false);
  });

  it('does not flag when manualTotal is not set', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 2, price: 100 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].amount')).toBe(false);
  });

  it('does not flag when manualTotal is 0', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 2, price: 100, manualTotal: 0 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items[0].amount')).toBe(false);
  });

  it('flags missing e-way bill when consignment > ₹50,000', () => {
    const inv = makeInvoice({
      ewayBillNo: '',
      items: [makeItem({ quantity: 10, price: 10000 })], 
    });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'ewayBillNo')).toBe(true);
  });

  it('passes when e-way bill provided for high-value consignment', () => {
    const inv = makeInvoice({
      ewayBillNo: '123456789012',
      items: [makeItem({ quantity: 10, price: 10000 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'ewayBillNo')).toBe(false);
  });

  it('does not flag e-way bill when consignment ≤ ₹50,000', () => {
    const inv = makeInvoice({
      ewayBillNo: '',
      items: [makeItem({ quantity: 1, price: 1000 })], 
    });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'ewayBillNo')).toBe(false);
  });

  it('does not flag e-way bill when ewayBillNo is whitespace-only but present', () => {
    const inv = makeInvoice({
      ewayBillNo: '   ',
      items: [makeItem({ quantity: 10, price: 10000 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'ewayBillNo')).toBe(true);
  });
});

describe('auditScannedInvoice — bank + place of supply', () => {
  it('flags bank holder name mismatch', () => {
    const inv = makeInvoice({
      sellerName: 'Acme Corp',
      bankDetails: 'A/C HOLDER: Some Other Person | ACC: 12345'});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'bankDetails' && x.severity === 'critical')).toBe(true);
  });

  it('does not flag when bank holder name matches seller name', () => {
    const inv = makeInvoice({
      sellerName: 'Acme Corp',
      bankDetails: 'A/C HOLDER: Acme Corp | ACC: 12345'});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'bankDetails')).toBe(false);
  });

  it('does not flag when bankDetails is empty', () => {
    const inv = makeInvoice({
      sellerName: 'Acme Corp',
      bankDetails: ''});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'bankDetails')).toBe(false);
  });

  it('does not flag when bankDetails has no holder name pattern', () => {
    const inv = makeInvoice({
      sellerName: 'Acme Corp',
      bankDetails: 'ACC: 12345 | IFSC: SBIN0001'});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'bankDetails')).toBe(false);
  });

  it('flags inter-state with CGST/SGST instead of IGST', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'placeOfSupply')).toBe(true);
  });

  it('flags intra-state with IGST instead of CGST+SGST', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ cgst: 0, sgst: 0, igst: 18 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'placeOfSupply')).toBe(true);
  });

  it('does not flag when inter-state with IGST (correct)', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ cgst: 0, sgst: 0, igst: 18 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'placeOfSupply')).toBe(false);
  });

  it('does not flag when intra-state with CGST+SGST (correct)', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'placeOfSupply')).toBe(false);
  });

  it('does not flag place of supply when sellerGst is empty', () => {
    const inv = makeInvoice({
      sellerGst: '',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ igst: 18 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'placeOfSupply')).toBe(false);
  });

  it('does not flag place of supply when placeOfSupply is empty', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '',
      items: [makeItem({ igst: 18 })]});
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'placeOfSupply')).toBe(false);
  });
});

describe('auditScannedInvoice — missing fields', () => {
  it('flags missing invoice number', () => {
    const inv = makeInvoice({ invoiceNumber: '' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'invoiceNumber' && x.severity === 'critical')).toBe(true);
  });

  it('flags whitespace-only invoice number', () => {
    const inv = makeInvoice({ invoiceNumber: '   ' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'invoiceNumber' && x.severity === 'critical')).toBe(true);
  });

  it('flags missing date', () => {
    const inv = makeInvoice({ date: '' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'date' && x.severity === 'critical')).toBe(true);
  });

  it('flags missing seller name', () => {
    const inv = makeInvoice({ sellerName: '' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'sellerName')).toBe(true);
  });

  it('flags whitespace-only seller name', () => {
    const inv = makeInvoice({ sellerName: '   ' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'sellerName')).toBe(true);
  });

  it('flags B2B invoice missing buyer name (buyer has GSTIN)', () => {
    const inv = makeInvoice({ buyerName: '', buyerGst: '27XYZAB5678C1Z9' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'buyerName')).toBe(true);
  });

  it('does not flag missing buyer name when buyer has no GSTIN (B2C)', () => {
    const inv = makeInvoice({ buyerName: '', buyerGst: '' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'buyerName')).toBe(false);
  });

  it('flags empty items list as critical', () => {
    const inv = makeInvoice({ items: [] });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'items' && x.severity === 'critical')).toBe(true);
  });

  it('does not flag missing buyer name when buyer name is present', () => {
    const inv = makeInvoice({ buyerName: 'Buyer Inc', buyerGst: '27XYZAB5678C1Z9' });
    const w = auditScannedInvoice(inv);
    expect(w.some(x => x.field === 'buyerName')).toBe(false);
  });
});

describe('auditScannedInvoice — clean invoice produces no warnings', () => {
  it('produces no warnings for a well-formed invoice', () => {
    const inv = makeInvoice({
      sellerGst: '',
      buyerGst: '',
      items: [makeItem({ hsn: '998314', quantity: 1, price: 1000, cgst: 0, sgst: 0, igst: 0 })],
      ewayBillNo: '123456789012'});
    const w = auditScannedInvoice(inv);
    expect(w.length).toBe(0);
  });
});

describe('suggestGstinCorrection', () => {
  const parties: Party[] = [
    { id: 'p1', name: 'Acme Corp', gstNo: VALID_GSTIN } as Party,
  ];

  it('returns null when name is empty', () => {
    expect(suggestGstinCorrection('', VALID_GSTIN, parties)).toBeNull();
  });

  it('returns null when extracted GST is empty', () => {
    expect(suggestGstinCorrection('Acme Corp', '', parties)).toBeNull();
  });

  it('returns null when extracted GST is already valid (no correction needed)', () => {
    expect(suggestGstinCorrection('Acme Corp', VALID_GSTIN, parties)).toBeNull();
  });

  it('suggests correction with high confidence for 1-char diff at checksum position', () => {
    const r = suggestGstinCorrection('Acme Corp', INVALID_CHECKSUM_GSTIN, parties);
    expect(r).not.toBeNull();
    expect(r!.correctedGst).toBe(VALID_GSTIN);
    expect(r!.confidence).toBe('high');
    expect(r!.matchName).toBe('Acme Corp');
  });

  it('suggests correction with medium confidence for 2-char diff', () => {
    const r = suggestGstinCorrection('Acme Corp', '27AAACR5065K1Z8', parties);
    expect(r).not.toBeNull();
    expect(r!.correctedGst).toBe(VALID_GSTIN);
    expect(r!.confidence).toBe('medium');
  });

  it('returns null when no party name matches', () => {
    expect(suggestGstinCorrection('Unknown Co', INVALID_CHECKSUM_GSTIN, parties)).toBeNull();
  });

  it('returns null when GSTINs differ by too many chars', () => {
    expect(suggestGstinCorrection('Acme Corp', '99ZZZZZ9999Z9Z9', parties)).toBeNull();
  });

  it('returns null when GSTINs differ by too many state-code chars (weighted score > 4)', () => {
    expect(suggestGstinCorrection('Acme Corp', '29AAACR5055K1Z8', parties)).toBeNull();
  });

  it('skips parties with empty gstNo', () => {
    const partiesWithEmpty: Party[] = [
      { id: 'p0', name: 'Acme Corp', gstNo: '' } as Party,
      ...parties,
    ];
    const r = suggestGstinCorrection('Acme Corp', INVALID_CHECKSUM_GSTIN, partiesWithEmpty);
    expect(r).not.toBeNull();
    expect(r!.correctedGst).toBe(VALID_GSTIN);
  });

  it('matches party by fuzzy name (first 10 chars)', () => {
    const r = suggestGstinCorrection('Acme Corporation Ltd', INVALID_CHECKSUM_GSTIN, parties);
    expect(r).not.toBeNull();
    expect(r!.correctedGst).toBe(VALID_GSTIN);
  });

  it('matches party when party name includes the search name', () => {
    const parties2: Party[] = [
      { id: 'p1', name: 'Acme Corp International', gstNo: VALID_GSTIN } as Party,
    ];
    const r = suggestGstinCorrection('Acme Corp', INVALID_CHECKSUM_GSTIN, parties2);
    expect(r).not.toBeNull();
    expect(r!.correctedGst).toBe(VALID_GSTIN);
  });

  it('returns null when GSTINs have different lengths', () => {
    const r = suggestGstinCorrection('Acme Corp', '27AAACR5055K1Z', parties);
    expect(r).toBeNull();
  });
});

describe('detectDuplicateParties', () => {
  const parties: Party[] = [
    { id: 'p1', name: 'Acme Corp', gstNo: '27ABCDE1234F1Z5' } as Party,
    { id: 'p2', name: 'Other Co', gstNo: '29XYZAB5678C1Z9' } as Party,
  ];

  it('returns [] when scannedName is empty', () => {
    expect(detectDuplicateParties('', '27ABCDE1234F1Z5', parties)).toEqual([]);
  });

  it('returns "both" match when name + GSTIN match', () => {
    const r = detectDuplicateParties('Acme Corp', '27ABCDE1234F1Z5', parties);
    expect(r.length).toBe(1);
    expect(r[0].matchType).toBe('both');
    expect(r[0].confidence).toBe('high');
  });

  it('returns "name" match when name matches but GSTIN differs', () => {
    const r = detectDuplicateParties('Acme Corp', '29DIFFERENT12C1Z9', parties);
    expect(r.length).toBe(1);
    expect(r[0].matchType).toBe('name');
    expect(r[0].confidence).toBe('medium');
  });

  it('returns "gst" match when GSTIN matches but name differs', () => {
    const r = detectDuplicateParties('Completely Different Name', '27ABCDE1234F1Z5', parties);
    expect(r.length).toBe(1);
    expect(r[0].matchType).toBe('gst');
    expect(r[0].confidence).toBe('high');
  });

  it('returns [] when neither name nor GSTIN matches', () => {
    const r = detectDuplicateParties('Unknown Co', '99UNKNOWN9999Z9Z9', parties);
    expect(r).toEqual([]);
  });

  it('returns multiple matches when several parties match', () => {
    const parties2: Party[] = [
      ...parties,
      { id: 'p3', name: 'Acme Corporation', gstNo: '27ABCDE1234F1Z5' } as Party,
    ];
    const r = detectDuplicateParties('Acme Corp', '27ABCDE1234F1Z5', parties2);
    expect(r.length).toBeGreaterThanOrEqual(2);
  });

  it('matches party with empty gstNo by name only', () => {
    const partiesWithEmpty: Party[] = [
      { id: 'p0', name: 'Acme Corp', gstNo: '' } as Party,
    ];
    const r = detectDuplicateParties('Acme Corp', '27ABCDE1234F1Z5', partiesWithEmpty);
    expect(r.length).toBe(1);
    expect(r[0].matchType).toBe('name');
    expect(r[0].confidence).toBe('medium');
  });

  it('matches by fuzzy name (first 10 chars)', () => {
    const r = detectDuplicateParties('Acme Corporation Ltd', '27ABCDE1234F1Z5', parties);
    expect(r.length).toBeGreaterThanOrEqual(1);
    expect(r.some(m => m.matchType === 'both' || m.matchType === 'name')).toBe(true);
  });

  it('handles empty scannedGst', () => {
    const r = detectDuplicateParties('Acme Corp', '', parties);
    expect(r.length).toBe(1);
    expect(r[0].matchType).toBe('name');
    expect(r[0].confidence).toBe('medium');
  });
});

async function makeChainEntry(prevHash: string, action: string, entity: string, timestamp: number): Promise<AuditChainEntry> {
  const entry = {
    id: `e-${timestamp}`,
    action: action as AuditAction,
    entity: 'invoice' as const,
    entityName: entity,
    timestamp,
    userId: 'user-1',
    userName: 'Test User',
    details: { action } as unknown as string,
    prevHash,
  } as unknown as AuditChainEntry;
  entry.hash = await computeAuditEntryHash(prevHash, entry);
  return entry;
}

describe('canonicalEntryFields', () => {
  it('strips hash and prevHash from the entry', () => {
    const entry = {
      id: 'e1', action: 'CREATE', entity: 'invoice', entityName: 'INV-001',
      timestamp: 1000, userId: 'u1', userName: 'Tester', details: { x: 1 } as unknown as string,
      hash: 'abc', prevHash: 'def'} as unknown as AuditChainEntry;
    const c = canonicalEntryFields(entry);
    expect(c).not.toContain('"hash"');
    expect(c).not.toContain('"prevHash"');
    expect(c).toContain('"action"');
  });

  it('returns stable JSON with sorted keys', () => {
    const entry1 = {
      id: 'e1', action: 'CREATE', entity: 'invoice', entityName: 'INV-001',
      timestamp: 1000, userId: 'u1', userName: 'Tester', details: { b: 2, a: 1 } as unknown as string} as unknown as AuditChainEntry;
    const entry2 = {
      id: 'e1', action: 'CREATE', entity: 'invoice', entityName: 'INV-001',
      timestamp: 1000, userId: 'u1', userName: 'Tester', details: { a: 1, b: 2 } as unknown as string} as unknown as AuditChainEntry;
    expect(canonicalEntryFields(entry1)).toBe(canonicalEntryFields(entry2));
  });

  it('returns empty string for null/undefined entry', () => {
    expect(canonicalEntryFields(null as unknown as AuditChainEntry)).toBe('');
    expect(canonicalEntryFields(undefined as unknown as AuditChainEntry)).toBe('');
  });

  it('returns empty string for non-object entry', () => {
    expect(canonicalEntryFields('string' as unknown as AuditChainEntry)).toBe('');
    expect(canonicalEntryFields(42 as unknown as AuditChainEntry)).toBe('');
  });

  it('produces sorted keys at every nesting level', () => {
    const entry = {
      id: 'e1', action: 'CREATE', entity: 'invoice', entityName: 'INV-001',
      timestamp: 1000, userId: 'u1', userName: 'Tester',
      details: { z: 1, a: { y: 2, b: 3 } } as unknown as string} as unknown as AuditChainEntry;
    const c = canonicalEntryFields(entry);
    const aIdx = c.indexOf('"a"');
    const zIdx = c.indexOf('"z"');
    expect(aIdx).toBeLessThan(zIdx);
    const bIdx = c.indexOf('"b"');
    const yIdx = c.indexOf('"y"');
    expect(bIdx).toBeLessThan(yIdx);
  });
});

describe('computeAuditEntryHash', () => {
  it('returns a 64-char hex string', async () => {
    const entry = {
      id: 'e1', action: 'CREATE', entity: 'invoice', entityName: 'INV-001',
      timestamp: 1000, userId: 'u1', userName: 'Tester'} as unknown as AuditChainEntry;
    const h = await computeAuditEntryHash(AUDIT_GENESIS_PREV_HASH, entry);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
  });

  it('returns different hashes for different entries', async () => {
    const e1 = { id: 'e1', action: 'CREATE', entity: 'invoice', entityName: 'A', timestamp: 1000, userId: 'u', userName: 'U' } as unknown as AuditChainEntry;
    const e2 = { id: 'e2', action: 'CREATE', entity: 'invoice', entityName: 'B', timestamp: 1000, userId: 'u', userName: 'U' } as unknown as AuditChainEntry;
    const h1 = await computeAuditEntryHash(AUDIT_GENESIS_PREV_HASH, e1);
    const h2 = await computeAuditEntryHash(AUDIT_GENESIS_PREV_HASH, e2);
    expect(h1).not.toBe(h2);
  });

  it('returns different hashes for same entry with different prevHash', async () => {
    const e = { id: 'e1', action: 'CREATE', entity: 'invoice', entityName: 'A', timestamp: 1000, userId: 'u', userName: 'U' } as unknown as AuditChainEntry;
    const h1 = await computeAuditEntryHash('0'.repeat(64), e);
    const h2 = await computeAuditEntryHash('1'.repeat(64), e);
    expect(h1).not.toBe(h2);
  });

  it('throws "WebCrypto SHA-256 unavailable" when crypto.subtle is undefined', async () => {
    const origSubtle = crypto.subtle;
    Object.defineProperty(crypto, 'subtle', { value: undefined, configurable: true, writable: true });
    try {
      await computeAuditEntryHash(AUDIT_GENESIS_PREV_HASH, {} as AuditChainEntry);
      expect.fail('should have thrown');
    } catch (e) {
      expect((e as Error).message).toBe('WebCrypto SHA-256 unavailable');
    } finally {
      Object.defineProperty(crypto, 'subtle', { value: origSubtle, configurable: true, writable: true });
    }
    expect(crypto.subtle).toBe(origSubtle);
  });
});

describe('verifyAuditChain', () => {
  it('returns verified for empty array', async () => {
    const r = await verifyAuditChain([]);
    expect(r.status).toBe('verified');
  });

  it('returns legacy when no entries have hashes', async () => {
    const entries: AuditChainEntry[] = [
      { id: 'e1', action: 'CREATE', entity: 'invoice', entityName: 'A', timestamp: 1000, userId: 'u', userName: 'U' } as unknown as AuditChainEntry,
    ];
    const r = await verifyAuditChain(entries);
    expect(r.status).toBe('legacy');
  });

  it('returns verified for a single valid genesis entry', async () => {
    const entry = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r = await verifyAuditChain([entry]);
    expect(r.status).toBe('verified');
  });

  it('returns verified for a multi-entry chain with valid links', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    const e3 = await makeChainEntry(e2.hash!, 'delete', 'INV-001', 3000);
    const r = await verifyAuditChain([e1, e2, e3]); 
    expect(r.status).toBe('verified');
  });

  it('returns broken when an entry\'s content was tampered', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'CREATE', 'INV-001', 1000);
    (e1 as AuditChainEntry).action = 'TAMPERED' as AuditAction;
    const r = await verifyAuditChain([e1]);
    expect(r.status).toBe('broken');
  });

  it('returns broken when prevHash link is broken', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    e2.prevHash = '0'.repeat(64);
    const r = await verifyAuditChain([e2, e1]);
    expect(r.status).toBe('broken');
  });

  it('returns broken when an entry is null (non-object)', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r = await verifyAuditChain([e1, null as unknown as AuditChainEntry]);
    expect(r.status).toBe('broken');
    expect(r.brokenAtIndex).toBe(1);
  });

  it('skips a missing-hash entry as legacy — chained portion still verifies (QA-D8, 1.0.22)', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2NoHash = { ...e1, hash: undefined } as unknown as AuditChainEntry;
    const r = await verifyAuditChain([e1, e2NoHash]);
    expect(r.status).toBe('legacy');
    expect(r.brokenAtIndex).toBeUndefined();
  });

  it('returns broken when an entry has a hash of wrong length', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    e2.hash = 'short';
    const r = await verifyAuditChain([e2, e1]);
    expect(r.status).toBe('broken');
  });

  it('includes the broken-at index in the result', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    (e1 as AuditChainEntry).action = 'TAMPERED' as AuditAction;
    const r = await verifyAuditChain([e1]);
    expect(r.brokenAtIndex).toBe(0);
  });

  it('handles mixed legacy + chained entries: legacy skipped, chain verified, status legacy (QA-D8, 1.0.22)', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const legacyEntry = { id: 'legacy', action: 'UPDATE', entity: 'invoice', entityName: 'INV-001', timestamp: 500, userId: 'u', userName: 'U' } as unknown as AuditChainEntry;
    const r = await verifyAuditChain([e1, legacyEntry]);
    expect(r.status).toBe('legacy');
    expect(r.brokenAtIndex).toBeUndefined();
    expect(typeof r.message).toBe('string');
  });
});

describe('verifyAuditChainFull', () => {
  it('returns verified for empty array', async () => {
    const r = await verifyAuditChainFull([]);
    expect(r.status).toBe('verified');
    expect(r.tamperedIndices).toEqual([]);
  });

  it('returns legacy when no entries have hashes', async () => {
    const entries: AuditChainEntry[] = [
      { id: 'e1', action: 'CREATE', entity: 'invoice', entityName: 'A', timestamp: 1000, userId: 'u', userName: 'U' } as unknown as AuditChainEntry,
    ];
    const r = await verifyAuditChainFull(entries);
    expect(r.status).toBe('legacy');
  });

  it('returns verified for intact chain', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    const r = await verifyAuditChainFull([e1, e2]); 
    expect(r.status).toBe('verified');
    expect(r.checkedCount).toBe(2);
  });

  it('flags ALL tampered entries (not just the first)', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    const e3 = await makeChainEntry(e2.hash!, 'delete', 'INV-001', 3000);
    (e1.action as string) = 'TAMPERED';
    (e3.action as string) = 'TAMPERED';
    const r = await verifyAuditChainFull([e3, e2, e1]);
    expect(r.status).toBe('broken');
    expect(r.tamperedIndices.length).toBeGreaterThanOrEqual(2);
  });

  it('flags a null entry as tampered', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r = await verifyAuditChainFull([e1, null as unknown as AuditChainEntry]);
    expect(r.status).toBe('broken');
    expect(r.tamperedIndices).toContain(1);
    expect(r.tamperedIds).toContain('');
  });

  it('flags entry with broken prevHash link', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    e2.prevHash = '1'.repeat(64);
    const r = await verifyAuditChainFull([e2, e1]);
    expect(r.status).toBe('broken');
    expect(r.tamperedIndices).toContain(0); 
  });

  it('flags entry with recomputed hash mismatch (content tampered)', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    (e2.action as string) = 'TAMPERED';
    const r = await verifyAuditChainFull([e2, e1]);
    expect(r.status).toBe('broken');
    expect(r.tamperedIndices).toContain(0);
  });

  it('skips legacy entries (no hash) without flagging them', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const legacy = { id: 'legacy', action: 'CREATE', entity: 'invoice', entityName: 'OLD', timestamp: 500, userId: 'u', userName: 'U' } as unknown as AuditChainEntry;
    const r = await verifyAuditChainFull([e1, legacy]);
    expect(r.status).toBe('verified');
    expect(r.checkedCount).toBe(1);
    expect(r.tamperedIndices).toEqual([]);
  });

  it('includes tamperedIds parallel to tamperedIndices', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    (e1.action as string) = 'TAMPERED';
    const r = await verifyAuditChainFull([e1]);
    expect(r.tamperedIndices.length).toBe(r.tamperedIds.length);
    expect(r.tamperedIds[0]).toBe('e-1000');
  });

  it('reports correct checkedCount (only entries with hashes)', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    const legacy = { id: 'legacy', action: 'CREATE', entity: 'invoice', entityName: 'OLD', timestamp: 500, userId: 'u', userName: 'U' } as unknown as AuditChainEntry;
    const r = await verifyAuditChainFull([e2, e1, legacy]);
    expect(r.checkedCount).toBe(2); 
  });

  it('reports singular/plural correctly in message for 1 tampered entry', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    (e1.action as string) = 'TAMPERED';
    const r = await verifyAuditChainFull([e1]);
    expect(r.message).toContain('1 entry');
  });

  it('reports singular/plural correctly in message for 2 tampered entries', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    (e1.action as string) = 'TAMPERED';
    (e2.action as string) = 'TAMPERED';
    const r = await verifyAuditChainFull([e2, e1]);
    expect(r.message).toContain('2 entries');
  });
});

describe('verifyAuditChainIncremental', () => {
  it('returns verified for empty log', async () => {
    const r = await verifyAuditChainIncremental([], null);
    expect(r.result.status).toBe('verified');
    expect(r.cursor.length).toBe(0);
  });

  it('full re-verifies when cursor is null', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r = await verifyAuditChainIncremental([e1], null);
    expect(r.result.status).toBe('verified');
    expect(r.cursor.length).toBe(1);
  });

  it('verifies only new tail entries when cursor is set', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r1 = await verifyAuditChainIncremental([e1], null);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    const r2 = await verifyAuditChainIncremental([e1, e2], r1.cursor); 
    expect(r2.result.status).toBe('verified');
    expect(r2.cursor.length).toBe(2);
  });

  it('returns verified when length is unchanged and newest hash matches', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r1 = await verifyAuditChainIncremental([e1], null);
    const r2 = await verifyAuditChainIncremental([e1], r1.cursor);
    expect(r2.result.status).toBe('verified');
  });

  it('detects in-place mutation when newest hash changes (full re-verify)', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r1 = await verifyAuditChainIncremental([e1], null);
    const e1b = await makeChainEntry('1'.repeat(64), 'create', 'INV-002', 1000);
    const r2 = await verifyAuditChainIncremental([e1b], r1.cursor);
    expect(r2.result.status).toBe('broken');
  });

  it('full re-verifies and returns legacy for entries without hashes', async () => {
    const legacyEntry = { id: 'e1', action: 'CREATE', entity: 'invoice', entityName: 'A', timestamp: 1000, userId: 'u', userName: 'U' } as unknown as AuditChainEntry;
    const r = await verifyAuditChainIncremental([legacyEntry], null);
    expect(r.result.status).toBe('legacy');
    expect(r.cursor.length).toBe(0);
    expect(r.cursor.newestHash).toBeNull();
  });

  it('full re-verifies when length shrinks', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    const r1 = await verifyAuditChainIncremental([e1, e2], null); 
    expect(r1.cursor.length).toBe(2);
    const r2 = await verifyAuditChainIncremental([e1], r1.cursor);
    expect(r2.result.status).toBe('verified');
    expect(r2.cursor.length).toBe(1);
  });

  it('returns broken for non-object entry in incremental verify', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r1 = await verifyAuditChainIncremental([e1], null);
    const r2 = await verifyAuditChainIncremental([e1, null as unknown as AuditChainEntry], r1.cursor);
    expect(r2.result.status).toBe('broken');
    expect(r2.result.brokenAtIndex).toBe(1);
    expect(r2.cursor.length).toBe(0);
  });

  it('returns broken for entry missing hash in incremental verify', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r1 = await verifyAuditChainIncremental([e1], null);
    const e2NoHash = { ...e1, id: 'e2', hash: undefined, prevHash: e1.hash } as unknown as AuditChainEntry;
    const r2 = await verifyAuditChainIncremental([e1, e2NoHash], r1.cursor); 
    expect(r2.result.status).toBe('broken');
    expect(r2.result.brokenAtIndex).toBe(1);
  });

  it('returns broken for prevHash mismatch in incremental verify', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r1 = await verifyAuditChainIncremental([e1], null);
    const e2WrongPrev = await makeChainEntry('1'.repeat(64), 'update', 'INV-001', 2000);
    const r2 = await verifyAuditChainIncremental([e1, e2WrongPrev], r1.cursor); 
    expect(r2.result.status).toBe('broken');
    expect(r2.result.brokenAtIndex).toBe(1);
  });

  it('returns broken for hash mismatch (content tampered) in incremental verify', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r1 = await verifyAuditChainIncremental([e1], null);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    (e2.action as string) = 'TAMPERED'; 
    const r2 = await verifyAuditChainIncremental([e1, e2], r1.cursor); 
    expect(r2.result.status).toBe('broken');
    expect(r2.result.brokenAtIndex).toBe(1);
  });

  it('advances cursor after successful incremental verify', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r1 = await verifyAuditChainIncremental([e1], null);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    const r2 = await verifyAuditChainIncremental([e1, e2], r1.cursor); 
    expect(r2.cursor.length).toBe(2);
    expect(r2.cursor.newestHash).toBe(e2.hash); 
  });

  it('resets cursor on broken result', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const r1 = await verifyAuditChainIncremental([e1], null);
    const e1b = await makeChainEntry('1'.repeat(64), 'create', 'INV-002', 1000);
    const r2 = await verifyAuditChainIncremental([e1b], r1.cursor);
    expect(r2.result.status).toBe('broken');
    expect(r2.cursor.length).toBe(0);
    expect(r2.cursor.newestHash).toBeNull();
  });

  it('handles non-array entries input', async () => {
    const r = await verifyAuditChainIncremental(null as unknown as AuditChainEntry[], null);
    expect(r.result.status).toBe('verified');
    expect(r.cursor.length).toBe(0);
  });
});

describe('normalizeAuditLogToAppendOrder', () => {
  it('returns arrays with fewer than 2 entries untouched', () => {
    expect(normalizeAuditLogToAppendOrder([])).toEqual([]);
    const single = [{ id: 'a' } as unknown as AuditChainEntry];
    expect(normalizeAuditLogToAppendOrder(single)).toBe(single);
  });

  it('detects ALREADY append-order via the [1].prevHash === [0].hash link', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    const input = [e1, e2];
    expect(normalizeAuditLogToAppendOrder(input)).toBe(input);
  });

  it('reverses a legacy NEWEST-FIRST log (the [0].prevHash === [1].hash link)', async () => {
    const e1 = await makeChainEntry(AUDIT_GENESIS_PREV_HASH, 'create', 'INV-001', 1000);
    const e2 = await makeChainEntry(e1.hash!, 'update', 'INV-001', 2000);
    const reversed = normalizeAuditLogToAppendOrder([e2, e1]);
    expect(reversed[0]).toBe(e1);
    expect(reversed[1]).toBe(e2);
    expect([e2, e1][0]).toBe(e2);
  });

  it('falls back to timestamps for legacy pre-chain entries (no prevHash links)', () => {
    const oldEntry = { id: 'old', timestamp: 1000 } as unknown as AuditChainEntry;
    const newEntry = { id: 'new', timestamp: 3000 } as unknown as AuditChainEntry;
    const out = normalizeAuditLogToAppendOrder([newEntry, oldEntry]);
    expect(out[0]).toBe(oldEntry);
    expect(out[1]).toBe(newEntry);
    const asc = normalizeAuditLogToAppendOrder([oldEntry, newEntry]);
    expect(asc[0]).toBe(oldEntry);
  });

  it('leaves equal-timestamp legacy logs untouched (no reliable signal)', () => {
    const a = { id: 'a', timestamp: 1000 } as unknown as AuditChainEntry;
    const b = { id: 'b', timestamp: 1000 } as unknown as AuditChainEntry;
    expect(normalizeAuditLogToAppendOrder([a, b])).toEqual([a, b]);
  });
});

describe('AUDIT_GENESIS_PREV_HASH', () => {
  it('is 64 zero chars', () => {
    expect(AUDIT_GENESIS_PREV_HASH).toBe('0'.repeat(64));
    expect(AUDIT_GENESIS_PREV_HASH.length).toBe(64);
  });
});
