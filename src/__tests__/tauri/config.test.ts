/**
 * Tauri 2 desktop integration — config validation tests.
 * =============================================================================
 * These tests guard the `src-tauri/` shell. They ensure:
 *
 *  1. `tauri.conf.json` is valid JSON, has the schema key, and contains
 *     the required top-level keys (`productName`, `version`, `identifier`,
 *     `build`, `app`, `bundle`).
 *  2. The `build.devUrl` points at the Next.js dev server on :3000 so
 *     `bunx tauri dev` works.
 *  3. The `build.beforeDevCommand` is `bun run dev` so Tauri spawns the
 *     Next.js dev server automatically.
 *  4. The sidecar staging (`bun run package:sidecar`) is run EXPLICITLY
 *     by the CI workflow + local build docs — beforeBuildCommand is
 *     intentionally absent so the Next.js build only runs once.
 *  5. The `build.frontendDist` is `../public` so the window has a
 *     placeholder loading page to show while the sidecar boots.
 *  6. The main window has `label: "main"` and `url: "desktop-loading.html"`
 *     so it loads the loading page on launch (navigated to the live
 *     server by lib.rs once the sidecar is ready).
 *  7. The bundle icon array lists the PNG icons.
 *  8. The bundle `externalBin` lists `binaries/smartbill-server` (the
 *     bundled Bun runtime that runs the Next.js standalone server).
 *  9. The bundle `resources` lists the `resources/server` glob (the staged
 *     Next.js standalone build).
 * 10. `Cargo.toml` declares the Tauri 2 dependency + the plugins.
 * 11. `capabilities/default.json` references the `main` window and
 *     grants core + shell + dialog + fs + the sidecar spawn permissions.
 * 12. `src/main.rs` delegates to `smartbill_lib::run()` and sets the
 *     Windows subsystem flag.
 * 13. `src/lib.rs` registers the three plugins, spawns the sidecar in
 *     release builds, picks the first free local port (3000–3009, v32
 *     auto-fallback), polls it, navigates the window to the server, and
 *     kills the sidecar on window destroy.
 * 14. The `scripts/package-sidecar.ts` packaging script exists.
 * 15. The `public/desktop-loading.html` loading page exists.
 * 16. Windows UPGRADE/REPLACE invariants (the "two SmartBILLs" fix):
 *     single NSIS installer target, perMachine install mode, the
 *     installer-hooks.nsh legacy-cleanup hook, a pinned WiX upgradeCode,
 *     a stable install identity (productName/identifier), and an
 *     installer version that tracks BUILD-VERSION.txt (0.4.<BUILD>).
 * 17. The CI workflow + docs follow the same single-installer policy.
 * 18. SIDECAR SUPERVISOR hardening (the v28 Windows "EPERM reading
 *     server.js" launch fix): pre-warm of the entry files before the
 *     first spawn, retry attempts with early child-death detection
 *     (CommandEvent::Terminated), the per-user shadow-copy fallback
 *     (%LOCALAPPDATA%\SmartBILL\server-shadow) with a staleness check,
 *     the EPERM/antivirus hint in the log, and the actionable final
 *     error message. See the dedicated describe block below.
 * 19. docs/BUILD-WINDOWS.md documents the EPERM symptom + fix path.
 * 20. VERIFIED NAVIGATION + LIVE STATUS (the v33 blank-window fix — the
 *     window stayed dark/blank even after the v32 port fix because the
 *     single fire-and-forget navigation eval was silently dropped by
 *     WebView2 while the webview was still initializing): the repeated
 *     guarded navigation script + confirm loop in lib.rs, the
 *     page-side protocol (__SB_TARGET__ poller, __SB_STATUS__,
 *     __SB_BEAT__ heartbeat, __SB_STOP__), the heartbeat-driven
 *     watchdog, the live status call sites, the IdentityFailed child
 *     kill (no orphaned servers burning the port range), and the
 *     build-tag stamping contract. See the dedicated describe block
 *     below.
 * 21. IDENTITY CASE FIX + SHADOW RETRY (v34 — the ROOT Windows
 *     blank-screen cause that survived both v32 and v33): the sidecar
 *     identity verification matches the token echo case-insensitively
 *     (fetch-spec Headers serialize header names lowercase on the wire —
 *     the pre-v34 case-sensitive needle never matched a real response,
 *     so EVERY desktop launch was refused navigation), accepts the body
 *     echo as a second channel, logs what the responder actually said
 *     on failure, retries the shadow-copy phase, and advances identity
 *     retries past the failed port. See the dedicated describe block.
 *
 * These are pure config-file + source-text tests — they don't spawn Rust
 * or Tauri. They run in the existing vitest jsdom environment so a
 * regression in the Tauri config breaks CI here before a developer
 * ever runs `bunx tauri dev` / `tauri build`.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../../..');
const SRC_TAURI = path.join(ROOT, 'src-tauri');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SCRIPTS_DIR = path.join(ROOT, 'scripts');

function readJson(rel: string): Record<string, unknown> {
  const raw = readFileSync(path.join(SRC_TAURI, rel), 'utf8');
  return JSON.parse(raw) as Record<string, unknown>;
}

function readText(rel: string): string {
  return readFileSync(path.join(SRC_TAURI, rel), 'utf8');
}

function exists(p: string): boolean {
  return existsSync(p);
}

describe('Tauri 2 desktop shell — config validation', () => {
  describe('tauri.conf.json', () => {
    const conf = readJson('tauri.conf.json');

    it('declares the Tauri 2 schema URL', () => {
      expect(conf.$schema).toContain('schema.tauri.app/config/2');
    });

    it('has all required top-level keys', () => {
      for (const key of ['productName', 'version', 'identifier', 'build', 'app', 'bundle']) {
        expect(conf).toHaveProperty(key);
      }
    });

    it('productName is SmartBILL', () => {
      expect(conf.productName).toBe('SmartBILL');
    });

    it('identifier follows reverse-DNS form', () => {
      expect(conf.identifier).toMatch(/^com\.smartbill\.desktop$/);
    });

    it('points devUrl at the Next.js dev server on :3000', () => {
      const build = conf.build as Record<string, unknown>;
      expect(build.devUrl).toBe('http://localhost:3000');
    });

    it('uses `bun run dev` as the dev-side command', () => {
      const build = conf.build as Record<string, unknown>;
      expect(build.beforeDevCommand).toBe('bun run dev');
    });

    it('has NO beforeBuildCommand — the workflow/docs run package:sidecar explicitly', () => {
      const build = conf.build as Record<string, unknown>;
      expect(build.beforeBuildCommand).toBeUndefined();
    });

    it('sets frontendDist to ../public so the loading page is bundled', () => {
      const build = conf.build as Record<string, unknown>;
      expect(build.frontendDist).toBe('../public');
    });

    it('declares a main window labelled "main" with sensible defaults', () => {
      const app = conf.app as Record<string, unknown>;
      const windows = app.windows as unknown[];
      expect(windows).toHaveLength(1);
      const win = windows[0] as Record<string, unknown>;
      expect(win.label).toBe('main');
      expect(win.title).toContain('SmartBILL');
      expect(win.minWidth).toBeGreaterThanOrEqual(1024);
      expect(win.minHeight).toBeGreaterThanOrEqual(700);
    });

    it('main window loads desktop-loading.html as the initial URL', () => {
      const app = conf.app as Record<string, unknown>;
      const windows = app.windows as unknown[];
      const win = windows[0] as Record<string, unknown>;
      expect(win.url).toBe('desktop-loading.html');
    });

    it('lists the icon set incl. the Windows .ico (MSI/NSIS require it)', () => {
      const bundle = conf.bundle as Record<string, unknown>;
      const icons = bundle.icon as string[];
      expect(icons).toEqual(
        expect.arrayContaining([
          'icons/32x32.png',
          'icons/128x128.png',
          'icons/128x128@2x.png',
          'icons/icon.png',
          'icons/icon.ico',
        ]),
      );
      expect(existsSync(path.join(SRC_TAURI, 'icons', 'icon.ico'))).toBe(true);
    });

    it('contains ONLY schema-known keys (no comment keys — Tauri rejects unknown fields)', () => {
      const raw = JSON.parse(readText('tauri.conf.json')) as unknown;
      const commentKeys: string[] = [];
      const checkKeys = (obj: Record<string, unknown>, at: string): void => {
        for (const key of Object.keys(obj)) {
          if (/comment/i.test(key)) commentKeys.push(`${at}.${key}`);
          const value = obj[key];
          if (value && typeof value === 'object' && !Array.isArray(value)) {
            checkKeys(value as Record<string, unknown>, `${at}.${key}`);
          }
        }
      };
      checkKeys(raw as Record<string, unknown>, 'root');
      expect(commentKeys).toEqual([]);
    });

    it('CSP script-src pins the desktop-loading.html inline script by hash (no unsafe-inline)', async () => {
      const security = (conf as { app: { security: { csp: string } } }).app.security;
      expect(security.csp).not.toContain("'unsafe-inline'; style-src");
      expect(security.csp).toMatch(/script-src [^;]*'sha256-/);

      const loadingPage = readText('../public/desktop-loading.html');
      const scriptMatch = loadingPage.match(/<script>([\s\S]*?)<\/script>/);
      expect(scriptMatch).not.toBeNull();
      const scriptContent = scriptMatch![1];

      const { createHash } = await import('node:crypto');
      const computed = createHash('sha256').update(scriptContent, 'utf8').digest('base64');
      const pinned = security.csp.match(/'sha256-([^']+)'/);
      expect(pinned).not.toBeNull();
      expect(pinned![1]).toBe(computed);
      expect(scriptContent).not.toMatch(/Build v\d+/);
    });

    it('declares the smartbill-server sidecar in bundle.externalBin', () => {
      const bundle = conf.bundle as Record<string, unknown>;
      const externalBin = bundle.externalBin as string[];
      expect(externalBin).toContain('binaries/smartbill-server');
    });

    it('declares the Next.js standalone build in bundle.resources', () => {
      const bundle = conf.bundle as Record<string, unknown>;
      const resources = bundle.resources as string[];
      expect(resources).toContain('resources/server/**/*');
    });
  });

  describe('Windows upgrade/replace behavior (two-apps bug fix)', () => {
    const conf = readJson('tauri.conf.json');

    it('bundle.targets is EXACTLY ["nsis"] — one installer format only', () => {
      const bundle = conf.bundle as Record<string, unknown>;
      expect(bundle.targets).toEqual(['nsis']);
    });

    it('nsis.installMode is perMachine (Program Files + HKLM — stable scope)', () => {
      const bundle = conf.bundle as Record<string, unknown>;
      const windows = bundle.windows as Record<string, unknown>;
      const nsis = windows.nsis as Record<string, unknown>;
      expect(nsis.installMode).toBe('perMachine');
    });

    it('nsis.installerHooks points at the legacy-cleanup hook file', () => {
      const bundle = conf.bundle as Record<string, unknown>;
      const windows = bundle.windows as Record<string, unknown>;
      const nsis = windows.nsis as Record<string, unknown>;
      expect(nsis.installerHooks).toBe('installer-hooks.nsh');
      expect(exists(path.join(SRC_TAURI, 'installer-hooks.nsh'))).toBe(true);
    });

    it('installer-hooks.nsh defines NSIS_HOOK_PREINSTALL with legacy per-user cleanup', () => {
      const hook = readText('installer-hooks.nsh');
      expect(hook).toContain('!macro NSIS_HOOK_PREINSTALL');
      expect(hook).toContain('IfFileExists "$LOCALAPPDATA\\SmartBILL\\uninstall.exe"');
      expect(hook).toContain('ExecWait \'"$LOCALAPPDATA\\SmartBILL\\uninstall.exe" /S _?=$LOCALAPPDATA\\SmartBILL\'');
      expect(hook).toContain('RMDir /r "$LOCALAPPDATA\\SmartBILL"');
      expect(hook).toContain('DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\SmartBILL"');
      expect(hook).not.toMatch(/RMDir[^\r\n]*com\.smartbill/);
      expect(hook).not.toMatch(/DeleteRegKey[^\r\n]*com\.smartbill/);
    });

    it('no wix block ships — NSIS is the only installer target (dead MSI config removed)', () => {
      const bundle = conf.bundle as Record<string, unknown>;
      const windows = bundle.windows as Record<string, unknown>;
      expect(windows.wix).toBeUndefined();
    });

    it('installer version tracks the source version (semver since 1.0.0 — one number everywhere)', () => {
      const buildText = readFileSync(path.join(ROOT, 'BUILD-VERSION.txt'), 'utf8').trim();
      const semver = buildText.match(/v?(\d+\.\d+\.\d+)/i);
      const legacy = buildText.match(/v(\d+)/i);
      expect(semver || legacy).not.toBeNull();
      const expected = semver ? semver[1] : `0.4.${legacy?.[1]}`;
      expect(conf.version).toBe(expected);
      const cargo = readText('Cargo.toml');
      expect(cargo).toMatch(new RegExp(`^version = "${expected.replace(/\./g, '\\.')}"$`, 'm'));
    });

    it('identifier + productName are the never-changing install identity', () => {
      expect(conf.productName).toBe('SmartBILL');
      expect(conf.identifier).toBe('com.smartbill.desktop');
    });

    it('CI workflow builds + uploads the NSIS .exe ONLY (no MSI artifact)', () => {
      const wf = readFileSync(path.join(ROOT, '.github', 'workflows', 'build-windows.yml'), 'utf8');
      expect(wf).toContain('--bundles nsis');
      expect(wf).not.toContain('name: SmartBILL-Windows-MSI-');
      expect(wf).not.toContain('bundle/msi');
      expect(wf).not.toContain('SmartBILL-Windows-MSI-*/*.msi');
      expect(wf).toContain('name: SmartBILL-Windows-EXE-');
      expect(wf).toContain('bundle/nsis/*.exe');
    });

    it('docs/BUILD-WINDOWS.md documents the update/replace + duplicate-cleanup flow', () => {
      const doc = readFileSync(path.join(ROOT, 'docs', 'BUILD-WINDOWS.md'), 'utf8');
      expect(doc).toContain('## Updating to a new version (replaces the old one)');
      expect(doc).toContain('## I see TWO SmartBILLs in my Apps list (how to clean up)');
      expect(doc).not.toMatch(/Download either:/);
      expect(doc).toContain('com.smartbill.desktop');
    });
  });

  describe('Sidecar supervisor hardening (v28 EPERM fix)', () => {
    const lib = readText('src/lib.rs');

    it('implements the v28 supervisor fix (retry + shadow copy recovery)', () => {
      expect(lib).toContain('const SIDECAR_INSTALL_ATTEMPTS: usize = 2;');
      expect(lib).toContain('const SIDECAR_SHADOW_ATTEMPTS: usize = 2;');
      expect(lib).toContain('fn ensure_shadow_copy');
      expect(lib).toContain('fn prewarm_server_files');
    });

    it('pre-warms the sidecar entry files BEFORE the first spawn', () => {
      expect(lib).toContain('fn prewarm_server_files');
      const body = lib.slice(
        lib.indexOf('fn supervise_sidecar('),
        lib.indexOf('// ── App entry'),
      );
      expect(body).toContain('prewarm_server_files(&server_dir)');
      expect(body.indexOf('prewarm_server_files(&server_dir)')).toBeLessThan(
        body.indexOf('for attempt'),
      );
      expect(lib).toContain('server.js NOT readable');
    });

    it('retries the spawn from the install dir before any fallback', () => {
      expect(lib).toMatch(/SIDECAR_INSTALL_ATTEMPTS:\s*usize\s*=\s*2/);
      expect(lib).toMatch(/SIDECAR_ATTEMPT_TIMEOUT_MS:\s*u64\s*=\s*20_000/);
      expect(lib).toMatch(/SIDECAR_RETRY_BACKOFF_MS:\s*u64\s*=\s*2_500/);
      expect(lib).toContain('antivirus locks usually clear by then');
    });

    it('detects a dead child within ~200ms instead of burning the port budget', () => {
      expect(lib).toContain('enum WaitOutcome');
      expect(lib).toContain('ChildDied');
      expect(lib).toContain('CommandEvent::Terminated');
      expect(lib).toContain('died_flag.store(true, Ordering::SeqCst)');
      expect(lib).toContain('fn wait_for_port');
    });

    it('kills a HUNG child before retrying (no orphaned bun processes)', () => {
      const body = lib.slice(
        lib.indexOf('fn run_sidecar_attempt('),
        lib.indexOf('fn supervise_sidecar('),
      );
      expect(body).toContain('WaitOutcome::TimedOut');
      expect(body).toMatch(/killing it before retrying/);
      expect(
        body.indexOf('kill_current_child(app)', body.indexOf('WaitOutcome::TimedOut')),
      ).toBeGreaterThan(body.indexOf('WaitOutcome::TimedOut'));
    });

    it('falls back to a per-user shadow copy when the install dir keeps failing', () => {
      expect(lib).toContain('fn ensure_shadow_copy');
      expect(lib).toContain('fn shadow_is_fresh');
      expect(lib).toContain('fn copy_tree');
      expect(lib).toContain('fn files_identical');
      expect(lib).toContain('LOCALAPPDATA');
      expect(lib).toContain('.join("server-shadow")');
      expect(lib).toContain('required-server-files.json');
    });

    it('log hints at antivirus when Bun reports EPERM', () => {
      expect(lib).toContain('text.contains("EPERM")');
      expect(lib).toMatch(/hint: EPERM = antivirus/);
    });

    it('final failure message is actionable: exclusion + log path', () => {
      expect(lib).toContain('all sidecar attempts failed');
      expect(lib).toMatch(/Exclusions/);
      expect(lib).toMatch(/Program Files\\\\SmartBILL/);
      expect(lib).toContain("%APPDATA%\\\\SmartBILL\\\\smartbill.log");
    });

    it('swaps the managed child per attempt (close always kills the live child)', () => {
      expect(lib).toContain('app.manage(Mutex::new(None::<CommandChild>))');
      expect(lib).toContain('try_state::<Mutex<Option<CommandChild>>>()');
    });

    it('keeps the sidecar spawn contract identical (args/env/cwd)', () => {
      expect(lib).toContain('.args(["server.js"])');
      expect(lib).toContain('.env("PORT", port.to_string())');
      expect(lib).toContain('.env("NODE_ENV", "production")');
      expect(lib).toContain('.env("HOSTNAME", "127.0.0.1")');
      expect(lib).toContain('.env("SB_IDENTITY_TOKEN", identity_token)');
    });

    it('keeps the v21 identity verification before navigation', () => {
      expect(lib).toContain('verify_server_identity(port, identity_token)');
      expect(lib).toContain('launch_identity_token');
    });
  });

  describe('Local port auto-fallback (v32 — multiple localhost apps)', () => {
    const lib = readText('src/lib.rs');

    it('defines the 3000–3009 candidate range (default port unchanged)', () => {
      expect(lib).toMatch(/const PORT_CANDIDATES:\s*\[u16;\s*10\]/);
      expect(lib).toContain(
        '[3000, 3001, 3002, 3003, 3004, 3005, 3006, 3007, 3008, 3009]',
      );
    });

    it('probes candidates by binding and picks the first free one', () => {
      expect(lib).toContain('fn port_is_free');
      expect(lib).toContain('std::net::TcpListener::bind');
      expect(lib).toContain('fn pick_free_port');
    });

    it('each attempt picks its port dynamically (env / poll / verify / navigate)', () => {
      const body = lib.slice(
        lib.indexOf('fn run_sidecar_attempt('),
        lib.indexOf('fn supervise_sidecar('),
      );
      expect(body).toContain('pick_free_port(after_port, migrate_from)');
      expect(body).toContain('.env("PORT", port.to_string())');
      expect(body).toContain('wait_for_port(port,');
      expect(body).toContain('verify_server_identity(port, identity_token)');
      expect(body).toContain('navigate_window_to_server(window, port)');
    });

    it('identity failure retries on the next port instead of hard-stopping', () => {
      const body = lib.slice(
        lib.indexOf('fn supervise_sidecar('),
        lib.indexOf('// ── App entry'),
      );
      expect(body).toContain('AttemptResult::IdentityFailed(port) => {');
      expect(body).toContain('identity_retry_after = Some(port);');
      expect(body).toContain('AttemptResult::Failed => continue');
    });

    it('shows an actionable error when every candidate port is held', () => {
      expect(lib).toContain('no free local port');
      expect(lib).toMatch(/3000 through 3009/);
    });

    it('capabilities/default.json allow-lists every candidate port for IPC', () => {
      const cap = readJson('capabilities/default.json');
      const remote = cap.remote as { urls: string[] };
      for (let p = 3000; p <= 3009; p++) {
        expect(remote.urls).toContain(`http://127.0.0.1:${p}`);
      }
      expect(remote.urls).toContain('http://localhost:3000');
      expect(remote.urls).toHaveLength(11);
    });
  });

  describe('Verified navigation + live status (v33 — the surviving blank-window fix)', () => {
    const lib = readText('src/lib.rs');
    const loadingPage = readFileSync(path.join(PUBLIC_DIR, 'desktop-loading.html'), 'utf8');

    it('replaces the fire-and-forget eval with a repeated confirm loop', () => {
      expect(lib).toContain('fn navigate_window_to_server');
      expect(lib).toMatch(/const NAV_CONFIRM_INTERVAL_MS: u64 = 1_000/);
      expect(lib).toMatch(/const NAV_CONFIRM_BUDGET_MS: u64 = 60_000/);
      const nav = lib.slice(
        lib.indexOf('fn navigate_window_to_server'),
        lib.indexOf('// ── Port polling'),
      );
      expect(nav).toContain('NAV_CONFIRM_INTERVAL_MS');
      expect(nav).toContain('NAV_CONFIRM_BUDGET_MS');
      expect(nav).toMatch(/Err\(e\).*confirm loop stopped/s);
    });

    it('the navigation script is guarded so re-delivery can never reload the app', () => {
      const nav = lib.slice(
        lib.indexOf('fn navigate_window_to_server'),
        lib.indexOf('// ── Port polling'),
      );
      expect(nav).toContain('if(/desktop-loading\\\\.html$/.test(location.pathname))');
      expect(nav).toContain("window.__SB_TARGET__='{target}'");
      expect(nav).toContain("window.location.replace('{target}')");
      expect(nav).toContain('window.__SB_BEAT__&&window.__SB_BEAT__()');
      expect(nav).toContain('window.__SB_STATUS__&&window.__SB_STATUS__(');
      expect(nav).toContain('try{{');
      expect(nav).toContain('catch(e){{}}');
    });

    it('navigation is only delivered AFTER the identity check still (v21 contract)', () => {
      const attempt = lib.slice(
        lib.indexOf('fn run_sidecar_attempt('),
        lib.indexOf('fn supervise_sidecar('),
      );
      const readyBranch = attempt.slice(attempt.indexOf('WaitOutcome::Ready'));
      expect(readyBranch.indexOf('verify_server_identity')).toBeLessThan(
        readyBranch.indexOf('navigate_window_to_server'),
      );
    });

    it('the loading page implements the receiving side of the protocol', () => {
      expect(loadingPage).toContain('window.__SB_STATUS__ = function');
      expect(loadingPage).toContain('window.__SB_BEAT__ = function');
      expect(loadingPage).toContain('window.__SB_STOP__ = function');
      expect(loadingPage).toContain('window.__SB_TARGET__');
      expect(loadingPage).toContain('window.location.replace(target)');
    });

    it('the loading-page watchdog is heartbeat-driven, not a fixed timer', () => {
      expect(loadingPage).toMatch(/Date\.now\(\) - lastBeat > 20000/);
      expect(loadingPage).toContain('__SB_STOP__');
      expect(loadingPage).toContain('id="status"');
      expect(loadingPage).toContain('aria-live="polite"');
    });

    it('identity failure kills the suspect child (no orphaned servers)', () => {
      const attempt = lib.slice(
        lib.indexOf('fn run_sidecar_attempt('),
        lib.indexOf('fn supervise_sidecar('),
      );
      const identityBranch = attempt.slice(
        attempt.indexOf('if !verify_server_identity'),
        attempt.indexOf('AttemptResult::IdentityFailed'),
      );
      expect(identityBranch).toContain('kill_current_child(app)');
      expect(identityBranch).toContain('push_window_status');
      expect(identityBranch).not.toContain('show_window_error');
    });

    it('the supervisor narrates every recovery step on the live status line', () => {
      const supervisor = lib.slice(
        lib.indexOf('fn supervise_sidecar('),
        lib.indexOf('// ── App entry'),
      );
      expect(supervisor).toContain("push_window_status(&window, \"Starting SmartBILL's local server");
      expect(supervisor).toContain('First try did not take');
      expect(supervisor).toContain('attempt {attempt} of');
      expect(supervisor).toContain('per-user copy of the server');
      const attempt = lib.slice(
        lib.indexOf('fn run_sidecar_attempt('),
        lib.indexOf('fn supervise_sidecar('),
      );
      expect(attempt).toContain('is busy — starting SmartBILL on port');
    });

    it('a terminal error stands the page watchdog down', () => {
      const err = lib.slice(
        lib.indexOf('fn show_window_error'),
        lib.indexOf('fn push_window_status'),
      );
      expect(err).toContain("getElementById('error')");
      expect(err).toContain('window.__SB_STOP__&&window.__SB_STOP__()');
    });

    it('the loading page shows its build tag (support identifies the generation)', () => {
      expect(loadingPage).toMatch(/Build v?\d+(?:\.\d+){0,2}/);
    });
  });

  describe('Identity verification case fix + shadow retry (v34 — the root blank-window cause)', () => {
    const lib = readText('src/lib.rs');
    const proxySrc = readFileSync(path.join(ROOT, 'src', 'proxy.ts'), 'utf8');

    it('matches the identity token case-insensitively (header names are lowercase on the wire)', () => {
      const verify = lib.slice(
        lib.indexOf('fn verify_server_identity'),
        lib.indexOf('// ── Pre-warm'),
      );
      expect(verify).toContain('let needle_header = format!("x-sb-identity: {token}")');
      expect(verify).toContain('.to_lowercase()');
      expect(verify).toContain('let header_ok = low.contains(&needle_header)');
      expect(verify).toContain('header_ok || body_ok');
    });

    it('accepts the body echo as a second, header-case-proof channel', () => {
      const verify = lib.slice(
        lib.indexOf('fn verify_server_identity'),
        lib.indexOf('// ── Pre-warm'),
      );
      expect(verify).toContain(
        'let needle_body = format!("smartbill-sidecar-identity {token}")',
      );
      expect(proxySrc).toContain('smartbill-sidecar-identity ${token}');
    });

    it('logs what the responder actually said when verification fails', () => {
      const verify = lib.slice(
        lib.indexOf('fn verify_server_identity'),
        lib.indexOf('// ── Pre-warm'),
      );
      expect(verify).toContain('identity verification FAILED on port {port}');
      expect(verify).toContain("last responder said");
      expect(verify).toContain('any-case x-sb-identity header present');
      expect(verify).not.toContain('log_line(&format!("{token}');
    });

    it('the shadow-copy phase retries instead of falling straight to the fatal error', () => {
      const supervisor = lib.slice(
        lib.indexOf('fn supervise_sidecar('),
        lib.indexOf('// ── App entry'),
      );
      expect(lib).toMatch(/const SIDECAR_SHADOW_ATTEMPTS: usize = 2/);
      expect(supervisor).toContain('shadow-copy sidecar attempt {attempt}/{}');
      expect(supervisor).toContain('SIDECAR_SHADOW_TIMEOUT_MS,\n                identity_retry_after,');
    });

    it('identity retries advance past the failed port (no re-race on the same port)', () => {
      expect(lib).toContain('fn pick_free_port(after: Option<u16>, migrate_from: Option<u16>) -> Option<u16> {');
      const pick = lib.slice(
        lib.indexOf('fn pick_free_port'),
        lib.indexOf('// ── Sticky port preference'),
      );
      expect(pick).toContain('let skip_through = after.unwrap_or(0);');
      expect(pick).toContain('let floor = match migrate_from {');
      expect(pick).toContain('Some(m) => m.max(skip_through),');
      expect(pick).toContain('if port <= floor');
      const attempt = lib.slice(
        lib.indexOf('fn run_sidecar_attempt('),
        lib.indexOf('fn supervise_sidecar('),
      );
      expect(attempt).toContain('let port = match pick_free_port(after_port, migrate_from) {');
      expect(attempt).toContain('AttemptResult::IdentityFailed(port)');
    });

    it('a busy saved port migrates forward and the new port becomes the default', () => {
      expect(lib).toContain('MoveToNextFreePort');
      expect(lib).toContain('enum BusyPortResolution');
      expect(lib).toContain('Migrate(u16)');
      const busy = lib.slice(
        lib.indexOf('fn handle_busy_saved_port('),
        lib.indexOf('// ── Logging'),
      );
      expect(busy).toContain('BusyPortResolution::Migrate(port)');
      const supervisor = lib.slice(
        lib.indexOf('fn supervise_sidecar('),
        lib.indexOf('// ── App entry'),
      );
      expect(supervisor).toContain('BusyPortResolution::Migrate(held) => migrate_from = Some(held),');
      const save = lib.slice(
        lib.indexOf('fn save_port_pref('),
        lib.indexOf('// ── Single-instance'),
      );
      expect(save).toContain('if existing != port {');
      expect(save).toContain('std::fs::write(&path, body)');
    });

    it('a still-running SmartBILL instance exits instead of migrating', () => {
      expect(lib).toContain('LaunchAction::ExitAlreadyRunning');
      const busy = lib.slice(
        lib.indexOf('fn handle_busy_saved_port('),
        lib.indexOf('// ── Logging'),
      );
      expect(busy).toContain('blocking_show();');
      expect(busy).toContain('app.exit(0);');
    });
  });

  describe('docs/BUILD-WINDOWS.md — EPERM troubleshooting entry (v28)', () => {
    const doc = readFileSync(path.join(ROOT, 'docs', 'BUILD-WINDOWS.md'), 'utf8');

    it('documents the EPERM symptom with the antivirus explanation', () => {
      expect(doc).toContain('EPERM reading server.js');
      expect(doc).toMatch(/antivirus/i);
    });

    it('gives the exact exclusion click-path + log location', () => {
      expect(doc).toContain('Exclusions');
      expect(doc).toContain('C:\\Program Files\\SmartBILL');
      expect(doc).toContain('%APPDATA%\\SmartBILL\\smartbill.log');
    });

    it('mentions the v28 automatic recovery (retry + per-user copy)', () => {
      expect(doc).toMatch(/v28/);
      expect(doc).toMatch(/falls back to running a copy of the server\s+from your user profile/i);
    });
  });

  describe('Cargo.toml', () => {
    const cargo = readText('Cargo.toml');

    it('declares the tauri 2 crate dependency (minor-pinned to @tauri-apps/api — v42)', () => {
      expect(cargo).toMatch(/tauri\s*=\s*\{\s*version\s*=\s*"2\.\d+"/);
    });

    it('declares the three Tauri plugins the frontend uses', () => {
      expect(cargo).toContain('tauri-plugin-shell');
      expect(cargo).toContain('tauri-plugin-dialog');
      expect(cargo).toContain('tauri-plugin-fs');
    });

    it('declares tauri-build as a build-dependency (minor-pinned, v42)', () => {
      expect(cargo).toMatch(/tauri-build\s*=\s*\{\s*version\s*=\s*"2\.\d+"/);
    });

    it('uses the optimized release profile (lto + single codegen unit)', () => {
      expect(cargo).toMatch(/\[profile\.release\]/);
      expect(cargo).toMatch(/lto\s*=\s*true/);
      expect(cargo).toMatch(/codegen-units\s*=\s*1/);
    });
  });

  describe('capabilities/default.json', () => {
    const cap = readJson('capabilities/default.json');

    it('scopes permissions to the main window', () => {
      expect(cap.windows).toEqual(['main']);
    });

    it('grants core default + the plugin defaults', () => {
      const perms = cap.permissions as string[];
      expect(perms).toContain('core:default');
      expect(perms).toContain('shell:allow-open');
      expect(perms).toContain('dialog:default');
      expect(perms).toContain('fs:default');
    });

    it('does NOT grant shell execute/spawn to the webview (SEC-REVIEW FIX)', () => {
      const perms = cap.permissions as string[];
      expect(perms).not.toContain('shell:allow-execute');
      expect(perms).not.toContain('shell:allow-spawn');
    });

    it('allows BOTH remote origins: 127.0.0.1:3000 + localhost:3000 (REVIEW FIX task 9-d)', () => {
      const remote = cap.remote as { urls: string[] };
      expect(remote.urls).toContain('http://127.0.0.1:3000');
      expect(remote.urls).toContain('http://localhost:3000');
    });
  });

  describe('Rust source files', () => {
    it('src/main.rs delegates to smartbill_lib::run()', () => {
      const main = readText('src/main.rs');
      expect(main).toContain('smartbill_lib::run()');
      expect(main).toMatch(/windows_subsystem\s*=\s*"windows"/);
    });

    it('src/lib.rs registers the three plugins', () => {
      const lib = readText('src/lib.rs');
      expect(lib).toContain('tauri_plugin_shell::init()');
      expect(lib).toContain('tauri_plugin_dialog::init()');
      expect(lib).toContain('tauri_plugin_fs::init()');
    });

    it('src/lib.rs spawns the smartbill-server sidecar in release builds', () => {
      const lib = readText('src/lib.rs');
      expect(lib).toMatch(/#\[cfg\(not\(debug_assertions\)\)\]/);
      expect(lib).toContain('sidecar("smartbill-server")');
      expect(lib).toContain('args(["server.js"])');
      expect(lib).toContain('"PORT", port.to_string()');
      expect(lib).toContain('"NODE_ENV", "production"');
    });

    it('src/lib.rs polls the chosen port before navigating the window', () => {
      const lib = readText('src/lib.rs');
      expect(lib).toContain('wait_for_port');
      expect(lib).toContain('window.eval(');
      expect(lib).toContain('fn navigate_window_to_server');
      expect(lib).toContain("window.location.replace('{target}')");
    });

    it('src/lib.rs kills the sidecar child on window destroy', () => {
      const lib = readText('src/lib.rs');
      expect(lib).toContain('WindowEvent::Destroyed');
      expect(lib).toContain('Mutex<Option<CommandChild>>');
      expect(lib).toContain('guard.take()');
      expect(lib).toContain('child.kill()');
    });

    it('src/lib.rs wait_for_port compares u128 millis correctly', () => {
      const lib = readText('src/lib.rs');
      expect(lib).toContain('u128::from(timeout_ms)');
      expect(lib).not.toMatch(/as_millis\(\)\s*>\s*timeout_ms\b/);
    });

    it('src/lib.rs resolves the server at resources/server (v5 path fix)', () => {
      const lib = readText('src/lib.rs');
      expect(lib).toContain('.join("resources").join("server")');
      expect(lib).toContain('server.js").exists()'); 
    });

    it('src/lib.rs logs diagnostics + never silently exits on setup errors (v5)', () => {
      const lib = readText('src/lib.rs');
      expect(lib).toContain('fn log_line(');
      expect(lib).toContain('%APPDATA%\\\\SmartBILL\\\\smartbill.log');
      expect(lib).toContain('fn show_window_error'); 
      expect(lib).toContain("document.getElementById('error')");
    });
  });

  describe('Frontend bridge + loading page', () => {
    it('src/lib/tauri.ts exists and exports isDesktop', () => {
      const bridge = readFileSync(path.join(ROOT, 'src', 'lib', 'tauri.ts'), 'utf8');
      expect(bridge).toContain('export function isDesktop');
      expect(bridge).toContain('export async function tryOpenViaShell');
      expect(bridge).toMatch(/await import\(['"]@tauri-apps\/plugin-shell['"]\)/);
    });

    it('public/desktop-loading.html exists with a loading indicator', () => {
      const page = readFileSync(path.join(PUBLIC_DIR, 'desktop-loading.html'), 'utf8');
      expect(page).toContain('Starting SmartBILL');
      expect(page).toMatch(/<style>/);
      expect(page).toMatch(/<script>/);
      expect(page).not.toMatch(/src=["']https?:\/\//);
      expect(page).not.toMatch(/href=["']https?:\/\//);
    });
  });

  describe('Sidecar packaging script', () => {
    it('scripts/package-sidecar.ts exists', () => {
      expect(exists(path.join(SCRIPTS_DIR, 'package-sidecar.ts'))).toBe(true);
    });

    it('package-sidecar.ts runs the Next.js build + stages standalone output', () => {
      const script = readFileSync(path.join(SCRIPTS_DIR, 'package-sidecar.ts'), 'utf8');
      expect(script).toContain("spawnSync('bun', ['run', 'build']");
      expect(script).toContain('.next/standalone');
      expect(script).toContain('src-tauri');
      expect(script).toContain('resources/server');
      expect(script).toContain('binaries');
    });

    it('package-sidecar.ts downloads the Bun runtime for the target', () => {
      const script = readFileSync(path.join(SCRIPTS_DIR, 'package-sidecar.ts'), 'utf8');
      expect(script).toContain('oven-sh/bun');
      expect(script).toContain('x86_64-pc-windows-msvc');
      expect(script).toContain('smartbill-server-x86_64-pc-windows-msvc.exe');
    });
  });

  describe('package.json scripts + deps', () => {
    it('declares the package:sidecar script', () => {
      const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
      expect(pkg.scripts['package:sidecar']).toBe('bun scripts/package-sidecar.ts');
    });

    it('declares @tauri-apps/plugin-dialog + plugin-fs + plugin-shell as deps', () => {
      const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
      expect(pkg.dependencies['@tauri-apps/plugin-dialog']).toBeTruthy();
      expect(pkg.dependencies['@tauri-apps/plugin-fs']).toBeTruthy();
      expect(pkg.dependencies['@tauri-apps/plugin-shell']).toBeTruthy();
    });

    it('declares fflate as a devDependency (used by package-sidecar.ts)', () => {
      const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
      expect(pkg.devDependencies.fflate).toBeTruthy();
      expect(pkg.devDependencies.unzipper).toBeUndefined();
    });
  });
});
