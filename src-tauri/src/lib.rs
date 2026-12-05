#![cfg_attr(debug_assertions, allow(dead_code, unused_imports, unused_variables))]

use std::io::Write;
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::{Manager, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

const SIDECAR_INSTALL_ATTEMPTS: usize = 2;

const SIDECAR_ATTEMPT_TIMEOUT_MS: u64 = 20_000;

const SIDECAR_SHADOW_TIMEOUT_MS: u64 = 30_000;

const SIDECAR_RETRY_BACKOFF_MS: u64 = 2_500;

const SIDECAR_SHADOW_ATTEMPTS: usize = 2;

const PORT_CANDIDATES: [u16; 10] = [3000, 3001, 3002, 3003, 3004, 3005, 3006, 3007, 3008, 3009];

const NAV_CONFIRM_INTERVAL_MS: u64 = 1_000;

const NAV_CONFIRM_BUDGET_MS: u64 = 60_000;

const WINDOW_REVEAL_TIMEOUT_MS: u64 = 12_000;

fn port_is_free(port: u16) -> bool {
    let addr: std::net::SocketAddr = match format!("127.0.0.1:{}", port).parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
    std::net::TcpListener::bind(addr).is_ok()
}

fn pick_free_port(after: Option<u16>, migrate_from: Option<u16>) -> Option<u16> {
    let skip_through = after.unwrap_or(0);
    if migrate_from.is_none() {
        if let Some(pref) = read_saved_port() {
            if pref > skip_through {
                if port_is_free(pref) {
                    log_line(&format!(
                        "using saved preferred local port {pref} for the server (port_pref.json)"
                    ));
                    return Some(pref);
                }
                log_line(&format!(
                    "saved preferred local port {pref} is in use — the supervisor will resolve \
                     the busy port"
                ));
            } else {
                log_line(&format!(
                    "saved preferred local port {pref} sits behind the retry cursor — the \
                     supervisor will resolve the busy port"
                ));
            }
            return None;
        }
    }
    let floor = match migrate_from {
        Some(m) => m.max(skip_through),
        None => skip_through,
    };
    for port in PORT_CANDIDATES {
        if port <= floor {
            continue;
        }
        if port_is_free(port) {
            log_line(&format!("using local port {port} for the server"));
            return Some(port);
        }
        log_line(&format!(
            "local port {port} is already in use by another program — trying the next candidate"
        ));
    }
    log_line("no free local port in the 3000–3009 candidate range");
    None
}

fn port_pref_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    #[cfg(not(target_os = "windows"))]
    let base = std::env::temp_dir();

    let dir = base.join("SmartBILL");
    let _ = std::fs::create_dir_all(&dir);
    dir.join("port_pref.json")
}

fn read_saved_port() -> Option<u16> {
    let text = std::fs::read_to_string(port_pref_path()).ok()?;
    let value: serde_json::Value = match serde_json::from_str(&text) {
        Ok(v) => v,
        Err(e) => {
            log_line(&format!(
                "port preference file is malformed — ignoring it ({e})"
            ));
            return None;
        }
    };
    let port = match value.get("port").and_then(serde_json::Value::as_u64) {
        Some(p) => p,
        None => {
            log_line("port preference file has no \"port\" number — ignoring it");
            return None;
        }
    };
    let port = match u16::try_from(port) {
        Ok(p) => p,
        Err(_) => {
            log_line("port preference is out of u16 range — ignoring it");
            return None;
        }
    };
    if PORT_CANDIDATES.contains(&port) {
        Some(port)
    } else {
        log_line(&format!(
            "ignoring saved port preference {port} — outside the 3000–3009 candidate range"
        ));
        None
    }
}

fn save_port_pref(port: u16) {
    if let Some(existing) = read_saved_port() {
        if existing != port {
            log_line(&format!(
                "moving the saved preferred local port {existing} → {port} (the previous \
                 port was in use; data saved under the old port stays there — use a backup \
                 to carry it over)"
            ));
        }
    }
    let path = port_pref_path();
    let body = format!("{{\n  \"port\": {port}\n}}\n");
    match std::fs::write(&path, body) {
        Ok(()) => log_line(&format!(
            "saved preferred local port {port} for the next launch ({})",
            path.display()
        )),
        Err(e) => log_line(&format!(
            "could not save the port preference to {} — {e} (non-fatal)",
            path.display()
        )),
    }
}

const SIDECAR_STALE_WAIT_MS: u64 = 10_000;

const SIDECAR_STALE_POLL_MS: u64 = 250;

