# SmartBILL v29 — Comprehensive Review Report

**Date:** 2026-09-12 · **Scope:** Full-stack review after source extraction into the main project
**Method:** Parallel subagent reviews (architecture, security, quality gates) + browser E2E verification + fix-and-reverify loop
**Verdict:** ✅ Production-healthy. Architecture **8/10**, Security **B+**, Tests **12,203/12,203 green**, zero console errors.

---

## 1. Integration & Verification (all PASS)

| Check | Result |
|---|---|
| Source extraction (519 files) into main project | ✅ Merged; platform infra (Prisma/db/gateway) intact |
| Dependencies (`bun install`) | ✅ 225 packages, incl. @fontsource ×21, exceljs, qrcode, Tauri APIs |
| Dev server (port 3000) | ✅ `GET /` 200, hot-reload clean, no compile errors |
| `tsc --noEmit` | ✅ EXIT 0, zero errors project-wide |
| ESLint (`bun run lint`) | ✅ 0 errors (1,488 warnings — 83% in test files, mostly `no-unused-vars`) |
| Vitest full suite | ✅ **194/194 files, 12,203/12,203 tests** (403s) |
| Browser E2E (agent-browser) | ✅ 9/9 checks: render, 10 panels, invoice create w/ GST math (₹10,000 + CGST 9% + SGST 9% = ₹11,800), GSTIN checksum validation, command palette (Ctrl+K), themes (Win98/XP/Light/Dark), responsive (375px gate → 768px hover-strip → 1440px full), footer pinned, 105/105 network requests 200 |
| `/api/health` | ✅ 200 `{"status":"ok", aiProxy: up, authConfigured: true}` |
| Download page + zip | ✅ `/download.html` 200; zip HEAD 200, 3,136,813 bytes |
| ai-proxy mini-service (port 3001) | ✅ Recreated from client contract (not shipped in zip); health/auth/503/400 paths verified; 5ms latency |

**Integration fixes applied during this review:**
1. Moved `src/app/api/route.ts` → `src/app/api/health/route.ts` (was mounted at `/api`, 404 at `/api/health`); fixed hidden caller `engines/diagnostics/exporter.ts` (was fetching the accidental `/api` mount) + 2 test files.
2. Recreated `mini-services/ai-proxy/` (port 3001, Bun, `bun --hot`) from the contract in `src/services/ai-proxy-client.ts` — secret-gated Gemini/Mistral forwarding, SSRF-safe URL whitelist, constant-time secret compare, 30 req/min/IP rate limit, 25MB cap, 60s upstream timeout, 127.0.0.1-only bind. `.env` + `.env.example` + root `.env.local` (shared secret) created.
3. Restored `public/smartbill-source-v29.zip` (a zip cannot contain itself) → download page + 57 tests fixed.
4. `tsconfig.json` excludes `mini-services/` (separate Bun project) → 2 tsc errors fixed.

## 2. Architecture Review — 8/10

**Map:** offline-first client-heavy SPA; Next.js is a thin shell (SSR off; only CSP proxy + `/api/health` on the server); `SmartBillApp` (1,496 L) owns domain state → 5 typed handler-hook modules → 33 lazy panels behind 61 `PanelErrorBoundary` wraps; debounced IndexedDB persistence with localStorage crash-stash + BroadcastChannel cross-tab `_rev` sync; PostCSS "Auto-Math Engine" enforces the design system at build time; Tauri wraps the standalone server as a verified sidecar.

**Strengths (genuinely senior-grade):**
- Data-integrity engineering: crash-safe split-store migration, write-dedup with version-ref rollback on quota failure, `pagehide` flush registry, correct multi-tab `onversionchange`/`onblocked` handling.
- Documentation-as-architecture: threat models and review-fix provenance comments throughout; docs (MATH-ENGINE.md, DIAGNOSTICS-ENGINE.md, BUILD-WINDOWS.md) match the code.
- Error containment 3 layers deep (global-error → ErrorBoundary → 61 panel boundaries), all routed to a redacting ring-buffer logger + diagnostics engine.
- Performance: 32/33 panels lazy; bounded LRU + WeakMap memoization; 20K-row memoized registers; worker offloading (GST calc, image compression, backup) with idle teardown.
- Type hygiene: strict TS, `ignoreBuildErrors: false` (440 errors were fixed, not suppressed), only 16 `any` in 60,870 non-test lines.
- Test culture: 12,203 tests (2.4:1 test:source ratio), property-based tests (fast-check), coverage thresholds 75/70/75/75.

**Weaknesses (ranked):**
- **H1** `TabContentProps` = 271 fields; 211 props at call site — every feature touches 3–4 files; makes the test suite churn-brittle. *Fix: migrate domain state to zustand slices (only 5 files use the store today); converting 3 domains cuts the interface ~40%.*
- **H2** `SmartBillApp.tsx` 1,496 L, 36 useState / 26 useEffect. *Fix: per-domain state hooks, keep it pure composition.*
- **M1** `usePersistence.ts` 1,168 L orchestrator doing 7 jobs (load/migrate, cross-tab, crash-stash, debounce, quota UX, GDrive, theme bootstrap). *Fix: extract useCrossTabSync / useCrashRecovery / useDataLoader.*
- **M2** Mild utils↔services layer inversion (4 files) + `export *` barrel risk. **M3** `ai-enhancements.ts` (878 L) is pure heuristic logic misplaced in services/. **M4** `tailwind.config.ts` is dead config (Tailwind 4 is CSS-first; content globs point at non-existent dirs). **M5** `scripts/**` unlinted (3,245 L). **M6** ~30 raw `smartbill_*` localStorage literals bypass the `LOCAL_STORAGE_KEYS` registry. **M7** Navigation has 4 reconciled sources of truth (state, store, hash, history).
- **L1–L5** Functions in zustand (documented); 32 `console.*` in services bypassing the redacting logger; dead `STATE_UPDATE` handler; 1 real TODO (GSTR-3B calc to worker); repo-root workspace artifacts.

## 3. Security Review — B+

**Findings (top):**
| Sev | Finding | Fix |
|---|---|---|
| High | `bun audit`: Next.js 16.1.3 critical RCEs (GHSA-p293-qw3h-jr36 Windows-hosted — directly relevant to the Tauri sidecar; GHSA-2xp9-vwfh-vxw4 image-opt RCE w/ AVIF enabled) | Upgrade `next` to patched 16.x |
| High | Sandbox `Caddyfile` `XTransformPort=*` forwards to ANY localhost port — neutralizes the proxy's 127.0.0.1 bind | Restrict matcher to known ports (platform-level change) |
| Med | `NEXT_PUBLIC_AI_PROXY_SECRET` is bundle-public by design (honestly documented) — combined with the open gateway = remote quota-theft path when upstream keys are set | Rotate secret; tighten gateway; cookie-minted session (their own proposal) |
| Med | Unused `next-auth@4.24.13` carries a critical advisory | Remove or upgrade |
| Med | Admin gate = sessionStorage flag; RBAC UX-only (both honestly documented) | Derive flag from a PBKDF2 MAC; WebAuthn for real admin |
| Med | API keys plaintext in IDB; default backups plaintext JSON | Opt-in encryption (primitives already exist in crypto.ts) |
| Low | No Host validation in ai-proxy (DNS-rebind); spoofable rate-limit headers on loopback; Tauri CSP `unsafe-inline`; dev `frame-ancestors` loose; unkeyed audit hash chain | See detail in review notes |

**Done right (keep):** honest written threat models; per-request CSP nonce (no `unsafe-inline` in script-src); PBKDF2-600K/AES-GCM with fresh IVs + versioned headers; prototype-pollution stripping at every ingest boundary; AI pipeline defense-in-depth (`<DOC>` delimiters → prompt-injection guard → Zod → GSTIN checksum → sanitize → scan-audit); SSRF-safe webhook validation (HTTPS-only, IP-range blocks); Tauri capability minimization + sidecar identity scheme; API keys excluded from crash-stash; passwords stripped from all backups.

**Verified non-findings:** no hardcoded secrets; no XSS sink with user data (3 `dangerouslySetInnerHTML` sites all static); no open redirect (hash whitelist); CSV formula injection guarded (OWASP tab-prefix); no prototype pollution from LLM JSON; no SSRF via model/endpoint names (regex + fixed upstreams).

## 4. Quality Metrics

| Metric | Value |
|---|---|
| TS/TSX files (src / test) | 246 / 194 |
| Lines (src / test) | 60,870 / 148,279 |
| Largest files | gst-returns.ts 1,737 · SmartBillApp.tsx 1,496 · TabContent.tsx 1,349 · usePersistence.ts 1,168 |
| TODO/FIXME (non-test) | 9 matches, 1 actionable |
| `any` (non-test) | 16 |
| `console.*` in services | 32 (components: 0) |
| Cross-layer violations | services→components: 0; engines→app: 0 |

## 5. Recommendations (priority order)

