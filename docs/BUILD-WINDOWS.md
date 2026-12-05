# SmartBILL — How to get the native Windows app

> **You don't need to know how to code.** This guide has two paths:
> - **Easy path** — upload the code to GitHub (one-time, ~15 minutes),
>   then download the ready-made installer (~5 minutes).
> - **Build-it-yourself path** — only if you want to build from source.

---

## What you get

A **native Windows app** called **SmartBILL**. After installation:

- It runs in its **own window** (not a browser).
- It works **completely offline** — your invoices, parties, products,
  ledgers, and GST reports are all stored locally on your computer.
- The only thing that needs internet is the **AI Scanner** (which reads
  invoices/images using AI — that's the one feature that calls out to the
  internet on demand).
- **No browser, no Node.js, no extra software to install** on your
  Windows machine. Just double-click and it opens.

System requirements: **Windows 10 (1803+) or Windows 11**, 64-bit.
~300 MB free disk space for installation. **Everything the app needs is
bundled in the installer itself** — the Bun server runtime, the Next.js
app, and (since 1.0.27) the full Microsoft WebView2 runtime (offline
installer embedded via `bundle.windows.webviewInstallMode`), so the
install completes with NO internet connection and NO Windows online
downloads. On typical machines WebView2 is already preinstalled and the
embedded copy is simply skipped.

---

## Step 0 — put the code on GitHub (ONE TIME ONLY, ~15 minutes)

GitHub is a free Microsoft website that stores code. It also has free
computers ("Actions") that build the installer for you, so you never have
to install any build tools on your own PC. You need the project code as a
ZIP file (e.g. `smartbill-source-v34.zip`) before starting.

### 0.1 — Create a free GitHub account (~2 minutes)

1. Go to **<https://github.com>**.
2. Click **"Sign up"** (top right).
3. Enter your email, create a password, pick a username.
4. Verify your email when GitHub sends you the confirmation message.

### 0.2 — Install GitHub Desktop and sign in (~3 minutes)

GitHub Desktop is a free, friendly app for putting code onto GitHub
without typing any commands.

1. Go to **<https://desktop.github.com>** and click **"Download"**.
2. Run the installer (Next → Next → Finish).
3. Open **GitHub Desktop** → click **"Sign in to GitHub.com"** → log in
   with the account you just created.

### 0.3 — Prepare the project folder (~2 minutes)

1. Unzip `smartbill-source-v34.zip` (right-click → "Extract All…").
2. You get a folder called **`smartbill-v34`**. That folder IS the whole
   project — the complete SmartBILL source code, ready to publish to
   GitHub as a **brand-new repository**.

> Note: the ZIP ships a clean source snapshot without Git history — you
> (well, GitHub Desktop, in the next step) create the repository fresh.

### 0.4 — Publish the project to GitHub (~5 minutes)

1. In **GitHub Desktop**: menu **File → Add local repository…**
2. Click **"Choose…"** and select the extracted `smartbill-v34` folder.
3. GitHub Desktop detects the folder is **not a Git repository yet** and
   offers to create one — click **"Create a repository"**, keep the
   suggested name/description, leave everything else as-is, then click
   **"Create repository"** (this makes the initial commit with all the
   project files).
4. Click the big **"Publish repository"** button (top toolbar).
5. Name it `smartbill`. **Uncheck "Keep this code private" if you want
   completely free unlimited builds**, or keep it private (see costs
   below). Click **"Publish repository"**.

Done — the code is now on GitHub. You only ever do Step 0 once.

> **Cost note:** GitHub Actions gives every account **2,000 free build
> minutes per month** (a private Windows build uses ~40–60 of those
> minutes, so ~30+ free builds/month). **Public repositories build for
> free with no limit.** The app itself never depends on GitHub after
> you've downloaded the installer.

---

## Updating your GitHub copy when you get a new ZIP

When you receive an updated `smartbill-source-v{N}.zip` (e.g. after bug
fixes), update your GitHub repository like this:

1. **Extract the new ZIP** — right-click → "Extract All…". You get a
   fresh folder (e.g. `smartbill-v34`).
2. Open **GitHub Desktop** and select your `smartbill` repository.
3. Menu **Repository → Show in Explorer** — the repository folder opens.
4. **Important:** in that folder, select ALL project files and folders and
   delete them — but **keep the hidden `.git` folder** (enable "Hidden
   items" in Explorer's View tab to see it; if you delete it by accident,
   just redo Step 0.3–0.4 with the new ZIP and publish a new repository
   instead).
