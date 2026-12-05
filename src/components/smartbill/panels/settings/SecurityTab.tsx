'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Modal, ThemedSelect } from '@/components/Common';
import {
  AUTO_LOCK_OPTIONS,
  MIN_SECURITY_QUESTIONS,
  SECURITY_QUESTION_OPTIONS,
  type RecoveryContactType,
  validateContact,
  validateNewPassword,
  validateSecurityAnswer,
  normalizeContact,
} from '@/services/appLock';
import { useAppLockStore, appLockDisplay } from '../../useAppLockStore';

interface SecurityTabProps {
  showToast: (_msg: string, _type?: string, _opts?: { persistent?: boolean }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  logAction: (_action: 'CREATE' | 'UPDATE' | 'DELETE', _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
}

type ModalKind = 'enable' | 'changePassword' | 'disable' | 'recovery' | null;

const IS_PRODUCTION_BUILD = process.env.NODE_ENV === 'production';

const RELAY_MODE_LABEL: Record<string, string> = {
  smtp: 'Email (SMTP relay configured)',
  twilio: 'SMS (Twilio configured)',
  webhook: 'Webhook gateway configured',
  simulated: IS_PRODUCTION_BUILD
    ? 'Unavailable on this installation (no provider + no relay secret)'
    : 'Demo delivery (no provider configured)',
};

function RecoveryFormFields(props: {
  contactType: RecoveryContactType;
  setContactType: (_t: RecoveryContactType) => void;
  contactValue: string;
  setContactValue: (_v: string) => void;
  q1Id: string;
  setQ1Id: (_v: string) => void;
  q1Answer: string;
  setQ1Answer: (_v: string) => void;
  q2Id: string;
  setQ2Id: (_v: string) => void;
  q2Answer: string;
  setQ2Answer: (_v: string) => void;
}) {
  const {
    contactType, setContactType, contactValue, setContactValue,
    q1Id, setQ1Id, q1Answer, setQ1Answer,
    q2Id, setQ2Id, q2Answer, setQ2Answer,
  } = props;
  const questionOptions = useMemo(() => SECURITY_QUESTION_OPTIONS.map((q) => (
    <option key={q.id} value={q.id}>{q.question}</option>
  )), []);
  return (
    <div className="space-y-4">

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-foreground">Recovery contact (receives the one-time code)</legend>
        <div className="flex gap-2">
          <ThemedSelect
            id="recovery-contact-type"
            value={contactType}
            onChange={(e) => setContactType(e.target.value as RecoveryContactType)}
            className="input-field h-10 text-sm w-32 cursor-pointer shadow-none border-border"
            aria-label="Recovery contact type"
          >
            <option value="email">Email</option>
            <option value="phone">Phone</option>
          </ThemedSelect>
          <input
            type="text"
            className="input-field h-10 text-sm flex-1"
            value={contactValue}
            onChange={(e) => setContactValue(e.target.value)}
            placeholder={contactType === 'email' ? 'name@example.com' : '+91 98765 43210'}
            aria-label={contactType === 'email' ? 'Recovery email address' : 'Recovery phone number'}
            autoComplete={contactType === 'email' ? 'email' : 'tel'}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          The only online step in recovery — a 6-digit code is relayed here. Your billing data never leaves this device.
        </p>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-foreground">Security questions ({MIN_SECURITY_QUESTIONS} required — the offline backup factor)</legend>
        <div className="space-y-2">
          <ThemedSelect
            id="recovery-q1"
            value={q1Id}
            onChange={(e) => setQ1Id(e.target.value)}
            className="input-field h-10 text-sm cursor-pointer shadow-none border-border"
            aria-label="First security question"
          >
            {questionOptions}
          </ThemedSelect>
          <input
            type="text"
            className="input-field h-10 text-sm"
            value={q1Answer}
            onChange={(e) => setQ1Answer(e.target.value)}
            placeholder="Your answer"
            aria-label="Answer to the first security question"
            autoComplete="off"
          />
        </div>
        <div className="space-y-2">
          <ThemedSelect
            id="recovery-q2"
            value={q2Id}
            onChange={(e) => setQ2Id(e.target.value)}
            className="input-field h-10 text-sm cursor-pointer shadow-none border-border"
            aria-label="Second security question"
          >
            {questionOptions}
          </ThemedSelect>
          <input
            type="text"
            className="input-field h-10 text-sm"
            value={q2Answer}
            onChange={(e) => setQ2Answer(e.target.value)}
            placeholder="Your answer"
            aria-label="Answer to the second security question"
            autoComplete="off"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Answers are case/spacing-insensitive and stored only as salted hashes on this device. Questions alone can
          never unlock the app — the emailed/SMSED code is always required first.
        </p>
      </fieldset>
    </div>
  );
}

export default function SecurityTab({ showToast, logAction }: SecurityTabProps) {
  const status = useAppLockStore((s) => s.status);
  const config = useAppLockStore((s) => s.config);
  const enableLock = useAppLockStore((s) => s.enableLock);
  const disableLock = useAppLockStore((s) => s.disableLock);
  const changeLockPassword = useAppLockStore((s) => s.changeLockPassword);
  const updateRecovery = useAppLockStore((s) => s.updateRecovery);
  const updateAutoLockMinutes = useAppLockStore((s) => s.updateAutoLockMinutes);
  const lockNow = useAppLockStore((s) => s.lockNow);

  const display = appLockDisplay(config);
  const enabled = status !== 'disabled' && display.enabled;

  const [modal, setModal] = useState<ModalKind>(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const emptyForm = {
    password: '',
    confirmPassword: '',
    currentPassword: '',
    contactType: 'email' as RecoveryContactType,
    contactValue: '',
    q1Id: SECURITY_QUESTION_OPTIONS[0].id,
    q1Answer: '',
    q2Id: SECURITY_QUESTION_OPTIONS[1].id,
    q2Answer: '',
  };
  const [form, setForm] = useState(emptyForm);
  const set = <K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const [relayMode, setRelayMode] = useState<string>('');
  const [relayUnavailable, setRelayUnavailable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/recovery/send-otp')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { deliveryMode?: string; unavailable?: boolean } | null) => {
        if (!cancelled && data?.deliveryMode) {
          setRelayMode(data.deliveryMode);
          setRelayUnavailable(!!data.unavailable);
        }
      })
      .catch(() => {
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const otpRecoveryUnavailable = relayUnavailable || (IS_PRODUCTION_BUILD && relayMode === 'simulated');

  const openModal = (kind: ModalKind) => {
    setForm(emptyForm);
    setFormError('');
    setModal(kind);
  };

  const handleEnable = useCallback(async () => {
    const pwError = validateNewPassword(form.password);
    if (pwError) return setFormError(pwError);
    if (form.password !== form.confirmPassword) return setFormError('The passwords do not match.');
    let recovery = null;
    if (form.contactValue.trim() || form.q1Answer.trim() || form.q2Answer.trim()) {
      const contact = { type: form.contactType, value: normalizeContact(form.contactType, form.contactValue) };
      const contactError = validateContact(form.contactType, contact.value);
      if (contactError) return setFormError(contactError);
      if (form.q1Id === form.q2Id) return setFormError('Pick two different security questions.');
      const a1Error = validateSecurityAnswer(form.q1Answer);
      if (a1Error) return setFormError(`First answer: ${a1Error}`);
      const a2Error = validateSecurityAnswer(form.q2Answer);
      if (a2Error) return setFormError(`Second answer: ${a2Error}`);
      const q1 = SECURITY_QUESTION_OPTIONS.find((q) => q.id === form.q1Id);
      const q2 = SECURITY_QUESTION_OPTIONS.find((q) => q.id === form.q2Id);
      if (!q1 || !q2) return setFormError('Pick two security questions.');
      recovery = {
        contact,
        questions: [
          { id: q1.id, question: q1.question, answer: form.q1Answer },
          { id: q2.id, question: q2.question, answer: form.q2Answer },
        ],
      };
    }
    setBusy(true);
    setFormError('');
    try {
      const { buildRecoveryPayload } = await import('@/services/appLock');
      const payload = recovery
        ? await buildRecoveryPayload({ contact: recovery.contact, questions: recovery.questions })
        : null;
      const recoveryAnswers = recovery
        ? Object.fromEntries(recovery.questions.map((q) => [q.id, q.answer]))
        : undefined;
      const result = await enableLock({ password: form.password, recovery: payload, recoveryAnswers, autoLockMinutes: 0 });
      if (!result.ok) {
        setFormError(result.error || 'Could not enable the lock.');
        return;
      }
      setModal(null);
      showToast(
        payload
          ? 'App Lock enabled with password recovery.' +
              (otpRecoveryUnavailable
                ? ' NOTE: OTP delivery is not available on this installation — if you forget the password, the encrypted data can be recovered only from a backup.'
                : '')
          : 'App Lock enabled. Tip: set up password recovery now — without it a forgotten password cannot be recovered on this device.' +
              (otpRecoveryUnavailable
                ? ' NOTE: OTP delivery is not available on this installation — a forgotten password leaves backup restore as the only recovery path.'
                : ''),
        'success',
      );
      logAction('CREATE', 'AppLock', 'app-lock', 'App Lock', payload ? 'enabled with recovery' : 'enabled without recovery');
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not enable the lock.');
    } finally {
      setBusy(false);
    }
  }, [enableLock, form, logAction, otpRecoveryUnavailable, showToast]);

  const handleChangePassword = useCallback(async () => {
    const pwError = validateNewPassword(form.password);
    if (pwError) return setFormError(pwError);
    if (form.password !== form.confirmPassword) return setFormError('The new passwords do not match.');
    setBusy(true);
    try {
      const result = await changeLockPassword(form.currentPassword, form.password);
      if (!result.ok) {
        setFormError(result.error || 'Could not change the password.');
        return;
      }
      setModal(null);
      showToast('App password changed.', 'success');
      logAction('UPDATE', 'AppLock', 'app-lock', 'App Lock', 'password changed');
    } finally {
      setBusy(false);
    }
  }, [changeLockPassword, form, logAction, showToast]);

  const handleDisable = useCallback(async () => {
    if (!form.password) return setFormError('Enter the current password to disable the lock.');
    setBusy(true);
    try {
      const result = await disableLock(form.password);
      if (!result.ok) {
        setFormError(result.error || 'Could not disable the lock.');
        return;
      }
      setModal(null);
      showToast('App Lock disabled.', 'success');
      logAction('DELETE', 'AppLock', 'app-lock', 'App Lock', 'disabled');
    } finally {
      setBusy(false);
    }
  }, [disableLock, form, logAction, showToast]);

  const handleRecovery = useCallback(async () => {
    if (!form.password) return setFormError('Enter the current password to change recovery settings.');
    const contact = { type: form.contactType, value: normalizeContact(form.contactType, form.contactValue) };
    const contactError = validateContact(form.contactType, contact.value);
    if (contactError) return setFormError(contactError);
    if (form.q1Id === form.q2Id) return setFormError('Pick two different security questions.');
    const a1Error = validateSecurityAnswer(form.q1Answer);
    if (a1Error) return setFormError(`First answer: ${a1Error}`);
    const a2Error = validateSecurityAnswer(form.q2Answer);
    if (a2Error) return setFormError(`Second answer: ${a2Error}`);
    const q1 = SECURITY_QUESTION_OPTIONS.find((q) => q.id === form.q1Id);
    const q2 = SECURITY_QUESTION_OPTIONS.find((q) => q.id === form.q2Id);
    if (!q1 || !q2) return setFormError('Pick two security questions.');
    setBusy(true);
    setFormError('');
    try {
      const { buildRecoveryPayload } = await import('@/services/appLock');
      const payload = await buildRecoveryPayload({
        contact,
        questions: [
          { id: q1.id, question: q1.question, answer: form.q1Answer },
          { id: q2.id, question: q2.question, answer: form.q2Answer },
        ],
      });
      const result = await updateRecovery(form.password, payload, {
        [q1.id]: form.q1Answer,
        [q2.id]: form.q2Answer,
      });
      if (!result.ok) {
        setFormError(result.error || 'Could not update recovery settings.');
        return;
      }
      setModal(null);
      showToast('Password recovery settings updated.', 'success');
      logAction('UPDATE', 'AppLock', 'app-lock', 'App Lock', 'recovery settings updated');
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not update recovery settings.');
    } finally {
      setBusy(false);
    }
  }, [form, logAction, showToast, updateRecovery]);

  const handleAutoLockChange = useCallback((minutes: number) => {
    updateAutoLockMinutes(minutes);
    const label = AUTO_LOCK_OPTIONS.find((o) => o.value === minutes)?.label ?? `${minutes} min`;
    showToast(`Auto-lock ${label === 'Never' ? 'disabled' : label.toLowerCase()}.`, 'success');
    logAction('UPDATE', 'AppLock', 'app-lock', 'App Lock', `auto-lock ${label}`);
  }, [logAction, showToast, updateAutoLockMinutes]);

  return (
    <div className="space-y-5">

      <section className="card p-4 sm:p-5 space-y-4" aria-labelledby="applock-heading">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 shrink-0">
              <i className="fa-solid fa-shield-halved text-primary" aria-hidden="true"></i>
            </span>
            <div>
              <h3 id="applock-heading" className="font-bold text-foreground flex items-center gap-2">
                App Lock
                <span className={`text-xs px-2 py-0.5 rounded-md font-bold uppercase tracking-wider border ${enabled ? 'badge-success' : 'bg-secondary text-muted-foreground border-border'}`}>
                  {enabled ? 'Enabled' : 'Off'}
                </span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {enabled
                  ? 'The app asks for this password every time it opens.'
                  : 'Require a password every time the app opens — protects against unauthorised use.'}
              </p>
            </div>
          </div>
          {enabled ? (
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" className="btn-secondary h-9 px-3 text-sm" onClick={() => { lockNow(); showToast('Locked. The password is required to continue.', 'success'); }}>
                <i className="fa-solid fa-lock mr-1.5" aria-hidden="true"></i>Lock now
              </button>
              <button type="button" className="btn-secondary h-9 px-3 text-sm" onClick={() => openModal('changePassword')}>
                <i className="fa-solid fa-key mr-1.5" aria-hidden="true"></i>Change password
              </button>
              <button type="button" className="btn-danger h-9 px-3 text-sm" onClick={() => openModal('disable')}>
                <i className="fa-solid fa-lock-open mr-1.5" aria-hidden="true"></i>Disable
              </button>
            </div>
          ) : (
            <button type="button" className="btn-primary h-9 px-4 text-sm" onClick={() => openModal('enable')}>
              <i className="fa-solid fa-lock mr-1.5" aria-hidden="true"></i>Enable App Lock
            </button>
          )}
        </div>

        {enabled && (
          <div className="flex items-center gap-3 flex-wrap border-t border-border pt-3">
            <label htmlFor="autolock-select" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Auto-lock when idle:
            </label>
            <ThemedSelect
              id="autolock-select"
              value={String(display.autoLockMinutes)}
              onChange={(e) => handleAutoLockChange(parseInt(e.target.value, 10) || 0)}
              className="input-field h-9 text-sm w-44 cursor-pointer shadow-none border-border"
            >
              {AUTO_LOCK_OPTIONS.map((o) => (
                <option key={o.value} value={String(o.value)}>{o.label}</option>
              ))}
            </ThemedSelect>
            <span className="text-xs text-muted-foreground">Unsaved work stays put — it is just hidden behind the lock.</span>
          </div>
        )}
      </section>

      <section className="card p-4 sm:p-5 space-y-4" aria-labelledby="recovery-heading">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-secondary/60 border border-border shrink-0">
              <i className="fa-solid fa-life-ring text-muted-foreground" aria-hidden="true"></i>
            </span>
            <div>
              <h3 id="recovery-heading" className="font-bold text-foreground flex items-center gap-2">
                Password Recovery
                {!enabled && <span className="text-xs px-2 py-0.5 rounded-md font-bold uppercase tracking-wider bg-secondary text-muted-foreground border border-border">Needs App Lock</span>}
                {enabled && (
                  <span className={`text-xs px-2 py-0.5 rounded-md font-bold uppercase tracking-wider border ${display.hasRecovery ? 'badge-success' : 'badge-warning'}`}>
                    {display.hasRecovery ? 'Configured' : 'Not set up'}
                  </span>
                )}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                OTP to your registered contact + security questions — used from the lock screen&apos;s &quot;Forgot password?&quot;.
              </p>
            </div>
          </div>
          {enabled && (
            <button type="button" className="btn-secondary h-9 px-3 text-sm" onClick={() => openModal('recovery')}>
              {display.hasRecovery ? 'Change recovery settings' : 'Set up recovery'}
            </button>
          )}
        </div>

        {!enabled && (
          <p className="text-sm text-muted-foreground border-t border-border pt-3">
            Enable App Lock first — recovery settings apply to the lock password.
          </p>
        )}

        {enabled && !display.hasRecovery && (
          <div className="rounded-lg border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] bg-[color-mix(in_oklch,var(--sb-warning)_10%,transparent)] p-3 text-xs text-foreground space-y-1">
            <p className="font-bold">
              <i className="fa-solid fa-triangle-exclamation mr-1.5 text-[var(--sb-warning)]" aria-hidden="true"></i>
              No recovery configured
            </p>
            <p className="text-muted-foreground">
              If you forget the password it cannot be recovered on this device — you would need to reset browser data and
              restore from your latest backup. Add a recovery contact to avoid that.
            </p>
          </div>
        )}

        {enabled && display.hasRecovery && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-border pt-3 text-sm">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Recovery contact</div>
              <div className="font-semibold text-foreground mt-0.5 break-all">{display.contactMasked || '—'}</div>
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Security questions</div>
              <div className="font-semibold text-foreground mt-0.5">{display.questionCount} configured</div>
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Code delivery</div>
              <div className="font-semibold text-foreground mt-0.5" title={relayMode ? RELAY_MODE_LABEL[relayMode] : undefined}>
                {relayMode ? RELAY_MODE_LABEL[relayMode] ?? relayMode : 'Checking relay…'}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="card p-4 sm:p-5 space-y-3" aria-labelledby="recovery-how-heading">
        <h3 id="recovery-how-heading" className="font-bold text-foreground flex items-center gap-2">
          <i className="fa-solid fa-circle-info text-muted-foreground" aria-hidden="true"></i>
          How &quot;Forgot password?&quot; works
        </h3>
        <ol className="text-sm text-muted-foreground space-y-2 list-decimal list-inside">
          <li>
            <span className="text-foreground font-semibold">One-time code (online step).</span> A 6-digit code is sent to
            your registered email/phone by the app&apos;s built-in relay. This is the ONLY part that needs internet — your
            billing data never leaves this device.
          </li>
          <li>
            <span className="text-foreground font-semibold">Security questions (offline factor).</span> Your saved
            questions are answered and checked locally against salted hashes. They are a second check, never the only
            one — guessable answers alone can&apos;t unlock anything.
          </li>
          <li>
            <span className="text-foreground font-semibold">Set a new password</span> — the app unlocks immediately.
          </li>
        </ol>
        {enabled && display.hasRecovery && (relayMode === 'simulated' || relayUnavailable) && (
          <p className="text-xs text-[var(--sb-warning-ink)] dark:text-muted-foreground rounded-lg border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] bg-[color-mix(in_oklch,var(--sb-warning)_10%,transparent)] p-3">
            <i className="fa-solid fa-flask mr-1.5" aria-hidden="true"></i>
            {IS_PRODUCTION_BUILD || relayUnavailable ? (
              <>
                <strong>OTP recovery isn&apos;t available on this installation</strong> — no email/SMS provider (and no
                relay secret) is configured, so the one-time code cannot reach you. If the password is forgotten, the
                encrypted data can be recovered <strong>only from a backup</strong> (or by answering the security
                questions offline, when a data-key escrow exists). Keep regular backups.
              </>
            ) : (
              <>
                The relay currently runs in <strong>demo delivery</strong> — no SMTP/Twilio/webhook is configured, so
                codes are shown on the lock screen instead of being emailed. Configure{' '}
                <span className="font-mono">RECOVERY_SMTP_*</span> / <span className="font-mono">RECOVERY_TWILIO_*</span>{' '}
                / <span className="font-mono">RECOVERY_WEBHOOK_URL</span> in <span className="font-mono">.env</span>{' '}
                for real delivery.
              </>
            )}
          </p>
        )}
      </section>

      <Modal open={modal === 'enable'} onClose={() => setModal(null)} title="Enable App Lock" maxWidth="lg">
        <div className="p-5 space-y-5">
          <div className="space-y-2">
            <label htmlFor="enable-pw" className="text-sm font-semibold text-foreground">App password</label>
            <input id="enable-pw" type="password" autoComplete="new-password" className="input-field h-10 text-sm" value={form.password} onChange={(e) => set('password', e.target.value)} />
            <label htmlFor="enable-pw2" className="text-sm font-semibold text-foreground">Confirm password</label>
            <input id="enable-pw2" type="password" autoComplete="new-password" className="input-field h-10 text-sm" value={form.confirmPassword} onChange={(e) => set('confirmPassword', e.target.value)} />
            <p className="text-xs text-muted-foreground">At least 8 characters with a letter and a number. Asked every time the app opens.</p>
          </div>
          <div className="border-t border-border pt-4 space-y-1">
            <p className="text-sm font-semibold text-foreground">Password recovery (recommended)</p>
            <p className="text-xs text-muted-foreground mb-3">
              Fill this in to enable &quot;Forgot password?&quot; — leave everything blank to skip for now.
            </p>
            <RecoveryFormFields
              contactType={form.contactType} setContactType={(v) => set('contactType', v)}
              contactValue={form.contactValue} setContactValue={(v) => set('contactValue', v)}
              q1Id={form.q1Id} setQ1Id={(v) => set('q1Id', v)} q1Answer={form.q1Answer} setQ1Answer={(v) => set('q1Answer', v)}
              q2Id={form.q2Id} setQ2Id={(v) => set('q2Id', v)} q2Answer={form.q2Answer} setQ2Answer={(v) => set('q2Answer', v)}
            />
          </div>
          {formError && <p className="text-sm text-destructive" role="alert">{formError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary h-10 px-4 text-sm" onClick={() => setModal(null)} disabled={busy}>Cancel</button>
            <button type="button" className="btn-primary h-10 px-4 text-sm inline-flex items-center gap-2" onClick={handleEnable} disabled={busy}>
              {busy && <i className="fa-solid fa-circle-notch animate-spin" aria-hidden="true"></i>}
              Enable lock
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={modal === 'changePassword'} onClose={() => setModal(null)} title="Change App Password" maxWidth="sm">
        <div className="p-5 space-y-4">
          <div className="space-y-2">
            <label htmlFor="cp-current" className="text-sm font-semibold text-foreground">Current password</label>
            <input id="cp-current" type="password" autoComplete="current-password" className="input-field h-10 text-sm" value={form.currentPassword} onChange={(e) => set('currentPassword', e.target.value)} />
            <label htmlFor="cp-new" className="text-sm font-semibold text-foreground">New password</label>
            <input id="cp-new" type="password" autoComplete="new-password" className="input-field h-10 text-sm" value={form.password} onChange={(e) => set('password', e.target.value)} />
            <label htmlFor="cp-new2" className="text-sm font-semibold text-foreground">Confirm new password</label>
            <input id="cp-new2" type="password" autoComplete="new-password" className="input-field h-10 text-sm" value={form.confirmPassword} onChange={(e) => set('confirmPassword', e.target.value)} />
            <p className="text-xs text-muted-foreground">At least 8 characters with a letter and a number.</p>
          </div>
          {formError && <p className="text-sm text-destructive" role="alert">{formError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary h-10 px-4 text-sm" onClick={() => setModal(null)} disabled={busy}>Cancel</button>
            <button type="button" className="btn-primary h-10 px-4 text-sm inline-flex items-center gap-2" onClick={handleChangePassword} disabled={busy}>
              {busy && <i className="fa-solid fa-circle-notch animate-spin" aria-hidden="true"></i>}
              Change password
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={modal === 'disable'} onClose={() => setModal(null)} title="Disable App Lock" maxWidth="sm" role="alertdialog">
        <div className="p-5 space-y-4">
          <p className="text-sm text-muted-foreground">
            The app will no longer ask for a password when it opens. Enter the current password to confirm.
          </p>
          <div className="space-y-2">
            <label htmlFor="disable-pw" className="text-sm font-semibold text-foreground">Current password</label>
            <input id="disable-pw" type="password" autoComplete="current-password" className="input-field h-10 text-sm" value={form.password} onChange={(e) => set('password', e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleDisable(); }} />
          </div>
          {formError && <p className="text-sm text-destructive" role="alert">{formError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary h-10 px-4 text-sm" onClick={() => setModal(null)} disabled={busy}>Cancel</button>
            <button type="button" className="btn-danger h-10 px-4 text-sm inline-flex items-center gap-2" onClick={handleDisable} disabled={busy}>
              {busy && <i className="fa-solid fa-circle-notch animate-spin" aria-hidden="true"></i>}
              Disable lock
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={modal === 'recovery'} onClose={() => setModal(null)} title="Password Recovery Settings" maxWidth="lg">
        <div className="p-5 space-y-5">
          <div className="space-y-2">
            <label htmlFor="recovery-pw" className="text-sm font-semibold text-foreground">Current app password</label>
            <input id="recovery-pw" type="password" autoComplete="current-password" className="input-field h-10 text-sm" value={form.password} onChange={(e) => set('password', e.target.value)} />
            <p className="text-xs text-muted-foreground">Changing recovery settings re-verifies your identity.</p>
          </div>
          <RecoveryFormFields
            contactType={form.contactType} setContactType={(v) => set('contactType', v)}
            contactValue={form.contactValue} setContactValue={(v) => set('contactValue', v)}
            q1Id={form.q1Id} setQ1Id={(v) => set('q1Id', v)} q1Answer={form.q1Answer} setQ1Answer={(v) => set('q1Answer', v)}
            q2Id={form.q2Id} setQ2Id={(v) => set('q2Id', v)} q2Answer={form.q2Answer} setQ2Answer={(v) => set('q2Answer', v)}
          />
          {formError && <p className="text-sm text-destructive" role="alert">{formError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary h-10 px-4 text-sm" onClick={() => setModal(null)} disabled={busy}>Cancel</button>
            <button type="button" className="btn-primary h-10 px-4 text-sm inline-flex items-center gap-2" onClick={handleRecovery} disabled={busy}>
              {busy && <i className="fa-solid fa-circle-notch animate-spin" aria-hidden="true"></i>}
              Save recovery settings
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
