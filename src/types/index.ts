
export interface InvoiceItem {
  id: string;
  description: string;
  hsn: string;
  quantity: number | string;
  unit: string;
  price: number | string;
  cgst: number;
  sgst: number;
  igst: number;
  cessRate?: number; 
  originalIndex?: number;
  manualTotal?: string | number;
}

export interface InvoiceColumns {
  hsn: boolean;
  cgst: boolean;
  sgst: boolean;
  igst: boolean;
  unit: boolean;
  cess?: boolean;
  actions?: boolean;
}

export interface InvoiceFields {
  placeOfSupply: boolean;
  modeOfTransport: boolean;
  insurance: boolean;
  tcs: boolean;
  discount: boolean;
  pan: boolean;
  udyam: boolean;
  tds?: boolean;
}

export interface Invoice {
  id: string;
  transactionType: TransactionType;
  invoiceNumber: string;
  currency: string;
  date: string;
  dueDate: string;
  sellerName: string;
  sellerAddress: string;
  sellerGst: string;
  sellerPan: string;
  sellerUdyam: string;
  sellerIsComposition?: boolean;
  buyerName: string;
  buyerAddress: string;
  buyerCity?: string;
  buyerGst: string;
  buyerPan: string;
  buyerUdyam: string;
  poNumber: string;
  placeOfSupply: string;
  modeOfTransport: string;
  vehicleNo: string;
  ewayBillNo: string;
  reverseCharge: string;
  items: InvoiceItem[];
  discountType: DiscountType;
  discount: number;
  amountPaid: number;
  notes: string;
  bankDetails: string;
  terms: string;
  logo: string | null;
  columns: InvoiceColumns;
  fields: InvoiceFields;
  insurance: number;
  packingCharges?: number | string;
  tcsRate: number;
  tcsType: TcsType;
  showDeclaration: boolean;
  lockTotal: boolean;
  lockedGrandTotal: string;
  roundOff: number;
  roundOffMode?: RoundOffMode;
  supplyType?: SupplyType;
  gstInclusive?: boolean;
  cgstSgstSync?: boolean;
  logoMode?: 'with' | 'without';
  logoColor?: string;
  watermarkOpacity?: number;
  exchangeRate?: number;
  isExport?: boolean;
  exportType?: 'lut' | 'igst' | 'deemed';
  isSez?: boolean;
  sezType?: 'with_igst' | 'without_igst';
  isImport?: boolean;
  billOfEntryNo?: string;
  billOfEntryDate?: string;
  customsDuty?: { bcd: number; sws: number; aidc: number; total: number };
  portCode?: string;
  shippingBillNo?: string;
  countryOfOrigin?: string;
  countryOfDestination?: string;
  lutNumber?: string;
  portOfLoading?: string;
  portOfDischarge?: string;
  tdsAmount: number;
  itcVerified: boolean;
  attachments: Attachment[];
  irn?: string;
  ackNo?: string;
  ackDate?: string;
  dispatchStatus?: DispatchStatus;
  dispatchedOn?: string;
  deliveredOn?: string;
  reminderLog?: ReminderLogEntry[];
  _draftId?: string | null;
  _draftFlags?: DraftFlags;
  _totals?: InvoiceTotals;
  partyId?: string;
  isThroughEcommerce?: boolean;
  ecommerceOperatorGstin?: string;
  _auditWarnings?: Array<{ field: string; severity: 'critical' | 'high' | 'medium' | 'low'; message: string; suggestion?: string }>;
  batchNo?: string;
  branchId?: string;
  createdAt?: number;
  isFreeSample?: boolean;
  paymentDate?: string;
  paymentMode?: string;
  customFields?: Record<string, string>;
  _rev?: number;
  _calcVersion?: number;
  _lastModified?: number;
}

export type TransactionType =
  | 'sale'
  | 'purchase'
  | 'credit_note'
  | 'debit_note'
  | 'purchase_debit_note'
  | 'quotation'
  | 'challan'
  | 'bill_of_supply';

export type DiscountType = 'flat' | 'percentage';
export type TcsType = 'flat' | 'percentage';
export type SupplyType = 'independent' | 'composite' | 'mixed';
export type RoundOffMode = 'nearest' | 'up' | 'down' | 'none';
export type DispatchStatus = 'Not Dispatched' | 'Dispatched' | 'Delivered';

export interface InvoiceTotals {
  subTotal: number;
  discountAmount: number;
  taxableAmount: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess?: number;
  insurance: number;
  packingCharges?: number;
  tcsRate: number;
  tcsAmount: number;
  tdsRate: number;
  tdsAmount: number;
  roundOff: number;
  grandTotal: number;
  amountPaid: number;
  balance: number;
  status: 'Unpaid' | 'Partial' | 'Paid';
  isRCM: boolean;
  isCompositionSale: boolean;
  rcmAmount: number;
  creditAdvance: number;
}

export interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
  data: string; 
  uploadedAt: number;
}

export interface DraftFlags {
  isFailed: boolean;
  needsReview: boolean;
  reasons: string[];
  fileName: string;
  fileSize: number;
  fileLastMod: number;
  thumbnail: string | null;
  rawText: string | null;
  invalidGstinWarning?: string;
  invalidPanWarning?: string;
}

export interface ReminderLogEntry {
  date: string;
  method: string;
  sentBy: string;
  ts: number;
  delivery?: 'sent' | 'failed' | 'skipped';
  detail?: string;
}

