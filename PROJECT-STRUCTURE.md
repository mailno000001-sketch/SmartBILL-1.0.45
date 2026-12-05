# SmartBILL — PROJECT-STRUCTURE.md

| | |
|---|---|
| **Version** | 1.0.44 |
| **Last updated** | 2026-12-05 |
| **Last task** | Doc-hygiene pass — Binding Protocol no-junk rule added to AGENTS.md; version-tag provenance and per-version narratives stripped from this document (git log owns them); the 9 TanStack advisories acknowledged inline (warning budget 0 → 0); flake watch closed |
| **Commit** | v1.0.44 (see git log) |
| **Gates at last update** | `tsc --noEmit` clean · ESLint 0 errors / 0 warnings (budget 0) · lint:ratchet PASS · vitest 210 files / 10,711 passed with the packaged zip present (10,645 passed + 66 packaging skips without it) · check:tauri PASS · zip `public/SmartBILL 1.0.44.zip` verified |

**How to use this file (3 lines):**
1. Read this file BEFORE opening any source file — it maps every feature, route, store, API, IDB key and business rule to the exact file + function that owns it.
2. Jump via the table of contents; use §21 "Quick task lookup" for bug-fixing entry points and §20 "Change impact map" before editing anything.
3. The code is always the truth — if this document and the code disagree, fix the document as part of your task (see the mandatory rule in `AGENTS.md`).

---

## Table of contents

