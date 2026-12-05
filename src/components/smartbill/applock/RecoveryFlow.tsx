'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  type AppLockConfig,
  maskContact,
  securityQuestionText,
  validateNewPassword,
  verifySecurityAnswers,
} from '@/services/appLock';
import { useAppLockStore } from '../useAppLockStore';

type RecoveryStep = 'request' | 'otp' | 'questions' | 'reset' | 'done';

interface SendOtpResponse {
  ok: boolean;
  requestId?: string;
  expiresAt?: number;
  deliveryMode?: 'smtp' | 'twilio' | 'webhook' | 'simulated';
  devCode?: string;
  error?: string;
  attemptsLeft?: number;
}

interface VerifyOtpResponse {
  ok: boolean;
  ticket?: string;
  ticketExpiresAt?: number;
  error?: string;
  attemptsLeft?: number;
}

const RESEND_COOLDOWN_SEC = 60;
const MAX_QUESTION_ATTEMPTS = 3;

export interface RecoveryFlowProps {
  config: AppLockConfig;
  onCancel: () => void;
}

function fmtSec(totalSec: number): string {
  const s = Math.max(0, totalSec);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export default function RecoveryFlow({ config, onCancel }: RecoveryFlowProps) {
  const contact = config.recovery?.contact;
  const questions = config.recovery?.questions ?? [];
  const completeRecovery = useAppLockStore((s) => s.completeRecovery);

  const [step, setStep] = useState<RecoveryStep>('request');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [isOnline, setIsOnline] = useState(true);
  const [resendIn, setResendIn] = useState(0);

  const [requestId, setRequestId] = useState('');
  const [otpExpiresAt, setOtpExpiresAt] = useState(0);
  const [deliveryMode, setDeliveryMode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [code, setCode] = useState('');

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [questionAttemptsLeft, setQuestionAttemptsLeft] = useState(MAX_QUESTION_ATTEMPTS);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (typeof navigator === 'undefined') return undefined;
    const update = () => setIsOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      setResendIn((r) => Math.max(0, r - 1));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const otpRemainingSec = otpExpiresAt > 0 ? Math.ceil((otpExpiresAt - now) / 1000) : 0;

  const stepRequest = useCallback(async () => {
    if (!contact || !isOnline || busy) return;
    setBusy(true);
    setError('');
    try {
      const resp = await fetch('/api/recovery/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactType: contact.type, contact: contact.value }),
      });
      const data = (await resp.json()) as SendOtpResponse;
      if (!resp.ok || !data.ok || !data.requestId) {
        setError(data.error || 'Could not send the code. Try again in a moment.');
        return;
      }
      setRequestId(data.requestId);
      setOtpExpiresAt(data.expiresAt ?? Date.now() + 10 * 60_000);
      setDeliveryMode(data.deliveryMode ?? '');
      setDevCode(data.devCode ?? '');
      setCode('');
      setResendIn(RESEND_COOLDOWN_SEC);
      setStep('otp');
    } catch {
      setError('Could not reach the recovery relay — check your internet connection.');
    } finally {
      setBusy(false);
    }
  }, [contact, isOnline, busy]);

  const stepVerifyOtp = useCallback(async () => {
    if (busy) return;
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from your ' + (contact?.type === 'phone' ? 'phone.' : 'email.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const resp = await fetch('/api/recovery/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, code }),
      });
      const data = (await resp.json()) as VerifyOtpResponse;
      if (resp.status === 429 || data.error === 'Too many incorrect codes. Send a new code and try again.') {
        setError('Too many incorrect codes. Request a new code.');
        return;
      }
      if (!resp.ok || !data.ok || !data.ticket) {
        const left = typeof data.attemptsLeft === 'number' ? ` (${data.attemptsLeft} attempts left)` : '';
        setError((data.error || 'Incorrect code.') + left);
        return;
      }
      if (questions.length >= 1) {
        setAnswers({});
        setError('');
        setStep('questions');
      } else {
        setStep('reset');
      }
    } catch {
      setError('Could not reach the recovery relay — check your internet connection.');
    } finally {
      setBusy(false);
    }
  }, [busy, code, contact, questions.length, requestId]);

  const stepVerifyQuestions = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const ok = await verifySecurityAnswers(config, answers);
      if (ok) {
        setStep('reset');
        setError('');
        return;
      }
      const left = questionAttemptsLeft - 1;
      setQuestionAttemptsLeft(left);
      if (left <= 0) {
        setStep('request');
        setQuestionAttemptsLeft(MAX_QUESTION_ATTEMPTS);
        setRequestId('');
        setCode('');
        setError('Too many incorrect answers. The recovery was reset — start again.');
        return;
      }
      setError(`Incorrect answer(s). ${left} attempt${left === 1 ? '' : 's'} left.`);
    } finally {
      setBusy(false);
    }
  }, [answers, busy, config, questionAttemptsLeft]);

  const stepReset = useCallback(async () => {
    if (busy) return;
    const pwError = validateNewPassword(newPassword);
    if (pwError) {
      setError(pwError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await completeRecovery(newPassword, answers);
      if (!result.ok) {
        setError(result.error || 'Could not set the new password.');
        return;
      }
      setStep('done');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not set the new password.');
    } finally {
      setBusy(false);
    }
  }, [answers, busy, completeRecovery, confirmPassword, newPassword]);

  const stepLabel: Record<RecoveryStep, string> = {
    request: 'Step 1 of 4 — Verify your identity',
    otp: 'Step 2 of 4 — Enter the code',
    questions: 'Step 3 of 4 — Security questions',
    reset: 'Step 4 of 4 — Set a new password',
    done: 'Recovery complete',
  };
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (step === 'otp') codeInputRef.current?.focus();
  }, [step]);

  if (!contact) {
    return (
      <div className="w-full max-w-md mx-auto text-center space-y-4">
        <p className="text-sm text-destructive" role="alert">
          No recovery contact is configured on this device.
        </p>
        <button type="button" className="btn-secondary h-9 px-4 text-sm" onClick={onCancel}>
          Back to unlock
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto space-y-4">
      <div className="text-center space-y-1">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{stepLabel[step]}</p>
        {step === 'request' && (
          <h2 className="text-lg font-bold text-foreground">Password recovery</h2>
        )}
      </div>

      {step === 'request' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-card p-4 space-y-2">
            <p className="text-sm text-foreground">
              A one-time code will be sent to your registered{' '}
              {contact.type === 'phone' ? 'phone number' : 'email address'}:
            </p>
            <p className="text-sm font-bold text-foreground break-all">
              <i className={`fa-solid ${contact.type === 'phone' ? 'fa-mobile-screen' : 'fa-envelope'} mr-2 text-primary`} aria-hidden="true"></i>
              {maskContact(contact.type, contact.value)}
            </p>
            <p className="text-xs text-muted-foreground">
              This is the only step that needs internet — your billing data never leaves this device.
            </p>
          </div>
          {!isOnline && (
            <div className="rounded-lg border border-border bg-secondary/40 p-3 text-xs text-muted-foreground" role="alert">
              <i className="fa-solid fa-wifi mr-1.5" aria-hidden="true"></i>
              You are offline. Connect to the internet to receive the code.
            </div>
          )}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary h-10 px-4 text-sm flex-1 inline-flex items-center justify-center gap-2"
              onClick={stepRequest}
              disabled={busy || !isOnline}
            >
              {busy ? <i className="fa-solid fa-circle-notch animate-spin" aria-hidden="true"></i> : <i className="fa-solid fa-paper-plane" aria-hidden="true"></i>}
              {busy ? 'Sending code…' : 'Send code'}
            </button>
            <button type="button" className="btn-secondary h-10 px-4 text-sm" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {step === 'otp' && (
        <div className="space-y-4">
          {deliveryMode === 'simulated' && devCode && (
            <div className="rounded-lg border border-border bg-secondary/40 p-3 text-xs space-y-1" role="status">
              <p className="font-bold text-foreground">
                <i className="fa-solid fa-flask mr-1.5 text-[var(--sb-warning)]" aria-hidden="true"></i>
                Demo delivery (no email/SMS provider configured on this relay)
              </p>
              <p className="text-muted-foreground">
                Your code: <span className="font-mono font-bold text-foreground tracking-widest">{devCode}</span>
                {' '}— configure SMTP / Twilio / webhook in <span className="font-mono">.env</span> for real delivery.
              </p>
            </div>
          )}
          <div className="space-y-2">
            <label htmlFor="recovery-otp" className="text-sm font-semibold text-foreground">
              6-digit code {otpRemainingSec > 0 ? <span className="text-muted-foreground font-normal">(expires in {fmtSec(otpRemainingSec)})</span> : null}
            </label>
            <input
              id="recovery-otp"
              ref={codeInputRef}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => { if (e.key === 'Enter') stepVerifyOtp(); }}
              placeholder="••••••"
              aria-describedby={error ? 'recovery-error' : undefined}
              className="input-field h-11 text-center text-lg font-mono tracking-[0.5em]"
            />
          </div>
          {error && <p className="text-sm text-destructive" role="alert" id="recovery-error">{error}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn-primary h-10 px-4 text-sm flex-1 inline-flex items-center justify-center gap-2" onClick={stepVerifyOtp} disabled={busy || otpRemainingSec <= 0}>
              {busy ? <i className="fa-solid fa-circle-notch animate-spin" aria-hidden="true"></i> : <i className="fa-solid fa-circle-check" aria-hidden="true"></i>}
              Verify code
            </button>
            <button
              type="button"
              className="btn-secondary h-10 px-4 text-sm"
              onClick={stepRequest}
              disabled={busy || resendIn > 0 || !isOnline}
              title={resendIn > 0 ? `Resend available in ${resendIn}s` : 'Send a new code'}
            >
              {resendIn > 0 ? `Resend (${resendIn}s)` : 'Resend'}
            </button>
          </div>
          {otpRemainingSec <= 0 && (
            <p className="text-xs text-muted-foreground">This code has expired — request a new one.</p>
          )}
          <button type="button" className="text-xs text-muted-foreground hover:text-foreground underline" onClick={onCancel}>
            Back to unlock
          </button>
        </div>
      )}

      {step === 'questions' && (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Code verified. Now answer your security questions (offline check — {questionAttemptsLeft} attempt{questionAttemptsLeft === 1 ? '' : 's'} left).
          </p>
          <div className="space-y-3">
            {questions.map((q, idx) => (
              <div key={q.id} className="space-y-1.5">
                <label htmlFor={`sq-${q.id}`} className="text-sm font-semibold text-foreground">
                  {idx + 1}. {securityQuestionText(q)}
                </label>
                <input
                  id={`sq-${q.id}`}
                  type="text"
                  autoComplete="off"
                  value={answers[q.id] ?? ''}
                  onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                  className="input-field h-10 text-sm"
                  aria-describedby={error ? 'recovery-error' : undefined}
                />
              </div>
            ))}
          </div>
          {error && <p className="text-sm text-destructive" role="alert" id="recovery-error">{error}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn-primary h-10 px-4 text-sm flex-1 inline-flex items-center justify-center gap-2" onClick={stepVerifyQuestions} disabled={busy}>
              {busy ? <i className="fa-solid fa-circle-notch animate-spin" aria-hidden="true"></i> : <i className="fa-solid fa-shield-halved" aria-hidden="true"></i>}
              Verify answers
            </button>
            <button type="button" className="btn-secondary h-10 px-4 text-sm" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {step === 'reset' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground">
            <i className="fa-solid fa-circle-check mr-1.5 text-[var(--sb-success)]" aria-hidden="true"></i>
            Identity verified (code + security answers). Choose a new password.
          </div>
          <div className="space-y-1.5">
            <label htmlFor="recovery-new-password" className="text-sm font-semibold text-foreground">New password</label>
            <input
              id="recovery-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="input-field h-10 text-sm"
              aria-describedby="recovery-password-hint"
            />
            <p id="recovery-password-hint" className="text-xs text-muted-foreground">At least 8 characters with a letter and a number.</p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="recovery-confirm-password" className="text-sm font-semibold text-foreground">Confirm new password</label>
            <input
              id="recovery-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') stepReset(); }}
              className="input-field h-10 text-sm"
            />
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <button type="button" className="btn-primary h-10 px-4 text-sm w-full inline-flex items-center justify-center gap-2" onClick={stepReset} disabled={busy}>
            {busy ? <i className="fa-solid fa-circle-notch animate-spin" aria-hidden="true"></i> : <i className="fa-solid fa-key" aria-hidden="true"></i>}
            Set new password &amp; unlock
          </button>
        </div>
      )}

      {step === 'done' && (
        <div className="space-y-4 text-center">
          <i className="fa-solid fa-circle-check text-3xl text-[var(--sb-success)]" aria-hidden="true"></i>
          <p className="text-sm text-foreground">Password updated — unlocking…</p>
        </div>
      )}
    </div>
  );
}
