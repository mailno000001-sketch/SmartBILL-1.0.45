'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAppShellStore } from './useAppShellStore';
import { LOCAL_STORAGE_KEYS } from '@/constants';

const TOUR_KEY = LOCAL_STORAGE_KEYS.TOUR_DISMISSED;

type Step = {
  icon: string;
  iconTint: string;
  title: string;
  body: string;
  accent: string;
};

const STEPS: Step[] = [
  {
    icon: 'table-columns',
    iconTint: 'bg-primary',
    title: 'Welcome to SmartBILL',
    body: 'Your intelligent, desktop-style invoice manager. Create GST invoices, scan bills with AI, track payments, manage parties, products, expenses, vouchers, and accounting — all in one polished workspace. Let\u2019s take a quick tour.',
    accent: 'from-primary to-primary/70',
  },
  {
    icon: 'plus',
    iconTint: 'bg-primary',
    title: 'Create invoices in seconds',
    body: 'Click \u201cNew Invoice\u201d (or press Ctrl+N) to open the editor. Add line items with HSN, qty, price, CGST/SGST/IGST \u2014 totals, discounts, TCS, round-off and amount-in-words are computed automatically. Save with Ctrl+S.',
    accent: 'from-primary to-primary/70',
  },
  {
    icon: 'book-open',
    iconTint: 'bg-[var(--sb-info)]',
    title: 'Sales Register & GST Compliance',
    body: 'The Sales Register tracks every invoice with quick-filter chips, saved views, and bulk actions. Generate GSTR-1, GSTR-3B, GSTR-2B reconciliation, GSTR-9/9C, e-Invoice (IRN), and e-Way Bills \u2014 all from the GST & Compliance section in the sidebar.',
    accent: 'from-[var(--sb-info)] to-[color-mix(in_oklch,var(--sb-info)_70%,transparent)]',
  },
  {
    icon: 'wand-magic-sparkles',
    iconTint: 'bg-[var(--sb-info)]',
    title: 'AI Smart Scanner',
    body: 'Upload one or many invoice photos/PDFs and let AI extract every field \u2014 parties, line items, taxes \u2014 into editable drafts. Add your API keys in Settings to enable it.',
    accent: 'from-[var(--sb-info)] to-[color-mix(in_oklch,var(--sb-info)_70%,transparent)]',
  },
  {
    icon: 'bolt',
    iconTint: 'bg-[var(--sb-warning)]',
    title: 'Command Palette (Ctrl+K)',
    body: 'Press Ctrl+K anywhere to jump to any page, search your invoices/parties/products, and re-open recently viewed invoices \u2014 all without touching the mouse. Press ? to see all keyboard shortcuts. Use Alt+\u2190 to go back to the previous panel.',
    accent: 'from-[var(--sb-warning)] to-[color-mix(in_oklch,var(--sb-warning)_70%,transparent)]',
  },
  {
    icon: 'palette',
    iconTint: 'bg-secondary',
    title: 'Make it yours',
    body: 'Choose from 6 themes — Light, Dark, Grayscale, System, Windows 98 (Classic), and Windows XP (Luna) — in Settings \u2192 Preferences (or toggle dark/light instantly with Ctrl+Shift+L). \u201cSystem\u201d auto-detects your OS preference. 20 accent colors and 12 text styles personalize the look further, a warmth slider tunes the white point, and Ctrl+= / Ctrl+\u2212 / Ctrl+0 zoom the interface text (paddings and spacing scale with it). Pin or unpin the sidebar with Ctrl+B. Everything you create auto-saves to this browser.',
    accent: 'from-secondary to-secondary/70',
  },
];

