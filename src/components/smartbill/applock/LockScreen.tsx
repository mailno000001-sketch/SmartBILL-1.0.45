'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { isRecoveryConfigured, maskContact } from '@/services/appLock';
import { useAppLockStore } from '../useAppLockStore';
import RecoveryFlow from './RecoveryFlow';

export default function LockScreen({ integrityBlocked = false }: { integrityBlocked?: boolean }) {
  const status = useAppLockStore((s) => s.status);
  const config = useAppLockStore((s) => s.config);
  const verifying = useAppLockStore((s) => s.verifying);
  const attemptUnlock = useAppLockStore((s) => s.attemptUnlock);
  const refresh = useAppLockStore((s) => s.refresh);

  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [inRecovery, setInRecovery] = useState(false);
  const [now, setNow] = useState(Date.now());
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!inRecovery) inputRef.current?.focus();
  }, [inRecovery]);

  const lockoutSec = config?.lockoutUntil ? Math.max(0, Math.ceil((config.lockoutUntil - now) / 1000)) : 0;
  const lockedOut = lockoutSec > 0;
  const hasRecovery = isRecoveryConfigured(config);
  const contact = config?.recovery?.contact;

  const handleUnlock = useCallback(async () => {
    if (!password || verifying || lockedOut) return;
    const result = await attemptUnlock(password);
    if (result.ok) {
      return;
    }
    setPassword('');
    setError(result.error || 'Incorrect password.');
    inputRef.current?.focus();
  }, [attemptUnlock, lockedOut, password, verifying]);

  if (integrityBlocked) {
    const clock = new Date(now).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    return (
      <div
        className="h-full w-full flex items-center justify-center p-4 overflow-y-auto"
        style={{
          background:
              'radial-gradient(1200px 600px at 20% -10%, color-mix(in oklch, var(--primary) 12%, var(--background)), var(--background) 70%)',
        }}
        role="alertdialog"
        aria-label="SmartBILL encrypted data without lock settings"
      >
        <div className="w-full max-w-md">
          <div className="card p-6 sm:p-8 shadow-2xl animate-fade-in space-y-6">
            <div className="flex flex-col items-center text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center shadow-sm">
                <i className="fa-solid fa-shield-halved text-2xl text-primary" aria-hidden="true"></i>
              </div>
              <div className="space-y-1">
                <h1 className="text-xl font-bold text-foreground tracking-tight">SmartBILL is locked</h1>
                <p className="text-sm text-muted-foreground">
                  Your data is encrypted · <span className="tabular-nums font-semibold text-foreground">{clock}</span>
                </p>
              </div>
            </div>
            <p className="text-sm text-foreground leading-relaxed" role="alert">
              Your data is encrypted, but the lock settings on this device are missing or damaged.
              Restore from a backup, or restore the lock settings.
            </p>
            <div className="rounded-lg bg-secondary/50 border border-border p-4 space-y-2 text-xs text-muted-foreground">
              <p className="flex items-start gap-2">
                <i className="fa-solid fa-box-archive mt-0.5 text-primary" aria-hidden="true"></i>
                <span>
                  Restore from a backup: your SmartBILL backup file (Settings → Backups) contains the full
                  companies + registers data. The restore flow lives in the app's Settings panel — reinstall
                  the lock settings or restore the backup from a working device/profile first.
                </span>
              </p>
              <p className="flex items-start gap-2">
                <i className="fa-solid fa-key mt-0.5 text-primary" aria-hidden="true"></i>
                <span>
                  Restore the lock settings: bring back the browser profile (or the <code>smartbill_app_lock_v1</code>
                  lock configuration) that had the App Lock enabled, then reload — the password will unlock
                  your existing encrypted data.
                </span>
              </p>
              <p className="flex items-start gap-2">
                <i className="fa-solid fa-circle-exclamation mt-0.5 text-[var(--sb-warning-ink,#a16207)]" aria-hidden="true"></i>
                <span>
                  Nothing was changed: writes to your encrypted data are blocked while this message shows,
                  so the data stays exactly as it is on disk.
                </span>
              </p>
            </div>
          </div>

          <p className="text-center text-xs text-muted-foreground mt-4">
            <i className="fa-solid fa-lock mr-1" aria-hidden="true"></i>
            App Lock · offline-first · your billing data never leaves this device
          </p>
        </div>
      </div>
    );
  }

  if (status !== 'locked') return null;

  const clock = new Date(now).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  return (
    <div
      className="h-full w-full flex items-center justify-center p-4 overflow-y-auto"
      style={{
        background:
          'radial-gradient(1200px 600px at 20% -10%, color-mix(in oklch, var(--primary) 12%, var(--background)), var(--background) 70%)',
      }}
      role="alertdialog"
      aria-label="SmartBILL is locked"
    >
      <div className="w-full max-w-md">
        <div className="card p-6 sm:p-8 shadow-2xl animate-fade-in space-y-6">

          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center shadow-sm">
              <i className="fa-solid fa-file-invoice-dollar text-2xl text-primary" aria-hidden="true"></i>
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-bold text-foreground tracking-tight">SmartBILL is locked</h1>
              <p className="text-sm text-muted-foreground">
                Enter your password to unlock · <span className="tabular-nums font-semibold text-foreground">{clock}</span>
              </p>
            </div>
          </div>

          {inRecovery && config ? (
            <RecoveryFlow
              config={config}
              onCancel={() => {
                setInRecovery(false);
                setError('');
              }}
            />
          ) : (
            <>

              <div className="space-y-2">
                <label htmlFor="lock-password" className="text-sm font-semibold text-foreground">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="lock-password"
                    ref={inputRef}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleUnlock();
                    }}
                    placeholder="Enter app password"
                    aria-describedby={error ? 'lock-error' : 'lock-hint'}
                    aria-invalid={!!error}
                    disabled={lockedOut}
                    className="input-field h-11 pr-11 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    tabIndex={-1}
                  >
                    <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true"></i>
                  </button>
                </div>
                {error && (
                  <p id="lock-error" className="text-sm text-destructive flex items-center gap-1.5" role="alert">
                    <i className="fa-solid fa-circle-exclamation text-xs" aria-hidden="true"></i>
                    {error}
                  </p>
                )}
                {lockedOut && !error && (
                  <p className="text-sm text-destructive flex items-center gap-1.5" role="alert">
                    <i className="fa-solid fa-hourglass-half text-xs" aria-hidden="true"></i>
                    Too many failed attempts — retry in{' '}
                    <span className="tabular-nums font-bold">{Math.floor(lockoutSec / 60)}:{String(lockoutSec % 60).padStart(2, '0')}</span>
                  </p>
                )}
              </div>

              <button
                type="button"
                className="btn-primary h-11 w-full text-sm inline-flex items-center justify-center gap-2"
                onClick={handleUnlock}
                disabled={!password || verifying || lockedOut}
              >
                {verifying ? (
                  <>
                    <i className="fa-solid fa-circle-notch animate-spin" aria-hidden="true"></i>
                    Verifying…
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-unlock" aria-hidden="true"></i>
                    Unlock
                  </>
                )}
              </button>

              {hasRecovery && contact ? (
                <div className="text-center space-y-1">
                  <button
                    type="button"
                    className="text-sm text-primary hover:underline font-semibold"
                    onClick={() => {
                      setInRecovery(true);
                      setError('');
                      setPassword('');
                    }}
                  >
                    Forgot password?
                  </button>
                  <p className="text-xs text-muted-foreground">
                    A code goes to your registered {contact.type === 'phone' ? 'phone' : 'email'} ({maskContact(contact.type, contact.value)}),
                    then your security questions reset it.
                  </p>
                </div>
              ) : (
                <p id="lock-hint" className="text-xs text-center text-muted-foreground">
                  <i className="fa-solid fa-shield-halved mr-1" aria-hidden="true"></i>
                  Your data stays on this device. Password recovery is not configured — without the password the app
                  cannot be unlocked on this device.
                </p>
              )}
            </>
          )}
        </div>

        <p className="text-center text-xs text-muted-foreground mt-4">
          <i className="fa-solid fa-lock mr-1" aria-hidden="true"></i>
          App Lock · offline-first · your billing data never leaves this device
        </p>
      </div>
    </div>
  );
}