0. [Header](#smartbill--project-structuremd)
1. [Project overview](#1-project-overview)
2. [Tech stack](#2-tech-stack)
3. [Setup & commands](#3-setup--commands)
4. [Directory tree](#4-directory-tree)
5. [Architecture](#5-architecture)
6. [Features / modules](#6-features--modules)
7. [File-by-file reference](#7-file-by-file-reference)
8. [Routes / screens / navigation](#8-routes--screens--navigation)
9. [API](#9-api)
10. [Data layer](#10-data-layer)
11. [State management](#11-state-management)
12. [Auth & permissions](#12-auth--permissions)
13. [Business rules & logic](#13-business-rules--logic)
14. [UI system](#14-ui-system)
15. [Utilities, helpers, hooks, services](#15-utilities-helpers-hooks-services)
16. [Error handling & logging](#16-error-handling--logging)
17. [Testing](#17-testing)
18. [Build, deploy & CI/CD](#18-build-deploy--cicd)
19. [Conventions & recipes](#19-conventions--recipes)
20. [Change impact map](#20-change-impact-map)
21. [Quick task lookup](#21-quick-task-lookup)
22. [Known issues, TODOs & tech debt](#22-known-issues-todos--tech-debt)

---

## 1. Project overview

**What it is.** SmartBILL is an **offline-first GST invoicing and billing application for Indian small businesses (SMEs)**. It ships as a **native Windows desktop app** (a Tauri 2/Rust window shell that spawns a bundled Bun runtime running a Next.js standalone server on `127.0.0.1:3000–3009`), and also runs as an ordinary web app in any browser (`bun run dev`). All business data (invoices, parties, products, ledgers, settings) lives **in the browser's IndexedDB** on the user's machine — the app never requires a server database.

**Who uses it.** A single "Owner" user per installation (single-user app; audit log entries are stamped `user: 'Owner'`). Typical use: creating GST invoices/quotations/challans, managing parties & products, computing GST returns, printing A4 invoices, scanning paper bills with AI, and backing up to local disk or Google Drive.

**Core features (30+ panels):** Dashboard KPIs, invoice editor (7 document types), sales/purchase registers, party ledger & account statements, GSTR-1/3B/9/9C/2B-recon/4 returns, e-invoice IRN companion, e-way bill companion, ITC reversal worksheet, RCM register, GST payments/challans, accounting (journal/trial balance/GST ledger), P&L, balance sheet & cash flow, expenses, vouchers, advance receipts, purchase orders/GRN, templates editor, AI Smart Scanner (Gemini/Mistral/OpenRouter/Groq), diagnostics & self-repair engine, app lock with OTP recovery, Google Drive multi-PC sync, backups (JSON + AES-GCM `.enc`), themes (light/dark/grayscale/Windows 98/Windows XP) + 23 text styles + 20 accent colors.

**Current state:** Production-healthy per `docs/COMPREHENSIVE-REVIEW.md`: `tsc --noEmit` clean; ESLint 0 errors / 0 warnings (budget 0 — the nine TanStack Virtual `useVirtualizer` compiler advisories are acknowledged inline at each call site); lint:ratchet PASS; full vitest suite green — **210 test files / 10,711 passing with the packaged zip present** (10,645 passed + 66 packaging skips without it); browser E2E last verified 2026-12-04. Per-version history lives in git log; this paragraph records only the CURRENT gates.

**Only-online features** (everything else works fully offline): AI Smart Scanner (model APIs), Google Drive sync (OAuth), e-invoice/e-way-bill JSON is exported offline but portal filing is external, unlock-recovery OTP relay (SMTP/Twilio/webhook), Diagnostics "Feedback organizer" LLM endpoint, payment-reminder webhook delivery (user-configured HTTP gateway).

---

## 2. Tech stack

| Layer | Technology (version) | Used for |
|---|---|---|
| Language | TypeScript 5 (strict; `target ES2020`, `moduleResolution bundler`, `noEmit`) | All app code |
| Framework | Next.js **16.4.6** (App Router, Turbopack, `output: 'standalone'`, `devIndicators: false`, `reactStrictMode: true`) | The whole app; single page `/` + 4 API route groups |
| UI runtime | React **19.3.1** / react-dom 19 | Components |
| Styling | Tailwind CSS **4** via `@tailwindcss/postcss` + `tw-animate-css` 1.3.5; custom **PostCSS Auto-Math Engine v4.3** (`scripts/postcss-math-engine.mjs`) | All styling; 4pt-grid snapping of every CSS declaration at build time |
| Design tokens | `design-system.config.ts` → `scripts/gen-design-tokens.ts` → `src/styles/design-tokens.css` | 4pt grid, Major-Third type scale, z-ladder, radius scale |
| Component library | Self-built (`src/components/Common`) — shadcn-style but NO Radix, NO lucide-react; Font Awesome 7.3.1 icons via `Icon` registry | All UI widgets (Modal, ThemedSelect, DateInput, MaskedInput, Toggle, SubTabs, …) |
| State | Zustand 5.1.0 (3 stores: `useAppShellStore`, `useNotificationStore`, `useAppLockStore`) + ~60 useState in `SmartBillApp` | App shell, toasts, lock, panel state |
| Virtualization | @tanstack/react-virtual 3.14.9 | Ledger/products/parties/HSN/audit tables (20K-row capable) |
| Charts | recharts 2.15.4 (only import in DashboardPanel) | Revenue bar chart |
| Excel export | exceljs 4.4.0 (dynamic import) | Single + bulk invoice `.xlsx` |
| QR | qrcode 1.5.4 | e-invoice QR placeholder SVG |
| Validation | zod 4.6.7 (AI scan schema); custom GST validators | AI extraction guardrails; GSTIN/PAN checksums |
| Crypto | WebCrypto (PBKDF2 600k, AES-GCM, SHA-256, HMAC) | Backup encryption, app-lock hash, audit hash chain |
| Email | nodemailer 10.6.1 (server-side only, dynamic import) | OTP relay SMTP leg |
| AI SDK | z-ai-web-dev-sdk 0.0.18 (server-side only) | `/api/feedback` LLM; ai-proxy local model backend |
| Storage | IndexedDB (`SmartBillDB` v3 — 1.2 non-unique invoice-number index, 7 object stores) + localStorage (25 keys) + sessionStorage (3) | All user data |
| Desktop shell | Tauri 2.12 Rust crate + tauri-plugin-shell/dialog/fs (2.6/2.8/2.7); NSIS installer | Windows native window + sidecar supervisor |
| Runtime | Bun ≥1.2 (dev + bundled Windows sidecar runtime ~50 MB) | Runs `next dev` / standalone `server.js` |
| Fonts | @fontsource ×21 packages (Inter, JetBrains Mono, Roboto, Poppins, … VT323) | Offline-native webfonts for 23 text styles |
| Image | sharp 0.35.5 (devDependency, used by icon generators) | PWA/Tauri icon rasterization |
| Testing | Vitest 5.1 + @testing-library/react 16.3 + jsdom 31 + fake-indexeddb 6.2 + fast-check 4.10 (property tests) + jest-axe 11 + fflate (zip fixture inspection) | ~10.7k tests |
| Lint | ESLint 9 + eslint-config-next 16.4.6 + ratchet script | 0-error gate, warning budget 0 |
| Sandbox gateway | Caddy (port :81 — platform-managed; its config is not a repo file) | Reverse proxy: default → localhost:3000; `?XTransformPort=<port>` → other ports (e.g. ai-proxy 3001) |

> Prisma / @prisma/client were **removed** (declared-but-unused legacy scaffold). SmartBILL is IndexedDB-only; see §22.

---

## 3. Setup & commands

**Install & run (Bun ≥1.2 required):**

```bash
bun install            # install deps (bun.lock committed)
bun run dev            # Next dev server on http://localhost:3000 (piped through tee into dev.log)
bun run test           # full vitest suite (~5.5 min; 210 files / 10,711 passing with the packaged zip present; without it the 66 packaging tests skip)
bun run lint           # ESLint (0 errors required; warnings ratcheted)
bunx tsc --noEmit      # strict type check (same gate as CI)
bun run lint:ratchet   # fail if warning count > .lint-ratchet.json baseline (currently 0)
```

**All package.json scripts:**

| Script | What it does |
|---|---|
| `dev` | `next dev -p 3000 \| tee dev.log` |
| `build` | `bun scripts/build.ts` — `next build` + stage `static/` + `public/` into `.next/standalone` + delete delivery artifacts |
| `start` | `NODE_ENV=production bun .next/standalone/server.js` |
| `lint`, `lint:ratchet`, `typecheck` | Quality gates |
| `test`, `test:watch`, `test:coverage` | Vitest (coverage thresholds 75/70/75/75) |
| `gen:icons` | `scripts/gen-icons.ts` — rasterize PWA icons from `public/smartbill-logo-1024.png` |
| `gen:tauri-icons` | `scripts/gen-tauri-icons.ts` — generate `src-tauri/icons/*` set |
| `gen:tokens` | `scripts/gen-design-tokens.ts` — regenerate `src/styles/design-tokens.css` from `design-system.config.ts` |
| `audit:math` | `scripts/audit-math-coverage.ts` — engine coverage + §Layout Primitives audit |
| `audit:contrast`, `audit:contrast:accents` | WCAG AA contrast audits over all 5 themes / accents |
| `check:tauri` | `scripts/check-tauri-versions.ts` — Rust-crate ↔ npm version alignment guard |
| `package:sidecar` | `scripts/package-sidecar.ts` — build + stage standalone server + download Bun runtime into `src-tauri/binaries/` |
| `package:source` | `scripts/package-source.ts` — build the delivery zip `SmartBILL {semver}.zip` into `public/` + `upload/` (owner-requested only) |
| `software:sync` | `scripts/software-view.ts` — regenerate the `software/` organized view (generated, never hand-edited) |
| `tauri:dev` / `tauri:build` | `bunx tauri dev` / `bunx tauri build` |

**Optional AI proxy mini-service (port 3001):**

```bash
cd mini-services/ai-proxy && bun install && cp .env.example .env  # set SMARTBILL_PROXY_SECRET (+ provider keys)
bun run dev    # bun --hot index.ts on 127.0.0.1:3001
```
From the browser the app calls it same-origin via the sandbox Caddy gateway: `/api/ai-proxy/*?XTransformPort=3001`.

**Environment variables (names + purpose — never commit values):**

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_AI_PROXY_SECRET` | Client-side shared secret matching the ai-proxy's `SMARTBILL_PROXY_SECRET`; build-time constant baked into `ai-proxy-client.ts` |
| `SMARTBILL_RECOVERY_SECRET` | HMAC signing secret for OTP relay tokens (`/api/recovery/*`) — set in production (32+ random bytes) |
| `RECOVERY_SMTP_HOST/PORT/SECURE/USER/PASS/FROM` | OTP email delivery via nodemailer (first-priority provider) |
| `RECOVERY_TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM/MESSAGING_SERVICE_SID` | OTP SMS via Twilio REST (second priority) |
| `RECOVERY_WEBHOOK_URL/RECOVERY_WEBHOOK_TOKEN` | OTP via generic JSON webhook (third priority) |
| `SB_IDENTITY_TOKEN` | Per-launch token set by the Tauri Rust shell; echoed by `src/proxy.ts` at `/__sb_identity` for sidecar identity verification |
| `SB_ALLOW_SANDBOX_FRAMING` | `=1` re-allows `*.space-z.ai` in prod CSP frame-ancestors (sandbox preview deploys) |
| `NEXT_PUBLIC_BUILD_ID` | Health endpoint buildId |
| `NODE_ENV` | dev/prod branching (CSP unsafe-eval, XFO/HSTS, devCode, direct-mode fallback gating) |
| mini-service: `SMARTBILL_PROXY_SECRET`, `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY` | Proxy auth + upstream provider keys (local model backend used when unset) |
| Build-time only: `SMARTBILL_MATH_LOG=1`, `SMARTBILL_MATH_SNAP=0` | Stream PostCSS engine rewrites / emergency v1 snap-off |

**External services (all optional):** Google GIS OAuth (`accounts.google.com/gsi/client`) + Drive REST v3 (`googleapis.com/drive/v3`, `upload/drive/v3`); Gemini `generativelanguage.googleapis.com`; Mistral `api.mistral.ai`; OpenRouter `openrouter.ai/api/v1`; Groq `api.groq.com/openai/v1`; Twilio `api.twilio.com`; any SMTP host; GST portal links (`gst.gov.in`, `einvoice1.gst.gov.in`, `ewaybill.nic.in` — informational links only).

**Sandbox/preview note:** this workspace serves the app through Caddy on port 81 → `localhost:3000`; use the Preview Panel, not `localhost:3000` directly. In this sandbox BOTH services run detached: the Next dev server on 3000 (GET / 200) and the `mini-services/ai-proxy` on 3001 (health `up`, local-model backend) so `/api/health` returns `status: ok`. The dev server must be started detached (a plain `nohup … &` dies with the tool session — use a double-fork launcher). `.zscripts/dev.sh` runs no db step (Prisma removed). Browser-E2E history lives in git log.

---

## 4. Directory tree

502 project files as shipped in the delivery zip (the repo additionally tracks the two generated delivery zips; `node_modules/`, `.next/`, `.git/`, `software/` (generated view), `tool-results/` stay out of the zip). One-line description beside every folder and file.

```
.
├── .editorconfig                  # LF+UTF-8+final-newline policy (pairs with .gitattributes)
├── .env.example                   # template for all env vars (AI proxy secret + OTP relay providers — no DATABASE_URL: IndexedDB-only)
├── .gitattributes                 # per-extension line-ending/linguist rules (LF everywhere except .bat/.cmd/.ps1)
├── .github/
│   └── workflows/build-windows.yml  # CI: ubuntu quality gates → Windows NSIS installer → optional Release attach
├── .gitignore                     # ignores node_modules/.next/dist/etc.; delivery zips are deliberately TRACKED
├── .lint-ratchet.json             # ESLint warning budget baseline (0) + dated note
├── AGENTS.md                      # binding agent rules (English-only, versioning, packaging procedure) + PROJECT-STRUCTURE.md rule
├── BUILD-VERSION.txt              # single source of truth for semver: "1.0.44"
├── README.md                      # project intro + GitHub Windows-build guide
├── bun.lock                       # Bun lockfile (committed)
├── components.json                # shadcn config (style new-york, css src/app/globals.css, aliases; "ui" → @/components/Common)
├── design-system.config.ts        # single source of truth for the math engine (grid/type/viewport/space/radius/zIndex/contrast)
├── docs/
│   ├── APP-LOCK-RECOVERY.md      # app-lock + OTP recovery design (factors, relay, storage scope)
│   ├── BUILD-WINDOWS.md           # end-user Windows installer guide + troubleshooting + architecture ASCII
│   ├── COMPREHENSIVE-REVIEW.md   # full-stack review report (integration, security, quality gates, E2E)
│   ├── DIAGNOSTICS-ENGINE.md     # diagnostics & self-repair engine design (checks, scoring, repairs, lifecycle)
│   └── MATH-ENGINE.md            # auto-math design-system engine v4.3 documentation (passes, audits, files)
├── download/README.md             # placeholder note "Here are all the generated files." (delivery page retired)
├── eslint.config.mjs              # ESLint flat config (next core-web-vitals + TS + scripts/tests overrides + ignores)
├── mini-services/
│   └── ai-proxy/                  # optional Bun mini-service on 127.0.0.1:3001 keeping AI keys server-side
│       ├── .env.example           # SMARTBILL_PROXY_SECRET + provider keys template
│       ├── README.md              # run instructions + endpoint table + hardening notes
│       ├── bun.lock               # its own lockfile
│       ├── index.ts               # the whole service: health/models/gemini/mistral/openrouter/groq + local model backend
│       └── package.json           # smartbill-ai-proxy (bun --hot index.ts; dep z-ai-web-dev-sdk)
├── next.config.ts                 # standalone output, live-zip redirects, allowedDevOrigins, strict TS, no sourcemaps
├── package.json                   # SmartBILL 1.0.44 — deps + all scripts (see §3)
├── postcss.config.mjs             # Tailwind v4 plugin + smartbillMathEngine() PostCSS pipeline
├── tsconfig.json                  # TS5 strict config: target ES2020, bundler resolution, `@/*` → `./src/*`, excludes tests/mini-services/upload
├── vitest.config.ts               # vitest 5 config: jsdom, globals, setupFiles, `@/` alias, CSS-stub plugin, coverage thresholds
├── PROJECT-STRUCTURE.md           # THIS document
├── public/
│   ├── apple-touch-icon.png       # 180×180 PWA icon (generated by gen:icons)
│   ├── desktop-loading.html       # Tauri first-load page (self-contained; verified-navigation poller + Build tag)
│   ├── favicon-32.png             # 32×32 icon
│   ├── icon-192.png               # 192×192 icon (any + maskable)
│   ├── icon-512.png               # 512×512 icon (any + maskable)
│   ├── manifest.json              # PWA manifest (name, shortcuts: new-invoice/scan/dashboard, icons)
│   ├── offline.html               # SW offline fallback page (self-contained, dark, Try-again + auto-retry)
│   ├── robots.txt                 # robots policy
│   ├── smartbill-favicon.svg      # SVG favicon
│   ├── smartbill-logo-1024.png   # 1024×1024 brand master (source for all icon generators)
│   ├── smartbill-logo.png         # 512×512 in-app logo asset
│   ├── smooth-scroll.js           # JS smooth-scroll engine (hooks scrollTo/scrollIntoView; respects reduced-motion)
│   ├── sw.js                      # service worker v1.0.4 (shell pre-cache, network-first navigate, SWR assets, opt-in SKIP_WAITING)
│   └── SmartBILL 1.0.44.zip       # GENERATED delivery zip (package:source; tracked in git; deliberately excluded from itself)
├── scripts/
│   ├── audit-math-coverage.ts     # engine coverage audit v4 (imports real engine; §Layout Primitives; per-file stats)
│   ├── audit-theme-contrast.ts   # WCAG AA audit over 5 themes in globals.css (OKLCH→sRGB→ratio; exit 1 on fail)
│   ├── build.ts                   # cross-platform `next build` + stage static/public into standalone + artifact cleanup
│   ├── check-tauri-versions.ts    # Rust crate ↔ npm minor-version alignment guard
│   ├── contrast-audit.mjs         # standalone contrast audit incl. accents (node, no deps)
│   ├── gen-design-tokens.ts       # emits src/styles/design-tokens.css from design-system.config.ts
│   ├── gen-icons.ts               # rasterize PWA PNG icons from the 1024 master
│   ├── gen-tauri-icons.ts         # generates src-tauri/icons/* (ico/.icns/PNGs) from the 1024 master
│   ├── lint-ratchet.ts             # fail build when ESLint warning count grows over baseline
│   ├── package-sidecar.ts         # build + stage standalone server into src-tauri/resources/server + download Bun runtime
│   ├── package-source.ts          # owner-requested source-zip packager (version stamping into tauri.conf/Cargo.toml)
│   ├── postcss-math-engine.mjs     # THE Auto-Math PostCSS engine v4.3 (6 passes; used by postcss.config.mjs)
│   └── software-view.ts           # regenerates software/ categorized view of the whole repo (generated folder)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── feedback/route.ts          # POST: LLM feedback organizer (translate+numbered list; 400/413/429/502)
│   │   │   ├── health/route.ts            # GET: liveness + ai-proxy dependency probe (always 200 ok; an unreachable optional ai-proxy reports `unavailable`)
│   │   │   ├── reminders/send/route.ts    # POST: reminder-webhook relay (CSP-safe outbound fetch; 400/413/429/502)
│   │   │   └── recovery/
│   │   │       ├── _lib.ts                # OTP relay shared lib: HMAC tokens, rate limits, providers (smtp/twilio/webhook/simulated)
│   │   │       ├── send-otp/route.ts      # POST send 6-digit code (+GET delivery-mode probe)
│   │   │       └── verify-otp/route.ts    # POST verify code → signed ticket
│   │   ├── global-error.tsx               # root-layout error boundary (own <html>; reload + report download; logger+capture)
│   │   ├── globals.css                   # 8,236-line design system: @theme, :root tokens, 5 theme blocks, retro skins, print CSS
│   │   ├── layout.tsx                    # root layout: 21 @fontsource + FA css imports, metadata, nonce-stamped FOUC script
│   │   └── page.tsx                       # the ONLY page: skip-link + DesktopLinkBridge + ErrorBoundary > WindowChrome > SmartBillApp
│   ├── components/
│   │   ├── Common/                        # 14 shared widgets (see §7 for details)
│   │   │   ├── AutoTextarea.tsx           # auto-growing textarea (rAF batched + ResizeObserver)
│   │   │   ├── DateInput.tsx             # DD/MM/YYYY date field + themed calendar portal (smart-year expansion)
│   │   │   ├── EmptyState.tsx            # empty-state block + EmptyTableState (ghost row keeps column dividers)
│   │   │   ├── HelpIcon.tsx              # "?" icon + flip-aware tooltip + optional Learn-more link
│   │   │   ├── Highlight.tsx             # search-match highlight (regex-escaped)
│   │   │   ├── Icon.tsx                  # FontAwesome icon wrapper + Icons registry (~70 named icons)
│   │   │   ├── MaskedInput.tsx           # masked inputs for GSTIN/PAN/Udyam/phone/IFSC/bank/pincode + checksum
│   │   │   ├── Modal.tsx                 # portal modal: focus trap, Esc, scroll lock, stacked aria-hidden counter
│   │   │   ├── NumberInput.tsx           # accounting number input (zero-clear + select-all on focus)
│   │   │   ├── Skeleton.tsx              # tab-swap loading grid (rows × cols pulse cells)
│   │   │   ├── SubTabs.tsx               # ARIA tabs pill row (roving tabindex + arrows)
│   │   │   ├── ThemedSelect.tsx          # native-select replacement: portal listbox, keyboard, type-ahead, searchable
│   │   │   ├── Toggle.tsx                # single-source on/off switch (44×24/20 grid)
│   │   │   └── index.ts                 # barrel re-exporting every Common component/type
│   │   └── smartbill/
│   │       ├── AppBanners.tsx            # narrow-viewport warning, offline banner, backup-permission banner, loading spinner
│   │       ├── BrandLogos.tsx            # inline SVG marks: GeminiLogo, MistralLogo, GoogleLogo
│   │       ├── Clock.tsx                 # status-bar clock (30s tick, visibility-change resync)
│   │       ├── CommandPalette.tsx        # Ctrl+K palette: nav commands, omnibar record search, NL status filters, recents
│   │       ├── DesktopLinkBridge.tsx     # Tauri bridge: external links via shell; window.open print shim iframe
│   │       ├── DiagnosticsProvider.tsx   # mounts diagnostics engine at app boot (init only)
│   │       ├── ErrorBoundary.tsx         # app-root boundary: Try Again/Reload/Download Error Report
│   │       ├── PanelErrorBoundary.tsx    # per-panel boundary used by TabContent
│   │       ├── ShortcutsHelp.tsx        # "?" shortcuts overlay from KEYBOARD_SHORTCUTS
│   │       ├── Sidebar.tsx               # nav sidebar: 6 sections, pinned rail, company selector, pin/collapse
│   │       ├── SidebarItem.tsx           # one nav row (badge, hover pin star, memoized)
│   │       ├── SmartBillApp.tsx          # THE composition root (900 lines) — see §7
│   │       ├── TabContent.tsx            # PANEL_REGISTRY (31 lazy entries) → per-tab rendering with boundaries
│   │       ├── Toaster.tsx               # toast queue overlay (retry/undo/dismiss-all; blur-pause)
│   │       ├── WelcomeTour.tsx           # 6-step first-run modal tour
│   │       ├── WindowChrome.tsx          # desktop shell: title bar + status bar + palette/shortcuts/tour hosting
│   │       ├── applock/
│   │       │   ├── LockScreen.tsx        # locked gate UI (password, lockout countdown, recovery entry)
│   │       │   ├── RecoveryFlow.tsx      # 4-step forgot-password flow (OTP → questions → reset)
│   │       │   └── useAutoLockIdle.ts    # idle watcher → lockNow()
│   │       ├── companyHandlers.ts        # ledger CRUD + saveToLedger pipeline + company CRUD + reminders
│   │       ├── dropdowns.tsx             # party/product autocomplete portals for the editor
│   │       ├── editorHandlers.ts        # editor input/item handlers + logo/attachment upload + stock-movement appliers
│   │       ├── exportHandlers.ts         # CSV / Excel / full-DB backup / bulk Excel exports
│   │       ├── gdriveSyncEngine.ts      # stateful Drive sync engine (debounced push, single-flight, echo guard)
│   │       ├── googleDriveService.ts     # GIS OAuth + Drive REST client (backups folder + sync file PATCH)
│   │       ├── miscHandlers.ts          # FY close/restore/view, audit-log clear, custom reset, backup-before-reset
│   │       ├── scanHandlers.ts          # AI scan pipeline (model cascade, pause/abort, Zod validation, registry upsert)
│   │       ├── toastBridge.ts            # 'sb:toast' CustomEvent bridge for non-React modules
│   │       ├── useAiExtractors.ts        # the 3 AI legs (Gemini/Mistral/OpenAI-vision), proxy-first + direct fallback
│   │       ├── useAppLockStore.ts         # zustand lock store (status/config/lockout; actions)
│   │       ├── useAppShellStore.ts       # zustand shell store (runtime snapshot, nav registration, undo, recents)
│   │       ├── useAuditLog.ts            # hash-chained audit log hook (logAction)
│   │       ├── useExpenseHandlers.ts     # expense CRUD + undo
│   │       ├── useGdriveSync.ts          # React wiring: launch pull, 2-min poll, applyRemote, toasts
│   │       ├── useGlobalErrorToasts.ts   # window error/unhandledrejection → throttled toasts + logger
│   │       ├── useIdleTimeout.ts         # idle → GDrive sign-out warning
│   │       ├── useKeyboardShortcuts.ts   # global shortcut handler (Ctrl+S/N/P/B, Alt+←, Ctrl+1-9, theme cycle, zoom)
│   │       ├── useLedgerAggregations.ts  # ALL ledger-derived memos (dashboard, gstSummary, filters, stock)
│   │       ├── useNotificationStore.ts   # status-bar notification feed store (max 20)
│   │       ├── usePanelFocusAnnouncement.ts # focus move + SR announcement on panel switch
│   │       ├── usePersistence.ts         # THE persistence hub (IDB load, debounced writes, cross-tab sync, quota monitor)
│   │       ├── usePrintEngine.ts         # hidden print iframe + handlePrint via renderToStaticMarkup
│   │       ├── useRuntimeSnapshot.ts     # cheap runtime snapshot + lazy searchRecords builder
│   │       ├── useSidebarHover.ts        # sidebar hover state machine
│   │       ├── useSwUpdatePrompt.ts      # SW registration + opt-in update flow
│   │       ├── useToasts.ts              # toast queue hook (timers, dedup, cap, bridge listener)
│   │       ├── useUrlHashSync.ts         # URL hash ↔ activeTab sync (back/forward)
│   │       └── panels/                   # 30+ feature panels (see §6/§7)
│   │           ├── AccountingPanel.tsx            # double-entry: journal entries, trial balance, GST ledger
│   │           ├── AdvanceReceiptPanel.tsx         # advance receipts register (GST on advances, adjustments)
│   │           ├── AuditLogPanel.tsx               # tamper-evident audit log viewer + verification + CSV
│   │           ├── CompaniesPanel.tsx              # multi-company CRUD + GSTIN/logo/composition editing
│   │           ├── DashboardPanel.tsx              # KPI dashboard, charts, aging, forecast, data-health, duplicates
│   │           ├── DiagnosticsPanel.tsx            # health score, issues, repairs, event log, AI feedback
│   │           ├── EInvoicePanel.tsx               # e-invoice IRN companion + NIC v1.1 JSON + QR placeholder
│   │           ├── EditorPanel.tsx                 # THE invoice editor (7 doc types, line items, totals)
│   │           ├── EwayBillPanel.tsx               # e-way bill Part-A/B companion + JSON export
│   │           ├── ExpensesPanel.tsx               # expense register + stats + CSV
│   │           ├── FinancialReportsPanel.tsx       # balance sheet, cash flow, ratio analysis
│   │           ├── GstPaymentPanel.tsx            # GST challans + liability dashboard + interest/late-fee
│   │           ├── GstReportsPanel.tsx             # GST hub: 17 flat sub-tabs incl. lazy 3B/9/9C/2B panels
│   │           ├── Gstr2bReconPanel.tsx            # GSTR-2B upload + 4-bucket reconciliation
│   │           ├── Gstr3bPanel.tsx                 # GSTR-3B monthly return + JSON/print + ITC seeding
│   │           ├── Gstr9Panel.tsx                 # GSTR-9 annual return (worker-computed) Parts I–VII
│   │           ├── Gstr9cPanel.tsx                 # GSTR-9C reconciliation statement Part A/B
│   │           ├── ItcReversalPanel.tsx            # ITC reversal worksheet (Rules 42/43/37, §17(5), ledger)
│   │           ├── LedgerPanel.tsx                 # sales register (virtualized 20K rows, bulk ops, saved views)
│   │           ├── ModalsPanel.tsx                 # the app's 9 shared modals (confirm/payment/reminder/export/…)
│   │           ├── PartiesPanel.tsx                # party master (virtualized, add/edit/delete-undo, CSV)
│   │           ├── PnLPanel.tsx                    # profit & loss statement + monthly chart
│   │           ├── PreviewPanel.tsx                # A4 preview modes (single/consolidated/statement) + zoom
│   │           ├── PrintEnginePanel.tsx            # module-level A4 markup renderers (invoice + statement + RealQR)
│   │           ├── ProductsPanel.tsx               # product/service registry (HSN rules, BOM badge)
│   │           ├── PurchaseOrdersPanel.tsx         # PO + GRN workflow + Match Invoice
│   │           ├── PurchasesPanel.tsx              # purchase register (ITC column, DN creation)
│   │           ├── RcmPanel.tsx                    # RCM liability register + self-invoice generation
│   │           ├── ScannerPanel.tsx                # AI Smart Scanner + Review Drafts tab
│   │           ├── SettingsPanel.tsx               # settings shell (search + 5 sub-tabs)
│   │           ├── TemplatesPanel.tsx             # invoice template editor (defaults, logo, columns, items)
│   │           ├── VouchersPanel.tsx               # receipt/payment/refund voucher register
│   │           ├── editor/                          # editor support files
│   │           │   ├── AttachmentThumbnail.tsx    # attachment thumbnail (blob hydrate from IDB)
│   │           │   ├── editorTypes.ts              # EditorInvoice/EditorCompany/EditorAttachment + EditorPanelProps
│   │           │   ├── editorUtils.ts              # HSN validation, large-taxpayer, Excel paste parse, POS autofill
│   │           │   ├── useInterStateAutoRebalance.ts # debounced CGST↔IGST rebalance on inter-state flip
│   │           │   └── useStockMovementOnSave.ts  # stock movement on save + reverseStockMovement on delete
│   │           ├── gst/                             # GST tab components + shared helpers
│   │           │   ├── ComingSoonTab.tsx           # stub for GSTR-1A/6/7/8/10
│   │           │   ├── DrillDownModal.tsx           # invoices behind a tax-head card (≤100)
│   │           │   ├── FilingChecklistTab.tsx      # 5-step filing checklist
│   │           │   ├── FilingStatusTracker.tsx     # filed/unfiled/overdue per month (localStorage persisted)
│   │           │   ├── GstSummaryTab.tsx          # summary cards + monthly chart + 1↔3B↔Books deltas
│   │           │   ├── Gstr1Tab.tsx                # GSTR-1 JSON/CSV/nil exports + HSN preview split
│   │           │   ├── Gstr4Tab.tsx                # composition annual return cards + JSON
│   │           │   ├── HsnSacTab.tsx               # HSN/SAC summary table (virtualized, cess aware)
│   │           │   ├── HsnSummaryPreview.tsx      # B2B/B2C HSN split preview (May-2025 GSTN rule)
│   │           │   ├── ItcTab.tsx                  # ITC register + GSTR-2B verify toggles
│   │           │   ├── ReconciliationTab.tsx       # GSTR-1↔3B↔Books 3-column variance view
│   │           │   ├── RefundTab.tsx              # RFD-01 calculators (inverted duty, exports)
│   │           │   ├── gstPanelShared.tsx         # gst worker singleton + FY list + SectionTitle/AnnualTable
│   │           │   ├── gstReportsConstants.ts    # FILING_KEY, MONTH_LABELS, PRIMARY_GST_TABS (17)
│   │           │   ├── gstReportsHelpers.ts       # isInvoiceInGstPeriod, CSV/JSON exports, tab keyboard nav, drill-down
│   │           │   └── gstReportsTypes.ts         # GstSummary/GstFilter/PurchaseStats + panel props types
│   │           ├── ledger/                          # ledger support files
│   │           │   ├── LedgerDetailModal.tsx      # click-to-open invoice detail modal
│   │           │   ├── LedgerPanel.constants.ts   # column widths/visibility constants + localStorage keys
│   │           │   ├── LedgerPanel.helpers.ts     # ariaSortFor/sortIndicator/toggleColumn
│   │           │   ├── LedgerPanel.types.ts       # LedgerStats/RecurringModalState/LedgerPanelProps/LedgerColumnKey
│   │           │   └── LedgerTableRow.tsx         # pure virtualized row (badges, actions, More menu)
│   │           └── settings/                        # settings sub-tabs + restore pipeline
│   │               ├── ApiKeysTab.tsx             # AI provider keys (masked, locked) + daily token budget
│   │               ├── DataManagementTab.tsx      # export/restore (enc too), snapshots, reset, FY closing
│   │               ├── GoogleDriveTab.tsx         # Drive config + manual backup/restore + Auto-Backup card
│   │               ├── PreferencesTab.tsx         # theme/accent/warmth/text-style/a11y/tour/about
│   │               ├── SecurityTab.tsx            # app lock enable/change/disable + OTP recovery config
│   │               ├── backupRestore.ts           # shared validated restore pipeline (both entry points)
│   │               ├── backupValidation.ts       # backup validation + sanitization (checksum, proto-pollution)
│   │               ├── settingsConstants.ts      # SETTINGS_TABS + SETTINGS_SEARCH_INDEX
│   │               └── settingsTypes.ts          # SettingsGdriveState/modal-state/FY-archive types + props
│   ├── constants/
│   │   ├── aiSecurity.ts             # PROMPT_INJECTION_GUARD_SYSTEM (shared by scanner + extractors)
│   │   ├── index.ts                  # DEFAULT_TEMPLATE, EXTRACTION_PROMPT, MAX_ATTACHMENTS, LOCAL_STORAGE_KEYS, AI_MODEL_PRICING
│   │   └── scannedDraftsCap.ts       # SCANNED_DRAFTS_CAP = 200
│   ├── engines/
│   │   └── diagnostics/              # the self-repair engine (browser-only, no React)
│   │       ├── capture.ts            # window error/rejection hooks + crash markers (localStorage mirror)
│   │       ├── checks/
│   │       │   ├── environment.ts     # quota/IDB/WebCrypto/log-cap/pending-crash checks
│   │       │   ├── integrity.ts       # shape/refs/FY/audit-chain checks
│   │       │   └── math.ts            # per-invoice math recompute + company GSTIN
│   │       ├── constants.ts          # version, keys, weights, bands, ISSUE_CODE_META (22 codes)
│   │       ├── engine.ts             # facade: init, scan, repairs, exports (interval + idle scans)
│   │       ├── exporter.ts          # JSON bundle + events/app-log CSV downloads
│   │       ├── index.ts              # public barrel
│   │       ├── repair.ts             # REPAIR_REGISTRY (safe auto vs manual) + repairIssues()
│   │       ├── scanner.ts            # loadScanContext + runDiagnosticsScan + score/status
│   │       ├── store.ts              # persisted DiagnosticsState (IDB smartbill_diagnostics_v1) + pub/sub
│   │       └── types.ts              # all engine types (issue codes, reports, events, repair shapes)
│   ├── global.d.ts                   # window.__SMARTBILL_* + PWA install + navigator.serial/locks typings
│   ├── hooks/
│   │   └── index.ts                  # useDebouncedIdb, useDebounce, useFocusTrap, useStableHandlers
│   ├── lib/
│   │   ├── tauri.ts                  # isDesktop() + tryOpenViaShell() (dynamic Tauri imports)
│   │   └── utils.ts                  # cn() (clsx + tailwind-merge)
│   ├── proxy.ts                      # middleware: CSP nonce + security headers + /__sb_identity echo
│   ├── services/                     # 19 files — IDB, backup, crypto, sync, AI clients, workers, reminders (see §7)
│   │   ├── ai-fetch.ts               # fetchWithRetry + fetchAIWithKeyRotation + provider circuit breaker
│   │   ├── ai-models.ts              # model catalog discovery/caching + resolvers + auto-cascade
│   │   ├── ai-proxy-client.ts        # client for mini-service (health/models/gemini/mistral/or/groq) + circuit
│   │   ├── ai-scanner.ts             # pure fetch-options builders for the 4 provider legs
│   │   ├── appLock.ts                # lock config PBKDF2 hashing/policy/persistence (localStorage key)
│   │   ├── backup-worker.ts          # streaming backup serializer worker (chunked, checksummed)
│   │   ├── backup.ts                 # auto-backup to disk + payload builder + kv collector + snapshot
│   │   ├── crypto.ts                # AES-GCM backup crypto + rate limits + upload validation + sha256
│   │   ├── gst-calc-worker.ts        # GST heavy-compute worker (gstr3b/9/9c/1/4/itc/refund/recon)
│   │   ├── idb.ts                   # THE IndexedDB wrapper (DB v2, 7 stores, invoicesStore, crash stash)
│   │   ├── image-compression-worker.ts # OffscreenCanvas compression worker (pooled)
│   │   ├── index.ts                 # services barrel (explicit named re-exports)
│   │   ├── integrations/
│   │   │   ├── _internal.ts         # _appendIdbArray (atomic IDB array append)
│   │   │   └── cost-tracking.ts      # AI usage recording + budget + cost estimation
│   │   ├── logger.ts                # leveled structured logger (redaction ring buffer → IDB)
│   │   ├── persist.ts               # persistIdbQuiet (quota-toast fire-and-forget writes)
│   │   ├── plugins.ts               # pluginRegistry — strict sandbox: deny-by-default register(plugin,{trusted}) + registerSandboxed worker realm
│   │   ├── reminders.ts             # reminder webhook service: config (localStorage) + dispatchReminderWebhook via the relay route
│   │   └── syncCore.ts              # pure multi-PC sync core (tracked keys, decisions, merges)
│   ├── styles/
│   │   ├── design-tokens.css        # GENERATED tokens (--ds-*, --type-*, --lh-*, --fluid-*) — do not edit
│   │   └── fa-font-display.css      # re-declares FA @font-face with font-display:swap (FOIT fix)
│   ├── types/
│   │   └── index.ts                  # ALL domain types (Invoice, Company, Party, Product, …)
│   ├── utils/                        # 22 pure-business modules (see §7 for every export)
│   │   ├── accounting.ts             # double-entry journals, trial balance, GST ledger (Rule 88A close)
│   │   ├── ai-extraction.ts          # getV/extractNum/sanitizeAIString/extractJSON
│   │   ├── color-temp.ts             # warmth slider → Kelvin → OKLCH
│   │   ├── csv.ts                    # escapeHtml/csvSanitize (formula injection)/csvCell/downloadCsv
│   │   ├── format.ts                 # dates (DD/MM/YYYY), currency (en-IN + worker fallback), words, MS_PER_DAY
│   │   ├── general.ts                # uuid, deepClone, isInvoiceOverdue, PRINT_CONSTANTS, pagination, mergeArraysById
│   │   ├── gst-engine.ts             # THE invoice totals engine (+ coerceItemTaxHeads, isRcmInvoice, cache)
│   │   ├── gst-returns.ts            # GSTR-1/3B/9/9C/4/2B/refunds/late-fee engines + Rule 88A setoff
│   │   ├── gst.ts                    # GST_RATE_CONFIG, INDIAN_STATES, HSN master, validators
│   │   ├── index.ts                  # utils barrel (11 modules; color-temp/textStyles NOT in barrel)
│   │   ├── invoice-factory.ts        # getCompanyTemplates/getNewInvoice (template → fresh invoice)
│   │   ├── invoice-numbering.ts     # generateNextInvoiceNumber (FY-aware) + checkDuplicateInvoice
│   │   ├── itc-reversal.ts           # Rule 42/43/180-day/§17(5)/ITC ledger engines
│   │   ├── lru-cache.ts              # createLruCache
│   │   ├── print-palette.ts          # single-hue A4 palette derivation (logoColor → 9 CSS vars)
│   │   ├── scan-audit.ts             # post-scan GST audit warnings + audit hash chain verify
│   │   ├── search-index.ts           # createTrigramIndex
│   │   ├── smartbill-utils.ts        # compatibility re-export barrel (validation/format/csv/…)
│   │   ├── textStyles.ts            # TEXT_STYLES registry (23 styles) + applyTextStyle
│   │   ├── theme.ts                  # THEME_* constants, 20 accents, applyTheme/applyAccent/syncAccentToTheme
│   │   ├── ui-utils.ts               # font scale (Ctrl+/-) + high-contrast toggle
│   │   └── validation.ts             # validateGSTIN (checksum)/validatePAN/safeNum/round2
│   └── __tests__/                    # 213 files: 210 tests + setup.ts + helpers/themed-select.ts + diagnostics/fixtures.ts (coverage detail §17)
│       ├── a11y/axe-audit.test.tsx   # jest-axe zero-violation audit (app shell, palette, shared Modal) (3)
│       ├── app/
│       │   ├── api/feedback/route.test.ts   # 503 not-available-in-build, guard, throttle
│       │   ├── api/health/route.test.ts    # 200 ok + aiProxy optional ('unavailable'), version resolution
│       │   ├── api/recovery/otp.test.ts    # token sign/verify/tamper/expiry, limits, providers, production fail-closed secret
│       │   ├── api/request-guard.test.ts   # same-origin/JSON guard + DNS-resolved SSRF blocklist (incl. IPv4-mapped IPv6 forms), desktop-LAN allowed (282 lines)
│       │   ├── global-error.test.tsx        # root boundary fallback, logger routing, report download (24)
│       │   ├── layout-fouc-parity.test.ts  # FOUC script ↔ theme/accent/warmth/text-style/font-scale parity (30)
│       │   ├── layout.test.tsx             # layout contract: children, fonts, nonce, metadata (15)
│       │   ├── next-config.test.ts         # 4 stale-zip redirects; fail-open (2)
│       │   └── page.test.tsx               # page shell contract: skip-link, boundaries, spinner (35)
│       ├── components/
│       │   ├── Common/                          # 12 widget tests (359 total)
│       │   │   ├── AutoTextarea.test.tsx        # height auto-adjust, memo (15)
│       │   │   ├── DateInput.test.tsx           # 8-digit typing, smart-year, backspace, paste (13)
│       │   │   ├── EmptyState.test.tsx          # title/description/icon/action (16)
│       │   │   ├── HelpIcon.test.tsx            # tooltip behaviors (19)
│       │   │   ├── Highlight.test.tsx           # matches, regex-special chars (27)
│       │   │   ├── Icon.test.tsx                # className, a11y, memo, registry (47)
│       │   │   ├── MaskedInput.test.tsx         # all 7 masks + GSTIN checksum (44)
│       │   │   ├── Modal.test.tsx               # open/close, Esc/backdrop, a11y, stacking (35)
│       │   │   ├── Skeleton.test.tsx            # rows/cols grid (21)
│       │   │   ├── SubTabs.test.tsx             # keyboard nav, aria, count slot (41)
│       │   │   ├── ThemedSelect.test.tsx        # open/close, selection, keyboard, searchable (61)
│       │   │   ├── Toggle.test.tsx              # switch semantics (9)
│       │   │   └── index.test.ts                # barrel completeness (11)
│       │   ├── common.test.tsx                   # legacy multi-widget suite (61)
│       │   ├── smartbill.test.tsx               # Toaster/banners/spinner/SidebarItem smoke (38)
│       │   └── smartbill/                        # root tests (~40 files)
│       │       ├── AppBanners.test.tsx           # 4 banner components (24)
│       │       ├── BrandLogos.test.tsx           # 3 SVG logos (26)
│       │       ├── Clock.test.tsx                # time render (5)
│       │       ├── CommandPalette.test.tsx       # combobox wiring, filtering, NL filter (9)
│       │       ├── DesktopLinkBridge.test.tsx    # browser no-op, interception, window.open patch (25)
│       │       ├── ErrorBoundary.test.tsx        # catching, resetKey, report download (16)
│       │       ├── PanelErrorBoundary.test.tsx   # catching, recovery, default export (12)
│       │       ├── ShortcutsHelp.test.tsx        # render/dismissal (5)
│       │       ├── Sidebar.test.tsx              # sections, pin sync, storage catches (40)
│       │       ├── SidebarItem.test.tsx          # rendering, badge, memo (23)
│       │       ├── SmartBillApp.branches.test.tsx # branch coverage, fake-indexeddb (33)
│       │       ├── SmartBillApp.test.tsx          # import chain, integration render (38)
│       │       ├── TabContent.test.tsx           # routing per tab, editor props, unknown tab (10)
│       │       ├── Toaster.test.tsx              # roles, actions, pause/resume (33)
│       │       ├── WelcomeTour.test.tsx          # steps, keyboard, dismissal, themes copy (42)
│       │       ├── WindowChrome.test.tsx         # shell, palette, notifications, undo, clock (166)
│       │       ├── applock/LockScreen.test.tsx   # render, attempts, forgot-password (6)
│       │       ├── companyHandlers.test.tsx     # save pipeline, switch, delete, QA locks (118)
│       │       ├── dropdowns.test.tsx            # dropdown portals + selection contract (77)
│       │       ├── editorHandlers.test.ts        # prefixes, validation, stock, uploads (168)
│       │       ├── exportHandlers.test.ts        # CSV/Excel/DB/bulk exports (64)
│       │       ├── gdriveSyncEngine.test.tsx    # engine behaviors, fake-indexeddb (13)
│       │       ├── googleDriveService.test.tsx   # OAuth, tokens, backup ops (101)
│       │       ├── miscHandlers.test.ts          # FY, audit clear, custom reset (59)
│       │       ├── scanHandlers.test.ts          # schema, pipelines, aborts, dedup (221)
│       │       ├── toastBridge.test.ts           # event contract + integration (5)
│       │       ├── useAiExtractors.test.ts      # proxy-first, fallbacks, aborts (58)
│       │       ├── useAppShellStore.test.ts      # store surface incl. history sync (147)
│       │       ├── useAuditLog.test.tsx          # hash chain, concurrency, fallback (43)
│       │       ├── useGdriveSync.test.tsx       # hook integration (7)
│       │       ├── useIdleTimeout.test.ts       # timer, reset, SSR guard (14)
│       │       ├── useKeyboardShortcuts.test.ts # every shortcut + teardown (112)
│       │       ├── useLedgerAggregations.test.tsx # every memo incl. QA outward fields (127)
│       │       ├── usePersistence.test.tsx      # cross-tab merges, migration, quota (159)
│       │       ├── usePrintEngine.test.tsx      # print modes, timers, cleanup (50)
│       │       ├── useSidebarHover.test.ts      # state machine (16)
│       │       ├── useSwUpdatePrompt.test.tsx   # registration, update flow, fresh-install (21)
│       │       ├── useToasts-additional.test.tsx # undo, persistent, pause/resume (36)
│       │       ├── useToasts.test.tsx           # queue, dedup, durations (19)
│       │       ├── useUrlHashSync.test.ts       # hash read/write/popstate (50)
│       │       └── panels/                      # panel tests (67 files)
│       │           ├── AccountingPanel.test.tsx       # tabs, journal, TB, GST ledger (68)
│       │           ├── AdvanceReceiptPanel.test.tsx  # advances, adjustments, IDB (57)
│       │           ├── AuditLogPanel.test.tsx         # filters, verification, CSV (47)
│       │           ├── CompaniesPanel.test.tsx        # cards, edit form, delete (104)
│       │           ├── DashboardPanel.test.tsx       # KPIs, charts, aging, duplicates (97)
│       │           ├── EInvoicePanel.test.tsx         # IRN, QR, JSON, NIC edges (100)
│       │           ├── EditorPanel.test.tsx          # full editor surface (220)
│       │           ├── EwayBillPanel.test.tsx        # Part-A/B, modals, export (146)
│       │           ├── ExpensesPanel.test.tsx        # stats, modal, search (98)
│       │           ├── FinancialReportsPanel.test.tsx # BS/CF/ratios (97)
│       │           ├── GstPaymentPanel.test.tsx      # liability, challans, late fee (77)
│       │           ├── GstReportsPanel.test.tsx      # flat tabs, lazy panels, ARIA (72)
│       │           ├── Gstr2bReconPanel.test.tsx    # upload, buckets, persistence (77)
│       │           ├── Gstr3bPanel.branches.test.tsx # branch coverage (22)
│       │           ├── Gstr3bPanel.test.tsx         # sections, exports, ITC seeding (27)
│       │           ├── Gstr9Panel.test.tsx          # Parts I–VII, worker, debounce (92)
│       │           ├── Gstr9cPanel.test.tsx        # Part A/B, certification, export (72)
│       │           ├── ItcReversalPanel.test.tsx    # Rules 42/43/37, ledger (113)
│       │           ├── LedgerPanel.test.tsx         # filters, columns, bulk ops (125)
│       │           ├── ModalsPanel.test.tsx        # all 9 modals + Escape priority (224)
│       │           ├── PartiesPanel.test.tsx       # table, modal, undo (72)
│       │           ├── PnLPanel.test.tsx           # P&L + monthly trend (33)
│       │           ├── PreviewPanel.test.tsx       # modes, zoom, duplicate (22)
│       │           ├── PrintEnginePanel.test.tsx  # invoice markup, statement (64)
│       │           ├── ProductsPanel.branches.test.tsx # validation edges (41)
│       │           ├── ProductsPanel.test.tsx     # registry, HSN, inline edit (134)
│       │           ├── PurchaseOrdersPanel.test.tsx # PO form, Match Invoice (23)
│       │           ├── PurchasesPanel.test.tsx    # register, filters, actions (108)
│       │           ├── RcmPanel.test.tsx          # RCM rows, self-invoices, CSV (65)
│       │           ├── ScannerPanel.test.tsx     # scan UI, drafts, raw-AI modal (141)
│       │           ├── SettingsPanel.test.tsx    # search, tablist, a11y (109)
│       │           ├── TemplatesPanel.test.tsx  # template CRUD + defaults (150)
│       │           ├── VouchersPanel.test.tsx   # voucher register + IDB (115)
│       │           ├── editor/                        # 5 files (102)
│       │           │   ├── AttachmentThumbnail.test.tsx # blob/dataUrl render (15)
│       │           │   ├── editorTypes.test.ts       # editor type surface (10)
│       │           │   ├── editorUtils.test.ts       # paste/HSN/taxpayer/POS (39)
│       │           │   ├── useInterStateAutoRebalance.test.ts # rebalance guards (14)
│       │           │   └── useStockMovementOnSave.test.ts # apply/reverse/delta (24)
│       │           ├── gst/                           # 16 files (320)
│       │           │   ├── ComingSoonTab.test.tsx     # stub render (14)
│       │           │   ├── DrillDownModal.test.tsx    # states (18)
│       │           │   ├── FilingChecklistTab.test.tsx # steps (14)
│       │           │   ├── FilingStatusTracker.test.tsx # filing states (17)
│       │           │   ├── GstSummaryTab.test.tsx     # cards, deltas, composition (42)
│       │           │   ├── Gstr1Tab.test.tsx          # exports + HSN split (17)
│       │           │   ├── Gstr4Tab.test.tsx          # composition dealer (17)
│       │           │   ├── HsnSacTab.test.tsx        # HSN summary (18)
│       │           │   ├── HsnSummaryPreview.test.tsx # B2B/B2C split (12)
│       │           │   ├── ItcTab.branches.test.tsx  # txn filter, signs, CSV (30)
│       │           │   ├── ItcTab.test.tsx           # ITC register (21)
│       │           │   ├── ReconciliationTab.test.tsx # 3-column variance (20)
│       │           │   ├── RefundTab.test.tsx        # refund calculators (18)
│       │           │   ├── gstReportsConstants.test.ts # tab registry (20)
│       │           │   ├── gstReportsHelpers.test.ts  # period predicate + exports (30)
│       │           │   └── gstReportsTypes.test.ts   # types (12)
│       │           ├── ledger/                        # 5 files (146)
│       │           │   ├── LedgerDetailModal.test.tsx # detail modal (34)
│       │           │   ├── LedgerPanel.constants.test.ts # column constants (24)
│       │           │   ├── LedgerPanel.helpers.test.ts  # helpers (23)
│       │           │   ├── LedgerPanel.types.test.ts   # type surface (8)
│       │           │   └── LedgerTableRow.test.tsx    # row render + badges (57)
│       │           └── settings/                      # 9 files (313)
│       │               ├── ApiKeysTab.test.tsx         # keys UI + budget (30)
│       │               ├── DataManagementTab.test.tsx  # restore pipelines + FY (53)
│       │               ├── GoogleDriveTab.branches.test.tsx # OAuth fallbacks (23)
│       │               ├── GoogleDriveTab.test.tsx     # Drive config + backups (61)
│       │               ├── PreferencesTab.test.tsx     # appearance + a11y prefs (58)
│       │               ├── SecurityTab.test.tsx        # lock states (11)
│       │               ├── backupValidation.test.ts    # checksum/shape/pollution (41)
│       │               ├── settingsConstants.test.ts   # tabs + search index (25)
│       │               └── settingsTypes.test.ts       # types (11)
│       ├── constants/
│       │   ├── aiSecurity.test.ts            # injection guard contract (6)
│       │   ├── index.test.ts                # template/prompt/keys/pricing (19)
│       │   └── scannedDraftsCap.test.ts     # cap value contract (10)
│       ├── engine/                           # design-system + audits + diagnostics (21 files)
│       │   ├── audit-math-coverage.test.ts  # audit CLI shape + output (35)
│       │   ├── audit-theme-contrast.test.ts # WCAG math + live audit (20)
│       │   ├── build-script.test.ts         # delivery cleanup (4)
│       │   ├── check-tauri-versions.test.ts # parsers + live tree (15)
│       │   ├── design-system.config.test.ts # config math (42)
│       │   ├── diagnostics/                  # 9 files (105)
│       │   │   ├── capture.test.ts          # capture + reconcile (16)
│       │   │   ├── engine.test.ts           # runScan/repairs over fake-indexeddb (14)
│       │   │   ├── exporter.test.ts         # CSV/bundle builders (10)
│       │   │   ├── fixtures.ts              # shared ₹236 invoice/company/item fixtures
│       │   │   ├── integrity-checks.test.ts # shape/refs/FY/audit (16)
│       │   │   ├── math-checks.test.ts      # verifyInvoiceMath/company (16)
│       │   │   ├── registration.test.ts    # engine registration source scan (11)
│       │   │   ├── repair.test.ts           # registry + round-trip repairs (16)
│       │   │   └── scoring.test.ts          # computeScore/bands (6)
│       │   ├── gen-design-tokens.test.ts   # generator output + idempotency (29)
│       │   ├── math-engine-css.test.ts     # shipped-CSS engine rules (51)
│       │   ├── package-source.test.ts      # zip version stamping (77)
│       │   ├── postcss-math-engine.test.ts # all 6 passes (102)
│       │   ├── software-view.test.ts       # generator integrity + quarantine (22)
│       │   ├── span-track-law.test.ts      # v4.2.2 zoom-stack law (8)
│       │   ├── text-styles.test.ts         # registry + FOUC sync (40)
│       │   └── theme-skins-retro.test.ts   # Win98/XP skins §26e–j (55)
│       ├── helpers/themed-select.ts         # shared ThemedSelect test helper (getSelect/open/selectOption…)
│       ├── hooks/index.test.tsx             # the 4 custom hooks (57)
│       ├── lib/utils.test.ts                # cn() behavior (37)
│       ├── proxy.test.ts                    # CSP/nonce/identity/headers (29)
│       ├── services/                        # every service (21 files, 1,327 tests)
│       │   ├── ai-fetch.test.ts             # retry/rotation/circuit (100)
│       │   ├── ai-proxy-client.test.ts     # secret header + circuit (94)
│       │   ├── ai-scanner.test.ts          # fetch-options builders (93)
│       │   ├── appLock.test.ts             # policy/hash/lockout (28)
│       │   ├── backup-worker.test.ts      # worker protocol (77)
│       │   ├── backup.test.ts              # auto-backup + payload (120)
│       │   ├── crypto.test.ts              # encryption + limits + upload (105)
│       │   ├── gst-calc-worker.test.ts    # message routing (33)
│       │   ├── idb.branches.test.ts       # targeted branches (24)
│       │   ├── idb.test.ts                # THE IDB suite (322)
│       │   ├── image-compression-worker.test.ts # compression worker (15)
│       │   ├── index.test.ts              # barrel re-exports (15)
│       │   ├── integrations-internal.test.ts # _appendIdbArray (9)
│       │   ├── logger.test.ts             # redaction + persistence (117)
│       │   ├── persist.test.ts            # persistIdbQuiet (9)
│       │   ├── plugins.test.ts            # registry behaviors (95)
│       │   └── syncCore.test.ts          # decisions + merges (33)
│       ├── setup.ts                        # global setup: jest-dom, fake-indexeddb/auto, polyfills, resets
│       ├── tauri/config.test.ts            # tauri.conf.json contract
│       ├── types/index.test.ts             # domain-type smoke (18)
│       └── utils/                          # 24 files (~1,586 tests incl. 3 property suites)
│           ├── accounting.property.test.ts # fast-check double-entry balance (8)
│           ├── accounting.test.ts          # journals/TB/GST ledger (137)
│           ├── ai-extraction.test.ts       # AI coercion helpers (41)
│           ├── color-temp.test.ts         # Kelvin/OKLCH pipeline (16)
│           ├── csv.test.ts                # escape + formula injection (136)
│           ├── format.test.ts             # dates/currency/words (135)
│           ├── general.test.ts            # uuid/overdue/clone/pagination (129)
│           ├── gst-engine.property.test.ts # fast-check invariants (8)
│           ├── gst-engine.test.ts         # totals engine matrix (207)
│           ├── gst-returns.property.test.ts # fast-check B2B fidelity + Rule 42 (5)
│           ├── gst-returns.test.ts        # all return engines (263)
│           ├── gst.test.ts               # rates/states/HSN/validators (63)
│           ├── index.test.ts             # barrel (19)
│           ├── invoice-factory.test.ts    # templates/factory (27)
│           ├── invoice-numbering.test.ts # numbering/duplicates (18)
│           ├── itc-reversal.test.ts      # ITC rules (111)
│           ├── lru-cache.test.ts         # LRU (10)
│           ├── print-palette.test.ts     # palette derivation (11)
│           ├── scan-audit.test.ts        # audit warnings + chain (128)
│           ├── search-index.test.ts      # trigram index (16)
│           ├── smartbill-utils.test.ts   # barrel (8)
│           ├── theme.test.ts             # themes/accents (40)
│           ├── ui-utils.test.ts          # font scale + contrast (26)
│           └── validation.test.ts        # GSTIN/PAN/rounding (24)
├── src-tauri/                        # the Windows desktop shell (Rust/Tauri 2)
│   ├── .gitignore                    # ignores target/gen + staged binaries/resources
│   ├── Cargo.lock                    # committed Rust lockfile (version-aligned with bun.lock by check:tauri)
│   ├── Cargo.toml                    # crate smartbill 1.0.44 (tauri 2.12, plugins shell/dialog/fs; release LTO)
│   ├── README.md                     # architecture + build notes for the Rust shell
│   ├── build.rs                      # tauri_build::build()
│   ├── capabilities/default.json     # ACL: shell-open/dialog/fs + remote 127.0.0.1:3000–3009 URLs
│   ├── icons/                     # generated by gen:tauri-icons (from the 1024 master) — full set:
│   │   ├── 32x32.png / 64x64.png / 128x128.png / 128x128@2x.png   # Linux/misc PNG sizes
│   │   ├── Square30x30Logo.png / Square44x44Logo.png / Square71x71Logo.png / Square89x89Logo.png / Square107x107Logo.png / Square142x142Logo.png / Square150x150Logo.png / Square284x284Logo.png / Square310x310Logo.png  # Windows Store tile set
│   │   ├── StoreLogo.png          # Windows Store logo
│   │   ├── icon.ico               # Windows app icon
│   │   ├── icon.icns              # macOS app icon
│   │   └── icon.png               # source PNG (referenced by tauri.conf bundle.icon)
│   ├── installer-hooks.nsh           # NSIS hooks (legacy-install cleanup during upgrade)
│   ├── src/
│   │   ├── lib.rs                    # sidecar supervisor (1,416 lines): STICKY saved port + first-launch 3000-3009 scan, sidecar.pid single-instance handling, busy-port health probe + dialogs, identity, shadow copy, recovery_secret generation — `#[cfg(test)]` unit suites for the launch-decision table + recovery secret
│   │   └── main.rs                   # entry → smartbill_lib::run()
│   └── tauri.conf.json               # window 1440×900, offline WebView2 installer, NSIS perMachine bundle
└── upload/SmartBILL 1.0.44.zip        # mirror of the delivery zip (owner download path; written by package:source)
```

**Environment/infra files (not part of the shipped zip):** the sandbox gateway (Caddy on :81 — platform-managed, its config is NOT a repo file), `dev.log`/`server.log` (tee output, generated), `next-env.d.ts` + `tsconfig.tsbuildinfo` (generated by `next dev`/`tsc`), `.zscripts/` (platform startup scripts — not in this checkout; do not edit), `software/` (generated categorized view — regenerated by `bun run software:sync` and by the engine test suite; gitignored, never hand-edit), `skills/`, `node_modules/`, `.next/`, `tool-results/` (agent scratch).

---

## 5. Architecture

**Layers** (all inside one Next.js app; the browser holds ALL business logic — the server is only a thin API surface):

1. **Rust desktop shell** (`src-tauri/src/lib.rs`) — spawns the Bun sidecar running the standalone Next server on the SAVED preferred port (`%APPDATA%\SmartBILL\port_pref.json`). Owner-directed behavior: when the saved port is BUSY at launch the app MIGRATES FORWARD — the supervisor scans strictly above the held port for the first free candidate (3000–3009), and once the app opens there that port becomes the NEW saved default (data saved under the old port stays in that origin's IndexedDB). While the sidecar runs, its PID + executable path live in `%APPDATA%\SmartBILL\sidecar.pid` (deleted on clean exit). Busy-saved-port resolution: a live `sidecar.pid` pointing at our own binary → terminate the stale sidecar + wait ≤10 s for the port; still busy → `GET /api/health` (2 s timeout): `service === 'smartbill'` → "already running" dialog + exit (single-instance); any other holder → `MoveToNextFreePort` (the fall-forward path above). Also verifies a per-launch identity token, navigates the hidden window, supervises crashes (pre-warm → retry → per-user shadow copy), and generates/persists the 32-byte `%APPDATA%\SmartBILL\recovery_secret` passed to the sidecar as `SMARTBILL_RECOVERY_SECRET`. Only exists in the installed Windows app.
2. **Next.js server surface** (`src/app/`) — one client-only page (`/`), 4 API route groups (`/api/health`, `/api/feedback`, `/api/recovery/*`, `/api/reminders/send`), security middleware (`src/proxy.ts`), the root layout that loads fonts/tokens and runs the FOUC-prevention script. Every POST route family gates on the shared same-origin JSON guard (`src/lib/api-guards.ts`), and the reminder relay policy-checks its outbound target (DNS-resolved SSRF guard; desktop mode allows LAN).
3. **App composition root** (`src/components/smartbill/SmartBillApp.tsx`) — owns ~60 useState + refs, wires all handler hooks, persistence, sync, shortcuts, the lock gate, banners, and renders `WindowChrome` + `Sidebar` + `TabContent` + `ModalsPanel` + `Toaster`.
4. **Panel layer** (`src/components/smartbill/panels/**`) — 30+ lazily-loaded feature panels routed by `TabContent`'s `PANEL_REGISTRY` (30 entries covering 32 tab ids — `scan`+`scanned_drafts` and `purchase_orders`+`user_management` share entries), each wrapped in `PanelErrorBoundary` + Suspense.
5. **Handler/logic hooks** (`src/components/smartbill/*Handlers.ts`, `use*.ts`) — `saveToLedger` pipeline, editor handlers, scan pipeline, exports, aggregations, persistence.
6. **Services layer** (`src/services/**`) — IndexedDB wrapper + split invoices store (with the App-Lock at-rest AES-GCM envelope over the sensitive KV surface + `invoices` store), backup/restore builders, crypto, Google Drive client + sync engine, AI clients (fetch/options/models/proxy), workers (image compression, backup serialization, GST calc), logger, plugin registry, reminder webhook service, app-lock crypto, sync core.
7. **Pure engines** (`src/utils/**`, `src/engines/diagnostics/**`) — GST math engine, returns engines, accounting double-entry, ITC rules, scan audit + hash chain, diagnostics checks/repairs. No React, no storage (except diagnostics store).
8. **Optional sidecar service** (`mini-services/ai-proxy`) — separate Bun process on 3001 that holds AI provider keys server-side and/or answers with a built-in local model.

**Data flow — creating and saving an invoice (the canonical lifecycle):**

1. User clicks "New Invoice" (Sidebar/shortcut/palette) → `SmartBillApp.navigateTo('edit')` (dirty-confirm) → `handleSidebarItemClick('edit')` seeds `setInvoice(getNewInvoice(activeCompany))` (template defaults + next number from `generateNextInvoiceNumber`).
2. `EditorPanel` edits the draft; every keystroke flows through `useEditorHandlers.handleInputChange/handleItemChange`; `useInterStateAutoRebalance` silently converts CGST/SGST↔IGST when inter-state flips; totals recompute via `getInvoiceTotals` (WeakMap-cached in `gst-engine.ts`).
3. Ctrl+S → `useKeyboardShortcuts` → `companyHandlers.saveToLedger()` (stable via `useStableHandlers`): `validateInvoiceForSave` (GST rules) → duplicate check → `setCompanies` ledger commit (deferred updater) with `_rev`/`updatedAt` stamps → `invoicesStore.save(invoice, companyId)` (immediate O(1) IDB write; write failure dispatches `smartbill-idb-write-failed`) → stock movement (`applyStockMovement(Delta)ForInvoice`) → party/product registry auto-upsert → `pluginRegistry.invokeHooks('afterSave')` → optional auto-backup (`saveAutoBackup` / Drive `uploadBackup`) → BroadcastChannel `INVOICE_UPDATE` for other tabs → toasts.
4. `usePersistence`'s debounced writers (300–500 ms) persist the companies blob (`smartbill_companies`, ledger stripped) and the other state keys; `useLedgerAggregations` recomputes dashboard/GST/purchase/stock memos; `useRuntimeSnapshot`/`useAppShellStore.setRuntime` publish the new runtime snapshot to the title bar; audit `logAction('SAVE', …)` appends a hash-chained entry persisted to `smartbill_audit_log`.
5. IDB writes flow through the pending-write registry → mirrored to localStorage on `pagehide` (crash stash) → `reconcileCrashStash` replays on next load; Drive sync's `subscribeSyncDirty` (wired into every `idb` writer via `syncCore.markSyncDataDirtyIfTracked`) schedules a debounced Drive push (4 s) when a tracked key changes.

**Rendering flow:** `page.tsx` → `DesktopLinkBridge` + `ErrorBoundary` → `WindowChrome` (title bar + status bar + overlays) → `SmartBillApp` → early gate: `appLockStatus === 'locked'` → `<LockScreen/>`; else `isAppLoading` spinner; else full shell (Sidebar + TitleBar + TabContent + ModalsPanel + Toaster). `TabContent` maps `activeTab` → lazy panel; URL hash synced by `useUrlHashSync`.

```mermaid
flowchart TB
  subgraph Desktop["Windows desktop (installed app)"]
    RS[Rust shell src-tauri/src/lib.rs] -->|spawn+supervise| BUN[Bun sidecar runtime]
    BUN -->|server.js on 127.0.0.1:3000-3009| NS[Next standalone server]
    RS -->|verified navigation| WV[WebView2 window]
  end
  subgraph Browser["Browser / WebView (all logic)"]
    PG["page.tsx (skip-link + ErrorBoundary)"] --> WC[WindowChrome shell]
    WC --> SBA[SmartBillApp composition root]
    SBA -->|"lock gate"| LS[LockScreen / RecoveryFlow]
    SBA --> SB[Sidebar + TabContent PANEL_REGISTRY]
    SB --> P[30+ panels Editor/Ledger/GST/Scanner/…]
    SBA --> HH[handler hooks: company/editor/scan/export/misc/expense]
    HH --> PERS[usePersistence]
    PERS --> IDB[(IndexedDB SmartBillDB v3: store v1-KV + invoices + parties + products + companies + templates + kv v2-scaffold)]
    PERS --> LS2[(localStorage: theme, lock, prefs, crash stash)]
    P --> ENG[engines: gst-engine, gst-returns, accounting, itc-reversal]
    P --> DIAG[diagnostics engine: checks + repairs]
    SBA --> TOAST[Toaster + NotificationStore]
  end
  WV --> PG
  subgraph Server["Next server surface"]
    H[/api/health/]
    F[/api/feedback LLM/]
    O[/api/recovery send-otp, verify-otp/]
    R[/api/reminders/send webhook relay/]
    MW[proxy.ts: CSP nonce + security headers]
  end
  NS --> MW --> PG
  subgraph External["Optional online services"]
    AIP[ai-proxy mini-service :3001]
    GEM[Gemini / Mistral / OpenRouter / Groq APIs]
    GD[Google Drive REST v3]
    SMTP[SMTP / Twilio / webhook]
  end
  P -.AI scan.-> AIP -.-> GEM
  PERS -.Drive sync.-> GD
  O -.OTP.-> SMTP
  R -.reminder payload.-> WU[user's email/SMS gateway webhook]
```

**Cross-tab & multi-device model:** BroadcastChannel `smartbill_sync` (`{__schema:1}` `INVOICE_UPDATE` / `STATE_UPDATE` messages; `_rev`-aware invoice merge, `_v`-aware company merge in `usePersistence`; the diagnostics AUTO-repair pass also publishes each repaired invoice as an `INVOICE_UPDATE` with `_rev` bumped, so the live React ledger merges repairs exactly like a cross-tab edit and the next `saveBatch` cannot revert them); Google Drive `smartbill_sync_current.json` (single-flight engine in `gdriveSyncEngine.ts`, decisions in `services/syncCore.ts`, bookkeeping in IDB `smartbill_sync_state`).

---

## 6. Features / modules

Each feature: purpose → files → entry point → key functions/components → state → APIs → data read/written → quirks.

### 6.1 App shell & navigation
- **Files:** `src/app/page.tsx`, `SmartBillApp.tsx`, `WindowChrome.tsx`, `Sidebar.tsx`, `SidebarItem.tsx`, `TabContent.tsx`, `useAppShellStore.ts`, `useUrlHashSync.ts`, `usePanelFocusAnnouncement.ts`, `useSidebarHover.ts`, `Clock.tsx`, `AppBanners.tsx`, `WelcomeTour.tsx`, `ShortcutsHelp.tsx`, `CommandPalette.tsx`, `useKeyboardShortcuts.ts`.
- **Entry:** `page.tsx` → dynamic(no-SSR) `WindowChrome` + `SmartBillApp`.
- **Key:** `PANEL_REGISTRY` (30 entries covering 32 tab ids) in `TabContent`; `NAV_COMMANDS` (29) + `KEYBOARD_SHORTCUTS` + `KNOWN_TABS` (32 ids) in `useAppShellStore`; `navigateTo(tab, {force})` (dirty-confirm) in SmartBillApp; `FLAT_ITEMS`/`SIDEBAR_SECTIONS` (6 groups) in Sidebar; `initHistorySync` (popstate/hashchange + pushState `#tab`).
- **State:** `useAppShellStore` (runtime snapshot, registered navigators, palette/shortcuts/tour flags, breadcrumb, undo stack 10, `openedStubs` recents persisted in `localStorage['smartbill_recent_opened']`), `activeTab` useState + URL hash mirror.
- **Data:** localStorage `PINNED_TABS`, `COLLAPSED_SECTIONS`, `RECENT_OPENED`, `THEME_PREF`; sessionStorage `sb:narrow-warning-dismissed`.
- **Quirks:** `user_management` is a legacy alias tab id for PurchaseOrders; `TAB_LABELS` in WindowChrome deliberately keeps stale ids for persisted hashes; Sidebar logo `<img>` uses the module constant `SIDEBAR_LOGO_PX = 50` as an inline style  because a `w-[50px]` class would snap to 52px by the PostCSS 4pt-grid engine — the constant + full rationale are isolated at the top of `Sidebar.tsx` (do NOT replace the inline style with a Tailwind size utility).

### 6.2 Invoice editor (bill creation)
- **Files:** `panels/EditorPanel.tsx` + `panels/editor/*` (editorTypes/editorUtils/useInterStateAutoRebalance/useStockMovementOnSave/AttachmentThumbnail), `editorHandlers.ts`, `dropdowns.tsx`, `utils/invoice-factory.ts`, `utils/invoice-numbering.ts`.
- **Entry:** tab `edit`; `EditorPanel` (props from `EditorPanelProps` — ~40 fields).
- **Key:** `validateInvoiceForSave` (editorHandlers) enforces GST rules; `getNextInvoiceNumberForTxn` (FY-aware prefixes INV-/PUR-/CR-/DR-/QUO-/DC-); `useStockMovementOnSave` (+ `applyStockMovement*` / `reverseStockMovementForInvoice` in editorHandlers); `useInterStateAutoRebalance` (500 ms); `parseExcelPaste`; `validateHsn` (4 vs 6 digits by large-taxpayer status); `autoFillPlaceOfSupply`.
- **State:** `invoice` (EditorInvoice) + `isDirty` + `touched`/`hsnTouched` maps + drag state.
- **Data:** attachments as Blobs in IDB `smartbill_attachment_<invId>_<attId>` (≤5 files ≤10 MB, magic-byte validated); logo via `prepareLogoForInvoice` + `extractDominantColor` → `logoColor` for print palette.
- **Quirks:** 7 transactionTypes; manualTotal freeze; composition-dealer banner; Save & New via `useAppShellStore.saveAndNewInvoice` (waits the boolean save result, 100 ms deferred reset).

### 6.3 Save pipeline & ledger CRUD
- **Files:** `companyHandlers.ts` (`saveToLedger` is the heart), `miscHandlers.ts`, `ModalsPanel.tsx` (payment/reminder/recurring/CSV-import modals).
- **Key:** `saveToLedger(saveAsNew, forceSave)` → validation toast → ledger commit → `invoicesStore.save` → stock movement → registry upsert → `pluginRegistry.invokeHooks('afterSave')` → auto-backup → GDrive push → BroadcastChannel. Payments via ModalsPanel accumulate `amountPaid` + `payments[]` + `_rev` bump.
- **Reminders (actual sending):** `handleSendReminder` closes the modal, seeds/persists the webhook transport (`services/reminders.ts`, localStorage `smartbill_reminder_webhook`), and for non-Manual methods with a usable URL POSTs the documented payload through the same-origin relay `/api/reminders/send` (the CSP forbids arbitrary browser fetches; the relay performs the outbound call). The reminderLog entry records the real outcome (`delivery` + `detail`); history badges show DELIVERED/FAILED/LOCAL; the audit entry carries the HTTP status. No URL / Manual method → honest local-log-only.
- **Quirks:** synchronous re-entry guard (`performSaveReentryRef`) because React batches `setIsSaving`; `_lastModified` conflict confirm; deleting the last company mints a fresh `'default'`.

### 6.4 Sales/Purchase registers, ledger, statements
- **Files:** `LedgerPanel.tsx` + `ledger/*`, `PurchasesPanel.tsx`, `PreviewPanel.tsx`, `PrintEnginePanel.tsx`, `usePrintEngine.ts`, `useLedgerAggregations.ts`, `exportHandlers.ts`.
- **Key:** virtualized tables (60 px desktop rows / 160 px mobile cards); `LedgerTableRow` badges + per-row actions + More menu; `handleBulkDeleteSelected`/`handleBulkMarkPaidSelected`; saved views in localStorage `smartbill_saved_views`; duplicate → type-specific prefix; stock reversal on delete (undo re-applies); party statement via `renderAccountLedgerStatementMarkup` (20 tx/page); bulk PDF single print window; `exportToExcel`/`exportBulkToExcel` (exceljs; ≤30 sheets w/ dedup names); CSV via `downloadCsv` (BOM + `csvCell` sanitization).
- **State:** `ledgerFilter` `{query, year, month, status, jumpDate?}` + `ledgerSort` (8 modes) + `selectedInvoiceIds`.
- **Data:** localStorage `smartbill_ledger_col_widths`, `ledger-columns`.

### 6.5 Parties & products masters
- **Files:** `PartiesPanel.tsx`, `ProductsPanel.tsx`, `dropdowns.tsx`, types `Party`/`Product` (`customFields` for extras).
- **Key:** virtualized + inline edit + delete-with-undo (undo restores at array head); duplicate name check; duplicate GSTIN soft warning; product HSN 4/6-digit rule + GST clamps 0–28; C/S/I mutual exclusivity; `countProductReferences` (delete warning); BOM = info toast (future).
- **Data:** `activeCompany.parties/products` via `updateActiveCompanyFn` (persisted inside `smartbill_companies` blob).

### 6.6 GST returns suite
- **Files:** `GstReportsPanel.tsx` (17 flat tabs), gst subfolder (14 components + 3 shared modules), `Gstr3bPanel.tsx`, `Gstr9Panel.tsx`, `Gstr9cPanel.tsx`, `Gstr2bReconPanel.tsx`, `GstPaymentPanel.tsx`, engines in `utils/gst-returns.ts`; worker `services/gst-calc-worker.ts` + `gst/gstPanelShared.tsx` (`getGstWorker` singleton).
- **Key:** `calculateGstr3b` (S.39 summary + Table 4 ITC + RCM + Rule 88A setoff + late fee), `buildGstr1Json` (portal JSON incl. the date-aware B2CL threshold — ₹2,50,000 for invoices dated before 2024-08-01, ₹1,00,000 on/after per Notification 12/2024-CT; HSN B2B/B2C split), `calculateGstr9/9c/4` (GSTR-9 Table 9 tax-paid figures are built per head by summing the twelve monthly `calculateGstr3b` results with the same carry-forward as the 3B panel — the old FY-level Rule-88A netting misstated cash vs ITC when credit arrived after the cash was paid), `parseGstr2bJson` + `reconcileWithPurchases` (4 buckets; per-head mismatch tolerance = `min(₹100, max(₹1, 0.001% × that head's |base|))` from `GST_RATE_CONFIG.RECON_TOLERANCE`, applied to taxable + IGST/CGST/SGST/cess), `computeLateFee` (S.47 CGST+SGST TOTALS — nil ₹20/day cap ₹500; non-nil ₹50/day capped ₹2,000/₹5,000/₹10,000 by AATO ≤1.5cr/1.5–5cr/>5cr), `calculateRefund` (RFD-01; inverted-duty calculators labelled Rule 89(5), export LUT stays 89(4)), `applyRule88aSetoff` (optimal split of leftover IGST credit between CGST/SGST to minimise cash, gated by `RULE_88A_OPTIMAL_FROM_PERIOD='2026-11'` — earlier periods keep the legacy fixed order); `computeItcReversalTotals`/`loadItcReversalWorksheet` exported from Gstr3bPanel shared by 9/9C.
- **State:** `gstFilter {year (FY-start), quarter, month}` shared with PnL; `gstTab`; `drillDown`.
- **Data:** IDB `smartbill_2b_recon_state`, `smartbill_gst_payments_<cid>`, `smartbill_filing_status` localStorage; ITC worksheet keys (below).
- **Quirks:** FY semantics — `year='2024'` = FY 2024-25 (Apr–Mar); month values are calendar `YYYY-MM` derived FY-aware (Jan–Mar = next calendar year); the worker forwards `itcReversals`/`options` for 9/9C  and the panels additionally HOLD the compute behind the ITC-reversal worksheet load (skeleton + strictly disabled exports while `isComputing || reversalsPending` — a zero-reversal annual return can never render/export during the IDB read window); exports are print/JSON only — no portal API submission.

### 6.7 ITC module
- **Files:** `ItcReversalPanel.tsx`, `utils/itc-reversal.ts`, `gst/ItcTab.tsx`.
- **Key:** `calculateRule42Reversal` (common credit × exempt ratio), `check180DayRule` (unpaid > 180 days, 18% interest, import-goods exclusion), `calculateRule43Reversal` (60-month capital goods), `BLOCKED_ITC_CATEGORIES` (12 §17(5) categories), `buildItcLedger` (opening+claimed−reversed=closing).
- **Data:** IDB per company: `smartbill_itc_opening_<cid>_<fy>`, `smartbill_itc_rule42_<cid>`, `smartbill_itc_blocked_<cid>`, `smartbill_itc_rule43_<cid>` — the SAME keys GSTR-3B Table 4(B), GSTR-9 8B and 9C read.

### 6.8 RCM & advance receipts & vouchers
- **Files:** `RcmPanel.tsx`, `AdvanceReceiptPanel.tsx`, `VouchersPanel.tsx`.
- **Key:** RCM period scan (`isRcmInvoice` truthy set), mark-paid, self-invoice under S.31(3)(f) with monotonic SI counter IDB key (the counter merges as `max(local, remote)` across PCs and is then raised to at least the highest sequence present in the merged self-invoices); advances GST-on-receipt for SERVICES only (Nnt. 66/2017-CT exempted goods advances — decided from SAC codes starting `99` or the linked invoice's items; the panel advisory states the goods exemption) + adjustment caps; vouchers single-entry (receipt Rule 50, refund Rule 51, payment Rule 52 — ) with pagehide flush.
- **Data:** IDB `smartbill_rcm_paid_<cid>`, `smartbill_rcm_self_invoices_<cid>`, `smartbill_rcm_si_counter_<cid>`, `smartbill_advance_receipts_<cid>`, `smartbill_vouchers_<cid>`.

### 6.9 Accounting, P&L, financial reports
- **Files:** `AccountingPanel.tsx`, `PnLPanel.tsx`, `FinancialReportsPanel.tsx`, `utils/accounting.ts`.
- **Key:** `generateJournalEntries` (double-entry per sale/purchase/CN/PDN/payment/challan + filing close with Rule 88A), `buildTrialBalance` (Σ Dr−Cr = 0, Suspense on >₹0.01 imbalance), `buildGstLedger`; `GST_ACCOUNTS` (19 chart-of-accounts codes); balance sheet / indirect cash-flow / ratios (Investing/Financing approximated, disclosed); P&L COGS = Opening + Net Purchases − Closing (stock fields default 0).
- **Quirks:** WeakMap journal cache keyed by ledger reference + content signature; quotation-only ledger → empty journal (guarded try/catch).

### 6.10 AI Smart Scanner
- **Files:** `ScannerPanel.tsx`, `scanHandlers.ts`, `useAiExtractors.ts`, `services/ai-scanner.ts`, `ai-fetch.ts`, `ai-models.ts`, `ai-proxy-client.ts`, `constants/index.ts` (EXTRACTION_PROMPT), `constants/aiSecurity.ts`, `utils/ai-extraction.ts`, `utils/scan-audit.ts`.
- **Key:** `useScanHandlers` → `extractInvoiceWithModel(file, modelId, base64, mime, signal)`; auto-cascade `['gemini-3.8-flash','gemini-3.6-flash','mistral-ocr', 'openrouter-vision','groq-vision']`; Zod `ExtractedInvoiceSchema.passthrough()`; `auditScannedInvoice` → `_auditWarnings`; `suggestGstinCorrection`; drafts capped 200 (`SCANNED_DRAFTS_CAP`); usage recorded via `recordAiUsage` + budget `checkAiBudgetCap`.
- **State:** `scanStatus`, `multiScanState`, `unifiedScanFiles`, `scannedDrafts` (persisted `smartbill_scanned_drafts`), `apiKeys` (IDB `smartbill_api_keys_v2`), pause/resume/stop via `scanControlRef`.
- **APIs:** Gemini `:generateContent` (x-goog-api-key header), Mistral `/v1/ocr` + `/v1/chat/completions`, OpenRouter/Groq `/chat/completions`; proxy-first via `/api/ai-proxy/*?XTransformPort=3001`.
- **Quirks:** prompt-injection guard (`<DOC>` wrapper + system instruction); GSTIN/PAN checksum failures flagged not blocked; multi-page PDFs explicitly detected (`getPdfPageCount` — info toast "Only Page 1 was scanned" + `_draftFlags.needsReview` reason on the draft); 90 s global timeout; 429/quota errors get a persistent actionable CTA (Settings → APIs deep link — switch model/provider or wait for the daily reset; the batch continues on other providers) instead of the generic manual-entry degradation.

### 6.11 Backups & restore
- **Files:** `services/backup.ts`, `backup-worker.ts`, `crypto.ts`, `panels/settings/backupValidation.ts`, `backupRestore.ts`, `DataManagementTab.tsx`, `GoogleDriveTab.tsx`, `exportHandlers.ts` (DB export), `miscHandlers.ts` (FY archives).
- **Key:** `buildBackupPayload` (v2.1: `{checksum, activeCompanyId, version, companies, timestamp, kv?, warnings?}`) + `collectBackupKv` (light + heavy keys incl. attachments ≤20 MB b64; also collects the ITC worksheets, advance receipts, FY-archive contents, IRN/e-way overrides, api_keys/passphrase/prerestore snapshot/drafts); `validateAndSanitizeBackup` (500 MB cap, `2.x` version, mandatory SHA-256 checksum, prototype-pollution strip); `applyValidatedBackupRestore` (merge/confirm/abort, kv restore w/ 17-key denylist, BroadcastChannel + reload); AES-GCM `.enc` via `encryptString/decryptString` (magic `SMBL2\n`/`SMBL1\n`, PBKDF2 600k); local auto-backup: 10 files in `SmartBill_Auto_Backups` (+ the newest backup of each of the last 7 calendar days survives rotation) + pre-restore snapshot in IDB `smartbill_prerestore_snapshot` (never pruned); Drive backups: 15-file retention + the same 7-day anchor rule; with the lock on but no passphrase, a persistent session toast warns that backups + the Drive sync file are unencrypted (link to the passphrase field), and the 95%-quota emergency backup encrypts via `.enc` when a passphrase exists.
- **Quirks:** restore kv NEVER restores secrets/session keys (denylist incl. api keys, tokens, passphrase); empty remote ledger = real deletion (saveBatch sync semantics) — confirm dialog spells out KEEP vs DELETE per company; crash-stash windows; rate limits `RATE_LIMITS.BACKUP` 5/5 min.

### 6.12 Google Drive sync (multi-PC)
- **Files:** `googleDriveService.ts`, `gdriveSyncEngine.ts`, `useGdriveSync.ts`, `services/syncCore.ts`, `GoogleDriveTab.tsx`, `backupRestore.ts` (persistRestoredCompaniesImmediately reuse).
- **Key:** `ensureToken` (`prompt:'none'` silent refresh, 45 s ceiling), `getSyncFileMeta`/`uploadSyncFile` (PATCH in-place w/ version+md5 probes, `smartbill_sync_current.json` in Drive folder `SmartBILL`), `computeContentChecksum`; engine: single-flight `syncNow`, 4 s debounced push (`subscribeSyncDirty`), 2-min poll + focus/online triggers, echo guard, auth-backoff, remote-apply window; `decideSyncAction` (push-initial/push/pull-apply/merge-push/up-to-date); `mergeLedgersForSync/mergeCompaniesForSync/mergeKvForSync` (newest-wins by `_rev`/updatedAt; the tracked surface now includes `smartbill_itc_*`, `smartbill_advance_receipts_*`, `smartbill_fy_archive_*` contents, `smartbill_irn_*`, `smartbill_eway_*` — two PCs file the same numbers; the RCM SI counter merges `max(local, remote)`; the hash-chained audit log merges append-only: remote-only entries are appended after a single `SYNC_MERGE` marker, each keeping its original hash/prevHash in extra fields and re-linked into the local chain so verification never drops entries nor reports a false tamper).
- **Data:** IDB `smartbill_sync_state` (bookkeeping, deliberately not in backups); tokens in-memory only.
- **Quirks:** `syncNow` and the 2-min polling tick are explicitly gated on `canAuthenticate()` (fail-fast when no token, GIS client, or clientId exists; no silent busy-queue/'Syncing…' deadlock); legacy folder renamed on first contact; resumable upload >4 MB.

### 6.13 App lock & unlock recovery
- **Files:** `services/appLock.ts`, `useAppLockStore.ts`, `applock/LockScreen.tsx`, `RecoveryFlow.tsx`, `useAutoLockIdle.ts`, `SecurityTab.tsx`, API routes (`api/recovery/*`), `docs/APP-LOCK-RECOVERY.md`.
- **Key:** PBKDF2 600k password hash in localStorage `smartbill_app_lock_v1`; brute-force ladder (5 fails → 30 s, 10 → 5 min); idle re-lock 0/5/15/30/60 min; recovery = OTP (online, `/api/recovery/send-otp` → verify → signed ticket) + security questions (offline, salted hashes) → local password reset. Relay: HMAC tokens (`requestId`/`ticket`), 6-digit code, 10-min TTL, 3 sends/15 min, 5 verify attempts, single-use; providers smtp→twilio→webhook→simulated (devCode in non-prod; an installed build with no provider env reports OTP recovery as NOT AVAILABLE — SecurityTab says so, and the enable-lock confirmation warns that a forgotten password means backup-only recovery; the relay refuses the dev constant in production). **Recovery escrow:** the data key's recovery wrapper is derived from the normalized security answers with PBKDF2-SHA256 at `LOCK_ITERATIONS` (600k) + a per-config random salt (re-wrapped transparently on the next password unlock if an older weaker wrapper is found); offline security is bounded by answer guessability (documented in `docs/APP-LOCK-RECOVERY.md`). **Data-at-rest:** while the lock is enabled, a PBKDF2-derived session key (memory-only) drives an AES-GCM envelope layer in `idb.ts` over every `invoices`-store record (id + companyId stay plaintext) + the full sensitive-KV scope (`SENSITIVE_KV_EXACT_KEYS` + `SENSITIVE_KV_KEY_PREFIXES` — complete lists in §10.2); a scope-version marker re-runs the idempotent encrypt-in-place migration on next unlock for installs that held the new keys in plaintext; readers that can run while locked (auto-backup catch-up, quota monitor, cost tracking) skip quietly; `smartbill_attachment_*` stay plaintext (the envelope primitive is string-only — documented residual, crash-stash coverage for the newly scoped keys shrinks accordingly); the data key is escrowed under the recovery factors (forgot-password re-keys instead of bricking); enable/disable run idempotent encrypt/decrypt-in-place migrations; with the lock disabled everything is plaintext (back-compat). **Fail-closed boot:** if envelopes exist (raw `smartbill_companies` value or any `invoices` record) while the lock config is missing or unreadable, writes to sensitive keys + the invoices store are BLOCKED, the LockScreen shell shows a blocking "lock settings missing/damaged — restore from backup" message, and NO default company is minted; plain data + missing config still fail-open.
- **Quirks:** questions alone NEVER unlock; SmartBillApp stays mounted behind the gate (unsaved editor work survives re-lock); `simulated` mode shows the code on the lock screen.

### 6.14 Diagnostics & self-repair
- **Files:** `src/engines/diagnostics/**` (12 files), `DiagnosticsProvider.tsx`, `DiagnosticsPanel.tsx`, `docs/DIAGNOSTICS-ENGINE.md`.
- **Key:** 22 issue codes; health score `100 − Σ(15·crit + 8·err + 3·warn + 0.5·info)`; bands ≥90/75/50; `REPAIR_REGISTRY` — auto (safe) fixes: NORMALIZE_SHAPE, FIX_TX_TYPE, FIX_DATE, FIX_DUE_DATE, CLEAR_PARTY_REF, FY_RECOUNT, ACK_CRASH; manual: RECALC_LOCK, CLAMP_PAID, DEDUPE_INVOICE_NO (≤16-char); capture via window error/rejection/pagehide heartbeat + localStorage crash mirror `smartbill_diag_pending_crash`; state IDB `smartbill_diagnostics_v1`; idle scan + 15-min interval; exports JSON bundle (`smartbill-diagnostics-report-v1`) + CSV.
- **Quirks:** repairs only operate on the split invoices store (inline-ledger-only invoices report "no longer exists"); the engine does NOT scan or repair while the app is locked or while encryption is active without an installed key (resumes on unlock); `repair.ts` hard-guards against writing back any record read as an envelope/undecryptable; after an AUTO-repair pass writes, each repaired invoice is published on the `smartbill_sync` BroadcastChannel as an `INVOICE_UPDATE` with `_rev` bumped (the live ledger merges it like a cross-tab edit — the next `saveBatch` cannot revert the repair); invoices open+dirty in the editor are skipped; manual repair path + reload banner unchanged.

### 6.15 Audit log (tamper-evident)
- **Files:** `useAuditLog.ts`, `utils/scan-audit.ts` (hash chain), `AuditLogPanel.tsx`, `miscHandlers.ts` (clear w/ CLEARED chain entry).
- **Key:** `computeAuditEntryHash` (SHA-256 over canonical JSON + prevHash), genesis `'0'.repeat(64)`; `verifyAuditChainIncremental` (O(K) cursor), `verifyAuditChainFull` (all tampered ids); cap `localStorage['smartbill_audit_log_cap']` (default 0 = unlimited; entries persisted IDB `smartbill_audit_log`); clear requires typing DELETE + exports CSV w/ chain-head hash; 6-year retention advisory (CGST §167).
- **Quirks:** entries APPEND (oldest index 0, newest last — O(1) `push` instead of the old O(N) `unshift` shift-everything; the panel + CSV export display newest-first via pure index arithmetic `filtered[length-1-i]`, no array copies); pre-1.0.41 / remote snapshots normalized by `normalizeAuditLogToAppendOrder` (hash-chain-safe — linkage is symmetric under reversal); WebCrypto-unavailable fallback hash `INSECURE:fallback:*`; Drive merges append remote-only entries after a `SYNC_MERGE` marker entry (original hashes kept in extra fields) — never drops entries, never false-tampers.

### 6.16 Templates & print engine
- **Files:** `TemplatesPanel.tsx`, `PrintEnginePanel.tsx`, `usePrintEngine.ts`, `utils/print-palette.ts`, `utils/general.ts` (PRINT_CONSTANTS pagination heuristic).
- **Key:** template CRUD + copy-to-all; defaults (due days, bank, terms, columns, fields, default items w/ drag reorder, CGST/SGST sync mode); logo pipeline (validate → prepare → dominant color); watermark 0–20%; print: `renderSingleInvoicePageMarkup` (A4, per-type headings, single-hue palette from logoColor, QR, amount-in-words, multi-currency), `renderAccountLedgerStatementMarkup`; `handlePrint` renders via `react-dom/server` into a hidden iframe with cloned stylesheets + `@page A4`.

### 6.17 Themes, typography & a11y
- **Files:** `utils/theme.ts`, `utils/textStyles.ts`, `utils/color-temp.ts`, `utils/ui-utils.ts`, `PreferencesTab.tsx`, `layout.tsx` FOUC script, `globals.css` (theme blocks + §26 retro skins), `design-system.config.ts` + engine + generator + audits.
- **Key:** 5 themes (light/dark/grayscale/Windows 98/Windows XP) + `system`; 20 OKLCH accents; warmth slider (Planckian locus 10000K→2700K); 23 text styles (`data-font`); font size dropdown + continuous scale (Ctrl+±/0, 0.85–1.30) + high-contrast (Ctrl+Shift+D) + smooth-scroll toggle + animation-speed (0.5×–2×) + reduced-motion via OS; z-ladder tokens (--z-sticky 20 … --z-toast 100).
- **Data:** localStorage `smartbill_theme_pref/_dark_mode/_accent/_warmth/_text_style/_a11y_font_size/_font_scale/_smooth_scroll/_animation_speed/_high_contrast`.
- **Quirks:** FOUC script in layout.tsx MUST stay in sync with `applyTheme`/`applyAccent`/`warmthToOklch`/`getFontScale` (guarded by `layout-fouc-parity.test.ts`); PostCSS math engine snaps ALL CSS to the 4pt grid on every build.

### 6.18 Dashboard & notifications & toasts
- **Files:** `DashboardPanel.tsx`, `useToasts.ts`, `Toaster.tsx`, `useNotificationStore.ts`, `toastBridge.ts`, `Clock.tsx` (status bar), `useRuntimeSnapshot.ts`.
- **Key:** stat cards, revenue chart (recharts), forecast (linear regression), aging buckets (0-30/31-60/60+), duplicate-invoice AI insight (±2% within 7 days, cap 500/party), data-health score, top customers/products, recent invoices + audit timeline, filing-deadline banner (11th/20th) w/ previous-month GSTR-1 JSON export; toast durations 4.5 s success/15 s error/10 s undo, dedup 1 s, cap 3, mirrored into notification feed (max 20).
- **Quirks:** `_netGstPayable` uses the statutory Rule-88A setoff (`gstSummary.rule88aNetPayable`, same `applyRule88aSetoff` as GSTR-3B; the flat output−ITC subtraction survives only as a legacy-shape fallback); 60-s midnight recompute timer.

### 6.19 Multi-company & FY archives
- **Files:** `CompaniesPanel.tsx`, `companyHandlers.ts`, `miscHandlers.ts`, `ModalsPanel.tsx` (FY viewer), `usePersistence.ts` (split-store migration).
- **Key:** company switch dirty-confirm; delete requires typing DELETE; composition dealer toggle w/ rate; FY close = read-only snapshot (split keys `smartbill_fy_archive_<year>_meta/_company_<cid>/_expenses` + index); restore validates shape + pre-restore snapshot.
- **Quirks:** deleting last company mints fresh default; `user_management` legacy alias; `_v` watermark bumps on the in-memory company object (stripped at persist).

### 6.20 Expenses, purchase orders, e-invoice/e-way companions, misc panels
- **Files:** `ExpensesPanel.tsx` (+`useExpenseHandlers.ts`), `PurchaseOrdersPanel.tsx`, `EInvoicePanel.tsx`, `EwayBillPanel.tsx`.
- **Key:** expenses feed P&L (notes field NOT persisted — defensive render); PO statuses draft→sent→received→invoiced + GRN + Match Invoice (LINK only, no 3-way amount match); e-invoice: IRN 64-hex, Ack 10-digit, QR placeholder (watermarked), 24-h cancellation, per-item ValDtls apportionment, PIN resolution gate; e-way: threshold incl. ALL charges, vehicle validation, extension +7 days, cancellations/extensions persisted per company.
- **Data:** IDB `smartbill_irn_overrides_<cid>`, `smartbill_irn_cancellations_<cid>`, `smartbill_eway_overrides_<cid>`, `smartbill_eway_cancellations_<cid>`, `smartbill_eway_extensions_<cid>`, `smartbill_expenses`.

---

## 7. File-by-file reference

Format per file: **path** — purpose · Exports · Imports · Used-by · Side effects. Test files have their per-file table in §17. Every non-test source file of the app appears here.

### 7.1 `src/app/`

**`src/app/layout.tsx`** — Root layout: loads design tokens BEFORE globals.css, 21 @fontsource families + FontAwesome 4 layers + `fa-font-display.css` (FOIT fix); `metadata` (title/manifest/icons); reads per-request CSP nonce from `next/headers` (`x-nonce` set by `proxy.ts`) and stamps it on the inline FOUC-prevention `<script>` which synchronously restores font-size/scale, smooth-scroll, animation speed, text-style `data-font`, warmth OKLCH vars, 19-accent OKLCH overrides (light/dark aware), theme classes (dark/grayscale/win98/winxp + legacy key fallback + prefers-color-scheme) and high-contrast before React hydrates; loads `/smooth-scroll.js` via `next/script afterInteractive`.
Exports: `RootLayout({children})` (default), `metadata`. Used by: Next App Router. Side effects: inline script (localStorage reads, CSS var writes on `<html>`); theme-color metas (#006FFC light / #020617 dark).

**`src/app/page.tsx`** — The only page. `'use client'`; `DesktopLinkBridge` mounted OUTSIDE the error boundary (link handling survives crashes); `ErrorBoundary` wraps dynamic(`ssr:false`) `WindowChrome` → dynamic `SmartBillApp` (loading spinner while WindowChrome loads; null for SmartBillApp). Skip-link `#main-content`. Exports: `Page` (default).

**`src/app/global-error.tsx`** — Root-layout crash boundary (renders own `<html>/<body>` + minimal inline CSS + dark-class sync); routes the crash through `logger.error` + diagnostics `captureError`; Reload (reset + location.reload) + Download Error Report JSON (`smartbill-global-error-report-v1`). Exports: `GlobalError({error, reset})` (default).

**`src/app/api/health/route.ts`** — `GET /api/health`: probes ai-proxy `127.0.0.1:3001/api/ai-proxy/health` (2 s abort, clearTimeout in finally) → `{status:'ok', service:'smartbill', version (package.json), buildId, timestamp, uptimeSeconds, dependencies.aiProxy {status:'up'|'unavailable', latencyMs, authConfigured}}`. the ai-proxy is OPTIONAL in the installed app (not shipped by `package-sidecar`), so an unreachable proxy now yields **200 `status:'ok'` with `dependencies.aiProxy.status:'unavailable'`** instead of the permanent 503 "degraded" (consumers: diagnostics exporter, `public/desktop-loading.html`, the Rust shell's already-running probe, `route.test.ts` contract). `runtime='nodejs'`, `dynamic='force-dynamic'`.

**`src/app/api/feedback/route.ts`** — `POST /api/feedback {feedback}` → LLM (z-ai-web-dev-sdk, `thinking disabled`, system prompt = translate+organize into numbered English list) → `{list}`; 400 invalid, 413 >8k chars, 429 >5/60 s per IP (in-memory Map), 502 upstream failure; gated on the shared same-origin JSON guard, and when the SDK cannot initialize in the standalone desktop build → **503 `{ok:false, error:'Feedback organizer is not available in this build'}`** (DiagnosticsPanel surfaces exactly that message).

**`src/app/api/reminders/send/route.ts`** — `POST /api/reminders/send {url, token?, payload}` → the CSP-safe webhook RELAY for payment reminders: the app CSP pins connect-src to 'self' + AI origins, so a user-configured arbitrary webhook URL cannot be fetched from the browser; this route performs the outbound fetch (10 s abort, `no-store`, Bearer token passthrough). Guards: 400 non-http(s) URL / missing payload (max url 2 048 / token 512), 413 payload >16 384 chars, 429 >10/60 s per client. **the shared request guard (`src/lib/api-guards.ts`) requires `Content-Type: application/json` + a same-origin `Origin` (Host / X-Forwarded-Host aware — tested behind the sandbox Caddy gateway), and policy-checks the outbound target with a DNS-resolved SSRF blocklist (loopback, 10/8, 172.16/12, 192.168/16, 169.254/16, fe80::/10, fc00::/7, 0.0.0.0, cloud-metadata hosts; every resolved address checked; the outbound fetch itself runs with `redirect: 'manual'` — redirects are NEVER followed, a 3xx answer is reported back to the client with an explicit "redirects are not followed" detail). Outside desktop mode (no `SB_IDENTITY_TOKEN`) private/loopback targets are REJECTED — closing the open-SSRF/no-preflight `text/plain` POST class; in desktop mode LAN targets (the user's own gateway) stay allowed but link-local + metadata addresses stay blocked.  `200 {ok, httpStatus, detail}` when the webhook ANSWERED (ok=false + status on 4xx/5xx — the CLIENT owns delivered/failed bookkeeping); 502 unreachable (DNS/TLS/timeout). Threat model: the shipped app runs this server as a localhost sidecar — the relay fetches the user's own machine; see `services/reminders.ts` for the payload contract.

**`src/app/api/recovery/_lib.ts`** — OTP relay core: `getRelaySecret` (env `SMARTBILL_RECOVERY_SECRET` — in production a MISSING env fails closed with a clear error instead of falling back to the dev constant; the desktop shell generates the 32-byte random secret once per install at `%APPDATA%\SmartBILL\recovery_secret` and passes it as `SMARTBILL_RECOVERY_SECRET`), `signToken`/`verifyToken` (HMAC-SHA256 base64url body.sig, timing-safe, exp check), `generateOtpCode` (6-digit crypto random), `otpCodeHmac`, `contactHash` (keyed, no plaintext), `safeEqualHex`; rate limits `checkSendRateLimit` (3/15 min per contact, prune >128), `checkVerifyAttempt` (5/token), single-use `isOtpConsumed/markOtpConsumed`; `resolveDeliveryConfig` (smtp→twilio→webhook→simulated) + `deliverOtp` (nodemailer dynamic import / Twilio REST / generic webhook POST / console.info simulated; an installed build with no provider env reports OTP recovery as not available — the SecurityTab probe + enable-lock confirmation say so). Constants: `OTP_TTL_MS=10min`, `TICKET_TTL_MS=15min`, `MAX_VERIFY_ATTEMPTS=5`, `MAX_SENDS_PER_WINDOW=3`, `SEND_WINDOW_MS=15min`.

**`src/app/api/recovery/send-otp/route.ts`** — `POST`: validates contactType email|phone via `normalizeContact/validateContact` (from `@/services/appLock`) → send-limit → deliver → returns `{ok, requestId (signed token), expiresAt, deliveryMode, devCode? (simulated + non-prod)}`; `GET`: cheap delivery-mode probe `{ok, deliveryMode}` (used by SecurityTab).

**`src/app/api/recovery/verify-otp/route.ts`** — `POST {requestId, code}`: verify signature/expiry + single-use + attempt limit → timing-safe HMAC compare → `{ok, ticket, ticketExpiresAt}` (ticket = 15-min signed proof the OTP factor passed; client gates remaining steps locally).

### 7.2 Root config sources

**`src/proxy.ts`** — Middleware (matcher excludes statics + `.html`): generates 16-byte nonce → request header `x-nonce`; CSP (`script-src 'self' nonce accounts.google.com` + dev `unsafe-eval`; `connect-src` includes Gemini/Mistral/OpenRouter/Groq/Google; `frame-ancestors 'self'` + sandbox preview origin non-prod; worker-src blob; object-src none); `/__sb_identity` endpoint: echoes `SB_IDENTITY_TOKEN` ONLY when the request proves it knows it (`x-sb-identity` header, constant-time compare) else 404 indistinguishable; security headers (nosniff, Referrer-Policy strict-origin, Permissions-Policy camera/mic off, XFO SAMEORIGIN + HSTS prod-only with digit-only max-age). Exports: default `proxy(request)`, `config.matcher`.

**`src/global.d.ts`** — window typings `__SMARTBILL_ACTIVE_TAB`, `__SMARTBILL_LAST_ACTION`, deprecated `__AI_PROXY_SHARED_SECRET`, `showSaveFilePicker`, `BeforeInstallPromptEvent`, `navigator.serial/locks`.

**`src/types/index.ts`** — ALL domain types (474 lines): `Invoice` (≈70 fields incl. IRN/e-way/attachments/exports/customs/batchNo/branchId/`_rev`/`_lastModified`/`_auditWarnings`), `InvoiceItem` (quantity/price `number|string` for OCR, `manualTotal`, `cessRate`), `InvoiceColumns/Fields`, `InvoiceTotals` (23 fields), `Attachment`, `DraftFlags`, `ReminderLogEntry`, `Party` (+`customPricing`, `isEcommerceOperator`, `updatedAt`), `CustomPricing`, `Product`, `ProductCategory`, `PurchaseOrder`, `InvoiceTemplate` (30+ defaults incl. logo/watermark/cgstSgstSync), `Company` (ledger/parties/products/templates + composition + `_v`/`_updatedAt` + openingStock/closingStock/purchaseOrders), `AuditLogEntry` + `AuditAction` (15 values), `Expense`, `ApiKeys` (4 arrays), modal states (`PaymentModalState` with `prevAmountPaid`, `ReminderModalState`, `ConfirmDialogState`), `NewProductData`, `LedgerFilter`, `Toast` (retryAction/retryLabel/persistent/undoAction), `ScanStatus`, `MultiScanState`, `GdriveBackupEntry`, `GdriveState`, `HsnGstRate`; unions `TransactionType` (8), `DispatchStatus` (3), `RoundOffMode`, `SupplyType`, `DiscountType`, `TcsType`. Used by: virtually everything.

**`src/constants/index.ts`** — `DEFAULT_TEMPLATE` (Standard Template w/ all 7 formerly-missing optional fields), `EXTRACTION_PROMPT` (the big OCR JSON prompt), `MAX_ATTACHMENTS=5`, `ACCEPTED_ATTACHMENT_TYPES`, `LOCAL_STORAGE_KEYS` (25 keys, single source of truth — added REMINDER_WEBHOOK), `AI_MODEL_PRICING` (per-model USD/1M tokens incl. legacy 2.x + free tiers).

**`src/constants/aiSecurity.ts`** — `PROMPT_INJECTION_GUARD_SYSTEM` (untrusted `<DOC>` framing; shared by ai-scanner + useAiExtractors).

**`src/constants/scannedDraftsCap.ts`** — `SCANNED_DRAFTS_CAP = 200` (shared by scanHandlers + usePersistence).

**`src/hooks/index.ts`** — `useDebouncedIdb(key, value, skip, deps, showToastFn)` (300 ms IDB write + `registerPendingWrite`/`markFlushed(key, registeredAt)` timestamp guard + QuotaExceeded toast), `useDebounce(value, delay)`, `useFocusTrap(ref, isActive)` (rAF-installed Tab wrap, hidden-element filtering, focus restore), `useStableHandlers(handlers)` (stable proxy delegating to latest handlers — React.memo friendly; fixed-key-set contract documented). Used by: usePersistence (debounced writers), ~20 modals/dropdowns (focus trap), SmartBillApp (handler stability).

**`src/lib/utils.ts`** — `cn(...inputs)` = twMerge(clsx(...)). Used by: Common components + panels.

**`src/lib/tauri.ts`** — `isDesktop()` (isTauri), `tryOpenViaShell(url)` (dynamic import of plugin-shell `open`; never falls back to window.open itself). Used by: DesktopLinkBridge.

**`src/lib/api-guards.ts`**  — the shared server-side request guard used by every POST API route family (`reminders/send`, `feedback`, `recovery/send-otp`, `recovery/verify-otp`): `requireSameOriginJsonPost(request)` (rejects non-`POST`, missing/foreign `Content-Type: application/json`, and an `Origin` that does not equal the request's own origin — computed from `Host`/`X-Forwarded-Host` so it works behind the sandbox Caddy gateway; `Origin: null`/file: rejected) and `assertFetchableUrl(url, {desktopMode})` + `resolveAndAssertAddresses(host)` — the DNS-resolved SSRF policy (loopback, private ranges, link-local 169.254/16 + fe80::/10, ULA fc00::/7, 0.0.0.0, cloud-metadata hosts; every resolved A/AAAA address is checked; desktop mode — detected by the presence of `SB_IDENTITY_TOKEN` — permits LAN/private targets but never link-local/metadata; **IPv4-mapped / IPv4-compatible IPv6 forms (`::ffff:10.0.0.1`, `::ffff:a00:1`, `::10.0.0.1` — the dotted `dns.lookup` form AND the hex WHATWG-serialized URL-literal form) are reduced to the embedded IPv4 and run through the IPv4 policy, so a private address written in IPv6 clothing can no longer slip past the private-range check in web mode**). The reminders relay performs its outbound `fetch` with `redirect: 'manual'` — redirects are NEVER followed; a 3xx answer is reported back to the client (the route's detail line says "redirects are not followed"). Unit-tested in `src/__tests__/app/api/request-guard.test.ts` (49 tests: blocked ranges, DNS-resolved private targets, redirect-to-private, foreign/missing Origin, `text/plain` bodies, desktop-LAN allowed, IPv4-mapped IPv6 in every form).

**`src/styles/design-tokens.css`** — GENERATED (do not edit): `--ds-*` config/space/radius/z, `--type-*`/`--lh-*` (Major-Third pairs), `--ds-optical-descender`, `--fluid-*` clamps. Regenerated by `gen:tokens`.

**`src/styles/fa-font-display.css`** — re-declares FontAwesome `@font-face`s with `font-display: swap` (must be last CSS import).

### 7.3 `src/components/Common/` (14 files)

| File | Exports | Purpose / notes |
|---|---|---|
| `AutoTextarea.tsx` | `AutoTextarea` (memo FC) + `AutoTextareaProps` | auto-grow textarea; rAF batched height + ResizeObserver width |
| `DateInput.tsx` | `DateInput` + `DateInputProps` (default export) | DD/MM/YYYY + themed calendar portal; 6-digit smart-year expansion (yy<70→20yy), undo on backspace; min/max soft validation; `DCAL_EST_HEIGHT=336` flip estimate |
| `EmptyState.tsx` | `EmptyState`, `EmptyTableState` (+props) | empty blocks; table variant keeps column dividers via ghost row |
| `HelpIcon.tsx` | `HelpIcon` + props | "?" tooltip w/ flip heuristic + optional Learn-more link |
| `Highlight.tsx` | `Highlight` + props | regex-escaped query highlight |
| `Icon.tsx` | `Icon` (memo), `IconProps`, `Icons` (~70 named FA icon components) | whole icon system (no lucide) |
| `MaskedInput.tsx` | `MaskedInput`, `MaskedInputProps`, `InputMask` union, `validateGstinChecksum` | GSTIN/PAN/Udyam/phone/IFSC/bank/pincode masks; Z-slot auto-insert; checksum visual-only |
| `Modal.tsx` | `Modal` (default) + `ModalProps` | portal dialog; focus trap via `useFocusTrap`; Esc (skippable `disableEscape` for ModalsPanel coordinator); body scroll lock + scrollbar padding; module-level open-count for stacked `aria-hidden`; `unmountOnClose=false` keeps state |
| `NumberInput.tsx` | `NumberInput` + props (default) | accounting zero-clear + select-all on focus |
| `Skeleton.tsx` | `Skeleton` + props | tab-swap loading grid |
| `SubTabs.tsx` | `SubTabs`, `SubTabItem`, `SubTabsProps` | ARIA pill tabs w/ roving tabindex |
| `ThemedSelect.tsx` | `ThemedSelect` (default) + types | native-select replacement: portal listbox, single-open CustomEvent `tselect:close-all`, keyboard/type-ahead, searchable mode, swatch/font data attrs; z `var(--z-popover)` |
| `Toggle.tsx` | `Toggle` + props | the single on/off switch (44×24/20) |
| `index.ts` | barrel | re-exports all above (`EmptyTableStateProps` deliberately NOT re-exported) |

### 7.4 `src/components/smartbill/` — shell & app root (19 files)

**`SmartBillApp.tsx`** — THE composition root (900 lines; internal component `App`, default export). Owns ~60 useState (companies, activeCompanyId, invoice, activeTab, ledgerFilter/Sort, apiKeys/tempApiKeys, scan state ×8, expenses, fyArchives, editor/company edit state, modal states ×9, selected ids, gdriveState, darkMode, animationsEnabled, …) + refs (`appStateRef` for shortcuts, `syncChannelRef` BroadcastChannel `smartbill_sync`, `scanControlRef`, `latestCompaniesRef`, `isDirtyRef`); wires `useStableHandlers`-wrapped handler groups; renders lock gate (`appLockStatus === 'locked'` → `<LockScreen/>` BEFORE loading spinner), `AppLoadingSpinner`, banners, Sidebar, TitleBar (`useTitleBar`), TabContent (~164 props), ModalsPanel, Toaster; registers navigator/saveAndNew/revealSidebar/ledgerFilterStatus into the shell store; `useAutoLockIdle`; tour auto-start 800 ms (gated on load + lock). Side effects: online/offline listeners w/ toasts, `smartbill-idb-write-failed` CustomEvent listener (persistent retry toast), Escape for raw-AI modal only, dropdown-dismiss mousedown only while open, storage-channel creation in effect, `useSwUpdatePrompt`, `matchMedia` reduced-motion, service-worker registration. Used by: `page.tsx` (dynamic).

**`TabContent.tsx`** — routing: `PANEL_REGISTRY` (30 entries covering 32 tab ids, `definePanel()` preserves prop type-safety; lazy imports; `resetKey={activeTab}` on `PanelErrorBoundary`; unknown tab → null; ModalsPanel NOT routed here). Exports: `TabContent` (default), `TabContentProps` (~164 fields). `React.memo` deliberately removed (perf note).

**`WindowChrome.tsx`** — desktop shell chrome: `TitleBarContext` + `useTitleBar()`; title bar (back, dynamic center title from `TAB_LABELS`/`EDITOR_DOC_LABELS`, theme toggle → `applyTheme`+`syncAccentToTheme`+`setDarkMode`, shortcuts `?`, unsaved dot, hamburger revealSidebar), status bar (OnlineStatus + NotificationPanel + `Clock`), hosts `CommandPalette`/`ShortcutsHelp`/`WelcomeTour`; undo toast w/ resurrection guard (`toastedUndoIdsRef`, rAF + 10 s); Ctrl+K / `?` / Escape window listeners; `recordBreadcrumb`. Exports: `WindowChrome` (default), `useTitleBar`.

**`Sidebar.tsx`** — `getTabLabel(tabId)` (named, shared w/ usePanelFocusAnnouncement) + memo Sidebar; 6 `SIDEBAR_SECTIONS`, pinned rail, company ThemedSelect w/ composition-dealer amber indicator; localStorage `PINNED_TABS`/`COLLAPSED_SECTIONS` + cross-tab `storage` listener; rtl scrollbar trick; `aria-hidden`+`inert` when collapsed.

**`SidebarItem.tsx`** — memoized nav row; pin star as SIBLING button (no nested interactive); `reserveTrailing`; custom comparator incl. icon identity.

**`CommandPalette.tsx`** — Ctrl+K overlay: `NAV_COMMANDS` (29) + action commands (theme toggle, Save & New…), omnibar record search (`searchRecords` from runtime snapshot), NL status filters (overdue/unpaid/paid/partial/last month…) applied via `registerLedgerFilterStatus` applier, `openedStubs` recents with undo-able clear (5 s, localStorage restore), fuzzy subsequence match, ARIA 1.2 combobox. Uses `useAppShellStore` (7 selectors via `useShallow`), localStorage `RECENT_OPENED`/`THEME_PREF`.

**`Toaster.tsx`** — renders `toastQueue`; type-colored cards; Dismiss-all; retry (ANY type w/ `retryAction`) + undo buttons; pause/resume on window blur/focus; always-mounted `aria-live=polite`.

**`WelcomeTour.tsx`** — 6-step modal tour + `isTourDismissed()`; localStorage `TOUR_DISMISSED`; step clamp on fast double-Next; retro skin hooks (`tour-hero` etc.).

**`ShortcutsHelp.tsx`** — `?` overlay listing `KEYBOARD_SHORTCUTS` groups.

**`Clock.tsx`** — 30-s interval + `visibilitychange` resync; `tabular-nums`; date + HH:MM.

**`AppBanners.tsx`** — `NarrowViewportWarning` (sessionStorage dismissible; portals to body — z-stacking fix), `OfflineBanner`, `BackupPermissionBanner` (File System Access re-permission; null-handle → Re-select), `AppLoadingSpinner`.

**`BrandLogos.tsx`** — `GeminiLogo`, `MistralLogo`, `GoogleLogo` inline SVGs (useId-unique gradient ids).

**`DesktopLinkBridge.tsx`** — desktop-only: capture-phase anchor click interception → `tryOpenViaShell`; `window.open` patch + hidden 1×1 iframe print shim (WebView2 denies new windows).

**`DiagnosticsProvider.tsx`** — mounts `initDiagnosticsEngine()` once (catch → console); renders null.

**`ErrorBoundary.tsx`** — app-root class boundary; `resetKey` auto-clear; `logger.error` + `captureError`; report JSON `smartbill-error-report-v1` w/ `window.__SMARTBILL_ACTIVE_TAB/LAST_ACTION`.

**`PanelErrorBoundary.tsx`** — per-panel class boundary (panelName label, Try Again card).

**`applock/LockScreen.tsx`** — gate UI; `attemptUnlock(password)`; lockout ladder countdown (1 s tick); recovery entry only when contact configured; `refresh()` on mount; also renders the ORPHANED-ENVELOPE blocking state (envelopes present + lock config missing/corrupt → "Your data is encrypted, but the lock settings on this device are missing or damaged. Restore from a backup…" + the existing backup-restore entry point; writes stay blocked, no default company is minted) via the shared shell while `usePersistence` refuses to load/write.

**`applock/RecoveryFlow.tsx`** — 4-step recovery: `POST /api/recovery/send-otp` `{contactType, contact}` → `POST /api/recovery/verify-otp` `{requestId, code}` → local security questions (`verifySecurityAnswers`) → `completeRecovery(newPassword)`; 3 wrong answers invalidate the ticket; 60-s resend cooldown; online/offline listeners; simulated mode shows devCode inline.

**`applock/useAutoLockIdle.ts`** — `useAutoLockIdle(status, minutes)`: mousedown/keydown/touchstart/scroll reset timer → `lockNow()`; disabled when minutes ≤ 0.

### 7.5 `src/components/smartbill/` — handler & hook modules (29 files)

| File | Exports (key) | Notes |
|---|---|---|
| `companyHandlers.ts` | `CompanyHandlerContext`, `useCompanyHandlers(ctx)` → `{handleToggleItcVerified, saveToLedger, handleCompanySwitch, handleAddCompany, handleSaveCompanyEdit, handleDeleteCompany, handleUpdateDispatchStatus, openReminderModal, handleSendReminder}` | save pipeline: validation summary → ledger commit → `invoicesStore.save` → stock movement (create full / edit delta) → party/product registry upsert → plugin afterSave hooks → auto-backup (dir handle `saveAutoBackup` or Drive `uploadBackup`+`pruneDriveBackups`) → BroadcastChannel `INVOICE_UPDATE`; `handleSendReminder` = the REAL dispatcher — closes modal immediately, seeds+saves webhook config (`services/reminders.ts`), for non-Manual methods with a usable URL posts the documented payload through `/api/reminders/send` (11 s client budget), then appends the reminderLog entry with `delivery: 'sent'|'failed'|'skipped'` + detail, honest outcome toasts + audit entry |
| `editorHandlers.ts` | `useEditorHandlers(ctx)` → input/item/party/attachment/logo/template handlers; pure `validateInvoiceForSave`, `getCurrentFyTag`, `prefixForTxnType`, `getNextInvoiceNumberForTxn`, `applyStockMovementForInvoice`, `reverseStockMovementForInvoice`, `applyStockMovementDeltaForInvoice` | attachments → IDB `smartbill_attachment_...` setBlob/delete (≤5, ≤10 MB, magic bytes); logo pipeline; CGST↔SGST mirror (`cgstSgstSync`); HSN→rate autofill; backup-dir picker (`showDirectoryPicker` + `smartbill_backup_dir`) |
| `exportHandlers.ts` | `useExportHandlers(ctx)` → `{handleExportLedgerToCSV, exportToExcel, handleExportDatabase, exportBulkToExcel}` | CSV chunked 2000 rows + `setTimeout(0)` yields; DB export via `buildBackupPayload`+`collectBackupKv({includeHeavy:true, includeAttachments:true})` + `showSaveFilePicker` fallback blob; bulk Excel ≤30 sheets w/ name dedup; rate limits EXPORT 10/min, BACKUP 5/5min |
| `scanHandlers.ts` | `useScanHandlers(ctx)` → scan pipeline fns; `ExtractedInvoiceSchema` (Zod passthrough), `getPdfPageCount` | model dispatch by id prefix; auto-cascade w/ 1-s backoff; pause/resume/stop (`scanControlRef`); 90-s timeout; drafts capped 200 FIFO; registry auto-upsert (`normalizeForMatching`); GSTIN/PAN guardrails + `_auditWarnings`; dedup signature `name_size`; purchase-family registers SELLER; multi-page PDFs → `getPdfPageCount`-driven "Only Page 1 was scanned" info toast + `_draftFlags.needsReview` reason; 429/quota errors → persistent actionable CTA (Settings → APIs deep link; batch continues on other providers) instead of the generic manual-entry fallback |
| `miscHandlers.ts` | `useMiscHandlers(ctx)` → `{handleCloseFinancialYear, handleRestoreFyArchive, handleViewFyArchive, handleClearAuditLog, executeCustomReset, askBackupBeforeReset}` | FY split-key archives + legacy fallback; audit clear (type DELETE; CSV w/ chain-head; CLEARED chain entry; 50 ms×20 poll); custom reset w/ 10-s undo via `pushUndo` |
| `dropdowns.tsx` | `DropdownPos`, `renderPartyDropdown(type, ctx)`, `renderProductDropdown(index, ctx)` (+ctx interfaces) | pure portal renderers for the editor autocompletes; Enter synthesized click never fires mousedown → both wired |
| `gdriveSyncEngine.ts` | `gdriveSyncEngine` (class singleton), `computeContentChecksum`, `SYNC_POLL_INTERVAL_MS=2min`, `ApplyRemoteResult`, `BuiltSnapshot`, callbacks types | single-flight `syncNow`; `schedulePush` 4-s debounce; `subscribeSyncDirty` (pendingChanges persisted immediately); echo guard (content checksum); auth-backoff; remote-apply window (`beginRemoteApplyWindow`); IDB `smartbill_sync_state`; snapshot reads committed IDB not React memory; `canAuthenticate()` (valid token / GIS client / clientId) fail-fast guard inside `syncNow` itself — an un-authenticatable engine never enters the busy queue (no silent 'Syncing…' deadlock) |
| `googleDriveService.ts` | `initGoogleDrive(clientId)`, `signInWithGoogle`, `isSignedIn`, `ensureToken` (silent), `signOut`, `uploadBackup`, `pruneDriveBackups`, `listBackups`, `downloadFileById`, `downloadBackup`, `getSyncFileMeta`, `uploadSyncFile`, `deleteBackup`, `utf8ByteSize`, `SYNC_FILE_NAME` | GIS script lazy-load (30 s); tokens in-memory only (legacy sessionStorage cleared at init); folder `SmartBILL` (legacy renamed); multipart <4 MB else resumable; error redaction of Bearer tokens; Drive retention 15 |
| `toastBridge.ts` | `SB_TOAST_EVENT='sb:toast'`, `emitSmartBillToast(message, type)`, `SbToastPayload` | data-only CustomEvent bridge (no window functions in any build) |
| `useAiExtractors.ts` | `useAiExtractors(apiKeys, isOnline, showToast)` → `{extractWithGeminiDirect, extractWithMistralOCR, extractWithOpenAiVision}` | proxy-first; AbortError re-thrown BEFORE direct fallback; injection guard system prompt; JSON response format; model ids resolved live |
| `useAppLockStore.ts` | `useAppLockStore`, `AppLockStatus`, `appLockDisplay(config)` | zustand: status/config/lockoutRemainingMs/verifying + actions (refresh, attemptUnlock, lockNow, enableLock, disableLock, changeLockPassword, updateRecovery, updateAutoLockMinutes, completeRecovery); the status union includes the orphaned-envelope blocked state and the store exposes the no-passphrase backup warning flag + the recovery-KEK re-wrap hook (on the next successful password unlock, a legacy weakly-wrapped recovery key is re-derived from the normalized security answers with PBKDF2-SHA256 600k + per-config salt) |
| `useAppShellStore.ts` | `useAppShellStore`, `initHistorySync`, `NAV_COMMANDS`, `KEYBOARD_SHORTCUTS`, `KNOWN_TABS`, types (RecentInvoice, RuntimeSnapshot, SearchRecord, OpenedStub) | runtime snapshot publishing + registered action slots; recents persisted (`smartbill_recent_opened`, max 8, frequency-weighted); breadcrumb unlimited; undo stack 10 w/ 10-s auto-evict + dedup; hash pushState integration |
| `useAuditLog.ts` | `useAuditLog()` → `{auditLog, setAuditLog, auditLogRef, logAction}` | SHA-256 chain via `computeAuditEntryHash`; serialized appends; cap from localStorage `smartbill_audit_log_cap`; `window.__SMARTBILL_LAST_ACTION` mirror; never rejects; storage is APPEND-order (O(1) `push` — the old `unshift` shifted every element on each append; cap keeps the NEWEST tail `slice(-cap)`); display-order reversal lives in the panel |
| `useExpenseHandlers.ts` | `ExpenseModalState`, `useExpenseHandlers(deps)` → CRUD | merge-on-edit (createdAt/vendor preservation); delete → 10-s undo restore |
| `useGdriveSync.ts` | `useGdriveSync(args)` → `{syncNowManual}` | registers applyRemote + onEvent; launch pull (1.5 s once); 2-min interval + visibility/online triggers; `restoreBackupKv`; status-bar syncStatus publishing; args read via `argsRef` (callbacks never stale) |
| `useGlobalErrorToasts.ts` | `useGlobalErrorToasts(showToast)` | window error + unhandledrejection → 5-s throttled toasts + `logger.error` |
| `useIdleTimeout.ts` | `useIdleTimeout(isAppLoading, showToast, onTimeout)` | 30-min default (localStorage `smartbill_idle_timeout_ms`; 0 disables) → GDrive sign-out + persistent toast |
| `useKeyboardShortcuts.ts` | `useKeyboardShortcuts(appStateRef, ctx)`, `AppStateRef` type | Ctrl+S save, Ctrl+Shift+S save-as-new, Ctrl+P print, Ctrl+N new (dirty-confirm), Ctrl+B pin, Alt+← back, Ctrl+Shift+L theme cycle, Ctrl+Shift+D high-contrast, Ctrl+Alt+<letter> panels, Ctrl+1-9 tabs, Ctrl+±/0 font scale; typing-target guard |
| `useLedgerAggregations.ts` | `useLedgerAggregations(input)` → dashboardStats/ChartData, ledgerStats, gstSummary (output*/input* + netPayable + `rule88aNetPayable`), filteredLedger/Total/Balance, filteredPurchases, purchaseStats, stockSummary, ledgerSig | LRU filter cache (20), trigram search index, 8 sorts, FY/quarter/month logic, credit-note sign −1, purchase_debit_note display clone, stock via batches/branches (`customFields.reorderLevel` default 5); `gstSummary.rule88aNetPayable` computed with the SAME `applyRule88aSetoff` the GSTR-3B engine uses — the dashboard Net-GST KPI is the statutory cash payable (per-head cross-head restrictions honored), not the flat output−ITC subtraction |
| `useNotificationStore.ts` | `useNotificationStore`, `recordNotification(message, kind)`, `AppNotification` | in-memory feed (max 20, newest last) + panelOpen |
| `usePanelFocusAnnouncement.ts` | `usePanelFocusAnnouncement(activeTab)` → announcement string | focuses `#app-content` (preventScroll) after first mount |
| `usePersistence.ts` | `usePersistence(ctx)` | loads 16 IDB keys at boot (+ invoices split-store migration w/ flag `smartbill_invoices_split_v1`, crash-stash reconcile, `requestPersistentStorage`; boot first checks `hasOrphanedEnvelopes()` — envelopes + missing/corrupt lock config → ALL writes to sensitive keys + the invoices store are blocked and the LockScreen shell renders the blocking restore message; plain data + missing config still fail-open); writes: effects for animations/dark_mode/sidebar_pinned/active_tab (KNOWN_TABS-validated), `useDebouncedIdb` for api_keys_v2 (300 ms)/active_draft (500 ms, only when dirty)/scanned_drafts (300 ms + unmount flush, cap 200)/expenses/audit_log/fy_archive_index, 500-ms companies debounce (ledger stripped, `_v` dedup gate) + per-company `invoicesStore.saveBatch`; `smartbill_active_company` immediate; BroadcastChannel merge (`_rev`/`_v` aware, conflicts toasted post-updater; also merges the AUTO-repair pass's `INVOICE_UPDATE` publications exactly like cross-tab edits); flush-on-hide (localStorage mirror + `navigator.locks('smartbill_flush')` best-effort + flushLogger); quota monitor 60 s (80 % warn once / 95 % persistent + emergency backup download — encrypted via `.enc` when a passphrase exists, else the item-3.2 unencrypted-backup warning); 24-h auto-backup catch-up (skips quietly while locked ); runtime snapshot publishing (incl. paletteOpen-gated lazy searchRecords) |
| `usePrintEngine.ts` | `usePrintEngine(deps)` → `{handlePrint}` | hidden 1×1 iframe; `renderToStaticMarkup` (lazy `react-dom/server`); stylesheet clone + `@page A4`; 2.5-s fallback + 1-s removal timers tracked in a ref Set |
| `useRuntimeSnapshot.ts` | `useRuntimeSnapshot(activeCompany, deps)` | cheap always-on snapshot; lazy `searchRecords` builder (ledger capped 500, O(N) top-6 insertion sort) |
| `useSidebarHover.ts` | `useSidebarHover()` → `{isSidebarHovered, setIsSidebarHovered, scheduleSidebarCollapse, expandSidebar}` | zero-latency collapse |
| `useSwUpdatePrompt.ts` | `useSwUpdatePrompt(showToast)` | registers `/sw.js`; cold-start silent activation (sessionStorage `sb:sw-auto-activated`) vs mid-session toast w/ Reload (fresh-install guarded); `'SKIP_WAITING'` postMessage |
| `useToasts.ts` | `useToasts()` → `{toastQueue, showToast, dismissToast, dismissAllToasts, pauseToast, resumeToast}` | durations 4500/15000/10000; dedup 1 s; cap 3; `sb:toast` bridge listener; notification-store mirror |
| `useUrlHashSync.ts` | `useUrlHashSync(activeTab, setActiveTab, isAppLoading)` | hash ↔ tab both spellings (`itc-reversal`/`itc_reversal`); replaceState mirror; popstate once |

### 7.6 `src/components/smartbill/panels/` (32 root files)

| File | Exports | Reads / writes | Notes |
|---|---|---|---|
| `AccountingPanel.tsx` | memo panel + `AccountingPanelProps` | reads `activeCompany.ledger` (+`gstPayments` runtime field) | SubTabs journal/trial-balance/GST-ledger; virtualized; CSV exports; quotation-only guard try/catch |
| `AdvanceReceiptPanel.tsx` | memo panel + props | IDB `smartbill_advance_receipts_<cid>` (400 ms persistIdbQuiet) | GST is levied only on advances for SERVICES (Nnt. 66/2017-CT exempted goods advances) — decided from SAC codes starting `99` or the linked invoice's items; the advisory states the goods exemption; adjust caps at invoice balance; linked-invoice `amountPaid` update via `updateActiveCompanyFn` |
| `AuditLogPanel.tsx` | memo panel + props; re-exports `computeAuditEntryHash`, `AUDIT_GENESIS_PREV_HASH` | state owned by parent (IDB `smartbill_audit_log`) | incremental verify on `[auditLog]`; 60-s full verify + manual; midnight "Today's Actions" timer; Clear = type CLEAR; the virtualized rows render NEWEST-first via pure index arithmetic (`filtered[filtered.length-1-virtualRow.index]` — no array reversal/copies on the append-order storage) and the CSV export walks the array backwards to keep the pre-1.0.41 newest-first row order |
| `CompaniesPanel.tsx` | memo panel + props | parent state only | card grid w/ container queries; delete types DELETE w/ data-loss counts; duplicate-audit-log fix |
| `DashboardPanel.tsx` | memo panel + props | memos passed in; CSV/JSON downloads; `useAppShellStore.recordOpened` | 60-s `todayKey` refresh; duplicates O(K²) capped 500/party; filing-deadline banner exports previous month GSTR-1; Net GST Payable KPI = `gstSummary.rule88aNetPayable` (the statutory Rule-88A setoff — same engine as GSTR-3B; flat output−ITC only as a legacy-shape fallback) |
| `DiagnosticsPanel.tsx` | panel + props (not memo) | engine store via `useSyncExternalStore`; `navigator.storage.estimate()`; POST `/api/feedback` | report/CSV downloads; reload banner on `dataVersion > baseline`; score card shows `autoRepairedCount` ("Auto-repaired N safe fixes") when > 0; a 503 from `/api/feedback` in the desktop build surfaces the exact "Feedback organizer is not available in this build" message instead of a generic failure |
| `EInvoicePanel.tsx` | memo panel + props; `buildEInvoiceJson` (exported) | IDB `smartbill_irn_overrides_<cid>` + `smartbill_irn_cancellations_<cid>` (raw `idb.set().catch()`; both now ride Drive sync) | IRN 64-hex validation; Ack number validated as **15 digits** (`^\d{15}$`, IRP format e.g. `112010014464044`; legacy saved values still load+display); QR placeholder canvas (FNV-1a hash watermark); ValDtls apportionment; PIN gate |
| `EditorPanel.tsx` | memo panel (props via `editor/editorTypes`) | all state from parent; attachments/logo via handlers | 7 txn types; supplyType/export/SEZ; drag reorder; Ctrl+D duplicate; HSN large-taxpayer rule; `useInterStateAutoRebalance`; Save & New via shell store |
| `EwayBillPanel.tsx` | memo panel + props | IDB `smartbill_eway_{overrides,cancellations,extensions}_<cid>` | threshold = ALL charges; vehicle/GSTIN validators; 12-digit eWB no; Part-B update keeps cancellation clock |
| `ExpensesPanel.tsx` | memo panel + props | parent state (IDB `smartbill_expenses`) | search/sort/top-categories; CSV; notes field rendered defensively (not persisted) |
| `FinancialReportsPanel.tsx` | `FinancialReportsPanel` (named) + props | reads ledger + expenses | balance sheet/cash flow (indirect)/ratios; as-of real month end; raw-decimal CSV; `computeCashFlowInvestFin` — exact journal-movement Investing/Financing (shared by tab + CSV; no more balance approximation) |
| `GstPaymentPanel.tsx` | memo panel + props | IDB `smartbill_gst_payments_<cid>` (persistIdbQuiet) | liability from `calculateGstr3b`; interest S.50 18%; late fee via `computeLateFee`; CPIN 14-digit; delete w/ 5-s undo |
| `GstReportsPanel.tsx` | memo panel (props via `gst/gstReportsTypes`) | sub-tab modules; CSV/print | 17 flat tabs; lazy 3B/9/9C/2B each w/ own boundary; drill-down modal; period-scoped |
| `Gstr2bReconPanel.tsx` | memo panel + props | IDB `smartbill_2b_recon_state` | upload portal 2B JSON → 4 buckets; mismatch ₹1/IGST tolerance; virtualized buckets |
| `Gstr3bPanel.tsx` | memo panel + props; **`computeItcReversalTotals(purchaseLedger, worksheet)`**, **`loadItcReversalWorksheet(companyId)`** (shared) | IDB itc worksheet keys (read) | Sections 3.1/3.2/4/5; Rule 88A setoff + S.49(5) footnotes; JSON export + print; nil-return test |
| `Gstr9Panel.tsx` | memo panel + props; re-exports `getGstWorker/buildFYList/rowTotal/SectionTitle/AnnualTable`, `AnnualTableRow` type | worker `gstr9` postMessage; IDB worksheet reads | Parts I–VII; 300-ms debounce; reqId-guarded; sync fallback; worker `itcReversals` forwarding landed  — sync + worker paths seed the same Table 8B reversals |
| `Gstr9cPanel.tsx` | memo panel + props | worker `gstr9c`; IDB worksheets | Part A 5-row recon (Rule 80(3)); Part B certification radio group; ₹2-cr advisory; JSON export |
| `ItcReversalPanel.tsx` | memo panel + props | IDB `smartbill_itc_{opening_<cid>_<fy>, rule42_<cid>, blocked_<cid>, rule43_<cid>}` (400 ms persists) | Rules 42/43/37 worksheets; 12 blocked categories; ITC ledger; CSV |
| `LedgerPanel.tsx` | memo panel; re-exports ledger types | localStorage widths/columns/saved views; writes via `updateActiveCompanyFn` | dual virtualizers (60/160 px); bulk delete/mark-paid/PDF/Excel; column dropdown; sticky footer totals; duplicate prefixes; stock reversal + undo re-apply |
| `ModalsPanel.tsx` | memo panel + props | writes via `updateActiveCompanyFn`; sessionStorage `smartbill_tab_tag` (recurring) | 9 modals on shared Modal (all `disableEscape`); single Escape coordinator (topmost-only); CSV import parser + gstRate back-calc; recurring ≤36 copies; reminder modal: webhook URL/token fields (seeded from saved config) + DELIVERED/FAILED/LOCAL delivery badges + "Send Reminder" button |
| `PartiesPanel.tsx` | memo panel + props | writes parties via `updateActiveCompanyFn`; CSV | virtualized (80 px); add-party modal w/ MaskedInputs; extras in `customFields`; duplicate-GSTIN soft warning |
| `PnLPanel.tsx` | memo panel + props | reads ledger + expenses + opening/closingStock | shared gstFilter; monthly profit buckets memoized; CSV |
| `PreviewPanel.tsx` | memo panel + props | reads print-engine renderers | zoom 0.5–2.0; single/consolidated/statement; Duplicate w/ dirty-guard |
| `PrintEnginePanel.tsx` | `renderSingleInvoicePageMarkup(inv, totals, pageItems, pageIndex, totalPages, ctx)`, `renderAccountLedgerStatementMarkup(statementData, company)`, types `AccountLedgerStatement*`, `PrintEngineCtx` | pure | effect-free (print pipeline); RealQR via qrcode SVG data URL; composition heading; print palette vars; totals block includes packing + cess |
| `ProductsPanel.tsx` | memo panel + props | writes products via `updateActiveCompanyFn`; CSV | virtualized (70 px); `validateProductForSave` (HSN 4/6, dup description, GST 0–28); C/S/I exclusivity; BOM toast |
| `PurchaseOrdersPanel.tsx` | named panel + props | `activeCompany.purchaseOrders` via `updateActiveCompanyFn` | PO→GRN→Match Invoice (links only); legacy alias `user_management` |
| `PurchasesPanel.tsx` | memo panel + props | ledger via `updateActiveCompanyFn` | purchase register; ITC column; DN w/ PDR- prefix; delete/undo w/ stock reversal; row More dropdown |
| `RcmPanel.tsx` | memo panel + props | IDB `smartbill_rcm_{paid, self_invoices, si_counter}_<cid>` | period RCM scan; mark paid (single/all confirm); self-invoices S.31(3)(f) w/ monotonic SI counter; CSV |
| `ScannerPanel.tsx` | memo panel + props (~37) | ai-models catalog cache (localStorage `smartbill_ai_models_v2`); usage via services; keys via apiKeys | proxy probe (`isProxyAvailable`); model select incl. OpenRouter/Groq; pause/resume/stop UI; drafts tab w/ `_draftFlags`/`_auditWarnings`; pagehide/beforeunload stop-only-on-close; multi-page-PDF `needsReview` drafts flagged + quota-429 persistent CTA to Settings → APIs |
| `SettingsPanel.tsx` | memo panel (props via `settings/settingsTypes`) | a11y prefs localStorage; sub-tab modules | search + roving tablist over 5 tabs; `showApiKeys` toggle; font-size/smooth-scroll/animation-speed effects |
| `TemplatesPanel.tsx` | memo panel + props | templates via `updateCurrentTemplate`/`updateActiveCompanyFn`; `flushPendingToIdb`+`mirrorPendingToLocalStorage` on Save; companies setCompanies (copy-to-all) | logo pipeline + dominant color + watermark slider; column/field toggles; drag default items; delete-race fix |
| `VouchersPanel.tsx` | memo panel + props; `Voucher` interface | IDB `smartbill_vouchers_<cid>` (+ pagehide flush) | receipt/payment/refund tabs + stats + history; DateInput max=today; single-entry note |

### 7.7 `panels/editor/`, `panels/gst/`, `panels/ledger/`, `panels/settings/`

| File | Exports | Notes |
|---|---|---|
| `editor/AttachmentThumbnail.tsx` | `AttachmentThumbnail` (default) | blob hydrate `idb.getBlob(att.blobKey)`; adjust-state-during-render legacy dataUrl branch; createObjectURL revoke |
| `editor/editorTypes.ts` | `EditorInvoice`, `EditorCompany`, `EditorAttachment`, `EditorPanelProps` | types only; `fields` kept REQUIRED for Dispatch variance |
| `editor/editorUtils.ts` | `LARGE_TAXPAYER_TURNOVER_THRESHOLD=₹5cr`, `computeIsLargeTaxpayer`, `validateHsn`, `hsnKey`, `parseExcelPaste`, `autoFillPlaceOfSupply` | Excel paste requires TAB+NEWLINE; HSN 4/6-digit rule |
| `editor/useInterStateAutoRebalance.ts` | hook | 500-ms debounce CGST↔IGST; skip mixed/incomplete GST |
| `editor/useStockMovementOnSave.ts` | `useStockMovementOnSave`, `reverseStockMovement` | CREATE full qty / EDIT delta; stock types list; snapshot via structuredClone w/ fallback; call `reverseStockMovement` BEFORE ledger removal |
| `gst/ComingSoonTab.tsx` | stub FC | parametric "coming soon" for GSTR-1A/6/7/8/10 |
| `gst/DrillDownModal.tsx` | modal | invoices behind a tax-head card (≤100 cap upstream) |
| `gst/FilingChecklistTab.tsx` | tab | 5 steps + external GST portal link |
| `gst/FilingStatusTracker.tsx` | tracker + props | localStorage `smartbill_filing_status`; data-aware periods (no data → muted; no txns → "No Transactions", never Overdue); due = 20th following month |
| `gst/GstSummaryTab.tsx` | tab | output cards w/ `??` zero-safe heads; Rule 88A per-head min net payable; 1↔3B↔Books deltas; composition warning |
| `gst/Gstr1Tab.tsx` | tab | JSON/B2B CSV/nil-return exports; HSN B2B/B2C preview split; explicit-month required for JSON |
| `gst/Gstr4Tab.tsx` | tab | composition annual cards + JSON (comp rate default 1 %); CN/DN rows render with orange CN / teal DN badges |
| `gst/HsnSacTab.tsx` | tab | virtualized HSN summary (Table 12 basis) w/ cess; CN −1/DN +1 |
| `gst/HsnSummaryPreview.tsx` | `HsnSummaryPreview` (named) | month-gated B2B/B2C HSN split (May-2025 rule) |
| `gst/ItcTab.tsx` | tab | purchase+purchase_debit_note only; PDN −1; GSTR-2B verify toggle; composition blocked card |
| `gst/ReconciliationTab.tsx` | tab | 3-column variance (|Δ|>0.01 flag); GSTR-1 column includes the JSON nil-table taxable → nil-rated variance closed |
| `gst/RefundTab.tsx` | tab | inverted duty **Rule 89(5)** (the amended formula: max refund = (inverted-rated turnover × Net ITC ÷ Adjusted Total Turnover) − (tax payable on such supplies × Net ITC ÷ ITC availed on inputs), Net ITC = inputs only; when the inputs can't split "ITC availed on inputs" from Net ITC the ratio is 1 and the result says so) + export LUT/IGST calculators (label stays Rule 89(4)); exact ledger-derived head-split (`splitTotalAcrossHeads` — purchase-register per-head ITC; optional `gstPurchaseLedger`/`gstSalesLedger`/`gstFilter` props from GstReportsPanel; detected-heads display); **the blind 50/50 no-data fallback REMOVED** — with no ledger data AND no manual figures the split returns null, the calculators refuse with an explicit error toast, a Rule-89 warning banner renders, and the manual CGST/SGST/IGST/Cess head-split grids (ITC + output) supply the basis |
| `gst/gstPanelShared.tsx` | `getGstWorker`, `buildFYList`, `rowTotal`, `SectionTitle`, `AnnualTable`, `AnnualTableRow` | module worker singleton (never terminated); SSR guard; sync fallback |
| `gst/gstReportsConstants.ts` | `FILING_KEY`, `MONTH_LABELS` (FY order), `PRIMARY_GST_TABS` (17) | flat tab registry |
| `gst/gstReportsHelpers.ts` | `isInvoiceInGstPeriod`, `exportGstCsv`, `handleExportGstr4Json`, `handleGstTabKeyDown`, `buildDrillDownInvoices` | FY-quarter formula `floor(((m+8)%12)/3)+1`; drill-down cap 100; CSV basis honesty labels |
| `gst/gstReportsTypes.ts` | `GstSummary`, `GstFilter`, `PurchaseStats`, `Gstr4OutwardDetail`, `LogAction`, `ShowToast`, `GstReportsPanelProps` | output*/input* optional fields documented |
| `ledger/LedgerDetailModal.tsx` | modal | corrupted-row guards (items array, payments cast) |
| `ledger/LedgerPanel.constants.ts` | `COL_WIDTHS_KEY`, `DEFAULT_COL_WIDTHS`, `ALL_LEDGER_COLUMNS`, `LEDGER_COLUMNS_KEY` | 9 col widths; 7 togglable columns |
| `ledger/LedgerPanel.helpers.ts` | `ariaSortFor`, `sortIndicator`, `toggleColumn` | sort-mode bridging |
| `ledger/LedgerPanel.types.ts` | `LedgerStats`, `RecurringModalState`, `PrintPageCtx`, `LedgerPanelProps`, `LedgerColumnKey` | isDirty/setIsDirty required (was dead-code pre-fix) |
| `ledger/LedgerTableRow.tsx` | row (named + default) | defensive `_totals` fallback; due = issue+30 days fallback; dispatch quick-actions cycle; `aria-rowindex` |
| `settings/ApiKeysTab.tsx` | tab | masked locked keys (first4+•×10+last4); DELETE confirm; Save-All appends deduped; budget 10k–10M (IDB `smartbill_ai_daily_budget`); validation GETs (Gemini via x-goog-api-key header) |
| `settings/DataManagementTab.tsx` | tab | export/restore incl. `.enc` + passphrase; pre-restore snapshot mgmt; factory reset (type RESET); FY closing view |
| `settings/GoogleDriveTab.tsx` | tab | OAuth 4-step guide; config IDB `smartbill_gdrive_config`; passphrase get/set (IDB `smartbill_backup_passphrase`); manual backup/restore; Auto-Backup card (Drive retention 15 / local 10) |
| `settings/PreferencesTab.tsx` | tab | theme/accent/warmth/text-style/a11y/tour/about; MutationObserver + storage resync for stale pressed-cards fix |
| `settings/SecurityTab.tsx` | tab | app-lock modals; relay probe `GET /api/recovery/send-otp`; dynamic import `buildRecoveryPayload`; auto-lock ThemedSelect |
| `settings/backupRestore.ts` | `applyValidatedBackupRestore`, `restoreBackupKv`, `persistRestoredCompaniesImmediately`, types | funnel for both restore entry points; 17-key kv denylist; saveBatch sync semantics; BroadcastChannel STATE_UPDATE; 600-ms reload; snapshot-confirm/abort paths; F3-D24 FIX: `companiesFingerprint` + `readPersistedCompanies` + `guardDeferredConfirm` — both deferred-confirm sites re-check the persisted basis at confirm time; a foreign write (other tab/window) mid-dialog aborts the restore with the edits kept (toast + audit) |
| `settings/backupValidation.ts` | `validateAndSanitizeBackup`, `BackupPayload`, `stripPrototypePollutionKeys`, `PROTOTYPE_POLLUTION_KEYS` | 500-MB cap; `2.x` version; mandatory SHA-256 checksum (constant-time compare); kv/attachment shape validation (fatal on malformed) |
| `settings/settingsConstants.ts` | `SETTINGS_TABS` (5), `SETTINGS_SEARCH_INDEX` | keyword search incl. theme/provider names |
| `settings/settingsTypes.ts` | `SettingsGdriveState`, modal states, `SettingsFyArchive`, `SettingsPanelProps` | narrow GdriveState for the panel |

### 7.8 `src/services/` (19 files)

| File | Exports (key) | Storage / network / workers | Notes |
|---|---|---|---|
| `idb.ts` | `getDB`, `idb` (get/set/getBatch/setBatch/getAllKeys(prefix)/getAllByPrefix/delete/deleteBatch/setBatch/clear/saveAttachment/loadAttachment/deleteAttachment/base64ToBlob/setBlob/getBlob), `invoicesStore` (save/saveBatch/loadByCompany/countByCompany/delete/deleteByCompany + `InvoiceStoreRecord`), `registerPendingWrite`, `markFlushed`, `flushPendingToIdb`, `mirrorPendingToLocalStorage`, `reconcileCrashStash`, `factoryReset`, `estimateStorage`, `requestPersistentStorage`, `getBase64WithSmartCompression`, `fallbackMainCompression`, `prepareLogoForInvoice`, `computeLogoFitDimensions`, `extractDominantColor`, `LOGO_FIT_MAX_WIDTH/HEIGHT`, `SENSITIVE_KV_KEYS`, `isSensitiveKvKey`, `isDataEncryptionActive`, `installDataEncryptionKey`, `getDataEncryptionKey`, `markDataEncryptionLocked`, `resetDataEncryption`, `migrateStoresToEncrypted`, `migrateStoresToPlaintext`, `__resetIdbForTests` | **DB `SmartBillDB` v3, 7 stores**: `store` (KV string keys), `invoices` (keyPath id; indexes companyId, invoiceNumber, date, buyerName, transactionType, and **`companyId_invoiceNumber` NON-unique since ** — the v3 migration deletes + recreates it non-unique because IndexedDB silently skips indexing encrypted records while App Lock is on, so the unique constraint was unenforceable AND made lock-disable migrations / Drive merges fail on duplicates that entered meanwhile; uniqueness stays an app-level rule in `checkDuplicateInvoice`); `parties`, `products`, `companies`, `templates`, `kv`; deletes stale DB `smartbill-db` once/session; localStorage `smartbill_crash_stash` (+`_failed`) cap 32; worker `image-compression-worker.ts` POOLED (30-s idle kill, 15-s per-call timeout); sync-dirty chokepoint via syncCore on EVERY write | pending-write registry + crash-stash mirror; split-store write-amplification fix (per-invoice writes; companies blob keeps metadata); `saveBatch` = sync semantics (deletes missing); attachments as Blobs in `store`; `smartbill-idb-write-failed` CustomEvent on set failure; `onblocked` error message; **App-Lock at-rest envelope layer**: while the lock is enabled every read/write through the public surface transparently encrypts/decrypts AES-GCM envelopes — scope = `SENSITIVE_KV_EXACT_KEYS` (`smartbill_companies`, `smartbill_reminder_webhook`, `smartbill_expenses`, `smartbill_audit_log`, `smartbill_2b_recon_state`, and `smartbill_prerestore_snapshot`, `smartbill_backup_passphrase`, `smartbill_api_keys_v2`, legacy `smartbill_api_keys`, `smartbill_active_draft`, `smartbill_scanned_drafts`) + `SENSITIVE_KV_KEY_PREFIXES` (`smartbill_advance_receipts_`, `smartbill_vouchers_`; `smartbill_fy_archive_` (covers the index), `smartbill_gst_payments_`, `smartbill_rcm_`, `smartbill_itc_`, `smartbill_irn_`, `smartbill_eway_`; `smartbill_attachment_*` remain plaintext — the envelope primitive is string-only) + every `invoices` record (id + companyId stay PLAINTEXT for the index); a scope-version marker re-runs the idempotent encrypt-in-place migration on the next unlock for installs that held the newly scoped keys in plaintext; readers that can run while locked (auto-backup 24-h catch-up, quota monitor, cost tracking) skip quietly; `hasOrphanedEnvelopes()` powers the fail-closed boot state; crash-stash mirror EXCLUDES envelope values; the raw-store migrations (`migrateStoresToEncrypted/Plaintext`, idempotent, crash-safe) run at lock enable/disable |
| `backup.ts` | `saveAutoBackup(dirHandle, companies, passphrase?)`, `buildBackupPayload`, `collectBackupKv`, `getBackupPassphrase/setBackupPassphrase`, `getLastAutoBackupAt`, `PRERESTORE_SNAPSHOT_KEY`, `savePreRestoreSnapshot`, `getPreRestoreSnapshot`, `computeRetentionSurvivors`/`RETENTION_ANCHOR_DAYS=7`, types `BackupDirHandle/PayloadExtras/CollectKvOptions/CollectedKv/PrerestoreSnapshot` | IDB keys read by collector: expenses/audit_log/fy_archive_index/2b_recon_state/active_draft (+heavy: scanned_drafts, `fy_archive_*`, attachments; itc worksheets, advance_receipts, irn/eway overrides, api keys v2/v1, backup_passphrase, prerestore snapshot, active+scanned drafts); write `smartbill_backup_passphrase`, `smartbill_last_auto_backup`, `smartbill_prerestore_snapshot`; File System Access dir `SmartBill_Auto_Backups` (10 files + 7-day anchors, suspicious-name denylist, name allowlist, post-write verification, delete-queue-on-success); FIFO serialization mutex; one-shot `backup-worker.ts` (BATCH 100, 120-s timeout) | payload key order `{checksum, activeCompanyId, version:'2.1', companies, timestamp, kv?, warnings?}`; attachments b64 cap 20 MB; rotation keeps the newest N (10 local / 15 Drive) PLUS the newest backup of each of the last 7 calendar days (local date), and never touches the pre-restore snapshot — one bad change saved repeatedly can no longer rotate out every good backup |
| `backup-worker.ts` | (worker module, no exports) | — | streaming protocol start→companyStart→invoice×N→companyEnd→extras→end; orphan invoices → `'__orphan__'`; WebCrypto SHA-256 mandatory |
| `crypto.ts` | `deriveKeyFromPassphrase`, `encryptString`, `decryptString`, `checkRateLimit`, `rateLimited`, `RATE_LIMITS` (SAVE 30/min, DELETE 20/min, EXPORT 10/min, BACKUP 5/5min), `validateFileUpload` (magic bytes: jpeg/png/gif/webp/bmp/tiff/pdf/zip; 10-MB default cap), `sha256`, `constantTimeEqual`, `BACKUP_MAGIC('SMBL2\n')/V1('SMBL1\n')`, `BACKUP_ITERATIONS_V1=100k/V2=600k`, `MAX_BACKUP_SIZE_BYTES=500MB`, `FileValidationResult` | in-memory rate-limit store | isomorphic (Node webcrypto + browser); decrypt length-cap throws; failed header read on no-magic types fails closed; also hosts the App-Lock data-at-rest primitives (PBKDF2 session-key derivation, the store-agnostic AES-GCM `AesGcmEnvelope` seal/open used by idb.ts's transparent layer — the scope expansion lives in idb.ts's `isSensitiveKvKey()`) |
| `syncCore.ts` | `SyncStatus/SyncBookkeeping/RemoteSyncFileMeta/SyncOutcome/SyncEvent/SyncReason` types, `INVOICES_STORE_PSEUDO_KEY`, `isSyncTrackedKey`, `beginRemoteApplyWindow/endRemoteApplyWindow/isRemoteApplyWindowActive`, `markSyncDataDirtyIfTracked`, `noteInvoiceStoreWrite`, `subscribeSyncDirty`, `decideSyncAction`, `mergeLedgersForSync`, `mergeCompaniesForSync`, `mergeKvForSync`, `newDeviceId`, `createInitialBookkeeping` | tracked keys: `smartbill_companies/expenses/audit_log/fy_archive_index/2b_recon_state` + prefixes `smartbill_vouchers_/gst_payments_/rcm_/custom_fields_` + `smartbill_itc_/advance_receipts_/fy_archive_/irn_/eway_` + pseudo invoices-store key; `smartbill_rcm_si_counter_<cid>` merges `max(local, remote)` (then raised to ≥ the highest sequence in the merged self-invoices); the audit log merges append-only (remote-only entries by id, timestamp order, after a single `SYNC_MERGE` marker; original `hash`/`prevHash` kept in extra fields, entries re-linked into the local chain — verification adjusted so merges never drop entries or false-tamper) | pure module (no imports from services); FIRST-CONTACT → merge-push; prototype-key rejection; the reminder webhook stays device-local by design |
| `persist.ts` | `persistIdbQuiet(key, value, showToast?, label?)`, `PersistToastFn` | writes caller keys to `store` | fire-and-forget; QuotaExceeded → persistent toast |
| `index.ts` | barrel: explicit named re-exports of idb/ai-fetch/ai-scanner/backup/logger/syncCore/crypto/ai-proxy-client/ai-models/plugins/cost-tracking symbols | — | no wildcards; `estimateStorage/getDB/persistIdbQuiet/appLock` NOT re-exported (import from modules) |
| `logger.ts` | `logger` (debug/.info/.warn/.error, getSessionLog, getPersistedLog, clear, `_redactSensitive`), `flushLogger` | IDB `smartbill_log_buffer` (cap 1000; warn/error persisted only; flush 2 s / 10 entries; atomic tx w/ fallback) | sensitive-key redaction (regex incl. gstin/pan/aadhaar/token/secret…) recursive w/ WeakSet; generation counter fences clear/flush race |
| `appLock.ts` | `AppLockConfig` + types, `APP_LOCK_STORAGE_KEY='smartbill_app_lock_v1'`, `LOCK_ITERATIONS=600k`, `LOCKOUT_THRESHOLDS`, `SECURITY_QUESTION_OPTIONS` (8), `AUTO_LOCK_OPTIONS`, `hashLockPassword`, `verifyLockPassword`, `validateNewPassword`, `normalizeContact/validateContact/maskContact`, `hashSecurityAnswer/verifySecurityAnswers`, `securityQuestionText`, `readLockConfig/writeLockConfig/clearLockConfig`, `createLockConfig`, `buildRecoveryPayload`, `recordFailedUnlock/clearFailedUnlock/getLockoutRemainingMs`, `changeLockPassword` | localStorage `smartbill_app_lock_v1` (sync gate; excluded from backups) | self-contained isomorphic; fail-open on corrupt config; anti-downgrade iteration floor 100k |
| `plugins.ts` | `Plugin`/`PluginHookContext`/`PluginCustomPanel`/`PluginCustomReport`/`PluginRegisterOptions{trusted}`/`PluginPermissions`/`SandboxedPluginSpec`/`SandboxDataBridge` types, `pluginRegistry`: `register(plugin, {trusted})` — **throws without trusted **; `registerSandboxed(spec)` — blob-worker realm (capability-strip prelude + RPC glue); `configureSandboxBridge`; unregister/get/getAll/invokeHooks/getAllPanels/getAllReports/subscribe/clear | none | strict sandbox: untrusted plugin source runs in a dedicated worker (CSP `worker-src 'self' blob:`) with fetch/XHR/WebSocket/importScripts/IDB/caches/nested-workers DELETED pre-execution; ****: the strip then re-declares `indexedDB`/`caches`/`localStorage`/`sessionStorage` via `Object.defineProperty` with a THROWING getter+setter and `configurable:false` — engines where delete no-ops or where plain `self.x = undefined` re-assignment fails can no longer smuggle their own accessor back in (any later access throws 'Access Denied'); hooks get CLONED contexts + 5 s RPC budgets; ops = readInvoices/writeInvoice (permission-gated, bridge wired in SmartBillApp) + log (sanitized); sandboxed plugins cannot register panels/reports; unregister/replace/clear terminate workers; `before*` hooks can block; duplicate panel-id dedupe |
| `reminders.ts` | `ReminderWebhookConfig {url, token}`, `getReminderWebhookConfig`/`saveReminderWebhookConfig` (IndexedDB, the `store` KV object store — the actual object store behind idb.get/set is `store`, NOT the v2 `kv` scaffold that earlier doc revisions claimed; §7.8/§10.1 used to disagree — under `smartbill_reminder_webhook`, envelope-encrypted at rest while the App Lock is on; one-time legacy localStorage migration), `isUsableWebhookUrl`, `ReminderDispatchPayload` (the documented JSON contract), `ReminderDispatchResult {status: 'sent'|'failed'|'skipped', detail, httpStatus?}`, `dispatchReminderWebhook(payload, config)` (POST `/api/reminders/send`, 11 s budget, never throws) | `@/constants`, `services/idb` | consumed by `companyHandlers.handleSendReminder`; modal fields seeded from saved config in `ModalsPanel.renderReminderModal`; in-memory cache hydrated post-vault-open in `usePersistence`; device-local by design (never rides backups/sync); `factoryReset` clears every object store (`store` and `kv` included) so the webhook never survives a reset, and `migrateStoresToEncrypted/Plaintext` cover it via the sensitive-scope scan |
| `ai-fetch.ts` | `fetchWithRetry(url, options, delays=[1000,2000], signal?)`, `fetchAIWithKeyRotation(keys, builder, signal?)`, `isProviderAvailable`, `resetProviderCircuit` | provider-sniffed circuit breaker (threshold 5, cooldown 60 s, half-open trial) | error mapping 401/403→Invalid key, 429→quota; keys Fisher–Yates shuffled |
| `ai-scanner.ts` | `buildGeminiFetchOptions(key, model, mime, b64)`, `buildMistralOcrFetchOptions`, `buildMistralChatFetchOptions`, `buildOpenAiVisionFetchOptions(provider, key, mime, b64)` | endpoints: Gemini `v1beta/models/{m}:generateContent` (x-goog-api-key header), Mistral `/v1/ocr` + `/v1/chat/completions`, OpenRouter/Groq `/chat/completions` | model-name regex before URL interpolation; `<DOC>` wrap; JSON mode; temp 0 |
| `ai-models.ts` | `getScanModelCatalog`, `isCatalogStale`, `refreshScanModelCatalog(input, opts)`, `getAutoCascadeModels`, `resolveGeminiDefaultModel` ('gemini-3.6-flash'), `resolveMistralOcrModel` ('mistral-ocr-4-1'), `resolveMistralChatModel` ('mistral-small-2603'), `resolveOpenRouterModel`, `resolveGroqModel`, `OPENROUTER_SCAN_MODEL_ID`, `GROQ_SCAN_MODEL_ID`, types | localStorage `smartbill_ai_models_v2` (TTL 24 h, version 3); network `/models` lists (Gemini header key, Mistral Bearer) + proxy `/api/ai-proxy/models` | free-tier-only curation (paid `pro|carbon|argon|ultra|frontier` filtered); generation score; failed refresh keeps previous |
| `ai-proxy-client.ts` | `isProxyAvailable`, `listModelsViaProxy`, `callGeminiViaProxy`, `callMistralViaProxy(endpoint, …)`, `callOpenAiCompatibleViaProxy(target, …)` | same-origin `/api/ai-proxy/{health,models,gemini,mistral,openrouter,groq}?XTransformPort=3001` (2-s health, 10-s models); header `X-SmartBill-Proxy-Secret` = env `NEXT_PUBLIC_AI_PROXY_SECRET`; direct-mode fallback URLs (dev only — production throws before fallback) | circuit threshold 5 / 60 s; 503/401 resolve half-open success but null; AbortError never counts/falls back; strict `{target, model|endpoint, payload}` whitelists; a 404 from the health probe resolves IMMEDIATELY as unavailable and is CACHED — the desktop app (no ai-proxy shipped) never burns the 2-s timeout per scan attempt |
| `gst-calc-worker.ts` | (worker module; `_localeFormatterSupported` for tests) | message types `gstr3b/gstr9/gstr9c/gstr1/gstr4/itc180day/rule42/refund/reconcile2b` `{type, payload, reqId}` → `{type, reqId, result|error}` | only gstr9/gstr9c have production senders; gstr9 forwards `payload.itcReversals` + gstr9c forwards `payload.options`; no locale formatters (ICU); postMessage structured clone defeats WeakMap caches (documented) |
| `image-compression-worker.ts` | (worker module) | `{file, isForThumbnail, maxDim, quality, reqId}` → `{reqId, base64, mime:'image/jpeg', width, height}` or `{reqId, error}` | default maxDim 400 thumb / 2200 full; quality 0.7/0.9 |
| `integrations/_internal.ts` | `_appendIdbArray(key, item, maxItems?)` | atomic IDB array append (single readwrite tx) | deliberately not in barrel |
| `integrations/cost-tracking.ts` | `recordAiUsage`, `getAiUsageSummary` (resets local midnight), `estimateAiCost` (from `AI_MODEL_PRICING`, default 0.50/0.50), `estimateTokensFromText`, `getDailyTokenBudget`, `setDailyTokenBudget`, `DEFAULT_DAILY_TOKEN_BUDGET=1M`, `checkAiBudgetCap` | IDB `smartbill_ai_usage` (cap 1000) + `smartbill_ai_daily_budget` | never throws (logs) |

### 7.9 `src/engines/diagnostics/` (12 files)

| File | Exports (key) | Notes |
|---|---|---|
| `types.ts` | `DiagSeverity`, `DiagIssueCode` (22 codes), `DiagnosticsIssue`, `HealthReport`, `DiagEvent`, `CrashMarker`, `DiagnosticsSettings/State`, `RepairOutcome/Summary`, `ScanContext`, `DiagnosticsBundle` | issue id convention `code:entityId:companyId` |
| `constants.ts` | `DIAG_ENGINE_VERSION='1.0.0'`, `DIAG_STATE_KEY='smartbill_diagnostics_v1'`, `DIAG_CRASH_LS_KEY='smartbill_diag_pending_crash'`, `DIAG_SESSION_LS_KEY='smartbill_diag_session'`, `DIAG_MAX_EVENTS=600`, `DIAG_DEDUPE_WINDOW_MS=5000`, `DIAG_DEFAULT_SCAN_INTERVAL_MIN=15`, `DIAG_IDLE_SCAN_TIMEOUT_MS=4000`, `DIAG_MATH_TOLERANCE=0.011`, `DIAG_ROUNDOFF_TOLERANCE=0.051`, `DIAG_QUOTA_WARN_RATIO=0.85`, `DIAG_SCORE_WEIGHTS` {critical 15, error 8, warning 3, info 0.5}, `DIAG_STATUS_BANDS`, `ISSUE_CODE_META`, `VALID_TRANSACTION_TYPES`, `makeEventId` | — |
| `engine.ts` | `initDiagnosticsEngine`, `diagnosticsEngine` (init/runScan/getState/subscribe/getSettings/updateSettings/clearEvents/captureError/repairAll/repairOne/exportJson/exportCsv/buildBundle), `__resetEngineForTests` | scan serialization (in-flight reuse); idle scan + interval timer re-arm; shared `runAutoRepairPass(report)` runs after BOTH startup idle and interval scans and records `summary.repaired` in the live report's `autoRepairedCount` (guarded against report replacement by `scannedAt` match); **scans AND the auto-repair pass are SKIPPED while the app is locked — detected React-free via `diagnosticsBlockedByLock()` = `isDataEncryptionActive() && !getDataEncryptionKey()` (idb.ts exports); a SCAN_SKIPPED_LOCKED event is appended and the first successful unlock resumes; invoices open+dirty in the editor are skipped by the auto pass** |
| `scanner.ts` | `runDiagnosticsScan(reason)`, `loadScanContext`, `computeScore`, `scoreToStatus` | reads IDB companies/audit_log/fy_archive_index + `invoicesStore.loadByCompany`; legacy inline-ledger fallback (read-only); dedupe by issue.id |
| `store.ts` | `loadState`, `getState`, `subscribe`, `getSettings`, `updateSettings` (clamps interval), `setReport`, `appendEvent` (5-s dedupe folds), `clearEvents`, `setCrashMarker`, `setInitializedAt`, `bumpDataVersion`, `__resetForTests` | persisted IDB `smartbill_diagnostics_v1` (150-ms debounce); immutable replaces |
| `repair.ts` | `REPAIR_REGISTRY` (per-code handlers: safe auto NORMALIZE_SHAPE/FIX_TX_TYPE/FIX_DATE/FIX_DUE_DATE/CLEAR_PARTY_REF/FY_RECOUNT/ACK_CRASH; manual RECALC_LOCK/CLAMP_PAID/DEDUPE_INVOICE_NO ≤16 chars; rest null), `repairIssues(issues, ctx, autoOnly)`, `publishRepairedInvoice`  | re-loads each invoice fresh from invoicesStore; `loadInvoice` falls back to the company's legacy inline ledger and `saveInvoice` writes back into the companies blob via fresh read-modify-write (split store takes precedence) — inline-only invoices are repairable now; bumpDataVersion when data written; **hard guard — a record read as an envelope / undecryptable is NEVER written back (repairs over ciphertext are refused); after an AUTO-repair pass each repaired invoice is published on the `smartbill_sync` BroadcastChannel as `{__schema:1, type:'INVOICE_UPDATE', …}` with `_rev` bumped so the live React ledger merges it like a cross-tab edit (the next `saveBatch` cannot revert the repair)** |
| `capture.ts` | `captureError(kind, message, stack, ctx)`, `installGlobalCapture` (window error/resource-load classification, unhandledrejection, pagehide/beforeunload clean-exit heartbeat), `reconcileCrashMarkers` | localStorage crash mirror + session marker; truncation 500/2000 chars |
| `exporter.ts` | `downloadTextFile`, `buildDiagnosticsBundle` (schema `smartbill-diagnostics-report-v1`; fetches `/api/health` 2-s; storage estimate; logger entries), `eventsToCsv`, `loggerEntriesToCsv`, `downloadDiagnosticsJson/Csv` | — |
| `checks/math.ts` | `isValidISODate`, `verifyInvoiceMath` (MATH_LOCK_DRIFT 0.011 / NEGATIVE_PAID / OVERPAID / ROUNDOFF_DRIFT 0.051 / LINE_ANOMALY / TAX_SPLIT), `verifyCompanyProfile` (COMPANY_GSTIN_INVALID) | canonical `getInvoiceTotals` recompute; `_company` composition flag |
| `checks/integrity.ts` | `verifyInvoiceShape` (SHAPE_*), `verifyInvoiceReferences` (DUP_INVOICE_NUMBER both records, ORPHAN_PARTY_REF, DUE_BEFORE_DATE), `verifyFyArchives` (FY_COUNT_MISMATCH), `verifyAuditLog` (AUDIT_LEGACY_ENTRIES) | — |
| `checks/environment.ts` | `verifyEnvironment(lastCrashMarker)` → STORAGE_UNAVAILABLE/STORAGE_QUOTA_HIGH(≥85 %)/WEBCRYPTO_MISSING/PENDING_CRASH (repairable)/LOGGER_BUFFER_NEAR_CAP(≥550) | — |
| `index.ts` | public barrel (facade + capture + checks + registry + exporter + store fns + constants + test resets) | updateSettings NOT in barrel (import from engine) |

### 7.10 `src/utils/` (22 files)

| File | Exports (key) | Notes |
|---|---|---|
| `gst-engine.ts` | `getInvoiceTotals(inv) → InvoiceTotals` (23 fields; sub/discount clamped; **freight: legacy invoices (no `_calcVersion`) keep the historical NON-taxable post-tax treatment; invoices stamped `_calcVersion ≥ 2` (S.15(2)(c) + S.2(30) composite illustration) treat freight like packing — apportioned across taxable items at the principal supply's rates, via the engine's existing composite/mixed-supply handling**; packing taxable apportioned; composition zeroes output; inter-state coercion; composite/mixed S.8; GST-inclusive back-extraction; exports/SEZ zero-rated; TCS 0–1 / TDS 0–10 clamps w/ RCM base rule; locked totals honored ≠0; roundOff modes; balance = grand − (paid+TDS); status rules; rcmAmount; `creditAdvance`), `getCachedTotals` (WeakMap, `_rev`/`_calcVersion`-aware or FNV-1a content key), `coerceItemTaxHeads(interState, cg, sg, ig)`, `isRcmInvoice`, `isFreightTaxableInvoice` + `FREIGHT_TAXABLE_CALC_VERSION=2`  | THE totals engine; aggregate-round-once; the freight gate means EXISTING invoices' stored totals never move — stamped invoices created/saved from v1.0.42 on carry freight in the taxable value (e-invoice `OthChrg`, GSTR-1/9 mirrors, journals, print totals and the Rule 138 e-way threshold follow the same gate; the threshold itself is unchanged and freight counts exactly once) |
| `gst-returns.ts` | `parseFy`, `RULE_88A_OPTIMAL_FROM_PERIOD='2026-11'` + `applyRule88aSetoff` (IGST credit first pays IGST, then the REMAINING IGST credit splits between CGST/SGST to minimise total cash — always exhausted before any CGST/SGST credit is touched; no CGST↔SGST cross-use; then CGST→CGST/IGST, SGST→SGST/IGST as before; periods before the gate keep the legacy fixed IGST→CGST→SGST order), `computeLateFee` (S.47 CGST+SGST TOTALS — nil ₹20/day cap ₹500; non-nil ₹50/day, caps ₹2,000/₹5,000/₹10,000 by AATO ≤₹1.5 cr / ₹1.5–5 cr / >₹5 cr), `calculateGstr3b` (options: filingDate/dueDate/prevTurnover/itcReversals/period), `buildGstr1Json` (b2b/b2cl — date-aware threshold from `getB2clThreshold(invoiceDate)` (₹2.5L before 2024-08-01, ₹1L on/after, Nnt. 12/2024-CT) —/b2cs/cdnr/cdnur/exp/nil/hsn+hsnB2b+hsnB2c + warnings), `buildNilReturnJson`, `calculateGstr9` (12-month sum; **Table 9 tax-paid per head = the sum of the twelve monthly `calculateGstr3b` results** — same engine + carry-forward as the 3B panel; the FY-level Rule 88A is kept only where the law allows), `calculateGstr9c`, `parseGstr2bJson` (incl. imp_g/imp_s), `reconcileWithPurchases` (per-head tolerance = `min(CEIL, max(FLOOR, head × RATE))` from `GST_RATE_CONFIG.RECON_TOLERANCE` (default max(₹1, 0.001% × base) capped ₹100) applied to taxable + IGST/CGST/SGST/cess; date-diff soft bucket), `calculateGstr4` (CN/DN netted, details carry `note: 'C'/'D'`; Section 39(2) basis), `calculateRefund` + 14 result types (inverted-duty labelled Rule 89(5), export 89(4)) | WeakMap caches keyed by ledger ref + checksum (cap 10); UQC_MAP; quotations excluded (S.2(108)); Table 9 aggregation itself is ungated (it is the legally correct computation) — each month's 3B result simply uses that month's setoff order per the Rule-88A period gate |
| `gst.ts` | `GST_RATE_CONFIG` (rate caps; **`B2CL_THRESHOLD_PRE_2024_08=250000` / `B2CL_THRESHOLD_FROM_2024_08=100000` + `getB2clThreshold(invoiceDate)`**; late fees; interest 18 %; RULE_37_DAYS=180; RECON_TOLERANCE; DEFAULT_REORDER_LEVEL), `INDIAN_STATES` (01–38, 96/97/99; **no 25**), `getGstRateForHsn` (150+ packaging HSN master + fallback), `getStateCodeFromGst/getStateCodeFromPos`, `isInterState(sellerGst, pos): boolean|null`, `getStateOptions`, `validateGstin`, `validateVehicleNo` | — |
| `accounting.ts` | `GST_ACCOUNTS` (19), `generateJournalEntries(sales, purchases, gstPayments, filingDate?)` (double-entry + RCM self-charge + filing close Rule 88A; Suspense >₹0.01), `buildTrialBalance` (Σ=0), `buildGstLedger`, `JournalEntry`, `TrialBalanceRow` | WeakMap sig cache; multi-FY warn |
| `itc-reversal.ts` | `calculateRule42Reversal`, `check180DayRule` (imports-goods exclusion; unpaidRatio; 18 % two-period interest approximation), `calculateRule43Reversal` (60-month capital), `buildItcLedger`, `BLOCKED_ITC_CATEGORIES` (12 §17(5)), types | ratio clamps |
| `invoice-factory.ts` | `getCompanyTemplates` (synthetic fallback), `getNewInvoice(company, templateId?, lastBuyer?)` | template defaults; POS defaults to seller state; INV-1001 start |
| `invoice-numbering.ts` | `generateNextInvoiceNumber(ledger, opts?)` (FY-aware exact-prefix families), `checkDuplicateInvoice` (scope: SALES family — unique per company, per FY, per prefix family; PURCHASE family — unique per company, per supplier (GSTIN, or normalized party name if unregistered), per FY — two suppliers may both hold "001", and an un-FY-tagged prefix may restart yearly per Rule 46(b); soft duplicate = party+items+amount tolerance min(₹100, max(₹5, 0.1 %))) | WeakMap prefix/dup-index caches |
| `scan-audit.ts` | `auditScannedInvoice` (15+ warning rules), `suggestGstinCorrection` (weighted diff), `detectDuplicateParties`, `AUDIT_GENESIS_PREV_HASH`, `computeAuditEntryHash`, `canonicalEntryFields` (sorted-key JSON), `verifyAuditChain`, `verifyAuditChainIncremental(cursor)`, `verifyAuditChainFull` (all tampered ids), `normalizeAuditLogToAppendOrder`  | producer/verifier share canonical hashing; the chain walks APPEND-ORDER storage (oldest index 0 — incremental cursor verifies new TAIL entries, `newestHash` = last entry's hash); `normalizeAuditLogToAppendOrder` detects pre-1.0.41 newest-first storage via chain links (entries[1].prevHash === entries[0].hash) with a timestamp fallback and reverses it — chain-safe because linkage is symmetric under reversal |
| `validation.ts` | `validateGSTIN` (NIC regex + base-36 checksum), `validatePAN`, `fieldError`, `safeNum` (Symbol/BigInt→0), `round2` (half-away-from-zero, 1e-9 bias) | numeric backbone |
| `format.ts` | `formatDate` (DD/MM/YYYY strict), `formatDDMMYYYY`, `formatDateTime`, `normalizeDate`, `todayISO`, `dateToLocalISO`, `formatCurrency` (en-IN Intl + worker manual fallback `groupIndian`), `convertNumberToWords` (Indian scale to Padma; paise), `downloadJson`, `MS_PER_DAY` | Intl formatter cache |
| `csv.ts` | `escapeHtml`, `csvSanitize` (formula-injection TAB prefix per OWASP), `csvCell`, `csvBlob` (BOM), `downloadCsv` | — |
| `general.ts` | `uuid`, `normalizeForMatching`, `isInvoiceOverdue` (local-midnight day compare; Paid guard), `deepClone` (structuredClone + JSON fallback), `PRINT_CONSTANTS` (A4 pagination heuristic), `getPaginatedItems`, `shiftArrayItem`, `mergeArraysById` (strictly-newer) | — |
| `ai-extraction.ts` | `getV`, `extractNum`, `sanitizeAIString` (XSS-safe), `extractJSON` (balanced-brace extraction) | — |
| `search-index.ts` | `createTrigramIndex` (+rebuild/search; 3-char floor w/ substring fallback + candidate verification) | — |
| `lru-cache.ts` | `createLruCache(capacity)` | — |
| `print-palette.ts` | `DEFAULT_PRINT_BASE_COLOR`, `derivePrintPalette` (saturation 0.28–0.6), `printPaletteVars` (9 `--a4-*` vars) | — |
| `theme.ts` | `THEME_CLASSES`, `THEME_ORDER`, `EXPLICIT_THEME_CYCLE`, `ALL_THEME_CLASSES`, `ACCENT_OPTIONS` (20 w/ OKLCH L/C dark variants + `darkText` flags), `DEFAULT_ACCENT='emerald'`, `applyTheme`, `applyAccent` (~15 CSS vars), `syncAccentToTheme`, `isAccentSupported`, `ThemePref` | never writes localStorage itself |
| `textStyles.ts` | `TEXT_STYLES` (23), `DEFAULT_TEXT_STYLE='inter'`, `getTextStyle`, `isTextStyleKey`, `applyTextStyle` (sets `data-font`) | sync contract with globals.css + FOUC script |
| `color-temp.ts` | `sliderToKelvin` (0→10000K, 50→6500K, 100→2700K), `warmthToOklch` | inline copy in layout.tsx must stay in sync |
| `ui-utils.ts` | `getFontScale` (0.85–1.3), `setFontScale`, `applyFontScale`, `increaseFontSize/decreaseFontSize/resetFontSize`, `toggleHighContrast` | localStorage `smartbill_font_scale`, `smartbill_high_contrast` |
| `index.ts` / `smartbill-utils.ts` | barrels | color-temp/textStyles NOT in barrels (import directly) |

### 7.11 `scripts/`, `mini-services/`, `src-tauri/`, `public/`

| File | Exports/purpose | Notes |
|---|---|---|
| `scripts/build.ts` | `next build` + cross-platform staging + delivery-artifact cleanup | refuses Unix-only build script regressions (checked by package-source) |
| `scripts/package-source.ts` | builds `SmartBILL {semver}.zip` into `public/` + `upload/`; stamps installer version into tauri.conf.json + Cargo.toml + the loading-page Build tag; built-in pre-flight: cross-platform build-script check + Tauri crate↔npm alignment (run the tsc/lint/lint:ratchet gates first per AGENTS.md rule 4) | owner-requested only |
| `scripts/package-sidecar.ts` | build + stage `src-tauri/resources/server/` + download Bun runtime → `src-tauri/binaries/smartbill-server-<target>.exe` | — |
| `scripts/software-view.ts` | regenerates `software/` categorized view (01-rules … 09-*) | generated — never hand-edit |
| `scripts/check-tauri-versions.ts` | parses Cargo.lock + bun.lock; fails on Tauri crate↔npm minor mismatch | enforced in CI + packager |
| `scripts/gen-design-tokens.ts` | emits design-tokens.css from design-system.config.ts | — |
| `scripts/gen-icons.ts` / `gen-tauri-icons.ts` | rasterize PWA / Tauri icon sets from the 1024 master | — |
| `scripts/postcss-math-engine.mjs` | the Auto-Math engine plugin (6 passes P1 LH, P2 spacing snap, P2b rem-literal, P3 fractional, P4 radius, P5 font-size) | wired via postcss.config.mjs; `SMARTBILL_MATH_LOG/SNAP` env flags |
| `scripts/audit-math-coverage.ts` | imports the real engine; per-file stats + §Layout Primitives + Win98 skin bevels + rem parity | — |
| `scripts/audit-theme-contrast.ts` / `contrast-audit.mjs` | WCAG AA over 5 themes (and accents in .mjs) | exit 1 on failure |
| `scripts/lint-ratchet.ts` | compare warning count vs `.lint-ratchet.json`; `--update` to lower | — |
| `mini-services/ai-proxy/index.ts` | Bun service: `GET /api/ai-proxy/health` (no auth: `{ok, authConfigured, service, version, upstream}`), `POST /api/ai-proxy/{gemini,mistral,openrouter,groq,models}` (constant-time shared secret; provider keys from env else local z-ai model backend; 60-s upstream timeout) | loopback bind, 25-MB body cap, 30 req/min/IP, OPTIONS refused, no CORS |
| `src-tauri/src/lib.rs` | `run()` + supervisor fns (`port_is_free`, `pick_free_port`, `wait_for_port`, `launch_identity_token`, `verify_server_identity`, `prewarm_server_files`, `ensure_shadow_copy`, `run_sidecar_attempt`, `supervise_sidecar`, `navigate_window_to_server`…) | PORT_CANDIDATES 3000–3009; identity echo both header+body case-insensitive; verified navigation (1-s repeat, 60-s budget); 12-s window reveal watchdog; shadow copy `%LOCALAPPDATA%\SmartBILL\server-shadow`; log `%APPDATA%\SmartBILL\smartbill.log` |
| `src-tauri/src/main.rs` | → `smartbill_lib::run()` | `windows_subsystem` |
| `src-tauri/tauri.conf.json` | window 1440×900 (min 1024×700), `desktop-loading.html`, hidden until painted, CSP w/ script hash; NSIS perMachine + offline WebView2 + installerHooks; resources `resources/server/**`; externalBin `binaries/smartbill-server` | — |
| `src-tauri/capabilities/default.json` | ACL: core window + `shell:allow-open`, dialog, fs; remote urls 127.0.0.1/localhost :3000–3009 | KEEP IN SYNC with PORT_CANDIDATES |
| `src-tauri/installer-hooks.nsh` | NSIS hooks incl. `%LOCALAPPDATA%\SmartBILL` cleanup on upgrade | — |
| `public/sw.js` | SW `smartbill-v1.0.4`: shell pre-cache (10 URLs incl. offline.html), network-first navigate (cache only ok responses), SWR static, opt-in `SKIP_WAITING` message | — |
| `public/manifest.json` | PWA manifest + 3 shortcuts (`/?action=new-invoice`, `/?action=scan`, `/`) | `?action=` params accepted at boot (scan/nav shortcuts) |
| `public/smooth-scroll.js` | prototype-hooked smooth scroll (320 ms easeInOutCubic) gated by `.smooth-scroll` class + reduced-motion | — |
| `public/desktop-loading.html` | self-contained Tauri loading page: spinner + live status line + Build tag + poller + watchdog + error card | — |
| `public/offline.html` | self-contained dark offline page w/ Try again + reconnect poller | — |

---

## 8. Routes / screens / navigation

**Next.js routes (App Router):**

| Route | File | Auth | Shows |
|---|---|---|---|
| `GET /` | `src/app/page.tsx` (layout `src/app/layout.tsx`) | none (app-lock gate is client-side) | the entire SmartBILL SPA: skip-link → DesktopLinkBridge → ErrorBoundary → WindowChrome(TitleBar/StatusBar) → SmartBillApp (lock gate → loading → sidebar + panels + modals + toasts). All "screens" are client-side tabs (`#hash` synced), NOT server routes |
| `GET /api/health` | `src/app/api/health/route.ts` | public | health JSON (always 200 ok; an unreachable optional ai-proxy reports `dependencies.aiProxy.status:'unavailable'`) |
| `POST /api/feedback` | `src/app/api/feedback/route.ts` | public (rate-limited 5/60 s/IP) | LLM-organized feedback list |
| `GET/POST /api/recovery/send-otp` | `src/app/api/recovery/send-otp/route.ts` | public (rate-limited 3/15 min/contact) | OTP send + delivery-mode probe |
| `POST /api/recovery/verify-otp` | `src/app/api/recovery/verify-otp/route.ts` | public (5 attempts/token) | OTP verify → ticket |
| `GET /__sb_identity` | `src/proxy.ts` | requires proving knowledge of `SB_IDENTITY_TOKEN` (header, constant-time) | `smartbill-sidecar-identity <token>` (else 404) |
| `GET /download` … | none — retired; stale-zip redirects in `next.config.ts` → the LIVE `/SmartBill%20{semver}.zip` resolved from `BUILD-VERSION.txt` at config load (not a hard-coded version; fail-open/no redirects when the version file is unreadable) | — | — |

**Client-side "screens" = `activeTab` ids (32) → panels** (route via Sidebar / Ctrl+Alt+letters / Ctrl+1-9 / command palette / URL hash / PWA shortcuts):

`dashboard`, `edit` (invoice editor), `scan` + `scanned_drafts` (ScannerPanel branches on activeTab), `ledger` (sales register), `purchases` (purchase register), `gst` (GST Reports hub, 17 sub-tabs: summary/gstr1/gstr3b/gstr2b/reconciliation/gstr9/gstr9c/filing/gstr1a/gstr4/gstr6/gstr7/gstr8/gstr10/hsn/itc/refund), `gstr9`, `gstr9c`, `gstr3b`, `gstr2b-recon` (also reachable as own tabs), `pnl`, `accounting`, `expenses`, `audit`, `diagnostics`, `parties`, `products`, `financial_reports`, `purchase_orders` (+ legacy alias `user_management`), `preview`, `itc_reversal`, `rcm`, `advance`, `gst_payment`, `einvoice`, `ewaybill`, `vouchers`, `template`, `companies`, `settings` (5 sub-tabs: preferences/gdrive/api/security/data).

**Keyboard navigation map:** Ctrl+K palette · `?` shortcuts help · Ctrl+S save · Ctrl+Shift+S save-as-new · Ctrl+P print · Ctrl+N new invoice · Ctrl+B pin sidebar · Alt+← back · Ctrl+Shift+L theme cycle · Ctrl+Shift+D high-contrast · Ctrl+Alt+D/G/L/P/S/E/T/V/… panels · Ctrl+1-9 first tabs · Ctrl+±/0 font zoom · Enter-on-last-row adds item (editor) · Esc (dropdowns; modals coordinated topmost-first by ModalsPanel).

---

## 9. API

### 9.1 Backend endpoints (Next.js route handlers, `runtime='nodejs'`)

| Method & path | Handler file | Auth | Request | Response | Errors |
|---|---|---|---|---|---|
| `GET /api/health` | `src/app/api/health/route.ts` | public | — | `{status:'ok', service:'smartbill', version, buildId, timestamp, uptimeSeconds, dependencies:{aiProxy:{status:'up'\|'unavailable', latencyMs?, authConfigured}}}` — the ai-proxy is optional, an unreachable proxy yields 200 ok + `aiProxy.status:'unavailable'` | — (503 only for hard route errors) |
| `POST /api/feedback` | `src/app/api/feedback/route.ts` | public; 5 req/60 s per IP (in-memory); same-origin JSON guard | `{feedback: string}` (3–8,000 chars) | `{list: string}` (numbered English items) | 400 missing/short; 415 non-JSON Content-Type; 403 foreign Origin; 413 too long; 429 throttled; 502 AI upstream; 503 organizer unavailable in this build |
| `GET /api/recovery/send-otp` | `send-otp/route.ts` | public | — | `{ok:true, deliveryMode:'smtp'\|'twilio'\|'webhook'\|'simulated'}` | — |
| `POST /api/recovery/send-otp` | `send-otp/route.ts` | rate-limited 3/15 min per contact; same-origin JSON guard; production refuses a missing relay secret (fail closed) | `{contactType:'email'\|'phone', contact}` | `{ok, requestId, expiresAt, deliveryMode, devCode?}` | 400 invalid body/contact; 415 non-JSON Content-Type; 403 foreign Origin; 429 send limit; 502 delivery failed |
| `POST /api/recovery/verify-otp` | `verify-otp/route.ts` | 5 wrong attempts per token; same-origin JSON guard | `{requestId, code}` (6 digits) | success `{ok:true, ticket, ticketExpiresAt}`; wrong `{ok:false, attemptsLeft}` (HTTP 200 by design) | 400 invalid/expired/consumed; 415 non-JSON Content-Type; 403 foreign Origin; 429 attempts exhausted |
| `GET /__sb_identity` | `src/proxy.ts` | requires `x-sb-identity` header = `SB_IDENTITY_TOKEN` (constant-time) | — | 200 `smartbill-sidecar-identity <token>` + header | 404 (indistinguishable) |
| `POST /api/reminders/send` | `src/app/api/reminders/send/route.ts` | public; 10 req/60 s per client; same-origin JSON guard (`Content-Type: application/json` + Origin match) + DNS-resolved SSRF policy on the target URL (private/loopback/link-local/ULA/metadata blocked outside desktop mode; LAN allowed in desktop mode; IPv4-mapped IPv6 forms reduced to the embedded IPv4) | `{url: http(s) string, token?: string, payload: object}` (payload ≤16 384 chars serialized) | `200 {ok:boolean, httpStatus, detail}` — the webhook ANSWERED (ok=false on 4xx/5xx; 3xx is NOT followed — `redirect: 'manual'`, the detail line says "redirects are not followed"; the client owns delivered/failed bookkeeping) | 400 missing/invalid url or payload (incl. blocked target); 415 non-JSON Content-Type; 403 foreign Origin; 413 payload too large; 429 throttled; 502 webhook unreachable/DNS/timeout |

### 9.2 Mini-service endpoints (`mini-services/ai-proxy/index.ts`, port 3001 via `?XTransformPort=3001`)

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/ai-proxy/health` | none | — | `{ok, authConfigured, service, version, upstream}` |
| `POST /api/ai-proxy/models` | secret | `{target:'gemini'\|'mistral'}` | `{models: string[]}` |
| `POST /api/ai-proxy/gemini` | secret | `{target:'gemini', model, payload}` | provider generateContent result (or local-model translation) |
| `POST /api/ai-proxy/mistral` | secret | `{target:'mistral', endpoint:'ocr'\|'chat', payload}` | provider result |
| `POST /api/ai-proxy/openrouter` | secret | `{target:'openrouter', model, payload}` | OpenAI-chat passthrough (free-tier vision models) |
| `POST /api/ai-proxy/groq` | secret | `{target:'groq', model, payload}` | OpenAI-chat passthrough (free tier) |

Hardening: loopback-only bind; constant-time secret compare; 25-MB body cap; 30 req/min/IP; strict target/model whitelists; 60-s upstream timeout; OPTIONS refused; no CORS.

### 9.3 External APIs / SDKs called from the browser

| Provider | Called from | Why |
|---|---|---|
| Gemini `generativelanguage.googleapis.com/v1beta` (header key) | `ai-scanner.ts` builders (via `useAiExtractors` + `ai-fetch` rotation), `ai-models.ts` (model list), `ApiKeysTab` (key validation) | invoice OCR/vision extraction + live model catalog |
| Mistral `api.mistral.ai/v1/ocr` + `/chat/completions` + `/models` | same paths | OCR + chat extraction + catalog |
| OpenRouter `openrouter.ai/api/v1` + `/key`; Groq `api.groq.com/openai/v1/models` | same + ApiKeysTab | free-tier vision models |
| Google GIS (`accounts.google.com/gsi/client`) + Drive v3 (`googleapis.com/drive/v3` + `upload/drive/v3`) | `googleDriveService.ts` | OAuth (drive.file scope), backups folder, sync file PATCH |
| Twilio `api.twilio.com/2010-04-01/.../Messages.json` | `api/recovery/_lib.ts` (server) | OTP SMS |
| arbitrary SMTP | `api/recovery/_lib.ts` (server, nodemailer) | OTP email |
| z-ai-web-dev-sdk | `api/feedback/route.ts` + `mini-services/ai-proxy/index.ts` (both server-side only) | feedback LLM; proxy local model backend |

---

## 10. Data layer

**Database type:** browser **IndexedDB**, database `SmartBillDB`, version **3** (upgrade path in `src/services/idb.ts:getDB().onupgradeneeded` — v1→v2 split stores, v2→v3 deletes + recreates `companyId_invoiceNumber` non-unique, keeping every record); plus localStorage / sessionStorage keys; NO server-side database (the prisma scaffold and the root `.env` were removed — nothing reads `DATABASE_URL`).

### 10.1 Object stores

| Store | keyPath | Indexes | Contents |
|---|---|---|---|
| `store` | out-of-line (string keys) | — | every `smartbill_*` KV value (config, worksheets, blobs incl. attachments) |
| `invoices` | `id` | `companyId`, `invoiceNumber`, `date`, `buyerName`, `transactionType`, compound `companyId_date`, `companyId_invoiceNumber` (**non-unique since DB v3** — encrypted records are skipped by the index while App Lock is on, so the DB-level constraint was unenforceable; uniqueness is an app-level rule) | one record per invoice `{id, companyId, invoice}` (`_totals`/`_v` stripped) |
| `parties` | `id` | `companyId`, `name`, `gstNo` | per-company party records |
| `products` | `id` | `companyId`, `description`, `hsn` | per-company product records |
| `companies` | `id` | — | company records |
| `templates` | `id` | `companyId` | per-company templates |
| `kv` | out-of-line | — | scaffolded for future use (migration flag `smartbill_invoices_split_v1` is documented to live in KV) |

Stale DB `smartbill-db` (v1 leftover) deleted once per session (Chromium `indexedDB.databases()`).

### 10.2 KV keys in `store` (the data model)

| Key | Written by | Content |
|---|---|---|
| `smartbill_companies` | usePersistence (500-ms debounce, ledger stripped after migration, `_v`/`_totals` stripped) | `Record<companyId, Company>` (metadata, parties, products, templates) |
| `smartbill_active_company` | usePersistence (immediate) | active company id |
| `smartbill_invoices_split_v1` | usePersistence migration | migration flag (read by backupRestore to decide ledger stripping) |
| `smartbill_api_keys_v2` (+legacy `smartbill_api_keys`) | usePersistence 300 ms | `ApiKeys` (4 arrays) |
| `smartbill_scanned_drafts` | usePersistence 300 ms + unmount | drafts (cap 200 FIFO) |
| `smartbill_active_draft` | usePersistence 500 ms (only when `isDirty`) | current unsaved invoice draft |
| `smartbill_expenses`, `smartbill_audit_log`, `smartbill_fy_archive_index` | useDebouncedIdb | expenses / hash-chained audit entries / FY index |
| `smartbill_animations`, `smartbill_dark_mode`, `smartbill_sidebar_pinned`, `smartbill_active_tab` | usePersistence effects | boolean/tab prefs |
| `smartbill_gdrive_config` | usePersistence/GoogleDriveTab/companyHandlers/useGdriveSync | `{clientId, autoBackup, lastBackup, syncEnabled, lastSyncAt}` |
| `smartbill_sync_state` | gdriveSyncEngine | per-device sync bookkeeping (NOT in backups) |
| `smartbill_backup_dir` | editorHandlers (`handleSelectBackupDir`) | FileSystemDirectoryHandle |
| `smartbill_backup_passphrase`, `smartbill_last_auto_backup`, `smartbill_prerestore_snapshot` | backup.ts | AES key material stamps / pre-restore snapshot |
| `smartbill_log_buffer` | logger.ts | persisted warn/error entries (cap 1000) |
| `smartbill_diagnostics_v1` | engines/diagnostics/store.ts | engine state |
| `smartbill_ai_usage`, `smartbill_ai_daily_budget` | integrations/cost-tracking.ts | usage records (cap 1000) / daily budget |
| `smartbill_advance_receipts_<cid>` | AdvanceReceiptPanel | advance receipts |
| `smartbill_vouchers_<cid>` | VouchersPanel | receipt/payment/refund vouchers |
| `smartbill_gst_payments_<cid>` | GstPaymentPanel | challan register |
| `smartbill_rcm_paid_<cid>`, `smartbill_rcm_self_invoices_<cid>`, `smartbill_rcm_si_counter_<cid>` | RcmPanel | RCM state |
| `smartbill_itc_opening_<cid>_<fy>`, `smartbill_itc_rule42_<cid>`, `smartbill_itc_blocked_<cid>`, `smartbill_itc_rule43_<cid>` | ItcReversalPanel (read by Gstr3b/9/9C via `loadItcReversalWorksheet`) | ITC worksheet |
| `smartbill_irn_overrides_<cid>`, `smartbill_irn_cancellations_<cid>` | EInvoicePanel | IRN metadata |
| `smartbill_eway_overrides_<cid>`, `smartbill_eway_cancellations_<cid>`, `smartbill_eway_extensions_<cid>` | EwayBillPanel | e-way metadata |
| `smartbill_2b_recon_state` | Gstr2bReconPanel | recon + fileName + bucket |
| `smartbill_fy_archive_<year>{_meta,_company_<cid>,_expenses}` + `smartbill_fy_archive_index` | miscHandlers | FY snapshot archives |
| `smartbill_reminder_webhook` | reminders.ts | webhook transport `{url, token}` — lives in the **`store`** KV object store (verified; the v2 `kv` store below is a separate unused scaffold — earlier doc revisions wrongly said `kv`); envelope-encrypted at rest, device-local (never in backups/sync) |
| `smartbill_attachment_<invId>_<attId>` | editorHandlers / invoicesStore.deleteByCompany | Blob attachments — the one sensitive-family key that stays PLAINTEXT (the envelope primitive is string-only; documented residual) |
| `smartbill_custom_fields_*` | — (no writer) | **Reserved prefix, currently UNUSED**: `syncCore.ts` tracks the `smartbill_custom_fields_` prefix for sync and `backup.ts` collects it, but no feature writes such keys yet — the prefix is future-proofing for user-defined field definitions |

**At-rest envelope (App Lock enabled):** while the App Lock is on, the values of `smartbill_companies`, `smartbill_reminder_webhook`, `smartbill_expenses`, `smartbill_audit_log`, `smartbill_2b_recon_state`, `smartbill_prerestore_snapshot`, `smartbill_backup_passphrase`, `smartbill_api_keys_v2` (and legacy `smartbill_api_keys`), `smartbill_active_draft`, `smartbill_scanned_drafts`, the prefix-matched `smartbill_advance_receipts_<cid>`/`smartbill_vouchers_<cid>`/`smartbill_fy_archive_*`/`smartbill_gst_payments_<cid>`/`smartbill_rcm_*`/`smartbill_itc_*`/`smartbill_irn_*`/`smartbill_eway_*`, and every `invoices`-store record are stored as AES-GCM ciphertext ("envelopes") — see `SENSITIVE_KV_EXACT_KEYS`/`SENSITIVE_KV_KEY_PREFIXES`/`isSensitiveKvKey` in `services/idb.ts`; `smartbill_attachment_*` values are Blobs and stay plaintext (documented residual); a scope-version marker re-runs the idempotent encrypt-in-place migration on the next unlock for installs that held the newly scoped keys in plaintext; reads/writes stay transparent; the lock's session key lives only in memory and the data key is escrowed under the recovery factors; disabling the lock runs the idempotent decrypt-in-place migration (plaintext, back-compat for backups/Drive sync).

**localStorage keys (complete):** `smartbill_theme_pref`, `smartbill_dark_mode` (legacy bool), `smartbill_accent`, `smartbill_warmth`, `smartbill_animation_speed`, `smartbill_smooth_scroll`, `smartbill_high_contrast`, `smartbill_font_size` + `smartbill_a11y_font_size` + `smartbill_font_scale`, `smartbill_text_style`, `smartbill_tour_dismissed`, `smartbill_pinned_tabs`, `smartbill_collapsed_sections`, `smartbill_sidebar_pinned`, `smartbill_active_tab`, `smartbill_active_branch` (dead), `smartbill_recent_opened`, `smartbill_idle_timeout_ms`, `smartbill_audit_log_cap`, `smartbill_ai_models_v2`, `smartbill_saved_views`, `smartbill_2b_recon_actions` (feature-stub), `smartbill_crash_stash` (+`_failed`), `smartbill_app_lock_v1`, `smartbill_filing_status`, `smartbill_ledger_col_widths`, `ledger-columns`, `smartbill_ai_daily/monthly_budget` (legacy) — plus sessionStorage: `sb:narrow-warning-dismissed`, `sb:sw-auto-activated`, `smartbill_tab_tag` (recurring preview), legacy GDrive token keys (cleared at module init). (The reminder-webhook `smartbill_reminder_webhook` key moved to envelope-encrypted IDB — the localStorage key is migrated once then deleted.)

**Migrations:** IDB v1→v2 (split stores) with flag `smartbill_invoices_split_v1` (idempotent, ledger moved per-company via `invoicesStore.saveBatch`, companies blob keeps non-ledger data); IDB v2→v3 (`companyId_invoiceNumber` deleted + recreated NON-unique, all records kept); legacy inline-ledger fallback everywhere (`invoicesStore.countByCompany` == 0 → read `companies[cid].ledger`); legacy audit entries re-hashed as `INSECURE_LEGACY_*`; legacy theme classes defensively cleared; backup format v1 (100k PBKDF2) ↔ v2 (600k) cross-compat in crypto.ts; the at-rest scope expansion re-encrypts newly scoped keys on the next unlock (scope-version marker, idempotent).

**Caches:** WeakMap totals cache (gst-engine), journal cache (accounting), gstr3b/gstr9 caches (gst-returns), prefix/dup-index caches (invoice-numbering), Intl formatter cache, LRU ledger filter cache (20), trigram search index, model catalog cache (localStorage), AI proxy circuit breaker (memory), toast dedup (memory).

**File storage:** backups → user-picked folder via File System Access API (`SmartBill_Auto_Backups`, 10 newest + 7-day anchors, `.json`/`.enc`); exports/prints via Blob downloads (`showSaveFilePicker` when available); Drive backups folder `SmartBILL` (15 newest + 7-day anchors) + `smartbill_sync_current.json`.

---

## 11. State management

| Store / owner | Held state | Readers | Writers |
|---|---|---|---|
| **`useAppShellStore`** (zustand, `src/components/smartbill/useAppShellStore.ts`) | runtime snapshot (activeTab, companyName, invoiceCount, totalRevenue/outstanding, paidCount, recentInvoices, monthlyRevenue, isDirty, lastSavedAt, searchRecords, syncEnabled/Status/lastSyncAt, editorDocType), registered action slots (navigate, createNewInvoice, openInvoice, goToParty, saveAndNewInvoice, setDarkMode, revealSidebar, ledgerFilterStatusSetter), paletteOpen/shortcutsOpen/tourOpen/sidebarCollapsed, openedStubs (recents), breadcrumb, undoStack (10) | WindowChrome (17 selectors via useShallow), CommandPalette, ShortcutsHelp, WelcomeTour, SmartBillApp, EditorPanel (saveAndNew), useGdriveSync (status bar), DashboardPanel/LedgerPanel (recordOpened) | SmartBillApp (registration + setRuntime), usePersistence (publish), panels (recordOpened/pushUndo), keyboard shortcuts |
| **`useNotificationStore`** (zustand, `useNotificationStore.ts`) | notifications (max 20), panelOpen | WindowChrome status bar | `recordNotification` mirror from useToasts |
| **`useAppLockStore`** (zustand, `useAppLockStore.ts`) | status locked/unlocked/disabled, config, lockoutRemainingMs, verifying | SmartBillApp (gate), LockScreen, RecoveryFlow, SecurityTab | store actions (attemptUnlock, enableLock, …) calling `services/appLock` |
| **`SmartBillApp` useState** (~60) | companies/activeCompanyId, invoice, activeTab, ledgerFilter/Sort, apiKeys/tempApiKeys, scan state ×8, expenses, fyArchives, editor/company edit state, modal states ×9, selected ids, gdriveState, darkMode, animationsEnabled, isDirty, isOnline… | via props into TabContent/ModalsPanel/Sidebar | via handler hooks |
| **Diagnostics engine store** (`engines/diagnostics/store.ts`) | report, events (600), settings, lastCrashMarker, dataVersion, initializedAt | DiagnosticsPanel (`useSyncExternalStore`) | engine internals |
| **Per-panel local state** | each panel owns its own UI state (e.g., gstTab, drillDown, colWidths, dropdowns) | — | — |
| **Cross-tab** BroadcastChannel `smartbill_sync` | `INVOICE_UPDATE` / `STATE_UPDATE` messages | usePersistence (merge) | companyHandlers, backupRestore, useGdriveSync |
| **Drive engine** `gdriveSyncEngine` (class singleton) | bookkeeping + status + callbacks | useGdriveSync, GoogleDriveTab | engine + subscription |

---

## 12. Auth & permissions

- **No user accounts / no NextAuth.** Single-user "Owner" app; the only auth-like surface is the **App Lock**:
  - Lock config in localStorage `smartbill_app_lock_v1` (`services/appLock.ts` — PBKDF2-HMAC-SHA256 600k iterations, per-config salt; password policy min 8 chars with letter+number; brute-force ladder 5 fails→30 s / 10 fails→5 min persisted in config; auto-lock 0/5/15/30/60 min via `useAutoLockIdle`).
  - Gate lives in `SmartBillApp` (early return `<LockScreen/>` before the loading spinner; app stays mounted behind the gate).
  - Recovery: OTP relay (server routes; see §9) → security questions (offline, salted hashes, 3 attempts) → local password reset (`completeRecovery`). **Recovery escrow:** the data key's recovery wrapper is derived from the normalized security answers + any offline factor with PBKDF2-SHA256 at 600k + a per-config random salt (older weaker wrappers are re-wrapped transparently on the next successful password unlock); offline security of the escrow is bounded by answer guessability (`docs/APP-LOCK-RECOVERY.md`). An installed build with no SMTP/Twilio/webhook env reports OTP recovery as NOT AVAILABLE (SecurityTab + enable-lock confirmation say so); the relay fails closed in production without `SMARTBILL_RECOVERY_SECRET` (generated by the Rust shell at `%APPDATA%\SmartBILL\recovery_secret`).
  - **Orphaned-envelope fail-closed boot:** envelopes present + missing/corrupt lock config → writes to sensitive keys + the invoices store blocked, blocking LockScreen message, no default company minted (a lost localStorage can no longer silently "factory-reset" encrypted IndexedDB); plain data + missing config still fails open.
  - **Threat model (documented):** the lock is a UI gate AND a data-at-rest encryption layer — the sensitive KV surface + `invoices` store are AES-GCM envelope-encrypted while the lock is on (see §6.13/§10.2). Residual (documented): while the app is UNLOCKED the session key is resident in memory and DevTools can read IndexedDB; the gate is single-user (no multi-user isolation).
- **Server-side API auth:** none of the routes hold user sessions; protections are the shared same-origin JSON guard (`src/lib/api-guards.ts`: Content-Type + Origin equality, `SB_IDENTITY_TOKEN` desktop detection, DNS-resolved SSRF policy for outbound targets) + rate limits + HMAC-signed OTP tokens (`SMARTBILL_RECOVERY_SECRET`) + uniform error bodies (no registration oracle) + feedback throttle; the ai-proxy authenticates every POST with shared secret `SMARTBILL_PROXY_SECRET` (constant-time compare).
- **CSP / security middleware** (`src/proxy.ts`): per-request nonce (no `unsafe-inline` scripts), provider allowlist in connect-src, frame-ancestors 'self' (+ sandbox preview origin non-prod), object-src none, nosniff, referrer-policy, permissions-policy, prod XFO+HSTS. Desktop additionally: Tauri CSP + capabilities ACL + the sidecar identity token handshake (see §5/§9).
- **Role/permission system was REMOVED** (settingsConstants notes "Permissions tab REMOVED with the user/permission system").

---

## 13. Business rules & logic

| Rule | Where (file · function) |
|---|---|
| Invoice totals: sub = Σ(manualTotal≠0 ? manualTotal : qty×price); discount clamped (sign-aware); freight — legacy invoices (no `_calcVersion`) NON-taxable; `_calcVersion ≥ 2` (S.15(2)(c)) freight TAXABLE + per-item apportioned like packing; aggregate tax rounded once | `utils/gst-engine.ts · getInvoiceTotals` |
| Composition dealer (S.10(2)(a)): all output tax zeroed on sale/quotation/CN/DN | `gst-engine.ts · getInvoiceTotals` (via `_company.isCompositionDealer` or `sellerIsComposition`) |
| Inter/intra state: inter → IGST only; intra → CGST+SGST (equal halves); exports/SEZ forced inter; 'deemed' POS-based; null → passthrough | `gst-engine.ts · coerceItemTaxHeads`; used by editor, dropdowns, GSTR-1/9 HSN loops |
| Composite/mixed supply (S.8): principal by value / by rate | `gst-engine.ts` |
| GST-inclusive pricing: back-extract `gross/(1+combined rate)` per item, sign-symmetric | `gst-engine.ts` |
| Zero-rated LUT/SEZ-without-IGST (S.16(1)): heads zeroed, taxable preserved | `gst-engine.ts` |
| TCS u/s 52 clamp 0–1 % (flat uncapped); TDS u/s 51 clamp 0–10 %; TDS base = gross consideration (M24) or taxable-only for RCM (CBIC 23/2017) | `gst-engine.ts` |
| Round-off modes nearest/up/down/none, sign-aware, 1e-9 bias; `round2` half-away-from-zero (S.170) | `gst-engine.ts`, `utils/validation.ts · round2` |
| Paid/Partial/Unpaid status; balance = grand − (paid + TDS) | `gst-engine.ts` |
| RCM detection truthy set `'yes','y','true','1'` + totals verdict precedence | `gst-engine.ts · isRcmInvoice` |
| GSTIN: NIC regex + base-36 checksum on 14 chars; PAN `[A-Z]{5}\d{4}[A-Z]`; vehicle formats (standard/BH/defence/diplomatic) | `utils/validation.ts`, `utils/gst.ts · validateVehicleNo` |
| HSN: 4-digit small / 6-digit large taxpayer (CBIC 78/2020; ₹5-cr threshold) | `panels/editor/editorUtils.ts · validateHsn, computeIsLargeTaxpayer` |
| Invoice numbering: FY-aware exact-prefix families (GST **Rule 46(b)** — Rule 49 is the bill of supply); prefixes INV-/PUR-/CR-/DR-/QUO-/DC- | `utils/invoice-numbering.ts`, `editorHandlers.ts · getNextInvoiceNumberForTxn` |
| Duplicate invoice scope: SALES family hard = per company + per FY + per prefix family; PURCHASE family hard = per company + per supplier (GSTIN or normalized name) + per FY; soft = same party + items signature + amount tolerance min(₹100, max(₹5, 0.1 %)) | `utils/invoice-numbering.ts · checkDuplicateInvoice` |
| Rule 88A ITC setoff: IGST credit → IGST first, then the remainder splits CGST/SGST to minimise cash (always exhausted before CGST/SGST credit; no cross-use); then CGST→CGST/IGST, SGST→SGST/IGST; periods before `RULE_88A_OPTIMAL_FROM_PERIOD='2026-11'` keep the legacy fixed order (IGST→IGST, IGST→CGST, IGST→SGST, …) | `utils/gst-returns.ts · applyRule88aSetoff`; `useLedgerAggregations.ts` (dashboard Net-GST KPI `rule88aNetPayable`, ) |
| GSTR-3B (S.39): outward buckets, exempt, RCM inward + self-charge, ITC tables 4A/4B/4C, RCM cash S.49(5) full, closing ITC | `gst-returns.ts · calculateGstr3b` |
| GSTR-1 offline JSON: B2B/B2CL (date-aware threshold: ₹2.5L before 2024-08-01, ₹1L on/after — Nnt. 12/2024-CT; the GSTN portal briefly kept ₹2.5L until late 2024 — NOT modeled, noted in the report)/B2CS aggregation/CDNR/CDNUR/EXP/nil + HSN (B2B/B2C split, May-2025) + UQC map + warnings | `gst-returns.ts · buildGstr1Json` + `utils/gst.ts · getB2clThreshold` |
| GSTR-9 annual: 12×monthly 3B sums; **Table 9 tax paid per head = sum of the twelve monthly `calculateGstr3b` results (credit can't flow backwards, so paid-in-cash vs paid-through-ITC mirrors what was actually filed monthly)**; Parts I–VII; Trans 0 | `gst-returns.ts · calculateGstr9` |
| GSTR-9C: Rule 80(3) 5-row books-vs-returns; §17(5) blocked subtracted | `gst-returns.ts · calculateGstr9c` |
| GSTR-4 composition annual (**Section 39(2)** — §62 is suspension, not this return): comp rate × turnover + RCM; **CN/DN NETTED** (positive-item CN −, DN +; GSTR-1 HSN sign matrix; details rows carry `note: 'C'/'D'` markers) | `gst-returns.ts · calculateGstr4` |
| GSTR-2B parse + reconcile (GSTIN+number key; per-head tolerance = `min(₹100, max(₹1, 0.001% × that head's |base|))` from `GST_RATE_CONFIG.RECON_TOLERANCE`, applied to taxable + IGST/CGST/SGST/cess — unified wording; date diff > 7 d soft) | `gst-returns.ts · parseGstr2bJson, reconcileWithPurchases` |
| Late fee S.47 + Notf 19/2021 (CGST+SGST totals): nil ₹20/day cap ₹500; non-nil ₹50/day, caps ₹2,000/₹5,000/₹10,000 by AATO ≤₹1.5 cr / ₹1.5–5 cr / >₹5 cr | `gst-returns.ts · computeLateFee` |
| Interest: 18 % p.a. (S.50, Notf 14/2022) on net cash tax / late ITC | `GST_RATE_CONFIG.INTEREST_RATE_LATE_*` + GstPaymentPanel |
| Refunds (RFD-01): inverted duty **Rule 89(5)** (label + amended formula: (inverted turnover × Net ITC ÷ Adj. Total Turnover) − (tax payable × Net ITC ÷ ITC availed on inputs), Net ITC = inputs only; ratio 1 with a note when the inputs can't split); export LUT × turnover ratio (Rule 89(4)); IGST full; **exact head-split**: per-head CGST/SGST/IGST/Cess from the period purchase register (empty input = exact ledger heads; typed total = same proportions); ****: no ledger data AND no manual figures = REFUSAL — the blind 50/50 fallback was removed (Rule 89 requires the actual per-head ITC; warning banner + manual head-split grid) | `gst-returns.ts · calculateRefund` + `gst/RefundTab.tsx · splitTotalAcrossHeads` |
| ITC Rule 42 proportional reversal (ratio clamp); Rule 43 capital goods 60-month spread; Rule 37(1) 180-day unpaid reversal + 18 % interest (goods-imports excluded); §17(5) 12 blocked categories; ITC ledger closing ≥ 0 | `utils/itc-reversal.ts` |
| Double-entry journals + filing close (output→payable, ITC consumed, Suspense >₹0.01) | `utils/accounting.ts · generateJournalEntries, buildTrialBalance, buildGstLedger` |
| **Cash-Flow accuracy:** Investing = −(net debit movement of fixed-asset accounts) and Financing = +(net credit movement of loan accounts) over the period's DATED journal entries (exact — not the pre-current-balance approximation); shared by the rendered tab + CSV | `panels/FinancialReportsPanel.tsx · computeCashFlowInvestFin` |
| e-Invoice (Notf 13/2020-CT): IRN 64-hex, **Ack 15-digit (IRP Ack numbers are 15 digits; legacy 10-digit values still display)**, ValDtls per-item apportionment (≥₹0.50 drift → largest line), PIN gate, SupTyp B2B, DocDtls CRN/DBN mapping, 24-h cancellation | `panels/EInvoicePanel.tsx · buildEInvoiceJson` |
| e-Way Bill (Rule 138, >₹50,000 incl. all charges): Part-A/B, vehicle update ≠ clock restart, +7-day extension, 24-h cancel | `panels/EwayBillPanel.tsx` |
| Advance receipts (**Rule 50** receipt-voucher basis): GST at receipt only for SERVICES (Nnt. 66/2017-CT exempted goods advances — decided from SAC `99` or linked invoice items); adjustment caps at invoice balance; GST NOT auto-reversed (advisory) | `panels/AdvanceReceiptPanel.tsx` |
| Vouchers: receipt **Rule 50** (incl. advance receipts), refund **Rule 51**, payment **Rule 52** (RCM payment u/s 31(3)(f)); single-entry; no post-dating (Rule 53 = revised invoices/CN-DN, not a voucher type) | `panels/VouchersPanel.tsx` |
| Aging buckets 0-30/31-60/60+; overdue = past due AND unpaid, local-midnight compare, +30-day due fallback | `utils/general.ts · isInvoiceOverdue`, useLedgerAggregations, DashboardPanel |
| Duplicate-invoice AI insight: same party, ±2 % amount within 7 days, cap 500/party | `DashboardPanel.tsx` |
| Scanned-draft audit warnings (GSTIN checksum, UDYAM-in-GSTIN, intra/inter tax-head mismatch, e-way >₹50k, bank-name mismatch, qty×price vs manualTotal …) | `utils/scan-audit.ts · auditScannedInvoice` |
| Toast durations 4.5/15/10 s, dedup 1 s, cap 3 | `useToasts.ts` |
| Backups: SHA-256 checksum mandatory; AES-GCM PBKDF2 600k (v1 100k compat); 500-MB cap; rate limits SAVE 30/min, DELETE 20/min, EXPORT 10/min, BACKUP 5/5 min | `services/crypto.ts`, `backup.ts`, `backupValidation.ts` |
| Health score: `100 − (15·crit + 8·err + 3·warn + 0.5·info)`; bands 90/75/50 | `engines/diagnostics/scanner.ts · computeScore/scoreToStatus` |
| Design math: 4pt spacing grid, Major-Third type scale, LH = ⌈FS×1.4÷4⌉×4, radius 4pt multiples, z-ladder ×10, WCAG AA 4.5:1/3:1 | `design-system.config.ts` + `scripts/postcss-math-engine.mjs` + audits |
| Warmth slider: Planckian locus (10000K→2700K; Tanner Helland → OKLCH; neutral chroma 0.003 hue 70) | `utils/color-temp.ts · sliderToKelvin, warmthToOklch` |

---

## 14. UI system

- **Theme system:** 5 themes + system — light (default), `.dark`, `html.grayscale`, `html.theme-win98`, `html.theme-winxp` (retro skins §26e–§26j in globals.css with 3D bevel recipes). Toggle via title bar, Ctrl+Shift+L cycle (`EXPLICIT_THEME_CYCLE`), Preferences, palette; persisted `smartbill_theme_pref`; FOUC-safe inline script. 20 accents (`ACCENT_OPTIONS`, OKLCH; `darkText` flag for pale accents), applied to ~15 CSS vars; not on grayscale/retro.
- **Color/palette:** OKLCH tokens in `:root` of `src/app/globals.css` (~185 declarations incl. `--win-accent*`, `--sb-success/info/warn`, `--z-*` ladder, `--a4-*` print palette); WCAG AA enforced by `audit:contrast`.
- **Typography:** 23 text styles via `[data-font]` (`TEXT_STYLES`); default Inter + JetBrains Mono; retro faces use system stacks; font scale 0.85–1.30 + discrete sizes.
- **Grid:** 4pt soft grid auto-enforced by the PostCSS engine on EVERY build (incl. Tailwind utilities + themes); `--ds-space-*`, `--type-*`/`--lh-*` pairs; `PRINT_CONSTANTS` for A4 pagination.
- **Components:** the 14 `src/components/Common` widgets (see §7.3) — every panel builds from these + `Icon`/`Icons` (Font Awesome). No Radix/lucide. shadcn `components.json` maps "ui" alias → `@/components/Common`.
- **Layout:** desktop-app metaphor: title bar (WindowChrome) + left Sidebar (6 sections + pinned rail) + `#app-content` panel region + status bar; responsive breakpoints (≤640/768/1024/1150px re-flows; ledger switches to virtualized card list < 1280px; narrow-viewport blocking warning < 1024? mobile gate); mobile cards.
- **Motion:** `tw-animate-css` + `--animation-speed` var (0.5×–2× multiplier); `prefers-reduced-motion` disables all (3 media blocks); smooth-scroll engine optional.
- **A11y:** ARIA tabs/combobox/dialog/listbox patterns throughout, focus traps in Modal/palette, `aria-live` toaster always mounted, announcements on panel switch, jest-axe zero-violation test, high-contrast mode (AAA), 44px touch targets, `sr-only` labels, skip-link.

---

## 15. Utilities, helpers, hooks, services

Covered exhaustively in §7 (services §7.8, engines §7.9, utils §7.10, hooks §7.2/§7.5). Quick index:

- **`src/hooks/index.ts`:** `useDebouncedIdb`, `useDebounce`, `useFocusTrap`, `useStableHandlers`.
- **React-wiring hooks (`src/components/smartbill/use*.ts`):** persistence, aggregations, toasts, notifications, audit, keyboard, URL hash, idle, sidebar hover, runtime snapshot, print engine, SW update, GDrive sync, global errors, panel focus, app lock store, shell store, AI extractors, expense handlers.
- **Services (`src/services/`):** idb (+invoices store), backup (+worker), crypto, syncCore, persist, logger, appLock, plugins, reminders, ai-fetch/ai-scanner/ai-models/ai-proxy-client, gst-calc-worker, image-compression-worker, integrations/cost-tracking.
- **Utils (`src/utils/`):** gst-engine, gst-returns, gst, accounting, itc-reversal, invoice-factory, invoice-numbering, scan-audit, validation, format, csv, general, ai-extraction, search-index, lru-cache, print-palette, theme, textStyles, color-temp, ui-utils.
- **Scripts:** build/package/audit/generate/lint tooling (§7.11).

---

## 16. Error handling & logging

- **Error boundaries:** `ErrorBoundary` (app root, `page.tsx`), `PanelErrorBoundary` (per panel, `TabContent`), `global-error.tsx` (root layout). All route crashes to `logger.error` + diagnostics `captureError`; all offer Reload / Try Again; root ones offer downloadable JSON reports (`smartbill-error-report-v1` / `smartbill-global-error-report-v1`).
- **Global capture:** `engines/diagnostics/capture.ts` installs `window error` (resource-load classified), `unhandledrejection`, `pagehide`/`beforeunload` heartbeat; crash mirrored synchronously to localStorage `smartbill_diag_pending_crash` → `reconcileCrashMarkers` at next boot; abnormal-exit detection. `useGlobalErrorToasts` additionally surfaces 5-s-throttled toasts.
- **Structured logger:** `services/logger.ts` — debug/info/warn/error, sensitive-key redaction (api_key/secret/password/token/gstin/pan/aadhaar…), session ring buffer 1000, persisted warn+error to IDB `smartbill_log_buffer` (2 s/10-entry flush, atomic tx), read by Diagnostics panel + exports.
- **Toast system:** `useToasts` + `Toaster` (types success/error/info/warning; retry/undo actions; pause on blur; persistent errors); `toastBridge.emitSmartBillToast('sb:toast')` for non-React modules; notification feed mirror.
- **Storage failures:** `idb.set` failure dispatches `smartbill-idb-write-failed` (SmartBillApp shows persistent retry toast); quota monitor (60 s, 80 %/95 % thresholds w/ emergency backup download); crash-stash pending-write mirror + reconcile; `persistIdbQuiet` quota toasts for panel stores.
- **API errors:** uniform JSON `{ok:false, error}` (no oracles), 400/413/429/502 mapping (feedback), 403 for same-origin/JSON-guard or SSRF-policy rejections (`src/lib/api-guards.ts`), OTP soft-fail 200 + attemptsLeft; ai-proxy circuit breaker + direct fallback (dev) with explicit env-var-naming error messages; 503 `{ok:false, error:'Feedback organizer is not available in this build'}` when the SDK cannot init in the standalone desktop build (DiagnosticsPanel shows exactly that).
- **Worker failures:** pooled image worker crash rejects pending + terminates; backup-worker error post; gst worker falls back to sync compute; every worker has timeouts.
- **Fail-closed boot:** envelopes present + missing/corrupt lock config → `usePersistence` blocks ALL writes to sensitive keys + the invoices store and the LockScreen shell renders a blocking "restore from backup" message (no default company minted; a lost localStorage can no longer factory-reset encrypted IndexedDB).

---

## 17. Testing

**Framework:** Vitest 5.1 (`vitest.config.ts`): jsdom environment, globals, setup file `src/__tests__/setup.ts` (jest-dom, `fake-indexeddb/auto`, matchMedia/ResizeObserver/IntersectionObserver/PointerEvent polyfills, per-test storage/body reset), `@/` alias, CSS stub plugin (empty inline PostCSS), coverage v8 thresholds 75/70/75/75 excluding tests/mini-services/scripts.

**Run:** `bun run test` (full), `bun run test:watch`, `bun run test:coverage`. 210 test files; ~10.4k `it(`/`test(` grep occurrences → **10,711 passing tests at runtime with the packaged zip present** (fast-check property cases + `it.each` multiply; the 66 packaging-artifact tests auto-skip when `public/SmartBILL {semver}.zip` is absent → 10,645 passed + 66 skipped in that mode). Techniques: RTL+jsdom for components; fake-indexeddb for IDB paths; worker modules imported in-band with stubbed globals; fetch stubbing; `vi.mock` for heavy modules; postcss over real CSS + `execSync` CLI execution for engine/audit tests; fflate unzip for packaging tests; jest-axe for a11y.

**Per-file coverage map** (file → themes):

| File | Covers |
|---|---|
| `a11y/axe-audit.test.tsx` | axe zero violations (shell/palette/modal) |
| `app/page.test.tsx` (35) | loading shell contract: skip-link, main landmark, boundary wraps, spinner classes, `'use client'` |
| `app/layout.test.tsx` (15) | children render, FOUC script keys, font css imports, nonce on script only, metadata |
| `app/global-error.test.tsx` (24) | root boundary fallback, logger routing, reset/reload, report download, dark-class sync |
| `app/layout-fouc-parity.test.ts` (30) | FOUC script ↔ theme/accent/warmth/text-style/font-scale module parity (source-text comparison; accent-map field parity + warmth OKLCH sweep + text-style `data-font` parity blocks) |
| `app/next-config.test.ts` (2) | exactly 4 stale-zip redirects; fail-open when version unreadable |
| `app/api/health/route.test.ts` (7) | 200 `ok` + aiProxy `unavailable`, version resolution |
| `app/api/feedback/route.test.ts` (8) | guard rejections, 503 not-available-in-build, throttle |
| `app/api/recovery/otp.test.ts` (22) | token sign/verify/tamper/expiry, rate limits, single-use, providers incl. webhook 502, production fail-closed secret |
| `app/api/request-guard.test.ts` (49) | each blocked range, DNS-resolved private targets, redirect-to-private, missing/foreign Origin, `text/plain` body, desktop-mode LAN allowed; IPv4-mapped/compatible IPv6 in dotted + hex + URL-literal `[::ffff:10.0.0.1]` forms (web mode blocked, desktop LAN allowed, metadata/mapped blocked in both) |
| `components/Common/*` (13 files, 366 tests) | every widget: masks/checksums, modal a11y/stacking, ThemedSelect keyboard/type-ahead/searchable, SubTabs arrows, DateInput smart-year… |
| `components/common.test.tsx` + `smartbill.test.tsx` (99) | legacy multi-component smoke suites |
| `components/smartbill/*` root (39 files, 2,275 tests) | WindowChrome (166), scanHandlers (221 — schema, pipeline, aborts, dedup), usePersistence (160 — cross-tab merge, quota, migration, envelope-boot + repair-merge), editorHandlers (168), companyHandlers (120 — _calcVersion save stamp), useAppShellStore (147), useLedgerAggregations (127), useKeyboardShortcuts (112), googleDriveService (101 — 7-day Drive anchors), exportHandlers (64), WelcomeTour/Toaster/Undo/miscHandlers/usePrintEngine/useAuditLog/useAiExtractors/Sidebar/Dropdowns/DesktopLinkBridge/… |
| `components/smartbill/panels/*` (33 root files, 3,017 tests) | every panel: ModalsPanel (224), EditorPanel (220), EwayBill (146), Templates (150), Products (134), Ledger (125), Scanner (141), Vouchers (115 — Rule 50/51/52), Purchases (108), ItcReversal (113), Companies (104), Settings (109), EInvoice (102 — 15-digit Ack + stamped OthChrg), Expenses (98), Dashboard (97), FinancialReports (97), GstReports (72), GstPayment (77), Gstr9 (92), Gstr2b (77), Accounting (68), Rcm (65), Advance (59 — services-only GST), AuditLog (47), Gstr3b+branches (49), PnL (33), PrintEngine (64), Parties (72), PO (23), Preview (22) | + editor (5, 102) + gst (16, 320 — RefundTab Rule 89(5)) + ledger (5, 146) + settings (9, 317) + applock (LockScreen orphaned-envelope state) |
| `panels/editor/*` (5 files, 102) | editorUtils/stock movement/rebalance/thumbnail/types |
| `panels/gst/*` (16 files, 320) | every GST tab + helpers/constants/types |
| `panels/ledger/*` (5 files, 146) | row, detail modal, constants, helpers, types |
| `panels/settings/*` (9 files, 317) | tabs + backupValidation (41) + branches |
| `constants/*` (3 files, 35) | DEFAULT_TEMPLATE/prompt/24-key inventory/pricing; injection guard; drafts cap |
| `engine/*` (22 files, 635 tests) | design-system config math, gen-tokens output, postcss engine passes 1/2/2b/3/4/5, span-track law, math-engine css, contrast audit, retro skins, text-styles, tauri version check, build script, package-source (77, unzip — zip-optional honesty note; the postcss-wiring assertion is anchored to the real import contract), software-view, diagnostics (9 files: engine/scanner/store/repair incl. the liveapp-guard lock/idle/publish suite, math/integrity/exporter/capture/registration/scoring) |
| `hooks/index.test.tsx` (57) | useDebouncedIdb/debounce/focusTrap/stableHandlers |
| `lib/utils.test.ts` (37) | cn() |
| `proxy.test.ts` (29) | CSP/nonce/identity/security headers (dev vs prod) |
| `services/*` (21 files, 1,327 tests) | idb (322 — every path incl. crash stash + split store; `idb.v3-upgrade` 4, `idb.orphaned-guard` 3, `idb.scope-expansion` 7), backup (128 — 7-day anchor retention), crypto (105 incl. v1/v2 cross-compat), ai-proxy-client (96 — 404→unavailable cache), plugins (95), ai-fetch (100), logger (117), ai-scanner (93), syncCore (33 + `syncCore.coverage` 14: new prefixes, counter max, audit SYNC_MERGE), appLock (28), workers, persist, barrel |
| `tauri/config.test.ts` | tauri.conf.json contract |
| `types/index.test.ts` (18) | domain-type shape smoke |
| `utils/*` (26 files, 1,643 tests) | gst-returns (271 — Table 9 monthly-3B + B2CL gate + late-fee totals), gst-engine (207 + `gst-engine.freight-taxable` 24: legacy byte-identical pin, stamped apportionment, mixed rates, cache key, 3 fast-check properties), accounting (137), csv (136 incl. formula injection), format (135), general (129), scan-audit (133 — append-order chain walks + `normalizeAuditLogToAppendOrder`), itc-reversal (111) + `rule88a-setoff` (8: optimal split, period gate, fast-check) + `invoice-numbering` (28: duplicate-scope) + 3 fast-check **property suites** (double-entry balance, trial-balance equilibrium, Rule 42 bounds, money conservation, IGST/CGST symmetry) |

**Not covered:** visual regression (no screenshots by policy — AGENTS.md rule 5), real network E2E of AI providers (stubbed), `mini-services/ai-proxy` (covered by client-contract recreation; no in-tree test). Rust shell: `#[cfg(test)]` unit tests in `src-tauri/src/lib.rs` (the `decide_launch_action` decision table + PID/health helpers) — they run via `cargo test` in the Windows CI build; this Linux sandbox has no Rust toolchain, so they were not executed locally (report item).

---

## 18. Build, deploy & CI/CD

**Pipelines** (`.github/workflows/build-windows.yml`):
1. **`quality` (ubuntu, 25 min):** checkout → Bun 1.3.14 → `bun install --frozen-lockfile` → `bun run check:tauri` (crate↔npm alignment) → `bunx tsc --noEmit` → `bun run lint` → `bun run lint:ratchet` → `bun run test` (full suite; packaging suites self-skip without artifact) → `bun run audit:contrast`.
2. **`build-windows` (windows-latest, 60 min, needs quality):** setup Bun/Rust + rust-cache → version print → tsc → `bunx tauri icon` (continue-on-error) → `bun run package:sidecar --target x86_64-pc-windows-msvc` (builds Next standalone, stages `src-tauri/resources/server/`, downloads Bun runtime → `src-tauri/binaries/`) → sidecar verification + disk diagnostics → `cmd /c bunx tauri build --bundles nsis` (log to build.log; tail printed; failure artifact upload) → upload `SmartBILL-Windows-EXE-*` artifact (30 days).
3. **`attach-to-release`** (tag `v*`): downloads artifacts, attaches `.exe` to the GitHub Release (contents:write escalated).

**Release/versioning:** semver in `BUILD-VERSION.txt` + `package.json` + `tauri.conf.json` + `Cargo.toml`; bump per AGENTS.md rule 4 (every completed task); `package:source` stamps installer version everywhere + produces `public/SmartBILL {semver}.zip` + `upload/…` (tracked in git deliberately).

**Environments:** dev (browser, port 3000); sandbox preview (Caddy :81 → 3000, allowedDevOrigins `*.space-z.ai`); production = installed Windows app (sidecar on 127.0.0.1:3000–3009, offline WebView2 installer embedded, perMachine `C:\Program Files\SmartBILL`, user data in `%APPDATA%`/`%LOCALAPPDATA%` profile — updates preserve data); optional ai-proxy side service on 3001.

**Deploy steps for a human:** push source to GitHub → run workflow → download artifact → install. Local: `bun run package:sidecar --target x86_64-pc-windows-msvc` + `bunx tauri build --target …` (see `docs/BUILD-WINDOWS.md`).

---

## 19. Conventions & recipes

**Naming rules:** components `PascalCase.tsx`; hooks `useXxx`; stores `useXxxStore`; handlers `handleXxx`; pure logic files `camelCase.ts`; IDB keys `smartbill_<snake>` (per-company suffixed `_<companyId>`, per-FY `_<fy>`); localStorage constants ONLY via `LOCAL_STORAGE_KEYS`; panel tab ids `snake_case` (URL hash accepts `-` or `_`); test files mirror source path under `src/__tests__/`; "English only" (AGENTS.md rule 1); `_`-prefixed args = intentional drops (ESLint config); leading `_` on unused params in typed interfaces.

**Folder rules:** all app code under `src/`; panels under `src/components/smartbill/panels/<feature>/` with sibling `*Types.ts`/`*Constants.ts`/`*Helpers.ts` modules; services import directly from module files when tests mock the `@/services` barrel; engines are React-free; `software/` is generated (never edit); zips in `public/` + `upload/` are tracked in git.

**Code patterns:** "adjust-state-during-render" for external-value sync; `useStableHandlers` for handler identity; deferred `setCompanies(prev => …)` updaters with re-derived filter inside; cancelled-flag async effects; `??` for legitimate zeros on GST output heads; WeakMap caches keyed by ledger ref + content signature; direct module imports to avoid barrel mocks; every IDB write flows through idb.ts (sync-dirty chokepoint + pending-write registry); confirm dialogs via `confirmAction(message, onConfirm, extraData?, requireText?)`; toasts carry retry/undo callbacks; cross-tab messages MUST be `{__schema:1}`.

**Recipe — add a new screen (panel):**
1. Create `src/components/smartbill/panels/NewPanel.tsx` (+`NewPanel.types.ts` if large), default-export a `React.memo` component taking explicit props.
2. Register in `src/components/smartbill/TabContent.tsx`: `lazy(() => import('./panels/NewPanel'))` + `definePanel` entry `{ tabs: ['new_panel'], Component }` (props go through `getProps` — type-checked).
3. Add the id to `KNOWN_TABS` in `useAppShellStore.ts`, a `NAV_COMMANDS` entry (with icon + keywords), a `TAB_LABELS` label in `WindowChrome.tsx`, and a Sidebar entry (`FLAT_ITEMS` + section in `SIDEBAR_SECTIONS`).
4. Optional: `KEYBOARD_SHORTCUTS` entry + Ctrl+Alt binding in `useKeyboardShortcuts.ts`; hash sync is automatic (`useUrlHashSync`).
5. State: either own useState (+ IDB via `persistIdbQuiet` on a `smartbill_new_panel_<cid>` key) or thread props from SmartBillApp through `TabContentProps`.
6. Test file `src/__tests__/components/smartbill/panels/NewPanel.test.tsx`.
7. Update THIS document (§4 tree, §7, §8 routes) — mandatory.

**Recipe — add a new API endpoint:**
1. Create `src/app/api/<name>/route.ts` with `export const runtime='nodejs'; export const dynamic='force-dynamic';` and `GET/POST` handlers returning `NextResponse.json` (uniform error bodies; add rate limiting Map like feedback route).
2. If it needs secrets, add names to `.env.example` + §3 of this doc (never values).
3. If the browser calls it, note CSP `connect-src` (`src/proxy.ts`) — same-origin is already `'self'`.
4. If it proxies another port (mini-service), use relative `?XTransformPort=3001` URLs only.
5. Test under `src/__tests__/app/api/<name>/`; document in §9.

**Recipe — add a new DB field:**
1. Add to the type in `src/types/index.ts` (optional if legacy records lack it — follow the `cess?`/`createdAt?` pattern with a comment).
2. Decide storage: per-invoice field → just the `Invoice` type (persisted automatically by `invoicesStore.save`); new standalone collection → new IDB key `smartbill_<name>_<cid>` written with `persistIdbQuiet`/`useDebouncedIdb`.
3. Editor input → `EditorPanel.tsx` + `editorHandlers.handleInputChange` (NUMERIC_ITEM_FIELDS for numbers); totals impact → `gst-engine.ts getInvoiceTotals` + `InvoiceTotals` type + **cache key content string in `getCachedTotals`** (critical — omitted field = stale totals).
4. Display: `LedgerTableRow`/`PreviewPanel`/`PrintEnginePanel` as needed; engine math (gst-returns HSN/3B) if statutory.
5. Backups: `collectBackupKv` (if new key) + backupValidation shape; sync: `SYNC_TRACKED_KEYS/PREFIXES` in syncCore if it must trigger Drive push.
6. Diagnostics math/integrity checks if it can drift.
7. Tests: type smoke (`types/index.test.ts`), gst-engine/gst-returns suites, panel test.
8. Update §10.2 (key table), §13 (business rule), §20 (impact).

**Recipe — add a new shared component:**
1. Create `src/components/Common/X.tsx` with named + default export and `XProps`.
2. Re-export from `src/components/Common/index.ts`.
3. Use `cn()` for classes; follow ARIA patterns (Modal/SubTabs/ThemedSelect as references); 44px touch targets; `data-*` hooks for tests.
4. Test file in `src/__tests__/components/Common/`.
5. Update §4 tree + §7.3.

**Recipe — change the design math:** edit `design-system.config.ts` → `bun run gen:tokens` → every CSS re-snaps on next build → `bun run audit:contrast` must stay green (per `docs/MATH-ENGINE.md`).

**Recipe — bump & package a release (owner-requested):** gates green (tsc, lint 0 errors, lint:ratchet PASS, tests) → bump `BUILD-VERSION.txt` + `package.json` → `bun run package:source` → verify both zips exist → commit (AGENTS.md rule 4).

---

## 20. Change impact map ("change X → must also update Y")

| If you change… | You must also update… |
|---|---|
| **Invoice type fields** | `gst-engine.ts` `getInvoiceTotals` + **`getCachedTotals` cache-key string** (now `_calcVersion`-aware); `Invoice._calcVersion` stamping (invoice-factory at creation, `saveToLedger` on save); `editor/editorTypes.ts` (EditorInvoice); `EditorPanel` inputs + `editorHandlers.NUMERIC_ITEM_FIELDS`; `InvoiceTotals`; GSTR engines (`gst-returns.ts` HSN/3B/9 loops — keep the freight mirrors in sync); accounting journalizer; diagnostics `checks/math.ts` tolerances (recompute follows the invoice's own calc version); e-invoice `ValDtls`/`OthChrg`; `PrintEnginePanel` markup + `PRINT_CONSTANTS`; LedgerPanel columns/`ALL_LEDGER_COLUMNS`; backup payload is schema-loose but version bump if restore semantics change; type smoke tests; panel tests; §7/§10/§13 of this doc |
| **Totals math / rounding** | `round2`/`safeNum` conventions; gst-returns HSN + B2CS aggregation (mirror the engine); AccountingPanel journal sums; Gstr1Tab CSV per-item math; DashboardPanel cards; diagnostics MATH_* tolerances; property tests (gst-engine.property) |
| **Transaction types** | `TransactionType` union; `VALID_TRANSACTION_TYPES` (diagnostics); ledger-side selectors in `useLedgerAggregations` (sales = sale+credit_note+debit_note; purchases = purchase+purchase_debit_note) + gstSalesLedger/gstPurchaseLedger memos in GstReportsPanel; ItcTab/RcmPanel filters; `EDITOR_DOC_LABELS` + `prefixForTxnType`; PnL/P&L classification; tests |
| **DB schema / IDB stores** | `idb.ts` `getDB` version bump + migration; `usePersistence` load list + split-migration flag; `backup.ts collectBackupKv` + exclusions; `backupValidation.ts` shape; `syncCore` tracked keys; `RESTORE_KV_DENYLIST`; crash-stash; diagnostics ScanContext; idb tests |
| **New IDB key** | `LOCAL_STORAGE_KEYS`-style single source (add to §10.2); syncCore tracked keys/prefixes (if sync-relevant); backup collector + restore denylist decisions; quota considerations |
| **API route** | uniform error shape; rate limiting; **the shared same-origin JSON guard (`src/lib/api-guards.ts`) on every POST family**; `.env.example` + §3; CSP connect-src if cross-origin; test file; §9 tables |
| **Endpoint of ai-proxy** | `mini-services/ai-proxy/index.ts` + `src/services/ai-proxy-client.ts` (client contract) + health route dependency + READMEs + §9.2 |
| **A panel's props** | `TabContent.tsx` `definePanel` getProps + `TabContentProps`; SmartBillApp provider; the panel's `*.types.ts`; panel test prop fixtures |
| **Tab/panel ids** | `KNOWN_TABS`; Sidebar `FLAT_ITEMS`/`SIDEBAR_SECTIONS`; `NAV_COMMANDS`; `TAB_LABELS` (WindowChrome); `getTabLabel` (Sidebar); `useUrlHashSync` canonicalization compatibility; `KEYBOARD_SHORTCUTS`; next.config redirects if a download-era URL; persisted-hash back-compat (stale ids kept intentionally) |
| **Theme tokens / colors** | all 5 theme blocks in globals.css (token completeness — dark-theme inheritance bug class); `theme.ts` `THEME_CLASSES` + `ACCENT_OPTIONS`; layout.tsx FOUC script (KEEP IN SYNC) + `layout-fouc-parity.test.ts`; `global-error.tsx` dark fallback; `contrast-audit.mjs`; `design-tokens.css` regeneration; retro skin §26 blocks |
| **Text styles / fonts** | `textStyles.ts` registry + layout.tsx imports + FOUC restore + globals.css `[data-font]` stacks + PreferencesTab UI + text-styles.test |
| **Design math** | `design-system.config.ts` → gen:tokens → audits (math + contrast) → docs/MATH-ENGINE.md → §13/§14 |
| **Toast behavior** | `useToasts` + `Toaster` + `useNotificationStore` mirror + `toastBridge` contract + durations/dedup/cap constants + tests |
| **Backup format** | `buildBackupPayload` key order (checksum is order-sensitive!) + `backup-worker.ts` (must mirror) + `backupValidation.ts` version prefix + `crypto.ts` magic/iterations + `restoreBackupKv` + `gdriveSyncEngine` content checksum (sync file compat!) + tests on both sides |
| **Sync scope** | `syncCore.ts` tracked keys/prefixes + merge policies (SI counter `max`, audit `SYNC_MERGE` append) + `gdriveSyncEngine` snapshot builders + `usePersistence` apply + `syncCore.coverage.test.ts` + §6.12/§10.2 of this doc  |
| **Lock/recovery** | `services/appLock.ts` + `useAppLockStore` + LockScreen/RecoveryFlow + SecurityTab + `api/recovery/_lib.ts` + `.env.example` providers + docs/APP-LOCK-RECOVERY.md + otp tests |
| **Diagnostics issue codes** | `types.ts DiagIssueCode` + `constants.ts ISSUE_CODE_META` + `repair.ts REPAIR_REGISTRY` + engine + panel filter + docs/DIAGNOSTICS-ENGINE.md + tests |
| **Plugin registry** | `services/plugins.ts` (trust gate + sandbox session/RPC + data bridge) + `SmartBillApp` sandbox-bridge effect + `plugins.test.ts` (registerTrusted wrapper — every trusted-path call site) + §7/§12 of this doc |
| **Model lineup / pricing** | `constants/index.ts AI_MODEL_PRICING` + `services/ai-models.ts` built-ins + scanHandlers `LEGACY_SCAN_MODEL_REPLACEMENTS` + ApiKeysTab copy + ScannerPanel catalog + tests |
| **Packaging/version** | `BUILD-VERSION.txt` + `package.json` + `tauri.conf.json` + `Cargo.toml` (all stamped by package:source) + `check:tauri` alignment + the doc header (§0) |
| **Tauri ports** | `lib.rs PORT_CANDIDATES` + `pick_free_port(after, migrate_from)` (first launch scan; busy saved port → `handle_busy_saved_port` migrates forward and `save_port_pref` persists the new default) + `read_saved_port`/`save_port_pref` (`port_pref.json`) + `sidecar.pid` write/read/inspect + `decide_launch_action` + `BusyPortResolution` + `probe_health_service` + `capabilities/default.json` remote urls (KEEP IN SYNC) + proxy identity + Caddyfile/gateway expectations + the Rust `#[cfg(test)]` suite |
| **Reminder sending** | `companyHandlers.handleSendReminder` + `services/reminders.ts` + `api/reminders/send/route.ts` + `ModalsPanel.renderReminderModal` (webhook fields + delivery badges) + `ReminderLogEntry`/`ReminderModalState` types + `LOCAL_STORAGE_KEYS.REMINDER_WEBHOOK` + reminder tests + §9/§13/§22 of this doc |
| **sw.js shell URLs** | VERSION bump (activation eviction) + SHELL_URLS + `useSwUpdatePrompt` + offline.html |
| **This document** | after ANY task — see AGENTS.md Binding Protocol; end message with `PROJECT-STRUCTURE.md updated — sections: [list]` |

---

## 21. Quick task lookup

| Task / area | Open first | Key functions |
|---|---|---|
| Invoice totals wrong | `src/utils/gst-engine.ts` | `getInvoiceTotals`, `coerceItemTaxHeads`, `getCachedTotals` (cache key!) |
| Save pipeline bug | `src/components/smartbill/companyHandlers.ts` | `saveToLedger`, `performSave` |
| Editor input/attachment bug | `src/components/smartbill/editorHandlers.ts` + `panels/EditorPanel.tsx` | `handleInputChange`, `handleItemChange`, `validateInvoiceForSave` |
| Ledger / register bug | `panels/LedgerPanel.tsx` + `panels/ledger/*` + `useLedgerAggregations.ts` | filters/sort/virtualizers |
| GSTR-1/3B/9 math | `src/utils/gst-returns.ts` | `calculateGstr3b`, `buildGstr1Json`, `calculateGstr9` |
| GST rate / state / HSN lookup | `src/utils/gst.ts` | `getGstRateForHsn`, `isInterState`, `GST_RATE_CONFIG` |
| ITC reversal | `src/utils/itc-reversal.ts` + `panels/ItcReversalPanel.tsx` | Rule 42/43/180-day |
| AI scanner failure | `scanHandlers.ts` → `useAiExtractors.ts` → `services/ai-fetch.ts` / `ai-proxy-client.ts` | `extractInvoiceWithModel`, circuit breakers |
| Reminder not delivering / webhook | `companyHandlers.ts` + `services/reminders.ts` + `api/reminders/send/route.ts` + `ModalsPanel.renderReminderModal` | `handleSendReminder`, `dispatchReminderWebhook` (flow: modal → relay → gateway) |
| Plugin sandbox / trust gate | `src/services/plugins.ts` + `SmartBillApp.tsx` (bridge effect) | `register(plugin, {trusted})`, `registerSandboxed`, `configureSandboxBridge` |
| Sidecar port / blank window (desktop) | `src-tauri/src/lib.rs` | `pick_free_port`, `read_saved_port`/`save_port_pref` (port_pref.json), `run_sidecar_attempt` |
| AI models stale | `src/services/ai-models.ts` | `refreshScanModelCatalog`, resolvers |
| API keys UI | `panels/settings/ApiKeysTab.tsx` | masking, validation GETs |
| Backup/restore bug | `services/backup.ts` + `panels/settings/backupValidation.ts` + `backupRestore.ts` | checksum pipeline |
| Drive sync | `gdriveSyncEngine.ts` + `services/syncCore.ts` + `googleDriveService.ts` + `useGdriveSync.ts` | `syncNow`, `decideSyncAction` |
| App lock / recovery | `services/appLock.ts` + `useAppLockStore.ts` + `applock/*` + `api/recovery/_lib.ts` | hashing, tickets |
| Crash / error page | `app/global-error.tsx` + `ErrorBoundary.tsx` + `engines/diagnostics/capture.ts` | — |
| Data loss / quota | `usePersistence.ts` + `services/idb.ts` (crash stash) | `reconcileCrashStash`, quota monitor |
| Audit log tamper | `utils/scan-audit.ts` + `AuditLogPanel.tsx` | `verifyAuditChain*` |
| Theme / styling bug | `globals.css` (theme blocks) + `utils/theme.ts` + layout FOUC script | `applyTheme`, `applyAccent` |
| Toasts | `useToasts.ts` + `Toaster.tsx` + `toastBridge.ts` | — |
| Command palette | `CommandPalette.tsx` + `useAppShellStore.ts` (`NAV_COMMANDS`) | — |
| Keyboard shortcuts | `useKeyboardShortcuts.ts` + `KEYBOARD_SHORTCUTS` | — |
| Print / A4 markup | `panels/PrintEnginePanel.tsx` + `usePrintEngine.ts` + `utils/general.ts PRINT_CONSTANTS` | — |
| Excel/CSV export | `exportHandlers.ts` + `utils/csv.ts` | — |
| Virtualized table perf | `useVirtualizer` call sites (LedgerPanel/Products/Parties/Audit/Accounting/HsnSac/ItcTab/2B) | estimate sizes |
| Notifications | `useNotificationStore.ts` + WindowChrome panel | — |
| Windows installer | `src-tauri/src/lib.rs` + `tauri.conf.json` + `.github/workflows/build-windows.yml` + `docs/BUILD-WINDOWS.md` | supervisor |
| Health endpoint | `src/app/api/health/route.ts` | ai-proxy probe |
| Env/config | `.env.example`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.ts` | — |
| IDB key inventory | §10.2 of this document + `services/backup.ts` collector | — |

---

## 22. Known issues, TODOs & tech debt

No literal `TODO:`/`FIXME:` comments remain in the codebase (verified by grep during review); deferred work is documented as deliberate annotations. Resolved batches: items 1–10 · v1.0.40 at-rest envelope + state diet · v1.0.41 at-rest scope, sandbox accessor hardening, RefundTab refusal · v1.0.42 architecture-review fix pass (data-integrity, GST rules, security consistency, production) · v1.0.43 document-driven review pass (SSRF IPv4-mapped-form fix, zip-test re-anchor, ratchet 10→9, doc reconciliation) — per-version detail lives in git log. **v1.0.44 (this pass):** AGENTS.md Binding Protocol no-junk rule added; this document purged of version-tag provenance and per-version narratives; stale counts/rows fixed (lint budget, semver tree rows, dead `CLAUDE.md` reference, without-zip test count in the header); the nine TanStack advisories acknowledged inline at every `useVirtualizer` call site — warning budget 0 → 0; the v1.0.43 flake watch closed (three consecutive green full-suite runs, 210 files / 10,711 tests each; the suspect test is synchronous — no timer-dependent waits). Current known list:

1. **Lint warnings: NONE (0 errors / 0 warnings, budget 0).** The nine TanStack Virtual `useVirtualizer` compiler advisories (`react-hooks/incompatible-library`) are acknowledged with inline `eslint-disable` comments at each call site — this build runs no React Compiler, so the advisory does not apply; revisit the disables only if React Compiler is ever adopted.
2. **App-lock residuals (documented):** the lock encrypts sensitive data at rest (see §6.13/§10.2), but (a) while UNLOCKED the session key is resident in memory and IndexedDB is readable via DevTools; (b) single-user scope — no multi-user isolation; (c) with the lock on but NO backup passphrase, local/Drive backups and the Drive sync file stay unencrypted by design (data safety first; a persistent warning toast points at the passphrase field; `docs/APP-LOCK-RECOVERY.md`); (d) `smartbill_attachment_*` stay plaintext (the envelope primitive is string-only) and crash-stash coverage shrinks for the envelope-scoped keys — accepted trade-offs.
3. **BOM/echo-quirk watch items** — ERP-ish oddities already fixed are documented inline; new ones should follow the same inline annotation style.
4. **Sandbox-specific:** the dev server must be launched detached (double-fork) or it dies with the tool session. The root `.env` was deleted (it only ever held the never-read `DATABASE_URL`).
5. **Plugin sandbox residual (much narrowed):** the non-configurable `Object.defineProperty` throwing accessors close the delete-no-op / re-assignment bypass class; documented residuals: a frozen-engine `defineProperty` failure would fall back to the assignment belt-and-suspenders (logged), sandboxed plugins cannot register panels/reports by design, and no in-tree caller uses `registerSandboxed` yet (the architecture is ready for external plugins).
6. **Per-version history:** the per-version Changelog was removed from this document (owner request) — rely on git log + inline code annotations for per-version detail.
7. **Owner-decision residuals (need owner/CA attention, not code):** (a) freight-in-taxable-value is gated on `Invoice._calcVersion` and NEEDS OWNER/CA SIGN-OFF before release (past-period totals unchanged by construction; new invoices carry freight in the taxable value); (b) `RULE_88A_OPTIMAL_FROM_PERIOD='2026-11'` — the first return period not yet due when the change landed; earlier periods keep the legacy fixed setoff order; (c) GSTN kept the ₹2.5L B2CL threshold on the portal until late 2024 — NOT modeled (the law, Nnt. 12/2024-CT, is); (d) Rule 89(5) inverted-duty refund uses ratio 1 for the ITC-availed-on-inputs term when the panel's inputs cannot supply it separately (stated in the result text); (e) manual desktop checks (launch twice; kill the shell while the sidecar keeps running, then relaunch) cannot be executed in this Linux sandbox — the Rust unit suite covers the decision logic; (f) `smartbill_custom_fields_*` is a tracked-but-unwritten reserved prefix (§10.2).