export default function WelcomeTour() {
  const setTourOpen = useAppShellStore((s) => s.setTourOpen);
  const navigate = useAppShellStore((s) => s.navigate);
  const [step, setStep] = useState(0);
  const [closing, setClosing] = useState(false);
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const close = useCallback(() => {
    try {
      window.localStorage.setItem(TOUR_KEY, '1');
    } catch {
    }
    setClosing(true);
    if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    closeTimeoutRef.current = setTimeout(() => setTourOpen(false), 180);
  }, [setTourOpen]);

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
      if (navTimeoutRef.current) clearTimeout(navTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setStep((s) => Math.min(s + 1, STEPS.length - 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStep((s) => Math.max(s - 1, 0));
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [close]);

  const isLast = step === STEPS.length - 1;
  const s = STEPS[step];

  const handleNext = () => {
    if (isLast) {
      close();
    } else {
      setStep((p) => Math.min(p + 1, STEPS.length - 1));
    }
  };

  const handleFinishAndGo = (tab: string) => {
    close();
    if (navigate) {
      if (navTimeoutRef.current) clearTimeout(navTimeoutRef.current);
      navTimeoutRef.current = setTimeout(() => navigate(tab), 220);
    }
  };

  return (
    <div
      className={`absolute inset-0 z-[var(--z-overlay)] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm modal-backdrop ${closing ? 'opacity-0' : 'animate-fade-in'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-tour-title"
      onClick={close}
    >
      <div
        className="bg-card rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-border pointer-events-auto"
        onClick={(e) => e.stopPropagation()}
      >

        <div className={`tour-hero relative h-28 bg-gradient-to-br ${s.accent} flex items-center justify-center overflow-hidden`}>
          <div className="absolute -right-8 -top-8 w-32 h-32 rounded-full bg-white/15 blur-2xl"></div>
          <div className="absolute -left-6 -bottom-10 w-28 h-28 rounded-full bg-black/10 blur-2xl"></div>
          <span className="tour-hero-plate relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-card shadow-lg">
            <i className={`fa-solid fa-${s.icon} text-2xl text-foreground`} aria-hidden="true"></i>
          </span>

          <button
            type="button"
            onClick={close}
            className="tour-skip absolute top-3 right-3 text-foreground hover:text-foreground bg-foreground/15 hover:bg-foreground/25 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors shadow-sm border border-foreground/20"
            aria-label="Skip tour"
          >
            <i className="fa-solid fa-xmark mr-1" aria-hidden="true"></i>Skip
          </button>

          <span className="tour-step-chip absolute top-3 left-3 text-foreground text-xs font-bold tracking-widest uppercase bg-foreground/15 rounded-md px-2 py-1 tabular-nums">
            {step + 1} / {STEPS.length}
          </span>
        </div>

        <div className="p-6">
          <h1 id="welcome-tour-title" className="text-xl font-bold text-foreground tracking-tight mb-2">{s.title}</h1>
          <p className="text-sm text-muted-foreground font-medium leading-6">{s.body}</p>

          <div className="tour-step-dots flex items-center justify-center gap-1 my-5">
            {STEPS.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setStep(i)}
                aria-label={`Go to step ${i + 1}`}
                aria-current={i === step ? 'step' : undefined}
                className="p-2 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className={`block rounded-full transition-all ${i === step ? 'w-7 h-1.5 bg-primary' : 'w-1.5 h-1.5 bg-muted hover:bg-muted-foreground/50'}`} />
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep((p) => Math.max(p - 1, 0))}
              disabled={step === 0}
              className="tour-back text-sm font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50 disabled:cursor-not-allowed disabled:text-muted-foreground/50 transition-colors px-2 py-2 min-h-[40px]"
            >
              <i className="fa-solid fa-arrow-left mr-1.5 text-xs" aria-hidden="true"></i>
              Back
            </button>

            <div className="flex items-center gap-2">

              {isLast && (
                <>
                  <button
                    type="button"
                    onClick={() => handleFinishAndGo('scan')}
                    className="text-xs font-semibold text-[var(--sb-info-ink)] hover:text-[color-mix(in_oklch,var(--sb-info)_80%,transparent)] bg-[var(--sb-info-soft)] hover:bg-[color-mix(in_oklch,var(--sb-info-soft)_80%,transparent)] border border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)] rounded-lg px-3 py-2 transition-colors flex items-center"
                  >
                    <i className="fa-solid fa-wand-magic-sparkles mr-1.5 text-xs" aria-hidden="true"></i>
                    Try Scanner
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFinishAndGo('edit')}
                    className="text-xs font-semibold text-primary hover:text-primary/80 bg-primary/10 hover:bg-primary/20 border border-primary/20 rounded-lg px-3 py-2 transition-colors flex items-center"
                  >
                    <i className="fa-solid fa-plus mr-1.5 text-xs" aria-hidden="true"></i>
                    New Invoice
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleNext}
                className="btn-primary text-sm py-2 px-5"
              >
                {isLast ? (
                  <>
                    <i className="fa-solid fa-check mr-2 text-xs" aria-hidden="true"></i>
                    Get started
                  </>
                ) : (
                  <>
                    Next
                    <i className="fa-solid fa-arrow-right ml-2 text-xs" aria-hidden="true"></i>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function isTourDismissed(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(TOUR_KEY) === '1';
  } catch {
    return true;
  }
}
