import { describe, it, expect, beforeEach } from 'vitest';
import { getNewInvoice, getCompanyTemplates } from '@/utils/invoice-factory';
import { DEFAULT_TEMPLATE } from '@/constants';
import type { Company, InvoiceTemplate, Invoice } from '@/types';

describe('getCompanyTemplates', () => {
  it('returns [] for null company', () => {
    expect(getCompanyTemplates(null)).toEqual([]);
  });

  it('returns the company templates when set', () => {
    const templates: InvoiceTemplate[] = [
      { id: 't1', name: 'Template 1', isDefault: true } as InvoiceTemplate,
    ];
    const company = { templates } as unknown as Company;
    expect(getCompanyTemplates(company)).toBe(templates);
  });

  it('falls back to synthetic default when templates array is empty', () => {
    const company = {
      templates: [],
      bankDetails: 'Bank Info',
      template: { notes: 'Custom notes' },
    } as unknown as Company;
    const result = getCompanyTemplates(company);
    expect(result.length).toBe(1);
    expect(result[0].notes).toBe('Custom notes');
  });

  it('synthetic default uses bankDetails when template.notes missing', () => {
    const company = {
      templates: [],
      bankDetails: 'My Bank',
    } as unknown as Company;
    const result = getCompanyTemplates(company);
    expect(result[0].notes).toBe('My Bank');
  });

  it('synthetic default uses DEFAULT_TEMPLATE spread', () => {
    const company = { templates: [] } as unknown as Company;
    const result = getCompanyTemplates(company);
    expect(result[0]).toMatchObject(expect.objectContaining(DEFAULT_TEMPLATE));
  });
});

