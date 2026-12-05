import { describe, it, expect, vi } from 'vitest';
import type {
  EditorInvoice,
  EditorCompany,
  EditorAttachment,
  EditorPanelProps,
} from '@/components/smartbill/panels/editor/editorTypes';
import type {
  Invoice,
  Company,
  InvoiceFields,
} from '@/types';

// run at compile-time (the `expect` calls are runtime guards so vitest picks

function makeBaseFields(): InvoiceFields {
  return {
    placeOfSupply: true,
    modeOfTransport: false,
    insurance: true,
    tcs: true,
    discount: true,
    pan: true,
    udyam: false,
    tds: true,
  } as unknown as InvoiceFields;
}

describe('editorTypes — EditorInvoice', () => {
  it('accepts a plain Invoice (compatible intersection)', () => {
    const inv: Invoice = {
      id: 'i1',
      transactionType: 'sale',
      invoiceNumber: 'INV-1',
      currency: 'INR',
      date: '2025-04-01',
      dueDate: '',
      sellerName: 'Acme',
      sellerAddress: '',
      sellerGst: '',
      sellerPan: '',
      sellerUdyam: '',
      buyerName: 'Buyer',
      buyerAddress: '',
      buyerGst: '',
      buyerPan: '',
      buyerUdyam: '',
      poNumber: '',
      placeOfSupply: '',
      modeOfTransport: '',
      vehicleNo: '',
      ewayBillNo: '',
      reverseCharge: 'No',
      items: [],
      discount: 0,
      discountType: 'flat',
      insurance: 0,
      tcsRate: 0,
      tcsType: 'percentage',
      tdsRate: 0,
      roundOffMode: 'nearest',
      lockTotal: false,
      lockedGrandTotal: '',
      amountPaid: 0,
      gstInclusive: false,
      supplyType: 'independent',
      isExport: false,
      isImport: false,
      notes: '',
      bankDetails: '',
      terms: '',
      logo: null,
      attachments: [],
      fields: makeBaseFields(),
      columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    } as unknown as Invoice;
    const editorInv: EditorInvoice = inv;
    expect(editorInv.id).toBe('i1');
    expect(editorInv.fields.placeOfSupply).toBe(true);
  });

  it('exposes the optional editor-only fields as undefined by default', () => {
    const inv = { id: 'i2', fields: makeBaseFields() } as unknown as EditorInvoice;
    expect(inv.lutExpiryDate).toBeUndefined();
    expect(inv.shippingBillDate).toBeUndefined();
    expect(inv.tdsRate).toBeUndefined();
    expect(inv.packingCharges).toBeUndefined();
    expect(inv.isFreeSample).toBeUndefined();
    expect(inv.billToShipTo).toBeUndefined();
    expect(inv.shipToName).toBeUndefined();
    expect(inv.shipToAddress).toBeUndefined();
    expect(inv.shipToGst).toBeUndefined();
    expect(inv.shipToState).toBeUndefined();
  });

  it('allows setting editor-only fields without breaking persisted Invoice assignability', () => {
    const editorInv: EditorInvoice = {
      id: 'i3',
      fields: { ...makeBaseFields(), packingCharges: true },
      lutExpiryDate: '2026-03-31',
      isFreeSample: true,
      billToShipTo: true,
      shipToName: 'Ship Co',
    } as unknown as EditorInvoice;
    expect(editorInv.fields.packingCharges).toBe(true);
    expect(editorInv.lutExpiryDate).toBe('2026-03-31');
    expect(editorInv.isFreeSample).toBe(true);
  });
});

describe('editorTypes — EditorCompany', () => {
  it('extends Company with optional isLargeTaxpayer / approxTurnover', () => {
    const base: Company = {
      id: 'c1', name: 'Acme', gstNo: '', panNo: '', udyogAadhaar: '',
      address: '', bankDetails: '', defaultNotes: '', terms: '',
      logo: null, ledger: [], parties: [], products: [], templates: [],
    } as unknown as Company;
    const editorCo: EditorCompany = base;
    expect(editorCo.isLargeTaxpayer).toBeUndefined();
    expect(editorCo.approxTurnover).toBeUndefined();
  });

  it('accepts the editor-only fields when set', () => {
    const editorCo: EditorCompany = {
      id: 'c2', name: 'BigCo',
      isLargeTaxpayer: true,
      approxTurnover: 100_000_000,
    } as unknown as EditorCompany;
    expect(editorCo.isLargeTaxpayer).toBe(true);
    expect(editorCo.approxTurnover).toBe(100_000_000);
  });
});

