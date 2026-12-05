# App Lock & Unlock Recovery (v1.0.24)

The app is offline-first, so the lock and its recovery are designed around a
simple rule: **data never leaves the device; only the unlock code does.**

## 1. The lock

- `Settings → Security → Enable App Lock` sets an app password (min 8 chars,
  one letter + one number). The password is stored **only** as a
  PBKDF2-HMAC-SHA256 hash (600k iterations, per-config salt) in
  `localStorage` (`smartbill_app_lock_v1`).
- The lock engages on **every app open** — `SmartBillApp` renders the
  `LockScreen` instead of the app (even before the loading spinner), so no app
  UI paints while locked.
- **Idle auto-lock** (optional, Settings → Security): re-locks after
  5/15/30/60 idle minutes. The app stays mounted behind the gate, so unsaved
  editor work survives a re-lock/unlock cycle.
- **Brute-force resistance**: 5 consecutive wrong passwords → 30 s cooldown;
  10 → 5 min. The counter persists in the config (a reload does not reset it).
- **Threat model** (consistent with `src/services/crypto.ts`): the lock is a
  UI gate against opportunistic use, not at-rest encryption — a determined
  attacker with DevTools access can read IndexedDB directly. It raises the
  bar for shared-machine/casual access.

## 2. Recovery — two factors, in the owner-specified order

| Factor | Type | Where verified |
| --- | --- | --- |
| 1. One-time code (OTP) | **Primary — the only online step** | `/api/recovery/send-otp` + `/api/recovery/verify-otp` |
| 2. Security questions | **Secondary, fully offline** | locally against salted PBKDF2 answer hashes |

- Security questions are **never** the sole recovery factor (answers are
  guessable). If no recovery contact is registered, "Forgot password?" is not
  offered at all.
- After both factors pass, a new password is set **locally** and the app
  unlocks. Three wrong question attempts restart the whole flow (the OTP
  result is invalidated).

## 3. The OTP relay (the "tiny relay")

`send-otp` generates a random 6-digit code, delivers it, and returns an
**HMAC-signed, stateless token** carrying `HMAC(code)` — the code is never
stored server-side, and a server restart cannot orphan a pending OTP. The
`verify-otp` response issues a short-TTL signed ticket that gates the client's
remaining recovery steps.

Delivery provider resolution (first match wins; see `.env.example`):

1. **SMTP** (`RECOVERY_SMTP_*`, nodemailer) — email contacts.
2. **Twilio** (`RECOVERY_TWILIO_*`, plain REST — no SDK) — phone contacts.
3. **Webhook** (`RECOVERY_WEBHOOK_URL`) — generic JSON POST for any gateway.
4. **Simulated** (default) — demo mode: code logged on the server console and
   (in non-production) returned as `devCode` so the flow is testable without
   credentials. Settings → Security shows the active mode ("Code delivery").

Server-side protections: 3 sends / 15 min per contact, 5 verify attempts per
token, 10-minute code TTL, timing-safe comparisons, keyed-hash contact
privacy inside tokens, uniform error bodies. `SMARTBILL_RECOVERY_SECRET`
signs the tokens.

**v1.0.42 (review item 3.3) — the relay secret and production behaviour:**

- `getRelaySecret` (in `_lib.ts`) **fails closed in production**: without a
  real `SMARTBILL_RECOVERY_SECRET` (≥16 bytes) the routes answer 503 with
  "OTP recovery is not available on this installation" instead of signing
  tokens with a forgeable compile-time constant. Dev/test builds keep the
  dev constant so the flow stays testable.
- The **desktop shell** mints one 32-byte random secret per install at
  `%APPDATA%\SmartBILL\recovery_secret` (std-only OS-entropy mix; never
  regenerated over an existing file) and passes it to the sidecar via its
  environment (`src-tauri/src/lib.rs` → `load_or_create_recovery_secret`).
- With NO delivery provider configured (the default install), a production
  build runs in simulated mode — codes are logged server-side only and the
  lock screen never sees them — so OTP recovery is effectively unavailable.
  `Settings → Security` states this plainly, and the enable-lock
  confirmation says a forgotten password leaves **backup restore** as the
  only recovery path. No provider-configuration UI was added.

## 4. Offline security bound of the escrow (v1.0.42 note)

The data-key escrow (`recovery.keyEscrow`) is wrapped with
 PBKDF2-HMAC-SHA256 at 600k iterations over a per-config random salt, keyed
from **all normalized security answers + the registered contact**. That is
the full offline strength: its security is bounded by **how guessable the
answers are** (the OTP step is a stateless server check and contributes no
key material). Pick questions whose answers are not publicly discoverable;
treat the escrow as a convenience, and keep regular encrypted backups as
the guaranteed recovery path.

## 5. Storage & backup scope

The lock config lives in `localStorage`, not IndexedDB:

- The gate decision is **synchronous** at first render (no flash of unlocked
  UI while an async IDB read completes).
- Backups / Google Drive sync collect **IDB** keys only (`collectBackupKv`
  in `backup.ts`), so the lock config never leaks into backup files.
- Factory reset wipes all `smartbill_*` localStorage keys — the lock included
  (factory reset is only reachable from an unlocked session).

## 6. Backup / sync-file encryption note (v1.0.42, review item 3.2)

Backups (local + Drive) and the **Drive sync file** are encrypted only when
a **backup passphrase** is set (AES-GCM `.enc`). When the App Lock is on
but no passphrase is set, backups and the sync file remain plaintext — a
**documented residual**: the app shows a persistent warning toast (once
per session) linking to the passphrase field, and the 95%-quota emergency
download encrypts when a passphrase exists. The sync-file format itself was
NOT redesigned (residual tracked in PROJECT-STRUCTURE §22).

## 7. Files

| File | Role |
| --- | --- |
| `src/services/appLock.ts` | Hashing, policy, contact validation/masking, security answers, config persistence, lockout ladder |
| `src/components/smartbill/useAppLockStore.ts` | Runtime state (status/config/lockout) + actions |
| `src/components/smartbill/applock/LockScreen.tsx` | The gate UI (password entry, lockout countdown) |
| `src/components/smartbill/applock/RecoveryFlow.tsx` | 4-step forgot-password flow |
| `src/components/smartbill/applock/useAutoLockIdle.ts` | Idle re-lock watcher |
| `src/components/smartbill/panels/settings/SecurityTab.tsx` | Settings surface |
| `src/app/api/recovery/_lib.ts` | HMAC tokens, rate limits, delivery providers |
| `src/app/api/recovery/send-otp/route.ts` | POST (send code) + GET (mode probe) |
| `src/app/api/recovery/verify-otp/route.ts` | POST (verify code → ticket) |