5. Copy everything **from inside** the newly extracted `smartbill-v{N}`
   folder **into** the repository folder.
6. Back in **GitHub Desktop**, all the changed files appear in the list.
   Type a summary like `Update to v34` and click **"Commit to main"**.
7. Click **"Push origin"** — this uploads the update to GitHub.
8. Go to GitHub → **Actions** → **Build Windows Installer** →
   **Run workflow** — same as before.

---

## Easy path — download the installer

> Requires: the SmartBILL project on GitHub (Step 0 above).

### Step 1 — open the Actions page

1. Go to the SmartBILL project page on GitHub.
2. Click the **"Actions"** tab at the top.
3. **First time only:** GitHub shows a page saying "Workflows aren't
   being run on this repository" — click the green button
   **"I understand my workflows, go ahead and enable them."**

### Step 2 — run the build

1. In the left sidebar, click **"Build Windows Installer"**.
2. On the right side, click the **"Run workflow"** dropdown button.
3. Leave the target as `x86_64-pc-windows-msvc` (normal Windows PCs).
4. Click the green **"Run workflow"** button.

The build takes ~15–25 minutes. A spinning circle appears next to the
run while it works. You can close the page and come back — nothing runs
on your computer.

### Step 3 — download the installer

1. When the build finishes (green checkmark ✓), click the completed run.
2. Scroll to the bottom — there's an **"Artifacts"** section.
3. Download **SmartBILL-Windows-EXE-...** → gives you the setup
   `.exe` installer (e.g. `SmartBILL_0.4.25_x64-setup.exe`).
4. The file is a ZIP — extract it to get the `.exe` inside.

> **ONE installer format only:** always use the **EXE** (never install a
> `.msi` from an old build). Windows treats an MSI-installed app and an
> EXE-installed app as two separate programs — mixing them is what causes
> two SmartBILLs to appear side by side. Installing the new setup EXE
> **replaces** your existing SmartBILL (see "Updating" below).

> **Keep your installer safe:** GitHub keeps build downloads ("artifacts")
> for 30 days, then deletes them. Once you've downloaded the installer and
> installed SmartBILL, the app is yours forever — but save the `.exe`
> somewhere safe (USB drive, cloud folder) in case you need to reinstall.
> You can also re-run the workflow any time to build a fresh one.
> For a permanent copy on GitHub: create a "Release" with a version tag
> (e.g. `v1.0.0`) — installers attached to a Release never expire.

### Step 4 — install

1. **Double-click** the setup `.exe` file.
2. Windows may show "Windows protected your PC" — this is normal for
   apps not signed with an expensive code-signing certificate.
   - Click **"More info"** → **"Run anyway"**.
3. Windows will ask for an **administrator (UAC) prompt** — that's normal:
   the app installs for all users into `C:\Program Files`.
4. Follow the installer prompts (Next → Next → Install).
5. SmartBILL installs to `C:\Program Files\SmartBILL`.

### Step 5 — run SmartBILL