1. **Upgrade `next`** to the patched 16.x release (2 critical RCEs; the Windows sidecar makes GHSA-p293 deployment-relevant). Owner decision — coordinate with the zip-packaging procedure (AGENTS.md Rule 4).
2. **Remove or replace `next-auth`** (unused; critical advisory).
3. **Tighten the gateway** `XTransformPort` matcher to an explicit port allowlist (platform-level; coordinate with sandbox tooling first).
4. **Rotate the AI proxy secret** after gateway tightening; keep upstream keys unset until then.
5. **Refactor H1/H2** (zustand domain slices) and **M1** (split usePersistence) — the two structural debts that tax every future feature.
6. Sweep raw `smartbill_*` localStorage literals into `LOCAL_STORAGE_KEYS` (M6); deep-import logger to break the utils↔services cycle (M2); move `ai-enhancements.ts` to utils (M3); delete dead `tailwind.config.ts` (M4).
7. Optional: opt-in API-key encryption at rest; add `Cross-Origin-Opener-Policy: same-origin`; hash the Tauri loading-page inline script.

## Appendix — Environment Notes

- The ai-proxy mini-service was **not shipped in the zip** (a zip cannot carry the very services it documents); it was recreated from `src/services/ai-proxy-client.ts`'s contract. Keys are intentionally unset → AI calls fall back to direct mode in dev, by design.
- Sandbox ops quirks discovered: (a) shell sessions die on any `/dev/*` redirect — use /tmp files; (b) plainly-spawned background processes are SIGKILLed when the spawning command ends — use the double-fork pattern `( ( setsid cmd … & ) ; exit 0 )`; (c) heredoc appends to worklog.md are filtered — use the Edit tool.
- Version note: `/api/health` reports `version 0.2.1` because the running dev server was started before the package.json merge (0.4.0); cosmetic, resolves on next server restart.

---

## v35 Remediation Addendum (2026-11) — REMEDIATION P1–P5

This cycle executed the full remediation plan derived from the v34 review
(8.2/10). Everything below landed with all gates green: `tsc --noEmit`
clean, ESLint 0 errors, full vitest suite passing.

### P1 — Security & delivery (the #1 recommendation, actioned)
- **`next` upgraded 16.1.3 → 16.4.6** — both critical RCEs
  (GHSA-p293-qw3h-jr36, GHSA-2xp9-vwfh-vxw4) eliminated; `bun audit`
  reports **0 advisories on `next`**. Related runtime deps bumped to their
  patched releases (`sharp` 0.35.5, `zod` 4.6.6).
- **CI quality gate added** (build-windows.yml): an ubuntu job runs
  `tsc` + `eslint` + the full 12k-test suite + the WCAG contrast audit
  BEFORE the Windows build spends a single runner-minute; all actions
  pinned to commit SHAs; top-level `permissions: contents: read`.
