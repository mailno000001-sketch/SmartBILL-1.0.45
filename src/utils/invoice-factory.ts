
import { DEFAULT_TEMPLATE } from '@/constants';
import {
  uuid,
  safeNum,
  deepClone,
  generateNextInvoiceNumber,
} from '@/utils/smartbill-utils';
import { FREIGHT_TAXABLE_CALC_VERSION } from '@/utils/gst-engine';
import type { Company, Invoice, InvoiceItem, InvoiceTemplate } from '@/types';

export const getCompanyTemplates = (company: Company | null): InvoiceTemplate[] => {
  if (!company) return [];
  if (company.templates && company.templates.length > 0) return company.templates;
  return [
    {
      ...DEFAULT_TEMPLATE,
      notes: company.template?.notes || company.bankDetails || '',
      items: company.template?.items || [],
    },
  ];
};

export const getNewInvoice = (
  company: Company | null = null,
  templateId: string | null = null,
  lastBuyer?: { name?: string; gst?: string; address?: string; pan?: string; udyam?: string }
): Invoice => {
  let nextInv = '';
  let defNotes = company?.defaultNotes || '';
  let defBank = company?.bankDetails || '';
  let defTerms = company?.terms || '';
  let defItems: InvoiceItem[] = [];
  let defCols = { hsn: true, cgst: true, sgst: true, igst: false, unit: true };
  let defFields = {
    placeOfSupply: true,
    modeOfTransport: true,
    insurance: true,
    tcs: true,
    discount: true,
    pan: true,
    udyam: true,
  };
  let defInsurance = 0;
  let defTcsRate = 0;
  let defModeOfTransport = '';
  let defVehicleNo = '';
  let showDecl = true;
  let calcDueDate = '';
  let defHsn = '';
  let defCgst = 0;
  let defSgst = 0;
  let defIgst = 0;
  let defUnit = 'Nos';
  let defRoundOff = 0;
  let defDiscountType: 'flat' | 'percentage' = 'percentage';
  let defDiscount = 0;
  let defTcsType: 'flat' | 'percentage' = 'percentage';
  let defTdsRate = 0;
  let defReverseCharge = 'No';
  let defPlaceOfSupply = '';
  let defLogo: string | null = null;
  let defLogoMode: 'with' | 'without' = 'with';
  let defLogoColor: string | undefined;
  let defWatermarkOpacity = 0;
  let defCgstSgstSync = true;
  if (company) {
    nextInv = generateNextInvoiceNumber(company?.ledger || [], { preferredPrefix: 'INV-' });
    const companyTemplates = getCompanyTemplates(company);
    const defaultTemplate = templateId
      ? companyTemplates.find((t) => t.id === templateId)
      : companyTemplates.find((t) => t.isDefault) || companyTemplates[0];
    if (defaultTemplate) {
      defNotes = defaultTemplate.notes || defNotes;
      defBank = defaultTemplate.bankDetails || defBank;
      defTerms = defaultTemplate.terms || defTerms;
      if (defaultTemplate.items?.length > 0)
        defItems = deepClone(defaultTemplate.items).map((i) => ({ ...i, id: uuid() }));
      if (defaultTemplate.columns) defCols = defaultTemplate.columns;
      if (defaultTemplate.fields) defFields = { ...defFields, ...defaultTemplate.fields };
      defInsurance = safeNum(defaultTemplate.defaultInsurance) || 0;
      defTcsRate = safeNum(defaultTemplate.defaultTcsRate) || 0;
      defModeOfTransport = defaultTemplate.defaultModeOfTransport || '';
      defVehicleNo = defaultTemplate.defaultVehicleNo || '';
      showDecl = defaultTemplate.showDeclaration ?? true;
      defHsn = defaultTemplate.defaultHsn || '';
      defCgst = safeNum(defaultTemplate.defaultCgst);
      defSgst = safeNum(defaultTemplate.defaultSgst);
      defIgst = safeNum(defaultTemplate.defaultIgst);
      defUnit = defaultTemplate.defaultUnit || 'Nos';
      defRoundOff = safeNum(defaultTemplate.defaultRoundOff);
      defDiscountType = defaultTemplate.defaultDiscountType || 'percentage';
      defDiscount = safeNum((defaultTemplate as { defaultDiscount?: number }).defaultDiscount);
      defTcsType = defaultTemplate.defaultTcsType || 'percentage';
      defTdsRate = safeNum((defaultTemplate as { defaultTdsRate?: number }).defaultTdsRate);
      defReverseCharge = defaultTemplate.defaultReverseCharge || 'No';
      defPlaceOfSupply = defaultTemplate.defaultPlaceOfSupply || '';
      defLogo = (defaultTemplate as { logo?: string }).logo || company?.logo || null;
      defLogoMode = (defaultTemplate as { logoMode?: 'with' | 'without' }).logoMode || 'with';
      defLogoColor = (defaultTemplate as { logoColor?: string }).logoColor;
      defWatermarkOpacity = Math.min(20, Math.max(0, safeNum((defaultTemplate as { watermarkOpacity?: number }).watermarkOpacity))) || 0;
      defCgstSgstSync = (defaultTemplate as { cgstSgstSync?: boolean }).cgstSgstSync !== false;
      const days = parseInt(String(defaultTemplate.dueDateDays), 10);
      if (!isNaN(days) && days > 0) {
        const d = new Date();
        d.setDate(d.getDate() + days);
        calcDueDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
    }
  }
  if (defItems.length === 0 && (defHsn || defCgst || defSgst || defIgst)) {
    defItems = [
      {
        id: uuid(),
        description: '',
        hsn: defHsn,
        quantity: 1,
        unit: defUnit,
        price: 0,
        cgst: defCgst,
        sgst: defSgst,
        igst: defIgst,
      },
    ];
  }
  if (!defPlaceOfSupply && company?.gstNo && company.gstNo.length >= 2) {
    defPlaceOfSupply = company.gstNo.substring(0, 2);
  }
  return {
    id: uuid(),
    transactionType: 'sale',
    invoiceNumber: nextInv,
    currency: 'INR',
    date: (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })(),
    dueDate: calcDueDate,
    sellerName: company?.name || '',
    sellerAddress: company?.address || '',
    sellerGst: company?.gstNo || '',
    sellerPan: company?.panNo || '',
    sellerUdyam: company?.udyogAadhaar || '',
    sellerIsComposition: !!company?.isCompositionDealer,
    buyerName: lastBuyer?.name || '',
    buyerAddress: lastBuyer?.address || '',
    buyerGst: lastBuyer?.gst || '',
    buyerPan: lastBuyer?.pan || '',
    buyerUdyam: lastBuyer?.udyam || '',
    poNumber: '',
    placeOfSupply: defPlaceOfSupply,
    modeOfTransport: defModeOfTransport,
    vehicleNo: defVehicleNo,
    ewayBillNo: '',
    reverseCharge: defReverseCharge,
    items: defItems,
    discountType: defDiscountType,
    discount: defDiscount,
    amountPaid: 0,
    notes: defNotes,
    bankDetails: defBank,
    terms: defTerms,
    logo: defLogo,
    logoMode: defLogoMode,
    logoColor: defLogoColor,
    watermarkOpacity: defWatermarkOpacity,
    cgstSgstSync: defCgstSgstSync,
    columns: defCols,
    fields: defFields,
    insurance: defInsurance,
    tcsRate: defTcsRate,
    tcsType: defTcsType,
    showDeclaration: showDecl,
    lockTotal: false,
    lockedGrandTotal: '',
    roundOff: defRoundOff,
    tdsRate: defTdsRate,
    tdsAmount: 0,
    itcVerified: false,
    attachments: [],
    paymentMode: '',
    dispatchStatus: 'Not Dispatched',
    dispatchedOn: '',
    deliveredOn: '',
    reminderLog: [],
    _calcVersion: FREIGHT_TAXABLE_CALC_VERSION,
  } as Invoice;
};