describe('getNewInvoice', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns an Invoice object with a fresh id', () => {
    const inv = getNewInvoice(null);
    expect(inv.id).toBeTruthy();
    expect(typeof inv.id).toBe('string');
  });

  it('stamps the current calc version at creation (freight taxable)', async () => {
    const { FREIGHT_TAXABLE_CALC_VERSION } = await import('@/utils/gst-engine');
    const inv = getNewInvoice(null);
    expect(inv._calcVersion).toBe(FREIGHT_TAXABLE_CALC_VERSION);
  });

  it('returns INV-1001 for empty company ledger', () => {
    const company = { ledger: [] } as unknown as Company;
    const inv = getNewInvoice(company);
    expect(inv.invoiceNumber).toBe('INV-1001');
  });

  it('transactionType is sale', () => {
    const inv = getNewInvoice(null);
    expect(inv.transactionType).toBe('sale');
  });

  it('currency defaults to INR', () => {
    const inv = getNewInvoice(null);
    expect(inv.currency).toBe('INR');
  });

  it('date is today\'s ISO date', () => {
    const inv = getNewInvoice(null);
    const today = new Date();
    const expected = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    expect(inv.date).toBe(expected);
  });

  it('pre-fills seller fields from company', () => {
    const company = {
      name: 'Acme Corp', address: '123 Main St', gstNo: '27ABCDE1234F1Z5',
      panNo: 'ABCDE1234F', udyogAadhaar: 'UDYAM-12-345',
    } as unknown as Company;
    const inv = getNewInvoice(company);
    expect(inv.sellerName).toBe('Acme Corp');
    expect(inv.sellerAddress).toBe('123 Main St');
    expect(inv.sellerGst).toBe('27ABCDE1234F1Z5');
    expect(inv.sellerPan).toBe('ABCDE1234F');
    expect(inv.sellerUdyam).toBe('UDYAM-12-345');
  });

  it('pre-fills buyer fields from lastBuyer when supplied', () => {
    const inv = getNewInvoice(null, null, {
      name: 'Buyer Inc', gst: '27XYZAB5678C1Z9', address: 'Buyer Addr',
      pan: 'XYZAB5678C', udyam: 'UDYAM-BUYER',
    });
    expect(inv.buyerName).toBe('Buyer Inc');
    expect(inv.buyerGst).toBe('27XYZAB5678C1Z9');
    expect(inv.buyerAddress).toBe('Buyer Addr');
    expect(inv.buyerPan).toBe('XYZAB5678C');
    expect(inv.buyerUdyam).toBe('UDYAM-BUYER');
  });

  it('placeOfSupply defaults to seller state code from company.gstNo', () => {
    const company = { gstNo: '27ABCDE1234F1Z5' } as unknown as Company;
    const inv = getNewInvoice(company);
    expect(inv.placeOfSupply).toBe('27');
  });

  it('carries the template defaultPlaceOfSupply into the invoice (any stored form)', () => {
    const withCode = { templates: [{ id: 't1', isDefault: true, defaultPlaceOfSupply: '27' }] } as unknown as Company;
    expect(getNewInvoice(withCode).placeOfSupply).toBe('27');
    const withName = { templates: [{ id: 't1', isDefault: true, defaultPlaceOfSupply: 'Maharashtra' }] } as unknown as Company;
    expect(getNewInvoice(withName).placeOfSupply).toBe('Maharashtra');
  });

  it('amountPaid starts at 0', () => {
    const inv = getNewInvoice(null);
    expect(inv.amountPaid).toBe(0);
  });

  it('lockTotal is false, lockedGrandTotal is empty', () => {
    const inv = getNewInvoice(null);
    expect(inv.lockTotal).toBe(false);
    expect(inv.lockedGrandTotal).toBe('');
  });

  it('items is an empty array by default', () => {
    const inv = getNewInvoice(null);
    expect(inv.items).toEqual([]);
  });

  it('items pre-filled with template defaults when company has a template', () => {
    const template: Partial<InvoiceTemplate> = {
      id: 't1', name: 'T1', isDefault: true,
      defaultHsn: '998314', defaultCgst: 9, defaultSgst: 9, defaultIgst: 0,
      items: [],
    };
    const company = { templates: [template] } as unknown as Company;
    const inv = getNewInvoice(company);
    expect(inv.items.length).toBe(1);
    expect(inv.items[0].hsn).toBe('998314');
    expect(inv.items[0].cgst).toBe(9);
    expect(inv.items[0].sgst).toBe(9);
  });

  it('dispatchStatus defaults to "Not Dispatched"', () => {
    const inv = getNewInvoice(null) as unknown as Invoice & { dispatchStatus: string };
    expect(inv.dispatchStatus).toBe('Not Dispatched');
  });

  it('reminderLog defaults to []', () => {
    const inv = getNewInvoice(null) as unknown as Invoice & { reminderLog: unknown[] };
    expect(Array.isArray(inv.reminderLog)).toBe(true);
    expect(inv.reminderLog.length).toBe(0);
  });

  it('calculates due date from template.dueDateDays', () => {
    const today = new Date();
    const expected = new Date(today);
    expected.setDate(expected.getDate() + 30);
    const expectedISO = `${expected.getFullYear()}-${String(expected.getMonth() + 1).padStart(2, '0')}-${String(expected.getDate()).padStart(2, '0')}`;
    const template: Partial<InvoiceTemplate> = {
      id: 't1', name: 'T1', isDefault: true, dueDateDays: 30, items: [],
    };
    const company = { templates: [template] } as unknown as Company;
    const inv = getNewInvoice(company);
    expect(inv.dueDate).toBe(expectedISO);
  });

  it('sellerIsComposition is true when company.isCompositionDealer=true', () => {
    const company = { isCompositionDealer: true } as unknown as Company;
    const inv = getNewInvoice(company);
    expect(inv.sellerIsComposition).toBe(true);
  });

  it('returns a fresh uuid each call', () => {
    const inv1 = getNewInvoice(null);
    const inv2 = getNewInvoice(null);
    expect(inv1.id).not.toBe(inv2.id);
  });

  it('templateId-specific template is picked when templateId is provided', () => {
    const templates: InvoiceTemplate[] = [
      { id: 't1', name: 'T1', isDefault: true, items: [] } as unknown as InvoiceTemplate,
      { id: 't2', name: 'T2', items: [], defaultHsn: '4804' } as unknown as InvoiceTemplate,
    ];
    const company = { templates } as unknown as Company;
    const inv = getNewInvoice(company, 't2');
    expect(inv.items.length).toBe(1);
    expect(inv.items[0].hsn).toBe('4804');
  });

  it('line 94: deep-clones template.items and reassigns fresh uuids when items array is non-empty', () => {
    const templateItems = [
      { id: 'tmpl-item-1', description: 'Preset Service', hsn: '998314', quantity: 2, unit: 'Nos', price: 500, cgst: 9, sgst: 9, igst: 0 },
      { id: 'tmpl-item-2', description: 'Preset Discount', hsn: '998314', quantity: 1, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 },
    ];
    const template: Partial<InvoiceTemplate> = {
      id: 't-items', name: 'Items Template', isDefault: true,
      items: templateItems,
    };
    const company = { templates: [template] } as unknown as Company;
    const inv = getNewInvoice(company);
    expect(inv.items.length).toBe(2);
    expect(inv.items[0].id).not.toBe('tmpl-item-1');
    expect(inv.items[1].id).not.toBe('tmpl-item-2');
    expect(typeof inv.items[0].id).toBe('string');
    expect(typeof inv.items[1].id).toBe('string');
    expect(inv.items[0].id).not.toBe(inv.items[1].id);
    expect(inv.items[0].description).toBe('Preset Service');
    expect(inv.items[0].hsn).toBe('998314');
    expect(inv.items[0].quantity).toBe(2);
    expect(inv.items[0].price).toBe(500);
    expect(inv.items[1].description).toBe('Preset Discount');
    expect(templateItems[0].id).toBe('tmpl-item-1');
    expect(templateItems[1].id).toBe('tmpl-item-2');
  });

  it('carries the template logoColor into the invoice (single-hue print theme)', () => {
    const template: Partial<InvoiceTemplate> = {
      id: 't-logo', name: 'Logo Template', isDefault: true,
      logo: 'data:image/png;base64,LOGO', logoMode: 'with', logoColor: '#d32f2f',
    };
    const company = { templates: [template] } as unknown as Company;
    const inv = getNewInvoice(company);
    expect(inv.logo).toBe('data:image/png;base64,LOGO');
    expect(inv.logoMode).toBe('with');
    expect(inv.logoColor).toBe('#d32f2f');
  });

  it('leaves logoColor undefined when the template has no extracted color', () => {
    const template: Partial<InvoiceTemplate> = {
      id: 't-nocolor', name: 'No Color Template', isDefault: true,
      logo: 'data:image/png;base64,LOGO', logoMode: 'with',
    };
    const company = { templates: [template] } as unknown as Company;
    const inv = getNewInvoice(company);
    expect(inv.logoColor).toBeUndefined();
  });
});
