import type { Invoice, Company, Party } from '@/types';

export function makeItem(overrides: Partial<Invoice['items'][number]> = {}): Invoice['items'][number] {
  return {
    id: 'item-1',
    description: 'Widget',
    hsn: '8479',
    quantity: 2,
    unit: 'NOS',
    price: 100,
    cgst: 9,
    sgst: 9,
    igst: 0,
    ...overrides,
  };
}

export function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1',
    transactionType: 'sale',
    invoiceNumber: 'INV-001',
    currency: 'INR',
    date: '2025-01-01',
    dueDate: '2025-01-15',
    sellerName: 'Seller Co',
    sellerAddress: '',
    sellerGst: '27ABCFD1234F1ZX',
    sellerPan: '',
    sellerUdyam: '',
    buyerName: 'Buyer Co',
    buyerAddress: '',
    buyerGst: '',
    buyerPan: '',
    buyerUdyam: '',
    poNumber: '',
    placeOfSupply: '27',
    modeOfTransport: '',
    vehicleNo: '',
    ewayBillNo: '',
    reverseCharge: 'no',
    items: [makeItem()],
    discountType: 'flat',
    discount: 0,
    amountPaid: 0,
    notes: '',
    bankDetails: '',
    terms: '',
    logo: null,
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    fields: { placeOfSupply: true, modeOfTransport: true, insurance: true, tcs: true, discount: true, pan: true, udyam: true, tds: true },
    insurance: 0,
    tcsRate: 0,
    tcsType: 'flat',
    showDeclaration: true,
    lockTotal: false,
    lockedGrandTotal: '',
    roundOff: 0,
    tdsAmount: 0,
    itcVerified: false,
    attachments: [],
    ...overrides,
  } as Invoice;
}

export function makeParty(overrides: Partial<Party> = {}): Party {
  return {
    id: 'party-1',
    name: 'Buyer Co',
    address: '',
    gstNo: '',
    panNo: '',
    udyogAadhaar: '',
    bankDetails: '',
    ...overrides,
  } as Party;
}

export function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'comp-1',
    name: 'Seller Co',
    gstNo: '27ABCFD1234F1ZX',
    panNo: '',
    udyogAadhaar: '',
    address: '',
    bankDetails: '',
    defaultNotes: '',
    terms: '',
    logo: null,
    ledger: [],
    parties: [],
    products: [],
    templates: [],
    ...overrides,
  } as Company;
}
