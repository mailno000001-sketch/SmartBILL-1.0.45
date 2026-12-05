# SmartBILL — Offline-first GST Invoice & Billing Manager (Windows)

SmartBILL is an **offline-first GST billing and invoicing desktop app for Indian
SMEs**. It runs as a native Windows application — no browser, no Node.js, and
no internet connection required on the user's machine. Invoices, customers,
ledgers and settings live in the browser's IndexedDB on that machine; the only
feature that touches the internet is the optional AI invoice scanner.

Highlights: 30+ panels (Dashboard, invoice editor, party ledger, GSTR-1/3B/9/9C
reports, e-invoice/e-way-bill helpers, diagnostics), Windows 98 / XP / modern
themes, precision math engine with a full unit-test suite, and a
self-contained single-installer design (install a newer build and it updates
in place — user data is preserved).

---

## Build the Windows installer (.exe) on GitHub

The repository ships with a ready-made GitHub Actions workflow
(`.github/workflows/build-windows.yml`). You do not need Rust, Bun, or any
toolchain installed locally — GitHub's Windows runner does everything.

**Step 1 — publish this repo.** Create a new GitHub repository and push this
source tree to it (for example with GitHub Desktop: `Add existing repository`
→ `Publish repository`).

**Step 2 — run the workflow.** On GitHub, open **Actions → "Build Windows
Installer" → Run workflow**, keep the default architecture
(`x86_64-pc-windows-msvc` = normal 64-bit Windows), and click **Run
workflow**. The build takes roughly 10–20 minutes.

**Step 3 — download the installer.** When the run finishes (green check),
scroll to the bottom of the run page and grab the artifact named
`SmartBILL-Windows-EXE-x86_64-pc-windows-msvc`. Inside is
`SmartBILL_0.4.x_x64-setup.exe` — double-click it on any Windows 10/11
machine to install SmartBILL into `C:\Program Files\SmartBILL` with a Start
Menu shortcut.

### Release mode (optional)

Push a tag and the installer is also attached to a GitHub Release
automatically:

```
git tag v0.4.34
git push origin v0.4.34
```

### What the installer contains

| Layer | What it is | Size |
| --- | --- | --- |
| Native window shell | Tauri 2 (Rust) — 1440×900 window, system tray-free, starts/stops the server | ~15 MB |
| Server runtime | Bundled Bun executable running the Next.js standalone server on `127.0.0.1` (auto-picks the first free port of 3000–3009, so it runs alongside other localhost apps) | ~50 MB |
| The app | Next.js 16 standalone build (all panels, themes, math engine) | ~30 MB |
| WebView2 runtime (1.0.27+) | Full Microsoft WebView2 **offline installer** embedded via `bundle.windows.webviewInstallMode` — the install needs NO internet and NO Windows online downloads. Skipped automatically on machines where WebView2 is already present | ~180 MB |

The installer version is stamped automatically (`0.4.{BUILD}`), so every
release is a real version increase and Windows treats a newer installer as an
**update**, not a second app. Full details: [`docs/BUILD-WINDOWS.md`](docs/BUILD-WINDOWS.md)
and [`src-tauri/README.md`](src-tauri/README.md).

---

## Local development

Requires [Bun](https://bun.sh) 1.2+.

```bash
bun install          # install dependencies (bun.lock is committed)
bun run dev          # dev server on http://localhost:3000
bun run test         # full vitest suite (engine + app + components)
bun run lint         # ESLint
bunx tsc --noEmit    # strict type check (same gate as CI)
```

The app is fully functional in dev mode; the AI scanner works with a
user-supplied Gemini or Mistral key stored locally in the browser.

## Repository layout

| Path | Contents |
| --- | --- |
| `src/` | The SmartBILL application (App Router pages, panels, services, engines, tests) |
| `src-tauri/` | Tauri 2 desktop shell (Rust sources, installer config, icons, NSIS hooks) |
| `scripts/` | Build, packaging and audit tooling (including the source-zip packager) |
| `docs/` | Build guide, math-engine and diagnostics documentation |
| `.github/workflows/` | The Windows installer CI workflow |

## Notes

- **Data lives on the user's machine** — IndexedDB in the installed app's
  webview profile. Uninstalling keeps user data out of the install folder, and
  updating never touches it.
- **The AI Scanner is the only online feature.** Everything else — invoices,
  GST math, reports, printing, themes — works fully offline.
- **`AGENTS.md`** documents the binding project rules for AI assistants and
  contributors (English-only, versioning policy, packaging procedure).