- **Dependency prune**: ~25 unused runtime deps removed (next-auth — with
  its advisory — @dnd-kit/*, framer-motion, uuid, @tanstack/react-query +
  react-table, next-intl, @mdxeditor, react-markdown, react-syntax-
  highlighter, tailwindcss-animate, @reactuses/core, prisma/@prisma/client,
  plus the radix packages behind 47 deleted unused shadcn ui files).
  Dead `tailwind.config.ts` (v3-style, inert) deleted; `date-fns` +
  `@radix-ui/react-icons` hints dropped from next.config.ts.
- **proxy.ts hardening**: the `/__sb_identity` echo now requires the token
  in an `x-sb-identity` request header (constant-time compare) — a local
  process can no longer read the token and impersonate the sidecar; the
  Rust probe (lib.rs) sends the header. Prod `frame-ancestors` no longer
  bakes the sandbox preview origin into the shipped product.
- **Tauri CSP**: the desktop-loading.html inline script is pinned by
  sha256 hash — `'unsafe-inline'` removed from script-src; dead `wix`
  block deleted; a self-verifying test keeps the hash in lockstep with the
  page.

### P2 — GST engine correctness (review Task 4-a findings)
- RCM **sale** journal entries no longer book output tax (recipient
  self-accounts) — trial balance balanced for RCM sales AND credit notes.
- Composite/mixed-supply recompute now applies the same inter-state
  CGST↔IGST coercion as the main path (shared `_coerceItemTaxHeads`
  helper); the gstInclusive × composite interaction preserves the
  principal supply's rate (extraction runs once over the whole gross).
- Minors: logger clear()/flush race (generation counter), direct-mode
  `resp.ok` checks, search-index normalization parity, itc-reversal
  `getCachedTotals` fallback, HSN `!== 0` predicate alignment, backup
  deletion-queue retry-on-failure, GSTR-1 `pos`/`fp` emit warnings instead
  of portal-rejecting values.
- **Property-based tests extended** beyond the engine: GSTR-1 B2B row
  fidelity + money conservation, Rule 42 proportionality/bounds/clamp;
  PostCSS PASS-5 tie-break order-independence pinned.

### P3 — Frontend truthfulness, a11y, dead code
- Mobile narrow-viewport block is now **dismissible** ("Continue anyway",
  session-scoped) — the PWA build is usable on phones below 640px.
- Command palette "AI: overdue invoices" now **actually applies** the
  parsed status filter (store `pendingLedgerStatus` → ledgerFilter).
- **Production toast bridge**: RBAC denials / undo failures / audit-persist
  failures dispatch `sb:toast` CustomEvents (data-only, no window globals)
  — no longer silent in production.
- Combobox options are no longer Tab stops (tabIndex={-1} + arrow keys);
  status-bar hit targets ≥32px; **ModalsPanel's 9 modal shells migrated
  onto the shared Modal** (portal + focus trap + body-scroll lock +
  aria-hidden main) with a single Escape coordinator; bulk PDF export
  renders all selected invoices into ONE print window.
- Dead-prop sweep: `visibleLedgerCount`, `pageLoading` (7-panel chain),
  `tabHistory`, `onSort`/`isDirty` vestigial props removed.
- 4 new test suites: CommandPalette, toastBridge, Clock, ShortcutsHelp.

### P4 — Architecture (partial, by scope guard)
- **TabContent registry**: the 31 hand-written conditional JSX blocks
  became a data-driven `PANEL_REGISTRY` (30 entries; scan/scanned_drafts
  share one) — `definePanel<C>` contextually types each `getProps` against
  the panel's REAL props interface, preserving the old compile-time
  guarantees; the render body is now a 15-line lookup. TabContent:
  1,335 → ~970 lines.
- **NOT done this cycle** (documented honestly): the Zustand domain-slice
  extraction from SmartBillApp (H1) — state ownership stays in the shell;
  the prop surface is unchanged. The registry makes that extraction
  cleanly separable future work.

### P5 — Hygiene & release
- ESLint now covers `scripts/**` (node-oriented override; was fully
  ignored); .gitignore bare `test`/`prompt` entries scoped to root;
  package.json renamed `smartbill` + `typecheck` script + `engines`;
  `/api/health` reads the real version from package.json (standalone
  server used to report 0.0.0); BUILD-WINDOWS.md examples refreshed to
  the current build; packaging-artifact tests self-skip in environments
  without the delivery zip (CI) instead of failing.

## v36 Remediation Addendum (2026-11) — the 10/10 pass (P6)

Scope: fixes only, no new user-facing features — plus the one deployment
component the app documented but never shipped (see 1c).

### 1. Correctness — property-based testing found 4 real bugs (all fixed)
The accounting layer (double-entry journals — the foundation of the trial
balance, GST ledger and filing) had only hand-picked fixtures. A fast-check
property suite (`src/__tests__/utils/accounting.property.test.ts`, 450+
randomized runs × 4 invariants: per-entry balance, trial-balance
equilibrium, Output-account closure, GST-Payable netting) found:

- **Journal-cache staleness**: `ledgerChecksum` hashed only
  id/invoiceNumber/_rev/_totals — `GstPayment` has none of those, so its
  checksum was length-only. Editing a payment's amount (same count)
  returned STALE cached journals; the same hole covered in-place edits of
  `amountPaid`, `date`, `paymentMode`, `paymentDate`, `transactionType`.
  All journal-visible fields are hashed now (regression-tested).
- **Credit-note / purchase-debit-note round-off direction**: positive-qty
  reversal entries kept the SALE direction for the Round-off line,
  unbalancing every such entry by 2×|roundOff| (e.g. ₹1 @ 28% → ₹0.56
  imbalance). Direction is now keyed on the sign of grandTotal (mirror for
  positive-qty, original direction for negative-qty). The unit tests that
  pinned the old behavior were corrected and now also assert entry
  balance — their missing balance assertion is why the bug survived.
- **Cross-head ITC misattribution**: the filing close entry credited
  `Input <head>` with the setoff helper's per-OUTPUT-head `itcUsed` —
  IGST credit used against CGST output credited Input CGST (often zero),
  leaving phantom negative Input balances. The close entry now derives
  per-INPUT-head consumption from `closingItc`.
- **RCM purchase-debit-note self-charge**: reversing an RCM purchase
  reversed the Input claim but NOT the Output self-charge — unbalanced by
  the full tax amount, plus phantom output liability. Both sides reverse
  now.

Also fixed en passant: 3 toast-bridge resilience tests registered REAL
throwing jsdom listeners, which jsdom reports as uncaught exceptions —
vitest counted them as unhandled errors and `bun run test` exited 1 (a
false CI failure). They now exercise the same bridge try/catch via a
throwing `dispatchEvent` spy. **Full suite: 200 files, 12,301+ tests,
0 failures, 0 unhandled errors, exit 0.**

### 2. Delivery & infrastructure
- **ai-proxy mini-service shipped** (`mini-services/ai-proxy/`): the
  client contract (`src/services/ai-proxy-client.ts`) and `/api/health`
  both reference a proxy on port 3001 that was never built — `/api/health`
  reported 503 degraded forever. The service implements the documented
  contract (health liveness + authConfigured, constant-time shared-secret
  auth, strict target/model/endpoint whitelists, 503-on-missing-key,
  429 rate limit with Retry-After, 20 MB body cap, preflight refusal,
  loopback-only bind). Verified end-to-end through the gateway:
  200/401/503/400/403/404/429 all behave per contract; `/api/health` is
  200 "ok" with aiProxy up.
- **Lint warning ratchet** (`scripts/lint-ratchet.ts` + `.lint-ratchet.json`
  + CI step): the accepted-warnings policy now has a guardrail — the count
  can only go DOWN. Baseline 1526 → 1522 after the decomposition pass
  (tightened, not bumped).
- **axe-core audit suite** (`src/__tests__/a11y/axe-audit.test.tsx`):
  the full SmartBillApp shell, the CommandPalette overlay and the shared
  Modal render with ZERO axe violations at any severity (jsdom can't
  evaluate color contrast — that stays enforced by `audit:contrast`).
  The audit runs in CI via the normal test suite.

### 3. Architecture (continuation of P4)
- God-shell decomposition continued with four behavior-identical
  extractions: `useRuntimeSnapshot` (P-08 lazy search-records + P-12
  aggregate reuse, verbatim), `useGlobalErrorToasts`,
  `usePanelFocusAnnouncement`, `useExpenseHandlers`. Shell:
  1,492 → 1,321 lines; three orphaned imports removed. The shell remains
  the composition root (state ownership + wiring) — the deeper Zustand
  slice extraction stays cleanly separable future work, as noted in P4.

## v37 Addendum (2026-11-11) — AI model refresh: the scanner was calling dead endpoints

### 1. Critical finding: the default AI scan model had been dead for 5 months

Verified against the live provider documentation on 2026-11-11:

- **`gemini-2.0-flash`** — the scanner's DEFAULT model (the `auto`
  fallback and `extractWithGeminiDirect`'s default parameter) — was
  **shut down by Google on 2026-06-01**. Every default-path scan since
  June has been hitting a retired endpoint.
- **`gemini-2.0-flash-lite`** — shut down the same day.
- **`gemini-2.5-flash` / `gemini-2.5-pro`** — deprecated; "no longer
  available to select in AI Studio", and on **2026-12-01** all API
  requests auto-route to successors.
- **Mistral**: OCR 4.0 retired 2026-09-30 (replaced by OCR 4.1);
  Mistral Small 3.2 retired 2026-07-31 (replaced by Small 4). The
  `-latest` aliases moved on underneath the app.

### 2. The fix — current-generation lineup (all ids verified against
the provider model catalogs, 2026-11-11)

| Slot | Old (dead/deprecated) | New |
|---|---|---|
| Most accurate | gemini-2.5-flash | **gemini-3.8-flash** (free tier) |
| Best | gemini-2.5-pro | **gemini-4-carbon** (paid) |
| — new slot — | — | **gemini-4-argon** (paid) |
| Fast / auto-fallback / direct default | gemini-2.0-flash(-direct) | **gemini-3.6-flash** |
| Fastest | gemini-2.0-flash-lite | **gemini-3.5-flash-lite** |
| OCR | mistral-ocr-latest | **mistral-ocr-4-1** ($4/1000 pages) |
| OCR chat pass | mistral-small-latest | **mistral-small-2603** ($0.15/$0.60 per M) |

- **Legacy-id normalization** (`LEGACY_SCAN_MODEL_REPLACEMENTS` in
  `scanHandlers.ts`): stale ids map to Google's OFFICIAL successors
  (2.0-flash → 3.6-flash, 2.0-flash-lite → 3.1-flash-lite, 2.5-flash →
  3.5-flash-lite, 2.5-pro → 3.8-flash) before dispatch AND before usage
  recording — a session that spanned the update can never reach a dead
  endpoint or mis-attribute its cost record.
- **`AI_MODEL_PRICING` refreshed** (current published rates) with the
  scheduled increases documented: Gemini 4 intro $2.00/$10.00 doubles on
  2026-11-30; Gemini 3.8/3.6-flash promo $0.75/$3.75 rises on
  2026-12-31. Legacy keys retained so historical usage records keep
  pricing at the rates that were current when the calls were made.
- Auto-Select chain: 3.8-flash → 3.6-flash → mistral-ocr (best-first
  order preserved).

### 3. v36 tsc regression fixed

The v36 axe-audit suite shipped with 3 TypeScript errors
(`AxeResults` imported from `jest-axe`, which does not export it).
Fixed: `@types/jest-axe` added and the type derived via
`Awaited<ReturnType<typeof axe>>` (the nested axe-core typings inside
@types/jest-axe version-mismatch the project's axe-core, so a direct
`import type { AxeResults } from 'axe-core'` fails TS2322). `tsc
--noEmit` is 0 errors again — matching what the v36 release claim
should have been.

### 4. Gates (v37)

- `tsc --noEmit`: **0 errors** (includes the v36 fix above)
- `eslint .`: 0 errors, 1522 warnings — **ratchet PASS** (baseline 1522)
- Full suite: see BUILD-VERSION release notes for this build.

---

## v38 Addendum (2026-11-20) — the extraction-merge repair: finishing the lost v35 security work

**Context.** Re-review of the tree after the 1.0.3 zip was extracted
into the main project found the v35 security remediation was **only
partially present**: `next.config.ts` carried the v35 comment trail,
but `package.json` had regressed to the pre-prune dependency list (the
platform scaffold merge had won). This cycle re-applied and re-verified
that work. Scope guard: **fix/repair only — zero new features.**

### 1. Dependency security repair (the #1 gap)

- **`next` 16.1.3 → 16.4.6** — eliminates all 4 critical RCEs
  (GHSA-p293-qw3h-jr36 Windows-hosted, GHSA-2xp9-vwfh-vxw4 AVIF,
  GHSA-2464-fhr4-w9xw SVG, GHSA-673q-mjm6-r5xr `use cache`) plus the
  image-optimization SSRF and Server-Actions DoS highs.
- **`zod` 4.3.5 → 4.6.7** (high: oversized-collection memory
  exhaustion, GHSA-mrhx-c7xc-m3w5).
- **`sharp` 0.34.3 → 0.35.5** (high: libvips CVE-2026-33327/33328/
  35590/35591, libheif, librsvg).
- **`next-auth` removed** (critical advisory GHSA-7rqj-j65f-68wh; the
  package had **0 imports** — SmartBILL's admin gate predates it and
  never used it).
- **30 unused direct dependencies removed** after an import-graph audit
  (each verified 0 imports in src/ excluding tests): 27 `@radix-ui/*`,
  `framer-motion`, `@dnd-kit/*`, `@tanstack/react-query` +
  `react-table`, `@mdxeditor/editor`, `react-markdown`,
  `react-syntax-highlighter` (kills the prismjs advisory chain),
  `next-intl` (open-redirect + prototype-pollution advisories),
  `sonner`, `next-themes`, `tailwindcss-animate`, `@reactuses/core`
  (kills the js-cookie advisory), `date-fns`, `uuid`, `cmdk`,
  `embla-carousel-react`, `vaul`, `input-otp`, `react-day-picker`,
  `react-resizable-panels`, `react-hook-form`, `@hookform/resolvers`,
  `z-ai-web-dev-sdk` (root only — the ai-proxy mini-service keeps its
  own). 76 → 40 production dependencies. **Kept:** the platform's
  `prisma`/`@prisma/client` scaffold + `src/lib/db.ts` (platform
  infrastructure, unused by the offline-first app, zero direct
  advisories — documented trade-off, see below).
- **Transitive-chain overrides** (all patch-level or verified by
  running the consumers): `postcss` 8.5.33 (arbitrary-.map-file read),
  `nanoid` 3.3.20, `source-map-js` 1.2.4 (event-loop DoS),
  `baseline-browser-mapping` 2.11.39, `defu` 6.1.7 (prototype
  pollution), `effect` 3.22.5 (ReDoS — prisma CLI verified working),
  `deepmerge-ts` 8.0.2 (stack exhaustion — `prisma version` verified),
  `lodash` 4.18.1 (`_.template` injection + `_.unset` proto pollution —
  Dashboard charts re-verified rendering in-browser).
- **Audit result: 111 vulnerabilities (5 critical, 58 high) → 33 (0
  critical, 22 high)**; of the remaining, the production-reachable set
  is exactly three groups, each analyzed and accepted:
  1. `minimatch@3.1.2` + `brace-expansion@1.1.12` under
     `exceljs → archiver → archiver-utils → glob` — **never
     `require`d at runtime** (archiver-utils' code does not reference
     glob; the dependency is vestigial), and archiver's `.glob()` is
     never called with user-controlled patterns. Dead weight only.
  2. `uuid@8.3.2` under exceljs — advisory affects v3/v5/v6-with-`buf`;
     exceljs calls v4 without `buf`. Unreachable code path.
  3. `js-yaml`/`minimatch`/`brace-expansion` under eslint/vitest —
     dev-tool chains processing this repo's own files, not shipped.
  Forcing flat overrides for (1) would downgrade `minimatch` across
  majors inside the working Excel-export chain (recharts/lint consumers
  too) — risk without benefit; documented instead. Bun 1.3.14 does not
  support nested overrides (verified), and `bun patch` of a dependency
  range does not re-drive lockfile resolution (verified) — both
  mechanisms were tested before accepting the residuals.

### 2. Dead-code removal (verified 0 references each)

- **51 unused shadcn `ui/` component files deleted** — the app uses its
  own `Common/` library; the only non-ui import of `components/ui/*`
  was a self-contained dead chain (`use-toast.ts` → `ui/toast` ←
  `ui/toaster`, itself imported by nothing).
- `src/hooks/use-toast.ts`, `src/hooks/use-mobile.ts` (0 importers).
- `tailwind.config.ts` — inert v3-style config (Tailwind 4 is
  CSS-first; no `@config` directive anywhere) whose only live reference
  was the removed `tailwindcss-animate` import.
- Platform scaffold deliberately **kept**: `src/lib/db.ts`,
  `prisma/`, `db/` (see trade-off above).

### 3. Delivery repair

- **`public/SmartBill 1.0.3.zip` was missing** (AGENTS.md Rule 4
  requires both `public/` + `upload/` mirrors; the download README
  points the owner at `public/`). Re-packaged at the SAME version
  (idempotent `bun run package:source`, no version bump — no packaging
  was requested): both mirrors now exist (3,159,205 bytes — smaller
  than the pre-fix zip thanks to the dead-code removal) and contain the
  remediated source. Verified: `GET /SmartBill%201.0.3.zip` → 200 full
  body; legacy `/smartbill-source-v37.zip` → 307 redirect to the live
  zip.
- `software/` view regenerated (`bun run software:sync`, 488 files).

### 4. Gates (v38) — all re-run after the changes

- `tsc --noEmit`: **0 errors**
- `eslint .`: **0 errors**, 1520 warnings — ratchet PASS and baseline
  **tightened 1530 → 1520**
- Full vitest suite: **201 files, 12,247 passed, 69 skipped, 0
  failures, exit 0**
- `audit:contrast`: **all themes pass WCAG AA** (15/15 pairs)
- `audit:math`: 18/18 layout primitives intact
- Browser E2E (agent-browser, Next 16.4.6): app renders with zero
  console/page errors; invoice golden path re-verified (₹10,000 + CGST
  ₹900 + SGST ₹900 = ₹11,800, save → "1 invoice · ₹11,800 due" →
  Sales Register row correct); **Dashboard recharts charts render with
  lodash 4.18.1**; **Excel export produces a valid xlsx** (zip
  integrity OK, 16 entries, Excel-2007+ magic) — the archiver chain is
  healthy; themes Win98/XP/Light/Dark apply (class + computed font
  verified); command palette navigates; the app's own **Diagnostics
  full scan: health score 100, "No issues found"**.
- `/api/health`: 200 ok, aiProxy up.
- Git checkpoint committed per Rule 6 (56 files) with both zips staged
  per Rule 4.

### 5. Honest notes

- The v35 addendum above described work that was **not present in this
  tree** at v38 start (only its next.config.ts comments survived the
  extraction merge). v38 re-applied it and re-verified every gate from
  scratch rather than trusting the addendum's claims.
- The lint-warning count moved 1530 → 1520 because deleting the dead
  ui/hooks files removed their warnings; no suppressions were added.
- No version bump and no new features, per the owner's instruction and
  AGENTS.md Rule 3.

### 6. Loop 2 — three more bugs found by browser E2E (all fixed)

The owner requested continuous fix-until-clean looping. A second
verification loop over the freshly-remediated tree found and fixed:

1. **Narrow-gate stacking-context trap** (`AppBanners.tsx`). The
   blocking narrow-viewport overlay rendered inline inside the main
   content pane — whose wrapper (`div.flex-1.min-h-0.overflow-hidden`,
   position:relative z-index:20) creates a stacking context — trapping
   the overlay's z-100 BELOW shell-level z-90 overlays. Reproduced at
   375px on a fresh session: the Welcome Tour modal painted on top of
   the "Continue anyway" button, making it unclickable until the tour
   was dismissed. Fixed by rendering the blocking overlay through a
   body-level `createPortal` (the same pattern as the shared Modal);
   verified in-browser that the button is now the topmost element at
   its click point and dismissal works. The dismissed-state slim banner
   stays inline by design (non-modal chrome).
2. **Test-infra portal teardown order** (`src/__tests__/setup.ts`). The
   global afterEach wiped `document.body` BEFORE RTL's auto-cleanup
   could unmount React trees (setup hooks register first), so any
   body-level portal made cleanup throw
   `NotFoundError: The node to be removed is not a child of this node`
   and vitest failed the whole file. The wipe predated the app's portal
   usage, so nothing had tripped it; the new portal exposed it. Fixed
   by calling `cleanup()` before the wipe — which also improves
   isolation (unmount-time storage writes now happen before the storage
   clear instead of bleeding into the next test).
3. **Nonexistent-party statement** (`LedgerPanel.tsx`). "Generate
   Statement" accepted free text: typing "Acme" without selecting
   "Acme Corp" from the dropdown produced an official-looking ₹0.00
   STATEMENT OF ACCOUNT addressed to a party that does not exist (the
   preview falls back to a name-only profile for unknown names). Fixed
   by validating against ledger parties ∪ saved party profiles: exact
   case-insensitive match passes (normalized to canonical casing), a
   single unambiguous substring match auto-selects, anything else is
   refused with an actionable toast; saved-but-transactionless parties
   remain valid. Verified in-browser: "Acme" now auto-selects "Acme
   Corp" and shows the correct ₹6,800.00 outstanding.

   Loop-2 gates: tsc 0 errors · eslint 0 errors (ratchet PASS 1520) ·
   full suite **201 files, 12,314 passed, 3 skipped, 0 failures** —
   note the passed count rose from 12,247 because the 66
   packaging-artifact tests that had been silently self-skipping (the
   public zip mirror was missing before the v38 delivery repair) now
   run and pass. Both fixes carry regression tests (1 + 6 new tests).

---

## v40 Addendum (2026-11-20) — the 1.0.4 extraction-release cycle

**Context.** The owner uploaded `SmartBill 1.0.3.zip` and requested:
extract into the main project → review and fix everything → update the
zip with a version. Scope guard: extraction, verification, and
packaging only — the 1.0.3 tree shipped healthy, so this cycle applied
zero code fixes (every gate was green on first run).

### 1. Extraction & integration (all verified)

| Step | Result |
|---|---|
| Rollback point committed (Rule 6) before touching the tree | ✅ |
| Scaffold app files removed (src/, configs, tailwind.config.ts, unused ui/ hooks already pruned at v38); platform infra kept (Caddyfile, prisma/, db/, .env, .zscripts, examples/, tests/, skills/) | ✅ |
| 1.0.3 tree extracted over the root; `bun install` 286 pkgs (next 16.4.6, zod 4.6.7) + ai-proxy deps | ✅ |
| Shared AI-proxy secret generated → root `.env` (`NEXT_PUBLIC_AI_PROXY_SECRET`) + `mini-services/ai-proxy/.env` (`SMARTBILL_PROXY_SECRET`); upstream keys intentionally unset (local-model backend) | ✅ |
| `bun run db:push` (platform Prisma scaffold, in sync) | ✅ |
| Dev server (3000) + ai-proxy (3001) started via setsid double-fork | ✅ |

### 2. Gates — green on first run, no fixes required

- `tsc --noEmit`: **0 errors**
- `eslint .`: **0 errors**, 29 warnings — ratchet PASS (baseline 29; the
  v39 fix-everything pass had already collapsed 1520 → 29 via the
  unused-vars codemod, exhaustive-deps repair and tests-scoped any
  policy, per .lint-ratchet.json)
- Full vitest suite: **201 files, 12,254 passed, 69 skipped, 0
  failures, exit 0** (307s)
- `audit:math` / `audit:contrast`: unchanged from v38 (enforced by CI)

### 3. Browser E2E (agent-browser, Next 16.4.6 dev) — 11/11 checks

App renders with **zero console errors/warnings**; welcome tour
dismissible; invoice golden path (₹10,000 + CGST 9% + SGST 9% = Grand
Total ₹11,800.00, Party Name + Place-of-Supply required-field toasts
fire correctly, save → "Invoice saved! Auto-backup updated."); Sales
Register row INV-1001 / Acme Corp / ₹11,800.00 with matching filtered
total + outstanding; command palette Ctrl+K → Dashboard navigation;
light/dark toggle + Windows 98 theme (data-theme class verified);
375px narrow-viewport gate present and dismissible; in-app Diagnostics
full scan: **health score 100/100, "No issues found"**.

### 4. Services & gateway verification

- `/api/health`: 200 `{"status":"ok","version":"1.0.4","aiProxy":up,
  authConfigured:true}`
- Gateway routing: `/api/ai-proxy/health?XTransformPort=3001` → 200
  JSON; unauthenticated POST → 401 (constant-time secret compare works
  through the Caddy path)

### 5. Release 1.0.3 → 1.0.4 (owner-requested, Rule 3 + Rule 4)

- Gates green → `BUILD-VERSION.txt` + `package.json` bumped to 1.0.4 →
  `bun run package:source` → **491 files, 3.02 MB** zip written to BOTH
  `public/SmartBill 1.0.4.zip` and `upload/SmartBill 1.0.4.zip`
  (identical MD5); installer version stamped in tauri.conf.json +
  Cargo.toml; desktop-loading.html tag patched; old 1.0.3 zip
  auto-removed from upload/.
- **Operational note (the one issue this cycle surfaced):** the dev
  server resolves the live-zip redirect from BUILD-VERSION.txt at
  config-load time, so after a version bump the running server kept
  307-redirecting legacy URLs to the deleted 1.0.3 zip until restart.
  Not a code defect (a production build loads the config fresh) — the
  dev server was restarted and now redirects to
  `/SmartBill%201.0.4.zip` (verified: 307 → 200 full-body).
- HTTP delivery verified: `GET /SmartBill%201.0.4.zip` → 200, 3,171,079
  bytes, zip integrity OK, staging root `smartbill-1.0.4/`, ai-proxy
  companion shipped.
- Packaging/version test files re-run green: package-source 77/77,
  tauri/config + next-config + software-view 106 passed / 3 skipped.
- `software/` view regenerated (`bun run software:sync`, 488 files).
- This addendum added post-bump → packager re-run idempotently at 1.0.4
  so the shipped zip carries its own release notes; both mirrors
  re-verified identical.

---

## v41 Addendum (2026-11-20) — the Windows CI `cp -r` failure: root cause + fix

**Context.** The owner published the 1.0.4 zip to GitHub and ran the
"Build Windows Installer" workflow. The run died in the
`Build Next.js + stage sidecar` step with `cp: illegal option -- r`.
Owner-supplied log analysis traced the chain:
`bun run package:sidecar` → `bun run build` → `next build` (succeeded)
→ `cp -r .next/static …` (Unix-only → exit 1 on windows-latest).

### 1. Root cause — a dormant cross-platform script + an unwired package.json

`scripts/build.ts` ALREADY existed as the sanctioned cross-platform
build (its header documents this exact `cp -r` Windows failure and it
uses `fs.cp(recursive)`), but package.json's `build` script still said
`next build && cp -r …`. This is the **same regression vector v38
documented for the dependency list**: the platform-scaffold package.json
merge overwrote SmartBILL's script entries. The regression shipped
silently because the existing guard
(`src/__tests__/engine/build-script.test.ts`) pins the CONTENT of
build.ts but nothing asserted the package.json WIRING — a dormant
correct script with a broken one-liner wired in passes every gate.

### 2. Fixes

1. **`package.json` `"build"` rewired** → `"bun scripts/build.ts"`
   (activates the fs.cp-based cross-platform staging; the `cp -r`
   one-liner is gone).
2. **`@tauri-apps/cli@2.12.6` added to devDependencies.** The run log
   also showed `error: could not determine executable to run for package
   tauri` — `bunx tauri` had no local CLI to resolve (bunx fell through
   to an npm package literally named `tauri`). This would have killed
   the LATER `bunx tauri build` step even with the cp fix. Now
   `node_modules/.bin/tauri` resolves (`tauri-cli 2.12.6` verified), and
   the lockfile is frozen-install-clean for CI.
3. **`scripts/build.ts`**: the staged standalone `public/` now also
   drops `desktop-loading.html` (Tauri frontendDist asset, never served
   by the Next sidecar — previously it leaked into the installer's
   `resources/server/public/` through the wholesale standalone copy,
   defeating package-sidecar's documented exclusion).
4. **`scripts/package-source.ts` pre-flight guard (the recurrence
   prevention)**: the packager now REFUSES to package a tree whose
   `scripts.build` uses Unix-only shell commands (`cp -r`, `rm -rf`,
   `ln -s`) or does not delegate to `scripts/build.ts`. A zip that
   cannot build on windows-latest can never ship again. The pure
   validator `findNonCrossPlatformBuildScripts()` is exported in the
   file's established convention.

### 3. Verification

- **Staging semantics dry-run** (temp dirs, faithful replica of
  build.ts's exact `fs.cp`/`fs.rm` sequence): static→standalone copy,
  public→standalone copy, delivery-zip + loading-page cleanup, and
  full re-run idempotency — all PASS.
- **Guard logic**: current package.json → 0 findings; the old `cp -r`
  one-liner, a `rm -rf` variant, and a missing build script → all
  flagged; the sanctioned script passes.
- **CI-equivalent install**: `bun install --frozen-lockfile` clean;
  `bun run build` resolves to `bun scripts/build.ts`;
  `node_modules/.bin/tauri --version` → tauri-cli 2.12.6.
- Gates after the changes: `tsc --noEmit` 0 errors · `eslint` 0 errors,
  ratchet PASS (29 = baseline; the new code adds zero warnings) · full
  suite **201 files, 12,320 passed, 3 skipped, 0 failures, exit 0**.

### 4. Release 1.0.4 → 1.0.5

Version bumped, `bun run package:source` re-run (the new pre-flight
guard ran live and passed), zips written to `public/` + `upload/`,
`software/` regenerated, dev server restarted (the v40 lesson: the
legacy-zip redirect target is resolved from BUILD-VERSION.txt at config
load). Verified: both mirrors identical, `GET /SmartBill%201.0.5.zip`
→ 200 full body, legacy redirect → 307 to the live zip, `/api/health`
reports 1.0.5, packaging/version test files green. Committed with both
zips tracked (Rule 4).

**Owner action:** re-publish the 1.0.5 zip contents to the GitHub repo
(replace the files, keep the workflow) and re-run the workflow — the
`package:sidecar` step now completes on windows-latest, and `bunx tauri
build` resolves the CLI. Known non-issue for CI: the local-only `start`
script uses a Unix env-var prefix (`NODE_ENV=production bun …`) — the
Windows runner never invokes it (the sidecar spawns the server
directly).

## v42 Addendum (2026-11-20) — the Tauri crate ↔ npm minor-version drift: root cause + fix

**Context.** The re-run of the Windows workflow with 1.0.5 got past the
`package:sidecar` step (the v41 fix held) and died inside
`bunx tauri build` with exit code 1:

```
the Rust crates and JS packages are on different minor versions:
  tauri 2.11.5 vs @tauri-apps/api 2.12.5
  tauri-plugin-fs 2.5.1 vs @tauri-apps/plugin-fs 2.7.1
  tauri-plugin-dialog 2.7.2 vs @tauri-apps/plugin-dialog 2.8.4
  tauri-plugin-shell 2.3.5 vs @tauri-apps/plugin-shell 2.6.0
```

### 1. Root cause — two independently-valid lockfiles, one unchecked PAIRING

The Tauri 2 CLI REQUIRES every Tauri Rust crate to share the
MAJOR.MINOR of its npm counterpart (`tauri` ↔ `@tauri-apps/api`,
`tauri-plugin-*` ↔ `@tauri-apps/plugin-*`): the JS side of a plugin
invokes commands that only exist in the matching crate minor. Both
lockfiles were individually valid — the failure was only in their
pairing, and nothing anywhere checked the pairing until the Tauri CLI
exploded ~20 minutes into the most expensive CI job.

How the drift happened: `bun install` naturally advances the npm side
(`^2` ranges resolved to @tauri-apps/api 2.12.5 etc. in bun.lock),
while `src-tauri/Cargo.lock` kept its older resolved crates
(tauri 2.11.5 etc.). A JS-side update without a matching
`cargo update` (or vice versa) is GUARANTEED to eventually produce
this failure — each ecosystem's resolver knows nothing about the other.

### 2. Fixes

1. **Crates aligned to the npm packages** (the npm side moves with
   `bun install`, so the Rust side was brought up to it):
   `cargo update --precise` → tauri 2.11.5→**2.12.7**,
   tauri-plugin-fs 2.5.1→**2.7.1**, tauri-plugin-dialog 2.7.2→**2.8.4**,
   tauri-plugin-shell 2.3.5→**2.6.0**, tauri-build 2.6.3→**2.7.6**
   (plus transitive wry 0.55.1→0.57.3, webview2-com 0.38.2→0.39.1,
   windows 0.61→0.62 etc.).
2. **Requirements minor-pinned + documented**: `Cargo.toml` now says
   `tauri = "2.12"` / `tauri-plugin-{shell,dialog,fs} = "2.6"/"2.8"/"2.7"`
   / `tauri-build = "2.7"` with a comment explaining the alignment
   contract; `package.json` ranges updated to the resolved versions
   (`^2.12.5`, `^2.8.4`, `^2.7.1`, `^2.6.0`) so both sides document
   the same intent.
3. **NEW guard `scripts/check-tauri-versions.ts`** (`bun run
   check:tauri`): parses BOTH committed lockfiles (Cargo.lock
   `[[package]]` blocks + bun.lock package-table entries — not the
   workspace range strings), asserts every crate↔package pair shares
   major.minor, and prints the exact `cargo update --precise`
   remediation list on mismatch. Wired in TWO places:
   - CI quality job (new step right after `bun install`) — fails in
     seconds on the cheap ubuntu runner instead of 20 minutes into
     the Windows build;
   - `package-source.ts` pre-flight (alongside the v41 build-script
     guard) — a misaligned tree can never ship inside a delivery zip.
   15 new unit tests pin the parsers (exact crate-name matching,
   package-table vs range-form, the exact v42 drift, missing entries)
   and the live tree (`check-tauri-versions.test.ts`).
4. **Rust debug-warning cleanup** (surfaced by the new local check):
   the release-only sidecar supervisor (`#[cfg(not(debug_assertions))]`)
   read as dead code/unused imports+vars in debug builds — one
   crate-level `#![cfg_attr(debug_assertions, allow(dead_code,
   unused_imports, unused_variables))]` (release gets no allowance).
5. **`tauri/config.test.ts`** Cargo.toml assertions updated to the
   minor-pinned form (`"2.\d+"` instead of the loose `"2"`).

### 3. Verification — the graph now COMPILES for the Windows target

Cross `cargo check --target x86_64-pc-windows-msvc` was run locally
(rustup + the Windows std target; a stub rc compiler stands in for
MSVC's rc.exe, which only exists on Windows): the ENTIRE bumped graph
— all ~600 crates + the 1,200-line lib.rs, in BOTH `dev` and
`release` profiles (the release profile compiles the real sidecar
supervisor code path CI builds) — **type-checks with zero warnings**.
tauri-build's config validation (tauri.conf.json + capabilities +
permission manifests) also ran clean. This de-risks the CI run to the
linking stage, which the MSVC toolchain on windows-latest owns.

Gates: `tsc --noEmit` 0 errors · `eslint` 0 errors, ratchet PASS ·
full suite **202 files, 12,335 passed, 3 skipped, 0 failures** after
the changes.

### 4. The "66 skipped tests" question (answered, by design)

The owner observed `66 skips` in a run where the delivery zip was
absent (fresh checkout / pre-packaging tree). All 66 are INTENTIONAL
environment-adaptive skips, not lost coverage:

- **63** = the `package-source.test.ts` zip-validation suites
  (`describe.skipIf(!ZIP_PRESENT)`) — they validate the DELIVERY ZIP
  artifact (`public/SmartBill {semver}.zip`), which only exists in the
  environment that ran `bun run package:source`. On a fresh checkout
  they self-skip with a console notice. Arithmetic cross-check:
  12,320 passed + 3 skipped (zip present, v41 run) has the SAME 12,323
  total as 12,257 passed + 66 skipped (zip absent) — exactly 63 tests
  toggle with the zip's presence.
- **3** = the `software-view.test.ts` tree-shape assertions
  (`it.skipIf(SANDBOX_INFRA)`) — they pin the SHIPPED-zip tree shape
  (10 categories, no local `.env`); a development sandbox carries
  extra infra (skills/, examples/, .env) that never ships, so they
  self-skip there and run in CI/owner checkouts.

Every one of the 66 runs in at least one environment; in the packaged
tree (zip present) only the 3 sandbox-infra tests skip, and in CI only
the 63 zip suites skip. Nothing is silently untested.

### 5. Release 1.0.5 → 1.0.6

Version bumped, `bun run package:source` re-run (both pre-flight
guards — build-script + NEW version-alignment — ran live and passed),
zips written to `public/` + `upload/`, `software/` regenerated, dev
server restarted (the v40 lesson). Committed with both zips tracked
(Rule 4).

**Owner action:** re-publish the 1.0.6 zip contents to the GitHub repo
and re-run the workflow. The quality job now fails fast on any future
crate↔npm drift (`bun run check:tauri`), and the Windows job's Tauri
build compiles an aligned, locally-verified graph.

---

## v43 Addendum (2026-11-27) — the owner-mandated full review: 4-domain deep audit, 34 findings, all Critical/High fixed

**Context.** The owner's standing instruction: "Review everything. Fix
everything. Update zip." This cycle ran four parallel deep-review agents
(dates/dd-mm-yyyy, backup & restore, GST engine + returns, new-invoice
editor) over the whole tree, then fixed every Critical/High finding plus
the tractable Mediums, re-ran every gate from scratch, and re-verified
the golden path in-browser.

### 0. Environment repair (pre-existing, found by verification)
- **The AI-proxy shared secret was gone** — a workspace reset had wiped
  both `.env` files (root `.env` back to DATABASE_URL-only; the proxy's
  `.env` deleted), leaving the ai-proxy UNARMED (every authenticated AI
  call would 401) and `/api/health` reporting `authConfigured:false`.
  Regenerated a fresh secret into BOTH files (the v40-documented setup),
  restarted both services — auth verified end-to-end through the gateway
  (401 without the header, past-auth with it). **Operational note: the
  long-running dev server (hundreds of accumulated HMR updates) wedged
  into an infinite Fast-Refresh loop that froze first paint at
  "LOADING SMARTBILL…" — a clean restart resolved it. No code defect;
  restart the dev server after heavy edit sessions.**

### 1. Date format (dd/mm/yyyy) — 1 latent + 14 display gaps closed
The core engine (`formatDate`, 30+ tests) was verified correct; the gaps
were raw-date displays bypassing it. Fixed: GSTR-2B recon table + CSV
(portal `15-Jan-2025` dates now formatted — and the recon's `new Date()`
on raw portal dates now goes through `normalizeDate`, killing the
dd/mm/yyyy-as-mm/dd misparse for day ≤ 12), CommandPalette "Recently
Opened" + preview strip, ItcReversalPanel Rule-37 table + CSV (+ Rule 42/43
turnover labels clarified as exempt+taxable), RcmPanel ×2 CSVs,
VouchersPanel, ExpensesPanel, AdvanceReceiptPanel, ModalsPanel bulk-delete
list, EwayBill extend toast + tooltip, ProductsPanel expiry CSV, and
DashboardPanel's quick GSTR-1 JSON (`idt` now `formatDDMMYYYY` like the
canonical builder). 8 new `formatDDMMYYYY` tests pin the helper.
Confirmed-intentional non-dd/mm/yyyy: ISO storage, `<input type="date">`
values, MM/YYYY portal `fp`, machine filenames, month-only labels.

### 2. Backup & restore — 2 High + 4 Medium + 7 Low closed
- **H1: disk auto-backups now carry ALL data.** `saveAutoBackup`
  previously shipped only companies+ledger — expenses, audit log,
  vouchers, challans, RCM/2B state, custom fields, drafts, FY archives
  and attachments NEVER reached disk auto-backups (a factory-reset
  recovery silently lost them all). The worker now streams a
  `collectBackupKv()` (light) section into the same v2.1 payload shape
  the manual path uses.
- **H2: restores now broadcast STATE_UPDATE** on `smartbill_sync` — a
  stale second tab previously reverted the restore via the debounced
  writer's delete-missing semantics and silently deleted the restored
  invoices.
- M1: the app force-reloads after a successful restore (kv-backed views
  can't hold pre-restore state). M2: FY-archive index entries whose
  per-year payloads didn't come along are dropped on restore (no more
  dead View/Restore entries). M3: a DESTRUCTIVE restore with a FAILED
  pre-restore snapshot now hard-confirms (or aborts) instead of
  proceeding with no rollback point. M4: restored companies + ledger
  persist to IDB immediately (not via the 500ms debounce) so a hard-kill
  mid-window can't lose the restore.
- L1 restore-side kv denylist (snapshot/secret keys), L2 activeCompanyId
  validated against the merged result, L3 saveAutoBackup serialized
  through a mutex, L4 Drive upload threshold in BYTES (was UTF-16
  chars), L5 Drive listing paginates past 100 files, L6 worker surfaces
  dropped-invoice counts as payload warnings, L7 stale
  `stripPasswordCredentials` comments rewritten. 20+ new/updated tests.
- **v43 correction (this cycle's own bug):** the H1/H2 implementation
  initially applied `setCompanies(merged)` as a VALUE — breaking the
  updater form three pre-existing tests pin (and the StrictMode safety
  the original code documented). Restored as
  `setCompanies(prev => mergePayloadCompanies(prev))` with the same pure
  merge feeding the broadcast + immediate persist.

### 3. GST engine + returns — 1 Critical + 5 High + 4 Medium closed
- **C1: GstPaymentPanel now renders the canonical GSTR-3B engine.** The
  panel's ad-hoc math diverged four ways from `calculateGstr3b`: RCM
  self-charge (S.9(3)/(4)) was missing from output while its ITC was
  counted (an RCM purchase showed net ₹0 instead of the S.49(5) cash
  payment — the user underpaid by the entire RCM tax); no Rule 88A
  cross-head setoff; the pre-negated PDN display clones were sign-flipped
  a second time (returns ADDED ITC); negative-qty credit notes inverted.
  The panel also hand-rolled a fabricated "Notification 78/2021" late-fee
  schedule (actually the GSTR-9 annual-return formula) and billed late
  fee as IGST for inter-state dealers (never lawful). Now:
  `calculateGstr3b` + `computeLateFee` (Notification 19/2021-CT,
  ₹25/day/Act) — one source of truth, an RCM-cash banner, and the
  "Inter-state (IGST only)" toggle removed. 12 test rewrites pin the
  canonical schedule.
- **H1: debit notes no longer NEGATE HSN totals** — GSTR-1 Table 12 and
  GSTR-9 Part VII flipped the sign for positive-qty debit notes (an
  outward-supply ADDITION per S.34), understating HSN taxable/tax by 2×
  the note while CDNR added it. Only credit notes reduce now.
- **H2 (+M5): GST-inclusive credit notes extract tax from the
  net-of-tax base** — the extraction gate required `netBase > 0`, so
  negative-subtotal CNs taxed the GROSS (10 × ₹118 incl. 18% reversed
  ₹1,392 instead of ₹1,180) and mixed-sign inclusive lines dropped
  negative lines' tax. Sign-symmetric extraction throughout (+ HSN
  mirrors).
- **H3: sub-threshold unregistered credit/debit notes appear in GSTR-1**
  — intra-state or ≤₹2.5L B2C notes fell through every outward section
  (reported nowhere but Table 12). They now aggregate into B2CS as
  signed adjustments.
- **H4: exports/SEZ are engine-enforced** — `isExport` was read only in
  the cache key; a "Export under LUT (0% GST)" invoice with the default
  home-state POS charged domestic CGST+SGST. The engine now forces
  inter-state heads for exports/SEZ and zeroes all tax under LUT /
  SEZ-without-IGST (S.16 IGST Act), with the cache key extended.
- **H5: Rule 37/42/43 reversals now flow into the returns** —
  `itc.reversed` was initialized-and-read but never populated; 3B Table
  4B and GSTR-9 Table 8B were structurally zero for anyone with reversal
  exposure, overstating net ITC. `calculateGstr3b`/`calculateGstr9`/
  `calculateGstr9c` accept a reversal seed; Gstr3bPanel/Gstr9Panel/
  Gstr9cPanel compute it from the SAME persisted worksheet inputs +
  engine helpers the ITC Reversal panel uses; the worker forwards the
  seed.
- M2: 2B recon uses the `_totals || getCachedTotals` fallback and
  compares absolute values (no more false mismatches for legacy
  purchases and pre-negated clones). M4: B2CS rows emit the mandatory
  `rt` and aggregate by pos+rate. L1: stale 24% interest constant →
  18% (Notification 14/2022-CT). Defensive: the engine's purchase-ITC
  catch-all no longer manufactures credit from non-inward documents that
  leak into the array. 23 new gst-returns tests + 11 gst-engine tests.

### 4. New-invoice editor — 1 Critical + 2 High + 3 Medium closed
- **C1: stock movement on save is WIRED** — TabContent's edit-panel
  registry never forwarded `updateActiveCompanyFn`, so
  `useStockMovementOnSave` silently no-opped: saving a sale never
  decremented stock while the delete-side reversal WAS wired — deleting
  a sale INFLATED inventory. One-line fix + registry forwarding test.
- **H1: cleared "Lock Final Total" can't zero the invoice** — clearing
  the input stored numeric 0 (`safeNum('')===0`) which passed the
  engine's string-era guard: a savable ₹0 grand total with
  roundOff = −rawGrandTotal. The editor rejects 0 (like negatives),
  stores '' when cleared, and the engine treats non-positive locks as
  unlocked (covers scanned drafts + legacy data).
- **H2: added/pasted rows match the invoice's tax mode** — `addItem`
  seeded template CGST/SGST verbatim and Excel paste mapped CGST/SGST
  columns verbatim; on an inter-state invoice the rows showed disabled
  CGST/SGST inputs while the totals charged IGST (unfixable by the
  user; the rebalance hook only fires on POS/GSTIN CHANGE). Both paths
  now coerce through the engine's `coerceItemTaxHeads` (same as the
  product autofill). Paste regression tests pin inter/intra behavior.
- M1: switching transaction type renumbers via the compliant per-type
  series helper (`getNextInvoiceNumberForTxn` — Rule 49; had zero
  production callers) for unsaved documents only. M2: the totals memo
  stamps the LIVE company's composition flag (save re-stamps from the
  current company; a creation-time snapshot made display ≠ saved totals
  when the flag was toggled mid-edit). M3: `roundOff` is persisted on
  save (e-way "other value" + statements now match printed totals).

### 5. Gates (v43) — all re-run from scratch after the fixes
- `tsc --noEmit`: **0 errors**
- `eslint .`: **0 errors, 28 warnings — ratchet PASS (baseline 28;** the
  +4 introduced during the cycle were fixed in-place, including 2
  test-only unused-param renames and an exhaustive-deps restructure)
- Full vitest suite: **193 files, 10,427 passed, 3 skipped, 0 failures,
  exit 0** (72 more tests than the 1.0.9 baseline — every fix carries
  its regression tests; count grew from the new suites, none removed)
- Browser E2E (agent-browser, fresh dev-server session): app boots
  clean; invoice golden path re-verified end-to-end (₹10,000 + CGST 9% +
  SGST 9% = Grand Total ₹11,800.00, words "Eleven Thousand Eight Hundred
  Rupees Only", required-field validation toasts fire, save → "1 invoice
  · ₹11,800 due"); Sales Register row shows **27/11/2026** (dd/mm/yyyy)
  · INV-1001 · Acme Corp · ₹11,800.00; GST Payments dashboard renders
  the canonical engine figures (Output/Net/Balance ₹1,800.00 for the
  period); GSTR-3B agrees; 375px narrow gate present + dismissible;
  footer pinned to the viewport bottom; in-app Diagnostics full scan:
  **health score 100/100, "No issues found"**; zero console/page errors.
- `/api/health`: 200 ok, version reported, aiProxy up + auth armed.

### 6. Accepted residuals (documented, not fixed this cycle)
M3 both-heads coercion sums IGST+CGST+SGST (documented as intentional
visibility; the editor's mixed-tax save block prevents persisting such
rows); e-way validity not computed from distance (Rule 138(10) — manual
dates only); multi-rate B2C invoices blend to one B2CS `rt` row;
`itcNet` can go negative when reversals exceed net ITC (honest
reporting); Rule 37 seeded as a worksheet-as-of-today aggregate (per-
month 180-day attribution is future work); 3 incidental raw-date
strings inside audit-log detail text (ModalsPanel payment-history
string builder) — display-only, flagged for the next pass.

### 7. Release 1.0.9 → 1.0.10
Version bumped after all gates went green; `bun run package:source`
re-ran with both pre-flight guards (cross-platform build script +
Tauri crate↔npm version alignment) passing live. 471-file zip written
to BOTH `public/SmartBill 1.0.10.zip` and `upload/SmartBill 1.0.10.zip`
(identical MD5), old 1.0.9 mirrors auto-removed, `software/` view
regenerated, dev server restarted (the v40 lesson: the legacy-zip
redirect target resolves from BUILD-VERSION.txt at config load). This
addendum ships inside the 1.0.10 zip (re-packaged idempotently, same
version, after the notes were written — the v40 pattern).

## v44 Addendum (2026-11-27) — release 1.0.13 → 1.0.14: the six owner-reported UI fixes + the 58-test remediation

**Context.** The owner reported six UI defects on the extracted 1.0.13
tree and re-mandated the full review-fix-ship cycle. The UI work (data
management button alignment, GST Reports card system, Coming-Soon
removal, Quick-jump/Back title-bar upgrades) landed in the tree as
"AUDIT FIX (1.0.14)" comments but the release never shipped: 58 tests
in 14 files still asserted the pre-audit behavior and the version was
still 1.0.13. This cycle closed both gaps.

### 1. The six UI fixes (all verified in-browser, not just in code)
1. **Factory Reset alignment** — the `ml-auto` on the destructive
   action broke the Data Management row; now all four buttons (Export
   Entire Database / Custom Date Reset / Import CSV / Factory Reset)
   flow left-aligned in one `flex gap-4 flex-wrap` row, equal heights.
2. **GST Reports tab bar** — was a flat `bg-muted` strip with mixed
   pill/square buttons; now a real `.card` matching the Filters card,
   every tab a uniform h-10 bordered pill (verified: all 40px, bordered,
   active state `btn-primary`).
3. **GST Reports card spacing** — summary amount + subtitle now
   block-level with `mt-2` (verified: "₹0.00" and "Central GST · Click
   for details" on separate lines, 8px gap; sections 16px apart;
   Monthly/Period cards 24px apart — no stuck-together cards, no
   `₹0.00Central GST` adjacency anywhere on the page).
4. **Coming Soon removal** — the Scheduled Reports "(coming soon)"
   block removed from Data Management; Settings & APIs verified
   placeholder-free in-browser.
5. **Quick Jump + Back label** — title-bar left cluster is a uniform
   h-10 button group (verified all 40px); Back button renders arrow +
   "Back" text, `font-bold` + `border-2`.
6. **Back auto-hide** — rendered only when `breadcrumb.length >= 2`;
   verified live: appears on first navigation, disappears on the home
   screen once history is exhausted (sidebar/Breadcrumb-click navigations
   keep browser-like history semantics, so Back stays available while
   history exists — the documented store behavior).

### 2. The 58-test remediation (4 parallel review agents)
Every failure triaged as **stale test** vs **implementation bug**:
- **Real bugs found & fixed (5):** SidebarItem nested-interactive axe
  violation (pin star was a role=button span inside the nav button —
  now a sibling `<button>`, zero axe violations on the app shell);
  duplicate "Unpin X" accessible names (rail X renamed "Remove X from
  Pinned"); `useSwUpdatePrompt` cleanup crashed on worker mocks without
  `removeEventListener` (guarded — the audit's listener-leak fix kept);
  VouchersPanel Statutory Reference card still cited Rule 52/53 under
  Receipt/Refund after the tab-badge remap (completed to 51/52/53);
  ShortcutsHelp advertised dead "Alt 6" (catalog fixed to Ctrl Alt 6).
- **Stale tests updated to the audited behavior (53):** KNOWN_TABS
  orphan-id pruning (tests now also pin the orphans as absent),
  useUrlHashSync canonicalization/fallbacks, Escape/? ownership split
  (ModalsPanel coordinator + WindowChrome toggle — new owner-level
  coverage added, including requireText-confirm protection),
  handleBulkPrint removal (deep Excel-workbook coverage written for
  the replacement API + fake-timer leak hardening in afterEach),
  TemplatesPanel input de-duplication, VouchersPanel rule remap,
  PurchasesPanel `purchase_debit_note` DN badge, LedgerPanel
  "Export Selected" + duplicate-IRN-clearing toast, EwayBillPanel
  `transType` rename.
- **Result: 192 files / 10,357 tests passing** (was 178/10,229 with 58
  failures), `tsc --noEmit` clean, `eslint` **0 errors** (27 advisory
  warnings, all documented-intentional react-compiler patterns; 15
  fixable ones fixed this cycle — unused imports in PrintEnginePanel/
  DashboardPanel/TemplatesPanel/TemplatesPanel.test, HsnSummaryPreview
  unnecessary memo dep).

### 3. Environment repair (the v43 pattern recurred)
The workspace reset again wiped both proxy env files — the ai-proxy
was UP but UNARMED (`authConfigured:false`, every authenticated POST
would 401 into silent direct-mode fallback). Regenerated a fresh
`SMARTBILL_PROXY_SECRET` into BOTH `mini-services/ai-proxy/.env` and
root `.env` (`NEXT_PUBLIC_AI_PROXY_SECRET`), restarted the service
(after killing the pre-.env instance holding port 3001): health now
reports `authConfigured:true`, unauthenticated POST → 401 verified.
Dev server picked up the env via its .env-change auto-restart; page
verified clean after reload.

### 4. Release 1.0.13 → 1.0.14
Version bumped in BUILD-VERSION.txt + package.json (the packager
stamps src-tauri/tauri.conf.json + Cargo.toml + desktop-loading.html
automatically); `bun run package:source` re-ran with both pre-flight
guards passing; 467-file zip written to `public/`,
`upload/` and `download/` (old 1.0.13 mirrors auto-removed),
`software/` view regenerated, dev server verified, and this addendum
ships inside the 1.0.14 zip (re-packaged idempotently after these
notes were written — the v40 pattern).

## v45 Addendum (2026-11-30) — release 1.0.30: the design-system math audit (UI/UX deep pass)

**Scope (owner directive):** a Principal-UI/UX-Engineer-grade audit of the entire
UI, UX, and every theme — mathematical layout/grid precision, typographic
hierarchy, 100% semantic tokenization, WCAG contrast verification of EVERY pair
in EVERY theme, and interaction-state parity.

**Verified already-mathematical (no change needed — audited, measured, kept):**
- 4pt modular grid: the PostCSS math engine (v4.3) auto-snaps every px the app
  ships (CSS + every Tailwind utility, including arbitrary values) — `audit:math`
  proves full-surface coverage, 18/18 layout primitives intact.
- Tabular figures: `body { font-feature-settings: "…", "tnum" }` at the base
  layer — EVERY digit in the app (metrics, prices, dates, counts) already
  renders with uniform digit widths; per-element `tabular-nums` classes are
  documented reinforcement, not the mechanism.
- Transition standardization: one token family (--transition-press/fast/base/
  slow ÷ --animation-speed, --ease-smart cubic-bezier(0.16,1,0.3,1)) drives every
  micro-interaction; the Animation Speed preference re-scales all of them at once.
- WCAG: prefers-reduced-motion, prefers-contrast, high-contrast mode, focus-visible
  system, 44px close buttons, skip-link — all present and tested.

**Defects found and fixed (all at the source, root-cause):**
1. **Switch drift (8 hand-rolled toggles, 4 with NO visible focus).** TemplatesPanel
   ×3, CompaniesPanel ×1, GoogleDriveTab ×2 used `peer-focus:outline-none` — a
  keyboard user tabbing through those settings got NO focus indicator (WCAG 2.4.7
   fail). All 8 copies also drifted subtly (some explicit aria-checked, some not).
   → New single-source-of-truth `src/components/Common/Toggle.tsx`: documented
   geometry math (track 44×24, knob 20, concentric 2px inset = (24−20)/2, symmetric
   20px travel = 44−2−20−2), one focus treatment (2px --ring + 2px offset) in
   every theme, explicit aria-checked, disabled-state parity
   (opacity-50 + cursor-not-allowed). All 8 call sites migrated; 9 new component
   tests pin the ARIA/focus/state contract (barrel test updated).
2. **Sub-12px typography bypass.** text-[11px] fine print rendered at 11px while
   text-[9px]/[10px] were globally forced to 12px — an inconsistent hierarchy
   (the WCAG-minimum policy applied to 9/10 but not 11). → Every arbitrary font
   size migrated to the canonical scale at the SOURCE: 9/10/11px → text-xs (12),
   13px → text-sm (14, matching the engine's tie-up snap), 16px → text-base.
   The two now-dead `.text-[9px]`/`.text-[10px]` overrides in globals.css were
   removed (the 12px policy now lives in the sources + the P5 engine pass).
   Chart typography aligned to the same 12px floor (recharts XAxis/YAxis ticks
   10/11 → 12; bar-corner radius 5 → 4 to match the 4pt radius scale; tooltip
   radius 10 → 12).
3. **Contrast-audit blind spot (7 of 15 light pairs "skipped" as dynamic).** The
   audit engine bailed on calc()/var() tokens (the warmth-slider family:
   background/card/secondary/muted/accent/sidebar). → Engine v4 adds full
   dynamic-value resolution: var() substitution at the theme's own definitions,
   flat calc() evaluation (*// before +/-), and color-mix() in OKLab (CSS Color 4
   math). Result: 100% of text pairs are now MEASURED — light 14/15 AA (muted/
   muted 4.96:1, previously unverified), dark/grayscale 14/15, win98/winxp 15/15;
   the 15th pair in modern themes is the intentional optional inheritance of
   --destructive-foreground (their danger buttons are red TEXT on card, never
   white-on-red). 8 new engine tests cover the expansion math (substitution,
   precedence, fallbacks, cycle guard, the real muted-pair resolution).
