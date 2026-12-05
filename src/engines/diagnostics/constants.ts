import type { DiagIssueCode, DiagSeverity } from './types';

export const DIAG_ENGINE_VERSION = '1.0.0';
export const DIAG_BUNDLE_SCHEMA = 'smartbill-diagnostics-report-v1';

export const DIAG_STATE_KEY = 'smartbill_diagnostics_v1';
export const DIAG_CRASH_LS_KEY = 'smartbill_diag_pending_crash';
export const DIAG_SESSION_LS_KEY = 'smartbill_diag_session';

export const DIAG_MAX_EVENTS = 600;
export const DIAG_DEDUPE_WINDOW_MS = 5_000;

export const DIAG_DEFAULT_SCAN_INTERVAL_MIN = 15;
export const DIAG_IDLE_SCAN_TIMEOUT_MS = 4_000;

export const DIAG_MATH_TOLERANCE = 0.011;
export const DIAG_ROUNDOFF_TOLERANCE = 0.051;

export const DIAG_QUOTA_WARN_RATIO = 0.85;

export const DIAG_SCORE_WEIGHTS: Record<DiagSeverity, number> = {
  critical: 15,
  error: 8,
  warning: 3,
  info: 0.5,
};

export const DIAG_STATUS_BANDS: Array<{ min: number; status: 'excellent' | 'good' | 'fair' | 'poor' }> = [
  { min: 90, status: 'excellent' },
  { min: 75, status: 'good' },
  { min: 50, status: 'fair' },
  { min: 0, status: 'poor' },
];

export const ISSUE_CODE_META: Record<DiagIssueCode, { severity: DiagSeverity; category: 'math' | 'integrity' | 'storage' | 'crash' | 'environment' }> = {
  MATH_LOCK_DRIFT: { severity: 'error', category: 'math' },
  MATH_NEGATIVE_PAID: { severity: 'error', category: 'math' },
  MATH_OVERPAID: { severity: 'info', category: 'math' },
  MATH_ROUNDOFF_DRIFT: { severity: 'warning', category: 'math' },
  MATH_LINE_ANOMALY: { severity: 'warning', category: 'math' },
  MATH_TAX_SPLIT: { severity: 'warning', category: 'math' },
  SHAPE_INVALID_ITEMS: { severity: 'critical', category: 'integrity' },
  SHAPE_MISSING_ID: { severity: 'critical', category: 'integrity' },
  SHAPE_INVALID_TX_TYPE: { severity: 'warning', category: 'integrity' },
  DUP_INVOICE_NUMBER: { severity: 'error', category: 'integrity' },
  ORPHAN_PARTY_REF: { severity: 'warning', category: 'integrity' },
  DATE_INVALID: { severity: 'warning', category: 'integrity' },
  DUE_BEFORE_DATE: { severity: 'warning', category: 'integrity' },
  FY_COUNT_MISMATCH: { severity: 'warning', category: 'integrity' },
  AUDIT_LEGACY_ENTRIES: { severity: 'info', category: 'integrity' },
  COMPANY_GSTIN_INVALID: { severity: 'warning', category: 'integrity' },
  STORAGE_QUOTA_HIGH: { severity: 'error', category: 'storage' },
  STORAGE_UNAVAILABLE: { severity: 'critical', category: 'storage' },
  WEBCRYPTO_MISSING: { severity: 'warning', category: 'environment' },
  LOGGER_BUFFER_NEAR_CAP: { severity: 'info', category: 'storage' },
  PENDING_CRASH: { severity: 'error', category: 'crash' },
  CRASH_ABNORMAL_EXIT: { severity: 'info', category: 'crash' },
};

export const VALID_TRANSACTION_TYPES = [
  'sale', 'purchase', 'credit_note', 'debit_note', 'purchase_debit_note',
  'quotation', 'challan', 'bill_of_supply',
] as const;

export function makeEventId(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch {  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
