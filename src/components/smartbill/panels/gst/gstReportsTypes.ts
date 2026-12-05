import type React from 'react';
import type { AuditAction, Company, InvoiceItem } from '@/types';
import type { Gstr4Result } from '@/utils';

export interface GstSummaryEntry {
  ym: string;
  cgst: number;
  sgst: number;
  igst: number;
  taxable: number;
  grand: number;
  count: number;
  totalTax: number;
}

export interface GstSummary {
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalTax: number;
  totalTaxable: number;
  totalGrand: number;
  totalPaid: number;
  totalOutstanding: number;
  monthlyArr: GstSummaryEntry[];
  invoiceCount: number;
  outputCgst?: number;
  outputSgst?: number;
  outputIgst?: number;
  outputTaxTotal?: number;
  outputPaid?: number;
  outputOutstanding?: number;
  inputPaid?: number;
  inputOutstanding?: number;
  outputTaxable?: number;
  outputGrand?: number;
  outputInvoiceCount?: number;
}

export interface GstFilter {
  year: string;
  quarter: string;
  month: string;
}

export interface PurchaseStats {
  totalPurchases: number;
  totalItcCgst: number;
  totalItcSgst: number;
  totalItcIgst: number;
  totalItc: number;
  totalPaid: number;
  totalOutstanding: number;
  count: number;
}

export type Gstr4OutwardDetail = Gstr4Result['partII']['outwardSupplies']['details'][number];

export type LogAction = (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
export type ShowToast = (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;

export interface GstReportsPanelProps {
  gstSummary: GstSummary;
  gstFilter: GstFilter;
  setGstFilter: React.Dispatch<React.SetStateAction<GstFilter>>;
  gstTab: string;
  setGstTab: React.Dispatch<React.SetStateAction<string>>;
  purchaseStats: PurchaseStats;
  handleToggleItcVerified: (_invId: string, _current: boolean) => void;
  activeCompany: Company;
  showToast: ShowToast;
  navigateTo: (_tab: string) => void;
  logAction?: LogAction;
}

export type { Company, InvoiceItem };