- **Start Menu** → search "SmartBILL" → click to open.
- Or: find `SmartBILL.exe` in `C:\Program Files\SmartBILL\` and
  double-click it.
- Or: use the desktop shortcut if the installer created one.

The app opens in a native 1440×900 window. The first launch takes ~3–5
seconds (the bundled server is starting up). After that, it's instant.

---

## Updating to a new version (replaces the old one)

When you install a **newer** SmartBILL setup `.exe` over an existing
installation, the installer **updates / replaces** the old version — it
detects the previous install, uninstalls it, and installs the new files
in the same place. You end up with **ONE SmartBILL**, not two.

To update:

1. Get the new installer (build the workflow again — see
   "Updating your GitHub copy when you get a new ZIP" above).
2. **Double-click the new setup `.exe`** (close SmartBILL first if it's
   running — the installer will ask).
3. If the installer says **"An older version is already installed —
   it will be uninstalled before installing"**, leave the recommended
   choice selected and continue. That's the upgrade path replacing the
   old version.
4. Old installs from a **different era** (an old `.msi`, or an old
   per-user EXE install) are also detected and removed automatically
   during setup.

**Your data is safe during updates.** Invoices, parties, products and
settings are stored in your user profile
(`C:\Users\<you>\AppData\Local\com.smartbill.desktop`), **not** in the
`C:\Program Files\SmartBILL` install folder — so replacing the app never
touches your data. (Only the uninstaller's optional "delete application
data" checkbox would remove it — leave that unchecked.)

---

## I see TWO SmartBILLs in my Apps list (how to clean up)

If you installed an older build with the **`.msi` installer** and then
installed another version with the **`.exe` installer** (or vice versa),
Windows shows two separate SmartBILL apps — the two installer types don't
know about each other. Clean-up is a one-time, 2-minute job:

1. Press **Windows key → type "Add or remove programs"** → open it.
2. Find every **SmartBILL** entry in the list (there may be two).
3. Click each one → **Uninstall** → follow the prompts.
   - If the uninstaller asks **"Delete application data?"** → leave it
     **UNCHECKED** to keep your invoices.
   - If you want to be extra safe: first use SmartBILL →
     Settings → Backup → **Export** to save a `.json` backup file.
4. When no SmartBILL entry remains, install the latest setup `.exe`
   once (and use only the EXE from now on — updates will replace
   automatically).

---

## What works offline vs. needs internet

| Feature | Offline? | Notes |
|---|---|---|
| Create / edit invoices | ✅ Yes | Stored in your browser's local IndexedDB. |
| Manage parties, products | ✅ Yes | Same local database. |
| Sales / purchase registers | ✅ Yes | All computed locally. |
| GSTR-1, GSTR-3B, GSTR-9, GSTR-9C | ✅ Yes | Generated locally. |
| Ledger + financial reports | ✅ Yes | Export to PDF/CSV locally. |
| Backups (.json files) | ✅ Yes | Save to your own disk. |
| **AI Scanner** (scan invoice → auto-fill) | ❌ **Needs internet** | Calls the AI model API. |
| Google Drive backup sync | ❌ Needs internet | OAuth to Google. |
| e-Invoice / e-Way Bill | ❌ Needs internet | GST portal API. |

**Bottom line:** everything you'd do day-to-day (invoicing, GST returns,
ledger, reports) works offline. The AI Scanner is the main internet
feature — you can use it or skip it; the app runs fine without it.

### The AI proxy companion service (since 1.0.0)

The AI Scanner can route its model calls through the optional **ai-proxy**
mini-service (`mini-services/ai-proxy/` in the source zip) so your Gemini /
Mistral API keys stay on your machine's server side instead of the browser.
It is entirely optional:

- **Without it** the app works exactly as before — the Scanner uses keys
  stored in your browser (direct mode).
- **With it** (`cd mini-services/ai-proxy && bun install && cp .env.example
  .env` — fill `SMARTBILL_PROXY_SECRET`, and optionally `GEMINI_API_KEY` /
  `MISTRAL_API_KEY` — then `bun run dev`, which listens on `127.0.0.1:3001`),
  proxied calls carry the shared secret, keys never reach the page, and
  `/api/health` shows the proxy as **up**. Health reports
  `authConfigured: false` until you set the secret — that just means
  proxied mode is unarmed, not broken.
- **No provider keys at all?** Since 1.0.0 the proxy also answers through
  its built-in local model backend, so the Scanner works with zero
  configuration — the panel shows a green "AI proxy detected — ready
  without keys" banner. Add provider keys whenever you want to switch to
  the real Gemini/Mistral upstreams.

---

## Build-it-yourself path (optional, for developers)

If you want to build the installer yourself on your own Windows machine:

### Prerequisites (one-time setup)

1. **Install Bun** — <https://bun.sh> → download Windows installer → run.
2. **Install Rust** — <https://rustup.rs> → download `rustup-init.exe` → run.
3. **Install Visual Studio C++ build tools** — required by Rust on Windows.
   - Download "Build Tools for Visual Studio 2022" from Microsoft.
   - In the installer, select "Desktop development with C++".

### Build steps

Open **PowerShell** in the SmartBILL project folder:

```powershell
# 1. Install JavaScript dependencies
bun install

# 2. Stage the Next.js standalone build + download the bundled Bun runtime
bun run package:sidecar -- --target x86_64-pc-windows-msvc