describe('editorTypes — EditorAttachment', () => {
  it('extends Attachment with optional blob storage fields', () => {
    const att: EditorAttachment = {
      id: 'a1', name: 'scan.png', type: 'image/png', size: 100, uploadedAt: 0,
    } as unknown as EditorAttachment;
    expect(att.blobKey).toBeUndefined();
    expect(att.isBlob).toBeUndefined();
    expect(att.dataUrl).toBeUndefined();
  });

  it('accepts blob storage fields when set', () => {
    const att: EditorAttachment = {
      id: 'a2', name: 'blob.png', type: 'image/png', size: 200, uploadedAt: 1,
      blobKey: 'smartbill_att_abc', isBlob: true, dataUrl: 'data:image/png;base64,xxx',
    } as unknown as EditorAttachment;
    expect(att.blobKey).toBe('smartbill_att_abc');
    expect(att.isBlob).toBe(true);
    expect(att.dataUrl).toContain('base64');
  });
});

describe('editorTypes — EditorPanelProps', () => {
  it('compiles with the full required prop shape', () => {
    const props: EditorPanelProps = {
      invoice: { id: 'i', fields: makeBaseFields() } as unknown as EditorInvoice,
      setInvoice: (() => undefined) as unknown as EditorPanelProps['setInvoice'],
      invoiceTotals: {} as EditorPanelProps['invoiceTotals'],
      handleInputChange: () => undefined,
      handleItemChange: () => undefined,
      addItem: () => undefined,
      duplicateItem: () => undefined,
      activeCompany: { id: 'c', name: 'Co' } as unknown as EditorPanelProps['activeCompany'],
      showToast: () => undefined,
      confirmAction: () => undefined,
      navigateTo: () => undefined,
      saveToLedger: () => undefined,
      isSaving: false,
      setPreviewMode: (() => undefined) as unknown as EditorPanelProps['setPreviewMode'],
      editorMenuOpen: false,
      setEditorMenuOpen: (() => undefined) as unknown as EditorPanelProps['setEditorMenuOpen'],
      editorMenuRef: { current: null } as unknown as EditorPanelProps['editorMenuRef'],
      undoScanState: null,
      setUndoScanState: (() => undefined) as unknown as EditorPanelProps['setUndoScanState'],
      showPartyDropdown: null,
      setShowPartyDropdown: (() => undefined) as unknown as EditorPanelProps['setShowPartyDropdown'],
      showProductDropdown: null,
      setShowProductDropdown: (() => undefined) as unknown as EditorPanelProps['setShowProductDropdown'],
      dropdownPos: null,
      setDropdownPos: (() => undefined) as unknown as EditorPanelProps['setDropdownPos'],
      renderPartyDropdown: () => null,
      renderProductDropdown: () => null,
      handleLogoUpload: (() => undefined) as unknown as EditorPanelProps['handleLogoUpload'],
      handleAttachmentUpload: (() => undefined) as unknown as EditorPanelProps['handleAttachmentUpload'],
      companyTemplates: [],
      currentTemplate: {} as EditorPanelProps['currentTemplate'],
      activeTemplateId: null,
      moveItem: () => undefined,
      removeItem: () => undefined,
      handlePartyBlur: (() => undefined) as unknown as EditorPanelProps['handlePartyBlur'],
      handleRemoveAttachment: () => undefined,
    };
    expect(props).toBeDefined();
    expect(props.invoice.id).toBe('i');
  });

  it('makes updateActiveCompanyFn optional', () => {
    const props = {
      invoice: { id: 'i', fields: makeBaseFields() } as unknown as EditorInvoice,
      setInvoice: (() => undefined) as unknown as EditorPanelProps['setInvoice'],
      invoiceTotals: {} as EditorPanelProps['invoiceTotals'],
      handleInputChange: () => undefined,
      handleItemChange: () => undefined,
      addItem: () => undefined,
      duplicateItem: () => undefined,
      activeCompany: { id: 'c', name: 'Co' } as unknown as EditorPanelProps['activeCompany'],
      showToast: () => undefined,
      confirmAction: () => undefined,
      navigateTo: () => undefined,
      saveToLedger: () => undefined,
      isSaving: false,
      setPreviewMode: (() => undefined) as unknown as EditorPanelProps['setPreviewMode'],
      editorMenuOpen: false,
      setEditorMenuOpen: (() => undefined) as unknown as EditorPanelProps['setEditorMenuOpen'],
      editorMenuRef: { current: null } as unknown as EditorPanelProps['editorMenuRef'],
      undoScanState: null,
      setUndoScanState: (() => undefined) as unknown as EditorPanelProps['setUndoScanState'],
      showPartyDropdown: null,
      setShowPartyDropdown: (() => undefined) as unknown as EditorPanelProps['setShowPartyDropdown'],
      showProductDropdown: null,
      setShowProductDropdown: (() => undefined) as unknown as EditorPanelProps['setShowProductDropdown'],
      dropdownPos: null,
      setDropdownPos: (() => undefined) as unknown as EditorPanelProps['setDropdownPos'],
      renderPartyDropdown: () => null,
      renderProductDropdown: () => null,
      handleLogoUpload: (() => undefined) as unknown as EditorPanelProps['handleLogoUpload'],
      handleAttachmentUpload: (() => undefined) as unknown as EditorPanelProps['handleAttachmentUpload'],
      companyTemplates: [],
      currentTemplate: {} as EditorPanelProps['currentTemplate'],
      activeTemplateId: null,
      moveItem: () => undefined,
      removeItem: () => undefined,
      handlePartyBlur: (() => undefined) as unknown as EditorPanelProps['handlePartyBlur'],
      handleRemoveAttachment: () => undefined,
    } as EditorPanelProps;
    expect(props.updateActiveCompanyFn).toBeUndefined();
  });

  it('accepts updateActiveCompanyFn when provided', () => {
    const fn = vi.fn();
    const props = {
      invoice: { id: 'i', fields: makeBaseFields() } as unknown as EditorInvoice,
      setInvoice: (() => undefined) as unknown as EditorPanelProps['setInvoice'],
      invoiceTotals: {} as EditorPanelProps['invoiceTotals'],
      handleInputChange: () => undefined,
      handleItemChange: () => undefined,
      addItem: () => undefined,
      duplicateItem: () => undefined,
      activeCompany: { id: 'c', name: 'Co' } as unknown as EditorPanelProps['activeCompany'],
      showToast: () => undefined,
      confirmAction: () => undefined,
      navigateTo: () => undefined,
      saveToLedger: () => undefined,
      isSaving: false,
      setPreviewMode: (() => undefined) as unknown as EditorPanelProps['setPreviewMode'],
      editorMenuOpen: false,
      setEditorMenuOpen: (() => undefined) as unknown as EditorPanelProps['setEditorMenuOpen'],
      editorMenuRef: { current: null } as unknown as EditorPanelProps['editorMenuRef'],
      undoScanState: null,
      setUndoScanState: (() => undefined) as unknown as EditorPanelProps['setUndoScanState'],
      showPartyDropdown: null,
      setShowPartyDropdown: (() => undefined) as unknown as EditorPanelProps['setShowPartyDropdown'],
      showProductDropdown: null,
      setShowProductDropdown: (() => undefined) as unknown as EditorPanelProps['setShowProductDropdown'],
      dropdownPos: null,
      setDropdownPos: (() => undefined) as unknown as EditorPanelProps['setDropdownPos'],
      renderPartyDropdown: () => null,
      renderProductDropdown: () => null,
      handleLogoUpload: (() => undefined) as unknown as EditorPanelProps['handleLogoUpload'],
      handleAttachmentUpload: (() => undefined) as unknown as EditorPanelProps['handleAttachmentUpload'],
      companyTemplates: [],
      currentTemplate: {} as EditorPanelProps['currentTemplate'],
      activeTemplateId: null,
      moveItem: () => undefined,
      removeItem: () => undefined,
      handlePartyBlur: (() => undefined) as unknown as EditorPanelProps['handlePartyBlur'],
      handleRemoveAttachment: () => undefined,
      updateActiveCompanyFn: fn,
    } as EditorPanelProps;
    expect(props.updateActiveCompanyFn).toBe(fn);
  });
});
