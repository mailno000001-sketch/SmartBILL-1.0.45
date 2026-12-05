
import type React from 'react';
import type {
  Attachment,
  Company,
  Invoice,
  InvoiceFields,
  InvoiceTemplate,
  InvoiceTotals,
} from '@/types';
import type { DropdownPos } from '../../dropdowns';
import type { ThemedSelectChangeEvent } from '@/components/Common/ThemedSelect';

export type EditorInvoice = Omit<Invoice, 'fields'> & {
  fields: InvoiceFields & { packingCharges?: boolean };
  lutExpiryDate?: string;
  shippingBillDate?: string;
  tdsRate?: number | string;
  packingCharges?: number | string;
  isFreeSample?: boolean;
  billToShipTo?: boolean;
  shipToName?: string;
  shipToAddress?: string;
  shipToGst?: string;
  shipToState?: string;
};

export type EditorCompany = Company & {
  isLargeTaxpayer?: boolean;
  approxTurnover?: number;
};

export type EditorAttachment = Attachment & {
  blobKey?: string;
  isBlob?: boolean;
  dataUrl?: string;
};

export interface EditorPanelProps {
  invoice: EditorInvoice;
  setInvoice: React.Dispatch<React.SetStateAction<EditorInvoice>>;
  invoiceTotals: InvoiceTotals;
  handleInputChange: (_e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> | ThemedSelectChangeEvent) => void;
  handleItemChange: (_index: number, _field: string, _value: string | number) => void;
  addItem: () => void;
  duplicateItem: (_index: number) => void;
  activeCompany: EditorCompany;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string, _opts?: { settingsTab?: string; force?: boolean }) => void;
  saveToLedger: (_saveAsNew?: boolean, _forceSave?: boolean) => void;
  isSaving: boolean;
  isDirty?: boolean;
  setIsDirty?: React.Dispatch<React.SetStateAction<boolean>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
  undoScanState: Invoice | null;
  setUndoScanState: React.Dispatch<React.SetStateAction<Invoice | null>>;
  showPartyDropdown: string | null;
  setShowPartyDropdown: React.Dispatch<React.SetStateAction<string | null>>;
  showProductDropdown: { index: number; query: string } | null;
  setShowProductDropdown: React.Dispatch<React.SetStateAction<{ index: number; query: string } | null>>;
  dropdownPos: DropdownPos | null;
  setDropdownPos: React.Dispatch<React.SetStateAction<DropdownPos | null>>;
  renderPartyDropdown: (_type: string) => React.ReactNode;
  renderProductDropdown: (_index: number) => React.ReactNode;
  handleLogoUpload: (_e: React.ChangeEvent<HTMLInputElement>) => void;
  handleAttachmentUpload: (_e: React.ChangeEvent<HTMLInputElement>) => void;
  companyTemplates: InvoiceTemplate[];
  currentTemplate: InvoiceTemplate;
  activeTemplateId: string | null;
  moveItem: (_index: number, _direction: 'up' | 'down') => void;
  removeItem: (_index: number) => void;
  handlePartyBlur: (_e: React.FocusEvent<HTMLInputElement>) => void;
  handleRemoveAttachment: (_attId: string) => void;
  updateActiveCompanyFn?: (_fn: (_cur: EditorCompany) => Partial<EditorCompany> | null) => void;
}