# 3. Build the Windows installer (the NSIS setup .exe)
bunx tauri build --target x86_64-pc-windows-msvc
```

The installer appears in:
```
src-tauri\target\x86_64-pc-windows-msvc\release\bundle\nsis\SmartBILL_0.4.25_x64-setup.exe
```

(The installer version is `0.4.<BUILD number>` — it is stamped
automatically when the source zip is generated, so a newer build always
has a higher version than the one you have installed.)

Double-click the setup `.exe` to install — over an existing install it
upgrades/replaces in place (one SmartBILL, data kept).

### Dev mode (test changes quickly without building an installer)

```powershell
bunx tauri dev
```

This opens the app in a Tauri window pointed at the Next.js dev server
(useful for development — changes appear instantly). This is NOT the
production build; the production build is the sidecar approach above.

---

## Troubleshooting

**"Stuck on 'Starting SmartBILL' — the log shows `EPERM reading server.js`"**
- This means antivirus software (often Windows Defender's real-time
  scan) was still scanning the freshly installed files when SmartBILL's
  server tried to read them. It is most common on the **first launch
  right after a fresh install or update**.
- **SmartBILL v28 and later handle this automatically**: the app retries
  the server start (waiting for the scan to finish) and, if the install
  folder keeps being blocked, falls back to running a copy of the server
  from your user profile. Usually you just wait ~10 extra seconds on
  first launch and it opens by itself.
- If it STILL fails after ~1 minute: open **Windows Security → Virus &
  threat protection → Manage settings → Exclusions → Add an exclusion →
  Folder → `C:\Program Files\SmartBILL`**, then start SmartBILL again.
- The details are always in `%APPDATA%\SmartBILL\smartbill.log` — look
  for the line starting with `hint: EPERM`.

**"SmartBILL won't open / blank window"**
- The bundled server takes ~3–5 seconds to start on first launch. Wait.
- **Since 1.0.27: the startup black-screen fix (hidden until painted).**
  The app window is now created HIDDEN and is revealed the exact moment
  the "Starting SmartBILL" loading page has finished painting — the
  pre-paint frame (which on cold starts, while antivirus was scanning and
  WebView2 was still initializing, showed as a black or empty window) is
  never on screen at all. A 12-second watchdog force-reveals the window
  even if the paint event never arrives, so the app can never be invisible.
  The loading page and the window background are both light paper-white
  now, so even a worst-case frame is light, never black.
- **Since 1.0.27: GPU rendering is back ON (display refresh rate).**
  1.0.26 had started the webview with GPU acceleration disabled
  (`--disable-gpu`) to work around rare broken-graphics-driver machines —
  but CPU-rendered compositing caps animation/scrolling at ~60 fps and
  does not follow high-refresh displays (90/120/144 Hz). SmartBILL now
  uses normal GPU-accelerated rendering, so the app's on-screen refresh
  rate matches the Windows display refresh rate by default. If a machine
  ever shows a black window with the GPU path (extremely rare, always a
  broken/outdated graphics driver): update the graphics driver and
  WebView2 (Evergreen) via Windows Update — the hidden-until-painted
  startup makes this failure visible on the loading page with its own
  diagnostics instead of a silent black window.
- **Is another localhost app running?** On builds before v32, another app
  holding port 3000 made SmartBILL's server unable to start (blank window /
  "Another program is using the local port"). v32 and later handle this
  automatically — SmartBILL picks the next free port (3000–3009) by itself.
  Update to the latest build if you still see this.
- **Still blank even on v32?** That was a second, sneakier bug, fixed in
  **v33**: the window's jump from the loading page to the app was a single
  one-shot command — if the Windows webview component was still warming up
  (very common on the first launch after an install, while antivirus is
  scanning), that command was silently dropped and the window stayed on the
  loading page forever, even though the server was running fine.
  v33 repeats the handover every second until it verifiably lands and also
  shows a live status line under the spinner ("Starting the local server…",
  "Port 3000 is busy — using 3001…", "Server ready — opening SmartBILL…"),
  so a slow start is visible progress instead of a blank screen.
  **How to check which build you have**: the loading page shows a small
  "Build vNN" tag under the spinner (v33+), and Windows Settings → Apps →
  SmartBILL shows the installed version (0.4.33 = build v33).
- **Still blank even on v33?** That was the ROOT bug, fixed in **v34**.
  Every desktop build since the identity check was introduced (v21)
  refused to navigate even to a perfectly healthy server. Before opening
  the app, the shell asks the server to prove who it is by echoing a
  per-launch secret token at a local endpoint — and the check compared
  the proof byte-for-byte in the WRONG CASE: the server (under any web
  runtime) sends that proof header lowercased (`x-sb-identity: …`), while
  the check searched for `X-SB-Identity: …` — a string that NEVER
  appeared in any real response. So every launch logged "server ready in
  ~100 ms", then "identity verification FAILED", and the window stayed
  on the loading page forever. v34 matches the proof case-insensitively
  and also accepts it in the response body (a second, independent
  channel), so verification passes and the window opens. Build check:
  loading page tag "Build v34" / Apps list 0.4.34. Bonus hardening in
  the same build: identity/port retries now genuinely advance to the
  next port, and the per-user-copy recovery path retries too (its log
  used to promise a retry it never made).
- If the window ever stays on the loading page for more than a minute, it
  will show a red "taking longer than expected" message and
  the exact reason is in `%APPDATA%\SmartBILL\smartbill.log` — send that
  file when asking for help. Since v34 that log also says exactly WHAT a
  failing responder answered ("last responder said 'HTTP/1.1 200 OK',
  token echoed: false…"), which makes any future report diagnosable at a
  glance. Also check Windows Event Viewer → Windows Logs → Application
  for errors from `SmartBILL.exe` or `smartbill-server.exe`.
- Try right-clicking SmartBILL.exe → "Run as administrator" once (it
  sets up the local database permissions).

**"Windows SmartScreen blocked the app"**
- Click "More info" → "Run anyway". This appears because the app isn't
  signed with a paid code-signing certificate. It's safe.

**"The AI Scanner says it can't connect"**
- The AI Scanner needs internet. Check your connection. If you're
  behind a corporate firewall, it may block the AI API endpoints. This
  doesn't affect any other feature.

**"I want to move my data to a new computer"**
- In SmartBILL → Settings → Backup → Export. This saves a `.json` file
  with all your data. Copy it to the new computer, install SmartBILL
  there, and use Settings → Backup → Import.

**"I run another localhost app — can SmartBILL run at the same time?"**
- Yes — v32 and later do this automatically. On every launch SmartBILL
  checks the local ports 3000 through 3009 and uses the **first free
  one**: when your other app holds 3000, SmartBILL starts on 3001 (or
  the next free port). Nothing to configure; both apps run side by side.
- Before v32 the bundled server always used 127.0.0.1:3000 (internal,
  not networked) — that was the cause of the blank window when another
  app was already on 3000.
- The port is only used while SmartBILL is running and is never exposed
  to the network (127.0.0.1 only).

---

## Architecture (for the curious)

```
SmartBILL.exe (native Tauri window shell, ~15 MB)
  │
  ├─ On launch: spawns the bundled Bun runtime (~50 MB) as a sidecar
  │             with args ["server.js"], cwd = resources/server/
  │             — supervised (v28): pre-warms the entry files, retries
  │             on antivirus EPERM, and falls back to a per-user copy
  │             in %LOCALAPPDATA%\SmartBILL\server-shadow if needed
  │
  ├─ Bun runs .next/standalone/server.js (~30 MB: server.js +
  │   .next/static + minimal node_modules + public)
  │
  ├─ Server listens on 127.0.0.1:<port> — the first free port of
  │   3000–3009 (v32 auto-fallback, so it runs alongside other
  │   localhost apps; localhost only, never networked)
  │
  ├─ Tauri polls that port (~2-3 seconds), verifies the server's
  │   per-launch identity token (v21; v34: matched case-insensitively
  │   and in the body as a second channel — header names arrive
  │   lowercase on the wire, and the pre-v34 case-sensitive match never
  │   passed, which was the ROOT blank-window cause), then hands the
  │   window over from desktop-loading.html → http://127.0.0.1:<port>
  │   via the v33 VERIFIED NAVIGATION protocol: a guarded script
  │   re-delivered every second until the webview actually navigates (a
  │   single one-shot command could be silently dropped while the
  │   webview was still warming up), plus a live status line and a
  │   heartbeat watchdog on the loading page
  │
  └─ The Next.js app (the full SmartBILL UI) runs inside the native
      window. IndexedDB stores all data locally. AI Scanner makes
      HTTPS calls to the AI API on demand.
```

The user sees: a native window, opens instantly, works offline, AI
scanner on demand. No browser, no Node.js install, no extra setup.
