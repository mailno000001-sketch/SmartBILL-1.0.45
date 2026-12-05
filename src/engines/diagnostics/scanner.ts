import { idb, invoicesStore } from '@/services/idb';
import {
  DIAG_ENGINE_VERSION,
  DIAG_SCORE_WEIGHTS,
  DIAG_STATUS_BANDS,
} from './constants';
import type {
  DiagnosticsIssue,
  DiagSeverity,
  HealthReport,
  ScanContext,
} from './types';
import { verifyInvoiceMath, verifyCompanyProfile } from './checks/math';
import {
  verifyInvoiceShape,
  verifyInvoiceReferences,
  verifyFyArchives,
  verifyAuditLog,
} from './checks/integrity';
import { verifyEnvironment } from './checks/environment';
import { setReport, appendEvent, getState } from './store';

export function computeScore(issues: DiagnosticsIssue[]): number {
  let deduction = 0;
  for (const issue of issues) {
    deduction += DIAG_SCORE_WEIGHTS[issue.severity];
  }
  return Math.max(0, Math.round((100 - deduction) * 10) / 10);
}

export function scoreToStatus(score: number, hasBlockingIssues = false): HealthReport['status'] {
  for (const band of DIAG_STATUS_BANDS) {
    if (score >= band.min) {
      if (hasBlockingIssues && band.status === 'excellent') return 'good';
      return band.status;
    }
  }
  return 'poor';
}

export async function loadScanContext(): Promise<ScanContext> {
  let companies: Record<string, Partial<import('@/types').Company>> = {};
  const rawCompanies = await idb.get<unknown>('smartbill_companies');
  if (rawCompanies && typeof rawCompanies === 'object' && !Array.isArray(rawCompanies)) {
    companies = rawCompanies as Record<string, Partial<import('@/types').Company>>;
  } else if (rawCompanies !== null && rawCompanies !== undefined) {
    appendEvent('warn', 'scan', 'COMPANIES_BLOB_CORRUPT', 'The smartbill_companies persisted value is not a valid object — scanning with an empty company map.');
  }
  const rawAudit = await idb.get<unknown>('smartbill_audit_log');
  const auditLog: unknown[] = Array.isArray(rawAudit) ? rawAudit : [];
  const rawFy = await idb.get<unknown>('smartbill_fy_archive_index');
  const fyArchives: Array<{ year: string; ledger?: import('@/types').Invoice[]; counts?: { invoices: number; expenses: number } }> =
    Array.isArray(rawFy) ? (rawFy as typeof fyArchives) : [];
  const invoicesByCompany: Record<string, import('@/types').Invoice[]> = {};
  let invoiceCount = 0;
  let partyCount = 0;
  for (const companyId of Object.keys(companies)) {
    try {
      const invoices = await invoicesStore.loadByCompany(companyId);
      invoicesByCompany[companyId] = invoices;
      invoiceCount += invoices.length;
    } catch (e) {
      invoicesByCompany[companyId] = [];
      appendEvent('warn', 'scan', 'INVOICE_LOAD_FAILED', `Could not read the invoices store for company ${companies[companyId]?.name || companyId}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const inline = Array.isArray((companies[companyId] as { ledger?: unknown[] }).ledger)
      ? ((companies[companyId] as { ledger: import('@/types').Invoice[] }).ledger)
      : [];
    if (inline.length > 0 && invoicesByCompany[companyId].length === 0) {
      invoicesByCompany[companyId] = inline;
      invoiceCount += inline.length;
    }
    const parties = Array.isArray((companies[companyId] as { parties?: unknown[] }).parties)
      ? (companies[companyId] as { parties: unknown[] }).parties
      : [];
    partyCount += parties.length;
  }
  return {
    companies,
    invoicesByCompany,
    auditLog,
    fyArchives,
    stats: { companies: Object.keys(companies).length, invoices: invoiceCount, parties: partyCount, checksRun: 0 },
  };
}

export async function runDiagnosticsScan(reason: 'startup' | 'manual' | 'interval' | 'unlock' = 'manual'): Promise<HealthReport> {
  const startedAt = Date.now();
  const ctx = await loadScanContext();
  const issues: DiagnosticsIssue[] = [];

  let checksRun = 0;
  for (const companyId of Object.keys(ctx.companies)) {
    const company = ctx.companies[companyId];
    issues.push(...verifyCompanyProfile(company, companyId));
    checksRun += 1;

    const invoices = ctx.invoicesByCompany[companyId] || [];
    for (const inv of invoices) {
      issues.push(...verifyInvoiceShape(inv, companyId));
      issues.push(...verifyInvoiceMath(inv, companyId, company));
      checksRun += 2;
    }
    issues.push(...verifyInvoiceReferences(invoices, companyId, company));
    checksRun += 1;
  }

  issues.push(...verifyFyArchives(ctx.fyArchives));
  checksRun += ctx.fyArchives.length;
  issues.push(...verifyAuditLog(ctx.auditLog));
  checksRun += 1;
  const env = await verifyEnvironment(getState().lastCrashMarker);
  issues.push(...env.issues);
  checksRun += 2;
  ctx.stats.checksRun = checksRun;

  const byId = new Map<string, DiagnosticsIssue>();
  for (const issue of issues) {
    if (!byId.has(issue.id)) byId.set(issue.id, issue);
  }
  const deduped = [...byId.values()];

  const score = computeScore(deduped);
  const issueCounts: Record<DiagSeverity, number> = { critical: 0, error: 0, warning: 0, info: 0 };
  for (const issue of deduped) issueCounts[issue.severity] += 1;
  const hasBlockingIssues = issueCounts.critical > 0 || issueCounts.error > 0;

  const report: HealthReport = {
    engineVersion: DIAG_ENGINE_VERSION,
    scannedAt: startedAt,
    durationMs: Date.now() - startedAt,
    score,
    status: scoreToStatus(score, hasBlockingIssues),
    issueCounts,
    issues: deduped,
    stats: ctx.stats,
    autoRepairedCount: 0,
  };
  setReport(report);
  appendEvent(
    issueCounts.critical + issueCounts.error > 0 ? 'warn' : 'info',
    'scan',
    `SCAN_${reason.toUpperCase()}`,
    `Scan complete: score ${score} (${report.status}) — ${deduped.length} issue(s): ${issueCounts.critical} critical, ${issueCounts.error} error, ${issueCounts.warning} warning, ${issueCounts.info} info.`,
    { companies: ctx.stats.companies, invoices: ctx.stats.invoices, durationMs: report.durationMs },
  );
  return report;
}
