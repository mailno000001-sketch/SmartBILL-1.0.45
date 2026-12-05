
import type { Invoice, Company, InvoiceTotals } from '@/types';

export type DiagSeverity = 'critical' | 'error' | 'warning' | 'info';

type DiagCategory = 'math' | 'integrity' | 'storage' | 'crash' | 'environment';

export type DiagIssueCode =
  | 'MATH_LOCK_DRIFT'
  | 'MATH_NEGATIVE_PAID'
  | 'MATH_OVERPAID'
  | 'MATH_ROUNDOFF_DRIFT'
  | 'MATH_LINE_ANOMALY'
  | 'MATH_TAX_SPLIT'
  | 'SHAPE_INVALID_ITEMS'
  | 'SHAPE_MISSING_ID'
  | 'SHAPE_INVALID_TX_TYPE'
  | 'DUP_INVOICE_NUMBER'
  | 'ORPHAN_PARTY_REF'
  | 'DATE_INVALID'
  | 'DUE_BEFORE_DATE'
  | 'FY_COUNT_MISMATCH'
  | 'AUDIT_LEGACY_ENTRIES'
  | 'COMPANY_GSTIN_INVALID'
  | 'STORAGE_QUOTA_HIGH'
  | 'STORAGE_UNAVAILABLE'
  | 'WEBCRYPTO_MISSING'
  | 'LOGGER_BUFFER_NEAR_CAP'
  | 'PENDING_CRASH'
  | 'CRASH_ABNORMAL_EXIT';

export interface DiagEntityRef {
  kind: 'invoice' | 'company' | 'party' | 'fy-archive' | 'audit' | 'session';
  id?: string;
  companyId?: string;
  label?: string;
}

export interface DiagnosticsIssue {
  id: string;
  code: DiagIssueCode;
  severity: DiagSeverity;
  category: DiagCategory;
  title: string;
  detail: string;
  entityRef?: DiagEntityRef;
  expected?: string;
  actual?: string;
  detectedAt: number;
  repairable: boolean;
  repairedAt?: number;
}

type DiagHealthStatus = 'excellent' | 'good' | 'fair' | 'poor';

export interface HealthReport {
  engineVersion: string;
  scannedAt: number;
  durationMs: number;
  score: number;
  status: DiagHealthStatus;
  issueCounts: Record<DiagSeverity, number>;
  issues: DiagnosticsIssue[];
  stats: {
    companies: number;
    invoices: number;
    parties: number;
    checksRun: number;
  };
  autoRepairedCount: number;
}

export type DiagEventLevel = 'info' | 'warn' | 'error';
export type DiagEventSource = 'engine' | 'capture' | 'repair' | 'scan';

export interface DiagEvent {
  id: string;
  timestamp: number;
  level: DiagEventLevel;
  source: DiagEventSource;
  code: string;
  message: string;
  count?: number;
  context?: Record<string, unknown>;
}

export type CrashKind = 'uncaught' | 'rejection' | 'boundary' | 'manual';

export interface CrashMarker {
  kind: CrashKind;
  message: string;
  stack?: string;
  crashedAt: number;
  url?: string;
}

export interface DiagnosticsSettings {
  autoScan: boolean;
  autoRepair: boolean;
  scanIntervalMinutes: number;
}

export interface DiagnosticsState {
  report: HealthReport | null;
  events: DiagEvent[];
  settings: DiagnosticsSettings;
  lastCrashMarker: CrashMarker | null;
  dataVersion: number;
  initializedAt: number | null;
}

export interface RepairOutcome {
  issueId: string;
  code: DiagIssueCode;
  success: boolean;
  message: string;
}

export interface RepairSummary {
  outcomes: RepairOutcome[];
  repaired: number;
  failed: number;
  skipped: number;
  dataVersion: number;
}

export interface ScanContext {
  companies: Record<string, Partial<Company>>;
  invoicesByCompany: Record<string, Invoice[]>;
  auditLog: unknown[];
  fyArchives: Array<{ year: string; ledger?: Invoice[]; counts?: { invoices: number; expenses: number } }>;
  stats: { companies: number; invoices: number; parties: number; checksRun: number };
}

export interface DiagnosticsBundle {
  schema: string;
  generatedAt: string;
  app: {
    version: string;
    buildId: string;
    userAgent: string;
    platform: string;
    url: string;
    online: boolean;
  };
  engine: {
    version: string;
    initializedAt: number | null;
    settings: DiagnosticsSettings;
    dataVersion: number;
  };
  health: HealthReport | null;
  issues: DiagnosticsIssue[];
  events: DiagEvent[];
  loggerEntries: unknown[];
  storage: {
    quotaBytes: number | null;
    usageBytes: number | null;
    usageRatio: number | null;
  };
}

export type { Invoice, Company, InvoiceTotals };