4. **Off-grid source literals** (runtime was engine-corrected; source now matches
   runtime): breadcrumb truncate 130→128px (max-w-32), print logo 170→168px,
   timeline spine 15→16px (left-4), diagnostics timestamp column w-[104px]→w-26,
   companies zone-grid meta column 210→208px.

**Deliberately kept as content/data colors (documented exemptions):** brand-logo
SVG fills (Google/Drive marks), QR-code pure black/white canvases, print-window
black-on-white (printer semantics), Win98/XP theme-selector swatch thumbnails
(preview content of the retro themes — must NOT track the active theme's tokens).

**Verification battery (all green):** `tsc --noEmit` clean · ESLint 10/10 baseline
(the new Toggle's transient warning fixed at source) · `lint:ratchet` PASS ·
201 test files, 10,545 tests passed · `audit:math` 18/18 primitives, full-surface
coverage · `audit:contrast` v4 — ALL THEMES PASS WCAG AA, 100% pairs measured ·
agent-browser E2E: app renders + hydrates, all 6 template switches render with
role="switch"/explicit aria-checked, click flips state, keyboard focus renders
the 2px ring + offset on the track, Preferences/Companies panels render, zero
page errors on a fresh session, no horizontal scroll at 390/1280/1440/2560px,
VLM screenshot review: "clean, professional, no overlaps or clipped text."