export interface Party {
  id: string;
  name: string;
  address: string;
  gstNo: string;
  panNo: string;
  udyogAadhaar: string;
  bankDetails: string;
  customPricing?: CustomPricing[];
  isEcommerceOperator?: boolean;
  customFields?: Record<string, string>;
  updatedAt?: number;
}

export interface CustomPricing {
  productName: string;
  customRate: number;
}

export interface Product {
  id: string;
  description: string;
  hsn: string;
  price: number;
  cgst: number;
  sgst: number;
  igst: number;
  openingStock: number;
  category: ProductCategory;
  wastagePercent: number;
  baseUnit: string;
  conversionFactor: number;
  customFields?: Record<string, string>;
  updatedAt?: number;
}

export type ProductCategory = 'finished' | 'raw' | 'wip' | 'service';

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  date: string;
  vendor: string;
  items: Array<{ description: string; qty: number; price: number }>;
  status: 'draft' | 'sent' | 'received' | 'invoiced';
  grnNumber?: string;
  grnDate?: string;
  vendorInvoiceNo?: string;
}

export interface InvoiceTemplate {
  id: string;
  name: string;
  isDefault: boolean;
  currency: string;
  notes: string;
  bankDetails: string;
  terms: string;
  dueDateDays: number;
  items: InvoiceItem[];
  defaultHsn: string;
  defaultCgst: number;
  defaultSgst: number;
  defaultIgst: number;
  defaultUnit: string;
  defaultInsurance: number;
  defaultTcsRate: number;
  defaultRoundOff: number;
  defaultModeOfTransport: string;
  defaultVehicleNo: string;
  showDeclaration: boolean;
  columns: InvoiceColumns;
  fields: InvoiceFields;
  defaultDiscountType?: DiscountType;
  defaultDiscount?: number;
  defaultTcsType?: TcsType;
  defaultTdsRate?: number;
  defaultReverseCharge?: string;
  defaultPlaceOfSupply?: string;
  cgstSgstSync?: boolean;
  logo?: string;
  logoMode?: 'with' | 'without';
  logoColor?: string;
  watermarkOpacity?: number;
  updatedAt?: number;
}

export interface Company {
  id: string;
  name: string;
  gstNo: string;
  panNo: string;
  udyogAadhaar: string;
  address: string;
  bankDetails: string;
  defaultNotes: string;
  terms: string;
  logo: string | null;
  ledger: Invoice[];
  parties: Party[];
  products: Product[];
  templates: InvoiceTemplate[];
  isCompositionDealer?: boolean;
  compositionRate?: number;
  template?: Partial<InvoiceTemplate>;
  _updatedAt?: number;
  _v?: number;
  openingStock?: number;
  closingStock?: number;
  purchaseOrders?: PurchaseOrder[];
  signatureTitle?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  action: AuditAction;
  entity: string;
  entityId: string;
  entityName: string;
  details: string;
  user: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  hash?: string;
  prevHash?: string;
}

export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'SWITCH'
  | 'PAYMENT'
  | 'REMINDER'
  | 'FILE'
  | 'UNFILE'
  | 'CLEARED'
  | 'VIEW'
  | 'CANCEL'
  | 'EXPORT'
  | 'RESTORE'
  | 'SAVE'
  | 'PAY_RCM'
  | 'PAY_RCM_ALL'
  | 'UNPAY_RCM'
  | 'SYNC_MERGE';

export interface Expense {
  id: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  paymentMode: string;
  vendor: string;
  createdAt: number;
  notes?: string;
  receiptAttachment?: string;
}

export interface ApiKeys {
  gemini: string[];
  mistral: string[];
  openrouter: string[];
  groq: string[];
}

export interface PaymentModalState extends Invoice {
  _totals?: InvoiceTotals;
  prevAmountPaid?: number;
}

export interface ReminderModalState {
  invoice: Invoice;
  method: string;
  message: string;
  daysOverdue: number;
  amountDue: number;
  webhookUrl?: string;
  webhookToken?: string;
}

export interface ConfirmDialogState {
  message: string;
  onConfirm: () => void;
  extraData?: unknown;
  requireText?: string | null;
  inputText?: string;
}

export interface NewProductData {
  description: string;
  hsn: string;
  price: number | string;
  cgst: number;
  sgst: number;
  igst: number;
  openingStock: number | string;
  category: ProductCategory;
  wastagePercent: number | string;
  conversionFactor: number | string;
  baseUnit: string;
}

export interface LedgerFilter {
  query: string;
  year: string;
  month: string;
  status: string;
  jumpDate?: string;
}

export interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
  retryAction?: () => void;
  retryLabel?: string;
  persistent?: boolean;
  undoAction?: () => void;
  undoLabel?: string;
}

export interface ScanStatus {
  loading: boolean;
  error: string | null;
  success: boolean;
  rawText: string | null;
}

export interface MultiScanState {
  isScanning: boolean;
  current: number;
  total: number;
  currentFileName: string;
  currentPreview: string | null;
  fileType: string | null;
}

export interface GdriveBackupEntry {
  id: string;
  name: string;
  modifiedTime: string;
  size: string;
}

export type GdriveSyncStatus = 'disabled' | 'idle' | 'syncing' | 'offline' | 'error';

export interface GdriveState {
  loading: boolean;
  error: string | null;
  clientId: string;
  signedIn: boolean;
  autoBackup: boolean;
  syncEnabled: boolean;
  lastBackup: number | null;
  lastSyncAt: number | null;
  syncStatus: GdriveSyncStatus;
  backups: GdriveBackupEntry[];
}

export interface HsnGstRate {
  rate: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  cess?: number;
  desc: string;
}
