'use client';
import { useEffect } from 'react';
import { Icons } from '@/components/Common';
import type { Toast } from '@/types';

export default function Toaster({ toastQueue, dismissToast, dismissAllToasts, pauseToast, resumeToast }: {
  toastQueue: Toast[];
  dismissToast: (_id: number) => void;
  dismissAllToasts: () => void;
  pauseToast?: (_id: number) => void;
  resumeToast?: (_id: number) => void;
}) {
  useEffect(() => {
    if (!pauseToast || !resumeToast) return;
    const queue = toastQueue;
    const onBlur = () => queue.forEach(t => pauseToast(t.id));
    const onFocus = () => queue.forEach(t => resumeToast(t.id));
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [toastQueue, pauseToast, resumeToast]);

  return (
<div className="fixed bottom-6 right-6 z-[var(--z-toast)] flex flex-col gap-3 animate-fade-in toast-overlay" aria-live="polite" aria-atomic="true">
{toastQueue.length > 1 && (
  <button
    type="button"
    onClick={dismissAllToasts}
    className="self-end text-xs font-semibold text-muted-foreground hover:text-foreground bg-card border border-border rounded-md px-2.5 py-1 shadow-md hover:bg-accent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    aria-label="Dismiss all toasts"
  >
    Dismiss all ({toastQueue.length})
  </button>
)}
{toastQueue.map(t => (
<div
  key={t.id}
  role={t.type === 'error' ? 'alert' : 'status'}
  onMouseEnter={pauseToast ? () => pauseToast(t.id) : undefined}
  onMouseLeave={resumeToast ? () => resumeToast(t.id) : undefined}
  onFocus={pauseToast ? () => pauseToast(t.id) : undefined}
  onBlur={resumeToast ? () => resumeToast(t.id) : undefined}
  className={`px-6 py-4 rounded-xl shadow-2xl flex items-center gap-3 font-semibold text-sm border-2 backdrop-blur-md ${t.type === 'error' ? 'bg-[var(--sb-danger)] text-[var(--sb-danger-foreground)] border-[var(--sb-danger)]' : t.type === 'success' ? 'bg-[var(--sb-success)] text-[var(--sb-success-foreground)] border-[var(--sb-success)]' : t.type === 'warning' ? 'bg-[var(--sb-warning)] text-[var(--sb-warning-foreground)] border-[var(--sb-warning)]' : t.type === 'info' ? 'bg-[var(--sb-info)] text-[var(--sb-info-foreground)] border-[var(--sb-info)]' : 'bg-[var(--secondary)] text-secondary-foreground border-border'}`}>
{t.type === 'error' ? <Icons.AlertCircle size={18} className="text-[color-mix(in_oklch,var(--sb-danger-foreground)_80%,transparent)]" /> : t.type === 'success' ? <Icons.Check size={18} className="text-[color-mix(in_oklch,var(--sb-success-foreground)_80%,transparent)]" /> : t.type === 'warning' ? <Icons.AlertCircle size={18} className="text-[color-mix(in_oklch,var(--sb-warning-foreground)_80%,transparent)]" /> : t.type === 'info' ? <Icons.CircleInfo size={18} className="text-[color-mix(in_oklch,var(--sb-info-foreground)_80%,transparent)]" /> : <Icons.Sparkles size={18} className="text-foreground/80" />}
<span className="flex-1">{t.message}</span>

{t.retryAction && (
  <button
    type="button"
    onClick={() => { const fn = t.retryAction; dismissToast(t.id); try { fn!(); } catch(_e) {  } }}
    className={`ml-3 text-xs underline focus:outline-none focus-visible:ring-2 focus-visible:ring-current/60 rounded px-1 ${t.type === 'error' ? 'hover:text-[var(--sb-danger-foreground)]' : 'hover:opacity-80'}`}
    aria-label={t.retryLabel || 'Retry'}
  >
    {t.retryLabel || 'Retry'}
  </button>
)}
{t.persistent && (
  <button
    type="button"
    onClick={() => dismissToast(t.id)}
    className="ml-3 text-xs underline hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/60 rounded px-1"
    aria-label="Dismiss"
  >
    Dismiss
  </button>
)}
{t.undoAction && (
  <button
    type="button"
    onClick={() => { const fn = t.undoAction; dismissToast(t.id); try { fn!(); } catch(_e) {  } }}
    className="ml-3 bg-foreground/15 hover:bg-foreground/25 text-foreground text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/60"
    aria-label={t.undoLabel || 'Undo'}
  >
    {t.undoLabel || 'Undo'}
  </button>
)}
</div>
))}
</div>
  );
}