const HEALTH_PROBE_TIMEOUT_MS: u64 = 2_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PidStatus {
    NoFile,
    Dead,
    AliveForeign,
    AliveSidecar,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HealthProbe {
    NotChecked,
    Unreachable,
    Smartbill,
    Foreign,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LaunchAction {
    ScanForFirstPort,
    SpawnOnSavedPort,
    TerminateStaleSidecar,
    ExitAlreadyRunning,
    MoveToNextFreePort,
}

fn decide_launch_action(
    saved_port: Option<u16>,
    port_busy: bool,
    pid_status: PidStatus,
    health: HealthProbe,
) -> LaunchAction {
    match saved_port {
        None => LaunchAction::ScanForFirstPort,
        Some(_) if !port_busy => LaunchAction::SpawnOnSavedPort,
        Some(_) => match pid_status {
            PidStatus::AliveSidecar => LaunchAction::TerminateStaleSidecar,
            _ => match health {
                HealthProbe::Smartbill => LaunchAction::ExitAlreadyRunning,
                HealthProbe::Foreign
                | HealthProbe::Unreachable
                | HealthProbe::NotChecked => LaunchAction::MoveToNextFreePort,
            },
        },
    }
}

fn sidecar_pid_path() -> PathBuf {
    app_data_dir().join("sidecar.pid")
}

fn app_data_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    #[cfg(not(target_os = "windows"))]
    let base = std::env::temp_dir();

    let dir = base.join("SmartBILL");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

fn os_entropy_u64(mix: u64) -> u64 {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};
    let mut h = DefaultHasher::new();
    mix.hash(&mut h);
    std::process::id().hash(&mut h);
    h.finish()
}

fn splitmix64(state: u64) -> u64 {
    let mut z = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

fn generate_recovery_secret_hex() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    let mut state = nanos ^ (std::process::id() as u64) << 32;
    let mut out = String::with_capacity(64);
    for i in 0..4u64 {
        state = splitmix64(state ^ os_entropy_u64(i));
        out.push_str(&format!("{state:016x}"));
    }
    out
}

fn load_or_create_recovery_secret() -> Option<String> {
    let path = app_data_dir().join("recovery_secret");
    match std::fs::read_to_string(&path) {
        Ok(text) => {
            let secret = text.trim().to_string();
            if secret.len() == 64 && secret.chars().all(|c| c.is_ascii_hexdigit()) {
                Some(secret)
            } else {
                log_line(&format!(
                    "recovery_secret at {} is malformed ({} chars) — the recovery relay will fail closed",
                    path.display(),
                    secret.len()
                ));
                None
            }
        }
        Err(_) => {
            let secret = generate_recovery_secret_hex();
            match std::fs::write(&path, &secret) {
                Ok(()) => {
                    log_line("generated a new 32-byte recovery relay secret (per install)");
                    Some(secret)
                }
                Err(e) => {
                    log_line(&format!(
                        "could not write the recovery secret to {} — {e} (the recovery relay will fail closed)",
                        path.display()
                    ));
                    None
                }
            }
        }
    }
}

fn sidecar_exe_path() -> Option<PathBuf> {
    std::env::current_exe().ok().and_then(|exe| {
        exe.parent().map(|dir| {
            #[cfg(target_os = "windows")]
            let name = "smartbill-server.exe";
            #[cfg(not(target_os = "windows"))]
            let name = "smartbill-server";
            dir.join(name)
        })
    })
}

fn write_sidecar_pid(pid: u32, exe: &Path) {
    let path = sidecar_pid_path();
    let body = serde_json::json!({ "pid": pid, "exe": exe.display().to_string() });
    match std::fs::write(&path, body.to_string()) {
        Ok(()) => log_line(&format!(
            "recorded sidecar pid {pid} ({}) for leftover-server recovery",
            exe.display()
        )),
        Err(e) => log_line(&format!(
            "could not write the sidecar pid record to {} — {e} (non-fatal)",
            path.display()
        )),
    }
}

fn read_sidecar_pid() -> Option<(u32, PathBuf)> {
    let text = std::fs::read_to_string(sidecar_pid_path()).ok()?;
    let value: serde_json::Value = serde_json::from_str(&text).ok()?;
    let pid = value.get("pid").and_then(serde_json::Value::as_u64)?;
    let exe = value.get("exe").and_then(serde_json::Value::as_str)?;
    Some((u32::try_from(pid).ok()?, PathBuf::from(exe)))
}

fn clear_sidecar_pid_for(pid: u32) {
    let path = sidecar_pid_path();
    if let Some((recorded, _)) = read_sidecar_pid() {
        if recorded == pid {
            match std::fs::remove_file(&path) {
                Ok(()) => log_line("removed the sidecar pid record (clean exit)"),
                Err(e) => log_line(&format!(
                    "could not remove the sidecar pid record — {e} (non-fatal)"
                )),
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn process_image_path(pid: u32) -> Option<String> {
    let script = format!(
        "$p = Get-Process -Id {pid} -ErrorAction SilentlyContinue; \
         if ($p) {{ if ($p.Path) {{ $p.Path }} else {{ 'SB_NOPATH' }} }} else {{ 'SB_DEAD' }}"
    );
    match std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .output()
    {
        Ok(o) => {
            let text = String::from_utf8_lossy(&o.stdout).trim().to_string();
            if text.is_empty() || text == "SB_DEAD" {
                None
            } else if text == "SB_NOPATH" {
                Some(String::new())
            } else {
                Some(text)
            }
        }
        Err(e) => {
            log_line(&format!("process image query for pid {pid} failed: {e}"));
            None
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn process_image_path(pid: u32) -> Option<String> {
    #[cfg(target_os = "linux")]
    {
        std::fs::read_link(format!("/proc/{pid}/exe"))
            .ok()
            .and_then(|p| p.into_string().ok())
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = pid;
        None
    }
}

fn paths_equivalent(a: &str, b: &str) -> bool {
    let norm = |s: &str| s.trim().replace('/', "\\").to_lowercase();
    !a.trim().is_empty() && norm(a) == norm(b)
}

fn inspect_sidecar_pid() -> PidStatus {
    let Some((pid, exe)) = read_sidecar_pid() else {
        return PidStatus::NoFile;
    };
    match process_image_path(pid) {
        None => PidStatus::Dead,
        Some(image) => {
            if paths_equivalent(&image, &exe.display().to_string()) {
                log_line(&format!(
                    "pid {pid} is a live leftover SmartBILL server ({})",
                    exe.display()
                ));
                PidStatus::AliveSidecar
            } else {
                log_line(&format!(
                    "pid {pid} is alive but is not the recorded SmartBILL server — \
                     leaving it alone (recorded: {}, image: {})",
                    exe.display(),
                    image
                ));
                PidStatus::AliveForeign
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn terminate_process_tree(pid: u32) {
    match std::process::Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .output()
    {
        Ok(o) => log_line(&format!(
            "taskkill /PID {pid} /T /F exited with {} ({} bytes of output)",
            o.status,
            o.stdout.len() + o.stderr.len()
        )),
        Err(e) => log_line(&format!("taskkill for pid {pid} failed: {e}")),
    }
}

#[cfg(not(target_os = "windows"))]
fn terminate_process_tree(pid: u32) {
    let _ = std::process::Command::new("kill")
        .args(["-9", &pid.to_string()])
        .output();
}

fn probe_health_service(port: u16) -> HealthProbe {
    use std::io::Read;
    let addr: std::net::SocketAddr = match format!("127.0.0.1:{}", port).parse() {
        Ok(a) => a,
        Err(_) => return HealthProbe::Unreachable,
    };
    let mut stream = match TcpStream::connect_timeout(
        &addr,
        Duration::from_millis(HEALTH_PROBE_TIMEOUT_MS),
    ) {
        Ok(s) => s,
        Err(_) => return HealthProbe::Unreachable,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(HEALTH_PROBE_TIMEOUT_MS)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(HEALTH_PROBE_TIMEOUT_MS)));
    let req = "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n";
    if stream.write_all(req.as_bytes()).is_err() {
        return HealthProbe::Unreachable;
    }
    let mut buf: Vec<u8> = Vec::new();
    let mut capped = stream.take(16 * 1024);
    let _ = capped.read_to_end(&mut buf);
    let text = String::from_utf8_lossy(&buf);
    let body = text.split_once("\r\n\r\n").map(|(_, b)| b).unwrap_or("");
    if let Ok(value) = serde_json::from_str::<serde_json::Value>(body) {
        return if value.get("service").and_then(serde_json::Value::as_str) == Some("smartbill") {
            HealthProbe::Smartbill
        } else {
            HealthProbe::Foreign
        };
    }
    let low = text.to_lowercase();
    if low.contains("\"service\":\"smartbill\"") || low.contains("\"service\": \"smartbill\"") {
        HealthProbe::Smartbill
    } else {
        HealthProbe::Unreachable
    }
}

fn wait_for_port_free(port: u16, timeout_ms: u64) -> bool {
    let deadline = Instant::now() + Duration::from_millis(timeout_ms);
    while Instant::now() < deadline {
        if port_is_free(port) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(SIDECAR_STALE_POLL_MS));
    }
    port_is_free(port)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum BusyPortResolution {
    Freed,
    Migrate(u16),
    Exiting,
}

fn handle_busy_saved_port(
    app: &tauri::AppHandle,
    window: &tauri::WebviewWindow,
    port: u16,
) -> BusyPortResolution {
    let pid_status = inspect_sidecar_pid();
    if decide_launch_action(Some(port), true, pid_status, HealthProbe::NotChecked)
        == LaunchAction::TerminateStaleSidecar
    {
        if let Some((pid, _)) = read_sidecar_pid() {
            log_line(&format!(
                "the saved port {port} is held by a leftover SmartBILL server (pid {pid}) \
                 — terminating it"
            ));
            terminate_process_tree(pid);
            if wait_for_port_free(port, SIDECAR_STALE_WAIT_MS) {
                log_line("the leftover server released the port — continuing the normal launch");
                return BusyPortResolution::Freed;
            }
            log_line("the port is STILL busy after terminating the leftover server");
        }
    }

    let health = probe_health_service(port);
    log_line(&format!("health probe on the busy saved port {port}: {health:?}"));
    match decide_launch_action(Some(port), true, pid_status, health) {
        LaunchAction::ExitAlreadyRunning => {
            push_window_status(window, "SmartBILL is already running…");
            app.dialog()
                .message("SmartBILL is already running.")
                .title("SmartBILL")
                .kind(MessageDialogKind::Info)
                .blocking_show();
            app.exit(0);
            BusyPortResolution::Exiting
        }
        _ => {
            log_line(&format!(
                "the saved port {port} is held by another program — moving to the next \
                 free port, which becomes the new default once the app opens on it"
            ));
            push_window_status(
                window,
                &format!(
                    "Port {port} is in use by another program — moving to the next free port…"
                ),
            );
            BusyPortResolution::Migrate(port)
        }
    }
}

fn log_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    #[cfg(not(target_os = "windows"))]
    let base = std::env::temp_dir();

    let dir = base.join("SmartBILL");
    let _ = std::fs::create_dir_all(&dir);
    dir.join("smartbill.log")
}

fn log_line(msg: &str) {
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let text = format!("[unix:{ts}] {msg}\n");
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(log_path())
    {
        let _ = f.write_all(text.as_bytes());
    }
    eprintln!("{msg}");
}

fn js_escape(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace('\'', "\\'")
        .replace('\"', "\\\"")
        .replace('\n', "\\n")
        .replace('\r', "\\r")
}

fn show_window_error<R: tauri::Runtime>(window: &tauri::WebviewWindow<R>, msg: &str) {
    let js = format!(
        "(function(){{try{{var el=document.getElementById('error');if(el){{el.textContent='{}';el.classList.add('visible');}}window.__SB_STOP__&&window.__SB_STOP__();}}catch(e){{}}}})();",
        js_escape(msg)
    );
    if let Err(e) = window.eval(&js) {
        log_line(&format!("failed to display error in window: {e}"));
    }
}

fn push_window_status<R: tauri::Runtime>(window: &tauri::WebviewWindow<R>, text: &str) {
    let js = format!(
        "(function(){{try{{window.__SB_STATUS__&&window.__SB_STATUS__('{}');}}catch(e){{}}}})();",
        js_escape(text)
    );
    if let Err(e) = window.eval(&js) {
        log_line(&format!("failed to push status to window: {e}"));
    }
}

fn navigate_window_to_server<R: tauri::Runtime>(window: &tauri::WebviewWindow<R>, port: u16) {
    let target = format!("http://127.0.0.1:{port}");
    let js = format!(
        "(function(){{try{{if(/desktop-loading\\.html$/.test(location.pathname)){{\
window.__SB_TARGET__='{target}';\
window.__SB_BEAT__&&window.__SB_BEAT__();\
window.__SB_STATUS__&&window.__SB_STATUS__('Server ready — opening SmartBILL…');\
window.location.replace('{target}');\
}}}}catch(e){{}}}})();"
    );
    if let Err(e) = window.eval(&js) {
        log_line(&format!("navigation eval failed: {e}"));
    }
    let confirm_window = window.clone();
    std::thread::spawn(move || {
        let start = Instant::now();
        while start.elapsed().as_millis() <= u128::from(NAV_CONFIRM_BUDGET_MS) {
            std::thread::sleep(Duration::from_millis(NAV_CONFIRM_INTERVAL_MS));
            if let Err(e) = confirm_window.eval(&js) {
                log_line(&format!("navigation confirm loop stopped: {e}"));
                return;
            }
        }
        log_line(
            "navigation confirm loop budget elapsed (the app page should \
             long since be up; if it is not, the page watchdog shows the hint)",
        );
    });
}

enum WaitOutcome {
    Ready,
    TimedOut,
    ChildDied,
}

fn wait_for_port(port: u16, timeout_ms: u64, died: &AtomicBool) -> WaitOutcome {
    let start = Instant::now();
    let addr: std::net::SocketAddr = format!("127.0.0.1:{}", port)
        .parse()
        .expect("hardcoded port string must parse");
    loop {
        if TcpStream::connect_timeout(&addr, Duration::from_millis(500)).is_ok() {
            return WaitOutcome::Ready;
        }
        if died.load(Ordering::SeqCst) {
            return WaitOutcome::ChildDied;
        }
        if start.elapsed().as_millis() > u128::from(timeout_ms) {
            return WaitOutcome::TimedOut;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
}

fn launch_identity_token() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    let pid = std::process::id() as u64;
    let mut state: u64 = nanos ^ (pid << 32) ^ 0x9E37_79B9_7F4A_7C15;
    let mut out = String::with_capacity(32);
    for _ in 0..2 {
        state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^= z >> 31;
        out.push_str(&format!("{z:016x}"));
    }
    out
}

fn verify_server_identity(port: u16, token: &str) -> bool {
    use std::io::Read;
    let addr: std::net::SocketAddr = match format!("127.0.0.1:{}", port).parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
    let needle_header = format!("x-sb-identity: {token}");
    let needle_body = format!("smartbill-sidecar-identity {token}");
    let mut last_status = String::new();
    let mut last_saw_identity_header = false;
    let mut last_saw_token = false;
    let mut last_len = 0usize;
    for _attempt in 0..5 {
        if let Ok(mut stream) = TcpStream::connect(addr) {
            let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
            let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
            let req = format!(
                "GET /__sb_identity HTTP/1.1\r\nHost: 127.0.0.1\r\nx-sb-identity: {token}\r\nConnection: close\r\n\r\n"
            );
            if stream.write_all(req.as_bytes()).is_ok() {
                let mut buf: Vec<u8> = Vec::new();
                let mut capped = stream.take(8192);
                let _ = capped.read_to_end(&mut buf);
                let low = String::from_utf8_lossy(&buf).to_lowercase();
                let header_ok = low.contains(&needle_header);
                let body_ok = low.contains(&needle_body);
                last_status = low.lines().next().unwrap_or("").trim().to_string();
                last_saw_identity_header = low.contains("x-sb-identity:");
                last_saw_token = header_ok || body_ok;
                last_len = buf.len();
                if last_saw_token {
                    return true;
                }
            }
        }
        std::thread::sleep(Duration::from_millis(300));
    }
    if last_len == 0 {
        log_line(&format!(
            "identity verification FAILED on port {port}: no HTTP response on any of the 5 \
             tries (connection refused or reset — nothing is answering)"
        ));
    } else {
        log_line(&format!(
            "identity verification FAILED on port {port}: last responder said \
             '{last_status}', any-case x-sb-identity header present: \
             {last_saw_identity_header}, token echoed: {last_saw_token}, response \
             bytes: {last_len}"
        ));
    }
    false
}

fn prewarm_server_files(server_dir: &Path) {
    match std::fs::read(server_dir.join("server.js")) {
        Ok(bytes) => log_line(&format!(
            "prewarm: read server.js ({} bytes) OK",
            bytes.len()
        )),
        Err(e) => log_line(&format!(
            "prewarm: server.js NOT readable ({e}) — antivirus or permissions; \
             the retry + shadow-copy fallback will try to recover"
        )),
    }
    for rel in [
        ".next/required-server-files.json",
        ".next/BUILD_ID",
        "package.json",
    ] {
        let path = server_dir.join(rel);
        if !path.is_file() {
            continue;
        }
        match std::fs::read(&path) {
            Ok(bytes) => {
                log_line(&format!("prewarm: read {rel} ({} bytes) OK", bytes.len()));
            }
            Err(e) => {
                log_line(&format!("prewarm: {rel} not readable ({e}) — continuing"));
            }
        }
    }
}

fn shadow_dir_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            std::env::var_os("APPDATA")
                .map(PathBuf::from)
                .unwrap_or_else(std::env::temp_dir)
        });
    #[cfg(not(target_os = "windows"))]
    let base = std::env::temp_dir();
    base.join("SmartBILL").join("server-shadow")
}

fn files_identical(a: &Path, b: &Path) -> bool {
    match (std::fs::read(a), std::fs::read(b)) {
        (Ok(x), Ok(y)) => x == y,
        _ => false,
    }
}

fn copy_tree(src: &Path, dst: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        let target = dst.join(entry.file_name());
        if file_type.is_dir() {
            copy_tree(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

fn shadow_is_fresh(source_dir: &Path, shadow: &Path) -> bool {
    if !shadow.join("server.js").is_file() {
        return false;
    }
    if !shadow.join(".next").join("static").is_dir() {
        return false;
    }
    if !files_identical(&source_dir.join("server.js"), &shadow.join("server.js")) {
        return false;
    }
    let required = source_dir.join(".next").join("required-server-files.json");
    if required.is_file()
        && !files_identical(
            &required,
            &shadow.join(".next").join("required-server-files.json"),
        )
    {
        return false;
    }
    true
}

fn ensure_shadow_copy(source_dir: &Path) -> Option<PathBuf> {
    let shadow = shadow_dir_path();
    if shadow_is_fresh(source_dir, &shadow) {
        log_line(&format!(
            "shadow copy at {} is fresh — reusing it",
            shadow.display()
        ));
        return Some(shadow);
    }
    log_line(
        "shadow copy missing or stale — (re)copying the server files to a \
         per-user folder (this can take a few seconds)",
    );
    let _ = std::fs::remove_dir_all(&shadow);
    match copy_tree(source_dir, &shadow) {
        Ok(()) => {
            log_line(&format!("shadow copy ready at {}", shadow.display()));
            Some(shadow)
        }
        Err(e) => {
            log_line(&format!("shadow copy FAILED: {e}"));
            None
        }
    }
}

enum AttemptResult {
    ReadyNavigated,
    IdentityFailed(u16),
    Fatal,
    Failed,
    SavedPortHeld(u16),
}

fn kill_current_child(app: &tauri::AppHandle) {
    if let Some(child_state) = app.try_state::<Mutex<Option<CommandChild>>>() {
        if let Ok(mut guard) = child_state.lock() {
            if let Some(child) = guard.take() {
                let pid = child.pid();
                let _ = child.kill();
                clear_sidecar_pid_for(pid);
            }
        }
    }
}

fn run_sidecar_attempt(
    app: &tauri::AppHandle,
    run_dir: &Path,
    identity_token: &str,
    timeout_ms: u64,
    after_port: Option<u16>,
    migrate_from: Option<u16>,
    window: &tauri::WebviewWindow,
) -> AttemptResult {
    let sidecar = match app.shell().sidecar("smartbill-server") {
        Ok(c) => c,
        Err(e) => {
            log_line(&format!("FATAL: sidecar binary not found: {e}"));
            show_window_error(
                window,
                "SmartBILL server component is missing. Please reinstall SmartBILL.",
            );
            return AttemptResult::Fatal;
        }
    };

    let port = match pick_free_port(after_port, migrate_from) {
        Some(p) => p,
        None => {
            if migrate_from.is_none() {
                if let Some(saved) = read_saved_port() {
                    log_line(
                        "the saved preferred port is held — handing the busy port to the \
                         supervisor's already-running / port-in-use resolution",
                    );
                    return AttemptResult::SavedPortHeld(saved);
                }
            }
            log_line("FATAL: no free local port — every candidate (3000–3009) is held");
            show_window_error(
                window,
                "SmartBILL could not find a free local port. Other programs on this \
                 computer are using all the ports SmartBILL tries (3000 through 3009). \
                 Close the other localhost applications, then start SmartBILL again. \
                 Details: %APPDATA%\\SmartBILL\\smartbill.log",
            );
            return AttemptResult::Fatal;
        }
    };

    if port != PORT_CANDIDATES[0] {
        push_window_status(
            window,
            &format!(
                "Port {} is busy — starting SmartBILL on port {} instead…",
                PORT_CANDIDATES[0], port
            ),
        );
    }

    log_line(&format!(
        "spawning sidecar on port {port}; working dir: {}",
        run_dir.display()
    ));

    let recovery_secret = load_or_create_recovery_secret();
    let spawn_result = sidecar
        .args(["server.js"])
        .current_dir(run_dir)
        .env("PORT", port.to_string())
        .env("NODE_ENV", "production")
        .env("HOSTNAME", "127.0.0.1")
        .env("SB_IDENTITY_TOKEN", identity_token);
    let spawn_result = if let Some(secret) = recovery_secret {
        spawn_result.env("SMARTBILL_RECOVERY_SECRET", secret)
    } else {
        log_line("no recovery relay secret available — the OTP recovery relay will fail closed (non-fatal)");
        spawn_result
    };
    let spawn_result = spawn_result.spawn();
    let (mut rx, child) = match spawn_result {
        Ok(v) => v,
        Err(e) => {
            log_line(&format!("sidecar spawn failed (will retry): {e}"));
            return AttemptResult::Failed;
        }
    };

    if let Some(exe) = sidecar_exe_path() {
        write_sidecar_pid(child.pid(), &exe);
    } else {
        log_line(
            "could not resolve the sidecar executable path — leftover-server recovery \
             will rely on the /api/health probe only",
        );
    }

    if let Some(child_state) = app.try_state::<Mutex<Option<CommandChild>>>() {
        if let Ok(mut guard) = child_state.lock() {
            let _stale = guard.take();
            *guard = Some(child);
        }
    } else {
        log_line("WARNING: sidecar child state unavailable — close-cleanup \
                  may not kill this instance");
    }

    let died = Arc::new(AtomicBool::new(false));
    let died_flag = Arc::clone(&died);

    tauri::async_runtime::spawn(async move {
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line) => {
                    log_line(&format!("[server] {}", String::from_utf8_lossy(&line)));
                }
                CommandEvent::Stderr(line) => {
                    let text = String::from_utf8_lossy(&line);
                    log_line(&format!("[server:err] {}", text));
                    if text.contains("EPERM") {
                        log_line(
                            "hint: EPERM = antivirus/Windows blocked or was still scanning \
                             the freshly installed files. SmartBILL retries automatically \
                             and then falls back to a per-user copy; if it keeps failing, \
                             add an antivirus exclusion for the SmartBILL install folder.",
                        );
                    }
                }
                CommandEvent::Error(err) => {
                    log_line(&format!("[server:error] {err:?}"));
                }
                CommandEvent::Terminated(_) => {
                    log_line("[server] process terminated");
                    died_flag.store(true, Ordering::SeqCst);
                }
                _ => {}
            }
        }
        log_line("[server] process exited");
        died_flag.store(true, Ordering::SeqCst);
    });

    match wait_for_port(port, timeout_ms, &died) {
        WaitOutcome::Ready => {
            if !verify_server_identity(port, identity_token) {
                log_line(&format!(
                    "server identity verification FAILED — port {port} did not prove it \
                     is our sidecar (diagnostics in the line above); refusing to \
                     navigate (the supervisor will retry past this port)"
                ));
                push_window_status(
                    window,
                    &format!(
                        "Port {port} is used by another program — switching to the \
                         next free port…"
                    ),
                );
                kill_current_child(app);
                return AttemptResult::IdentityFailed(port);
            }
            log_line(&format!(
                "server ready and identity verified on port {port}; delivering the \
                 confirmed navigation to the loading page"
            ));
            save_port_pref(port);
            navigate_window_to_server(window, port);
            AttemptResult::ReadyNavigated
        }
        WaitOutcome::ChildDied => {
            log_line("sidecar attempt failed: the server process exited before it was ready");
            AttemptResult::Failed
        }
        WaitOutcome::TimedOut => {
            log_line(&format!(
                "sidecar attempt timed out after {timeout_ms} ms (child still alive — killing it before retrying)"
            ));
            kill_current_child(app);
            AttemptResult::Failed
        }
    }
}

fn supervise_sidecar(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    server_dir: PathBuf,
    identity_token: String,
) {
    push_window_status(&window, "Starting SmartBILL's local server…");

    let mut migrate_from: Option<u16> = None;
    if let Some(saved) = read_saved_port() {
        if !port_is_free(saved) {
            push_window_status(
                &window,
                &format!(
                    "Port {saved} is busy — checking whether SmartBILL is already running…"
                ),
            );
            match handle_busy_saved_port(&app, &window, saved) {
                BusyPortResolution::Exiting => return,
                BusyPortResolution::Freed => {}
                BusyPortResolution::Migrate(port) => migrate_from = Some(port),
            }
        }
    }

    prewarm_server_files(&server_dir);

    let mut identity_retry_after: Option<u16> = None;
    for attempt in 1..=SIDECAR_INSTALL_ATTEMPTS {
        if attempt > 1 {
            log_line(&format!(
                "retrying sidecar in {} ms (antivirus locks usually clear by then)",
                SIDECAR_RETRY_BACKOFF_MS
            ));
            push_window_status(
                &window,
                "First try did not take — retrying (antivirus locks usually \
                 clear within a second)…",
            );
            std::thread::sleep(Duration::from_millis(SIDECAR_RETRY_BACKOFF_MS));
        }
        log_line(&format!(
            "sidecar attempt {attempt}/{} from the install dir",
            SIDECAR_INSTALL_ATTEMPTS
        ));
        push_window_status(&window, &format!(
            "Starting the local server (attempt {attempt} of {})…",
            SIDECAR_INSTALL_ATTEMPTS
        ));
        match run_sidecar_attempt(
            &app,
            &server_dir,
            &identity_token,
            SIDECAR_ATTEMPT_TIMEOUT_MS,
            identity_retry_after,
            migrate_from,
            &window,
        ) {
            AttemptResult::ReadyNavigated | AttemptResult::Fatal => return,
            AttemptResult::IdentityFailed(port) => {
                identity_retry_after = Some(port);
                continue;
            }
            AttemptResult::SavedPortHeld(port) => {
                match handle_busy_saved_port(&app, &window, port) {
                    BusyPortResolution::Exiting => return,
                    BusyPortResolution::Freed => {}
                    BusyPortResolution::Migrate(held) => migrate_from = Some(held),
                }
                continue;
            }
            AttemptResult::Failed => continue,
        }
    }

    log_line(
        "install-dir attempts failed — falling back to a per-user shadow copy \
         (v28 EPERM recovery path)",
    );
    push_window_status(
        &window,
        "Preparing a one-time per-user copy of the server (this can take a \
         few seconds)…",
    );
    if let Some(shadow_dir) = ensure_shadow_copy(&server_dir) {
        for attempt in 1..=SIDECAR_SHADOW_ATTEMPTS {
            if attempt > 1 {
                log_line(&format!(
                    "retrying the per-user shadow-copy sidecar in {} ms",
                    SIDECAR_RETRY_BACKOFF_MS
                ));
                push_window_status(&window, "The per-user copy did not take — retrying it…");
                std::thread::sleep(Duration::from_millis(SIDECAR_RETRY_BACKOFF_MS));
            }
            log_line(&format!(
                "shadow-copy sidecar attempt {attempt}/{}",
                SIDECAR_SHADOW_ATTEMPTS
            ));
            push_window_status(&window, &format!(
                "Starting the local server from the per-user copy (attempt {attempt} of {})…",
                SIDECAR_SHADOW_ATTEMPTS
            ));
            match run_sidecar_attempt(
                &app,
                &shadow_dir,
                &identity_token,
                SIDECAR_SHADOW_TIMEOUT_MS,
                identity_retry_after,
                migrate_from,
                &window,
            ) {
                AttemptResult::ReadyNavigated | AttemptResult::Fatal => return,
                AttemptResult::IdentityFailed(port) => {
                    identity_retry_after = Some(port);
                    continue;
                }
                AttemptResult::SavedPortHeld(port) => {
                    match handle_busy_saved_port(&app, &window, port) {
                        BusyPortResolution::Exiting => return,
                        BusyPortResolution::Freed => {}
                        BusyPortResolution::Migrate(held) => migrate_from = Some(held),
                    }
                    continue;
                }
                AttemptResult::Failed => continue,
            }
        }
    } else {
        log_line("shadow-copy fallback unavailable (copy failed)");
    }

    log_line("server did NOT become ready — all sidecar attempts failed");
    show_window_error(
        &window,
        "SmartBILL could not start its local server after several attempts. \
         Two common causes: (1) antivirus software blocking freshly installed \
         files — the log shows 'EPERM' when it is; fix: open Windows Security → \
         Virus & threat protection → Manage settings → Exclusions → Add an \
         exclusion → Folder → 'C:\\Program Files\\SmartBILL'. (2) other \
         localhost applications holding every port SmartBILL tries \
         (3000–3009) — close them, then start SmartBILL again. Details: \
         %APPDATA%\\SmartBILL\\smartbill.log",
    );
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            {
                let reveal_handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(WINDOW_REVEAL_TIMEOUT_MS));
                    if let Some(w) = reveal_handle.get_webview_window("main") {
                        let _ = w.show();
                    }
                });
            }

            #[cfg(not(debug_assertions))]
            {
                log_line("SmartBILL starting (release build)");

                let resource_dir = match app.path().resource_dir() {
                    Ok(d) => {
                        log_line(&format!("resource_dir: {}", d.display()));
                        d
                    }
                    Err(e) => {
                        log_line(&format!("FATAL: cannot resolve resource dir: {e}"));
                        if let Some(w) = app.get_webview_window("main") {
                            show_window_error(&w, "Internal error: resource directory not found. Please reinstall SmartBILL.");
                        }
                        return Ok(());
                    }
                };

                let candidates = [
                    resource_dir.join("resources").join("server"),
                    resource_dir.join("server"),
                ];
                let server_dir = match candidates.iter().find(|d| d.join("server.js").exists()) {
                    Some(d) => {
                        log_line(&format!("server dir: {}", d.display()));
                        d.clone()
                    }
                    None => {
                        let tried = candidates
                            .iter()
                            .map(|d| d.display().to_string())
                            .collect::<Vec<_>>()
                            .join(" | ");
                        log_line(&format!(
                            "FATAL: server.js not found. Tried: {tried}. resource_dir={}",
                            resource_dir.display()
                        ));
                        if let Some(w) = app.get_webview_window("main") {
                            show_window_error(&w, "SmartBILL data files are missing from the installation. Please reinstall SmartBILL.");
                        }
                        return Ok(());
                    }
                };

                app.manage(Mutex::new(None::<CommandChild>));

                let identity_token = launch_identity_token();

                let app_handle = app.handle().clone();
                if let Some(window) = app.get_webview_window("main") {
                    std::thread::spawn(move || {
                        supervise_sidecar(app_handle, window, server_dir, identity_token);
                    });
                } else {
                    log_line("main window not found — skipping navigation setup");
                }
            }

            Ok(())
        })
        .on_page_load(|webview, payload| {
            if webview.label() == "main" {
                match payload.event() {
                    tauri::webview::PageLoadEvent::Finished => {
                        if let Some(w) = webview.app_handle().get_webview_window("main") {
                            let _ = w.show();
                        }
                    }
                    _ => {}
                }
            }
        })
        .on_window_event(|window, event| {
            #[cfg(not(debug_assertions))]
            {
                if let WindowEvent::Destroyed = event {
                    log_line("window destroyed; killing sidecar");
                    if let Some(child_state) =
                        window.app_handle().try_state::<Mutex<Option<CommandChild>>>()
                    {
                        if let Ok(mut guard) = child_state.lock() {
                            if let Some(child) = guard.take() {
                                let pid = child.pid();
                                let _ = child.kill();
                                clear_sidecar_pid_for(pid);
                            }
                        }
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running SmartBILL desktop application");
}

#[cfg(test)]
mod launch_guard_tests {
    use super::*;

    #[test]
    fn first_launch_scans_for_the_first_free_port() {
        assert_eq!(
            decide_launch_action(None, false, PidStatus::NoFile, HealthProbe::NotChecked),
            LaunchAction::ScanForFirstPort
        );
        assert_eq!(
            decide_launch_action(None, true, PidStatus::Dead, HealthProbe::Unreachable),
            LaunchAction::ScanForFirstPort
        );
    }

    #[test]
    fn free_saved_port_spawns_on_it() {
        for pid in [
            PidStatus::NoFile,
            PidStatus::Dead,
            PidStatus::AliveForeign,
            PidStatus::AliveSidecar,
        ] {
            assert_eq!(
                decide_launch_action(Some(3000), false, pid, HealthProbe::NotChecked),
                LaunchAction::SpawnOnSavedPort
            );
        }
    }

    #[test]
    fn stale_sidecar_is_terminated_before_any_dialog() {
        assert_eq!(
            decide_launch_action(
                Some(3000),
                true,
                PidStatus::AliveSidecar,
                HealthProbe::Smartbill
            ),
            LaunchAction::TerminateStaleSidecar
        );
        assert_eq!(
            decide_launch_action(
                Some(3000),
                true,
                PidStatus::AliveSidecar,
                HealthProbe::NotChecked
            ),
            LaunchAction::TerminateStaleSidecar
        );
    }

    #[test]
    fn smartbill_health_means_already_running() {
        for pid in [PidStatus::NoFile, PidStatus::Dead, PidStatus::AliveForeign] {
            assert_eq!(
                decide_launch_action(Some(3000), true, pid, HealthProbe::Smartbill),
                LaunchAction::ExitAlreadyRunning
            );
        }
    }

    #[test]
    fn foreign_or_unreachable_health_moves_to_the_next_free_port() {
        for health in [
            HealthProbe::Foreign,
            HealthProbe::Unreachable,
            HealthProbe::NotChecked,
        ] {
            for pid in [PidStatus::NoFile, PidStatus::Dead, PidStatus::AliveForeign] {
                assert_eq!(
                    decide_launch_action(Some(3001), true, pid, health),
                    LaunchAction::MoveToNextFreePort
                );
            }
        }
    }
}

#[cfg(test)]
mod recovery_secret_tests {
    use super::*;

    #[test]
    fn generated_secret_is_64_hex_chars_and_varies_between_calls() {
        let a = generate_recovery_secret_hex();
        let b = generate_recovery_secret_hex();
        assert_eq!(a.len(), 64, "32 bytes hex-encoded");
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }

    #[test]
    fn load_or_create_persists_and_reuses_the_same_secret() {
        let dir = std::env::temp_dir().join(format!(
            "smartbill-test-secret-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        let _ = std::fs::create_dir_all(&dir);
        std::env::set_var("APPDATA", &dir); 
        let path = app_data_dir().join("recovery_secret");

        let first = load_or_create_recovery_secret();
        assert!(first.is_some());
        assert!(path.exists());

        let second = load_or_create_recovery_secret();
        assert_eq!(first, second);

        let _ = std::fs::write(&path, "not-hex");
        assert!(load_or_create_recovery_secret().is_none());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
