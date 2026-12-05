# SmartBILL — Diagnostics & Self-Repair Engine (v1.0)

> The app's own doctor. It watches the running application for problems
> (crashes, errors, math drift, data-integrity faults, storage pressure),
> records everything into a downloadable report, and repairs what it safely
> can — automatically for provably-safe fixes, one-click for the rest.

## Where things live

| Thing | Location |
| --- | --- |
| Engine source | `src/engines/diagnostics/` |
| Check modules | `src/engines/diagnostics/checks/` (math, integrity, environment) |
| UI panel | `src/components/smartbill/panels/DiagnosticsPanel.tsx` (tab id `diagnostics`) |
| Boot provider | `src/components/smartbill/DiagnosticsProvider.tsx` (mounted in SmartBillApp) |
| Tests | `src/__tests__/engine/diagnostics/` |
| Persisted state | IDB key `smartbill_diagnostics_v1` (single KV blob) |
| Crash mirror | localStorage `smartbill_diag_pending_crash` (synchronous — survives hard crashes) |
| Session heartbeat | localStorage `smartbill_diag_session` (clean-exit marker) |

## Architecture

```
                       ┌──────────────────────────┐
 window.onerror ──────►│ capture.ts               │──► event log (store.ts ring buffer)
 unhandledrejection ──►│  + React boundaries      │──► logger.error (redacted app log)
 ErrorBoundary etc. ──►│  + localStorage mirror   │──► pending-crash marker (issue)
                       └────────────┬─────────────┘
                                    │ init: reconcile last session's crash
                                    ▼
 ┌───────────────┐   ┌──────────────────────────┐   ┌──────────────────────┐
 │ scanner.ts    │──►│ checks/                  │──►│ HealthReport         │
 │ loads IDB     │   │  math.ts      (totals)   │   │  score 0–100 + issues│
 │ companies +   │   │  integrity.ts (refs/shape)│   │  persisted in store  │
 │ invoices +    │   │  environment (quota/crypto)  │ └──────────┬───────────┘
 │ audit + FY    │   └──────────────────────────┘              │
 └───────────────┘                                           ▼
                                   ┌──────────────────────────────┐
                                   │ repair.ts (REPAIR_REGISTRY)  │
                                   │  safe:true  → auto-repair    │
                                   │  safe:false → panel button   │
                                   └──────────────┬───────────────┘
                                                  ▼
                                   ┌──────────────────────────────┐
                                   │ exporter.ts                  │
                                   │  JSON bundle + logs CSV      │
                                   └──────────────────────────────┘
```

## What gets checked

**Math (`checks/math.ts`)** — every invoice is re-run through the canonical
`getInvoiceTotals` engine:

| Code | Meaning |
| --- | --- |
| `MATH_LOCK_DRIFT` | Locked grand total ≠ recomputed line-item total (> ₹0.011) |
| `MATH_NEGATIVE_PAID` | Persisted `amountPaid < 0` (runtime masks it; the record is wrong) |
| `MATH_OVERPAID` | Paid > total + TDS (info — tracked as advance credit) |
| `MATH_ROUNDOFF_DRIFT` | Stored round-off ≠ recomputed round-off (> ₹0.051) |
| `MATH_LINE_ANOMALY` | Negative qty/price (outside return doc types), manual-total mismatch |
| `MATH_TAX_SPLIT` | CGST/SGST rates on an inter-state invoice (or IGST intra-state) |
| `COMPANY_GSTIN_INVALID` | Company GSTIN fails format/checksum validation |

**Integrity (`checks/integrity.ts`)**:

| Code | Meaning |
| --- | --- |
| `SHAPE_INVALID_ITEMS` | `items` is not an array (invoice bills ₹0) |
| `SHAPE_MISSING_ID` | Invoice record has no id |
| `SHAPE_INVALID_TX_TYPE` | Unknown transactionType value |
| `DUP_INVOICE_NUMBER` | Same number used by 2+ records (GST requires unique) |
| `ORPHAN_PARTY_REF` | `partyId` points at a party that no longer exists |
| `DATE_INVALID` / `DUE_BEFORE_DATE` | Impossible chronology |
| `FY_COUNT_MISMATCH` | FY archive counts ≠ actual ledger length |
| `AUDIT_LEGACY_ENTRIES` | Pre-hash-chain audit entries (informational) |

**Environment (`checks/environment.ts`)**: storage quota ≥ 85 %, IndexedDB
availability, WebCrypto availability, app-log buffer near cap.

**Crash (`capture.ts`)**: uncaught errors, unhandled rejections, React
boundary crashes, and abnormal session exits (force-kill/OOM — detected via
the `pagehide` clean-exit heartbeat).

## Health score

`100 − Σ(severity weight × issue)` — weights: critical 15, error 8,
warning 3, info 0.5. Status bands: ≥ 90 excellent, ≥ 75 good, ≥ 50 fair,
below that poor.

## Repair safety model

- **`safe: true` handlers** (auto-applied at startup when auto-repair is on):
  `NORMALIZE_SHAPE`, `FIX_TX_TYPE`, `FIX_DATE`, `FIX_DUE_DATE`,
  `CLEAR_PARTY_REF`, `FY_RECOUNT`, `ACK_CRASH` — idempotent normalizations
  that can never destroy user-entered business data.
- **`safe: false` handlers** (explicit click only — expected/actual values
  shown first): `RECALC_LOCK`, `CLAMP_PAID`, `DEDUPE_INVOICE_NO`.
- Everything else registers `null` → surfaced as "manual fix" guidance.

Repairs re-load each invoice fresh from the `invoices` IDB store (never the
scanner's snapshot), write back through `invoicesStore.save`, and bump
`dataVersion` — the panel then offers a one-click reload so every view
re-reads the corrected data.

## Lifecycle

1. `DiagnosticsProvider` mounts → `engine.init()`:
   loads persisted state, installs global hooks, reconciles last session's
   crash markers, writes the session heartbeat.
2. Idle scan (`requestIdleCallback`, 4 s timeout) runs the full check suite,
   then the auto-repair pass (safe fixes only).
3. Interval re-scan every 15 min (configurable 5–60).
4. `pagehide`/`beforeunload` flips the clean-exit heartbeat.

## Exports

- **Download Report (JSON)** — full bundle: app + engine metadata, health
  report, all issues, engine event log, the app logger's warn/error entries
  (redacted), storage estimate. Schema `smartbill-diagnostics-report-v1`.
- **Download Logs (CSV)** — engine events (timestamp, level, source, code,
  count, message, context) + the app log entries.

## Panel

Sidebar → System → **Diagnostics & Repair** (tab id `diagnostics`, also in
the Ctrl+K command palette). Health score card, issue summary, engine
settings (auto-scan / auto-repair / interval), severity-sorted issue list
with per-issue Repair buttons + Repair All, post-repair reload banner, and
a filterable event-log viewer.

## Conventions

- English only (AGENTS.md Rule 1). All engine modules are TypeScript strict,
  browser-only, and never import React.
- The engine must never break the app it diagnoses: every hook is wrapped,
  every listener idempotent, every failure logged-and-swallowed.
- Issue ids are deterministic (`code:entityId:companyId`) so repairs and UI
  state survive re-scans.
