'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

export interface DateInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: string;
  onChange: (_iso: string) => void;
  max?: string;
  min?: string;
}

function isoToDmY(iso: string): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatDmY(digits: string): string {
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
}

function isValidDmy(d: number, mo: number, y: number): boolean {
  if (mo < 1 || mo > 12) return false;
  if (d < 1 || d > 31) return false;
  if (y < 1900 || y > 2100) return false;
  const test = new Date(y, mo - 1, d);
  return test.getDate() === d && test.getMonth() === mo - 1 && test.getFullYear() === y;
}

function parseDmY(display: string): { d: number; m: number; y: number } | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(display.trim());
  if (!m) return null;
  return { d: parseInt(m[1], 10), m: parseInt(m[2], 10), y: parseInt(m[3], 10) };
}

const toIso = (y: number, m: number, d: number): string =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DOW_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const DCAL_EST_HEIGHT = 336;

export function DateInput({
  value,
  onChange,
  onBlur,
  max,
  min,
  className,
  placeholder,
  disabled,
  'aria-invalid': ariaInvalid,
  ...rest
}: DateInputProps) {
  const [display, setDisplay] = useState(() => isoToDmY(value || ''));
  const [touched, setTouched] = useState(false);
  const [prevValue, setPrevValue] = useState(value || '');
  if ((value || '') !== prevValue) {
    setPrevValue(value || '');
    const external = isoToDmY(value || '');
    const parsed = parseDmY(display);
    const same = external === display || (!external && !parsed);
    if (!same) setDisplay(external);
  }

  const parsed = parseDmY(display);
  let invalid = false;
  let outOfRange = false;
  if (parsed) {
    if (!isValidDmy(parsed.d, parsed.m, parsed.y)) invalid = true;
    else {
      const iso = toIso(parsed.y, parsed.m, parsed.d);
      if (max && iso > max) outOfRange = true;
      if (min && iso < min) outOfRange = true;
    }
  } else if (display.trim() !== '' && touched) {
    invalid = true;
  }
  const hasError = invalid || outOfRange;

  const smartYearDigitsRef = useRef<string | null>(null);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const [view, setView] = useState(() => {
    const p = parseDmY(isoToDmY(value || '')) || null;
    const now = new Date();
    return p ? { y: p.y, m: p.m } : { y: now.getFullYear(), m: now.getMonth() + 1 };
  });
  const [rovingIso, setRovingIso] = useState<string>('');
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number } | null>(null);

  const todayIso = (() => {
    const t = new Date();
    return toIso(t.getFullYear(), t.getMonth() + 1, t.getDate());
  })();

  const closeCalendar = useCallback((refocus = false) => {
    setCalOpen(false);
    setPos(null);
    if (refocus) inputRef.current?.focus();
  }, []);

  const openCalendar = useCallback(() => {
    if (disabled) return;
    const p = parseDmY(display);
    const valid = p && isValidDmy(p.d, p.m, p.y) ? p : null;
    const now = new Date();
    const vy = valid ? valid.y : now.getFullYear();
    const vm = valid ? valid.m : now.getMonth() + 1;
    setView({ y: vy, m: vm });
    setRovingIso(valid ? toIso(vy, vm, valid.d) : toIso(vy, vm, now.getDate()));
    const rect = inputRef.current?.getBoundingClientRect();
    if (rect && typeof document !== 'undefined') {
      const below = window.innerHeight - rect.bottom - 8;
      const flip = below < DCAL_EST_HEIGHT && rect.top - 8 > below;
      setPos({
        left: rect.left,
        top: flip ? undefined : rect.bottom + 4,
        bottom: flip ? window.innerHeight - rect.top + 4 : undefined,
      });
    }
    setCalOpen(true);
  }, [disabled, display]);

  useEffect(() => {
    if (!calOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      const t = ev.target as Node | null;
      if (
        t &&
        wrapRef.current?.contains(t) === false &&
        popRef.current?.contains(t) === false
      ) {
        closeCalendar();
      }
    };
    const onScroll = (ev: Event) => {
      const t = ev.target;
      if (t instanceof Node && popRef.current?.contains(t)) return;
      closeCalendar();
    };
    const onResize = () => closeCalendar();
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [calOpen, closeCalendar]);

  useEffect(() => {
    if (!calOpen || !rovingIso) return;
    const el = popRef.current?.querySelector<HTMLButtonElement>(
      `[data-date="${rovingIso}"]`,
    );
    el?.focus();
  }, [calOpen, rovingIso]);

  const pickDay = useCallback((iso: string) => {
    setTouched(true);
    onChange(iso);
    closeCalendar(true);
  }, [onChange, closeCalendar]);

  const moveRoving = useCallback((days: number, months: number) => {
    const base = rovingIso ? rovingIso : todayIso;
    const [by, bm, bd] = base.split('-').map(Number);
    if (!isValidDmy(bd, bm, by)) return;
    if (months !== 0) {
      const target = new Date(by, bm - 1 + months, 1);
      const dim = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
      target.setDate(Math.min(bd, dim));
      const ny = target.getFullYear();
      const nm = target.getMonth() + 1;
      const nd = target.getDate();
      if (ny < 1900 || ny > 2100) return;
      setView({ y: ny, m: nm });
      setRovingIso(toIso(ny, nm, nd));
    } else if (days !== 0) {
      const d = new Date(by, bm - 1, bd);
      d.setDate(d.getDate() + days);
      const ny = d.getFullYear();
      const nm = d.getMonth() + 1;
      const nd = d.getDate();
      if (ny < 1900 || ny > 2100) return;
      setView({ y: ny, m: nm });
      setRovingIso(toIso(ny, nm, nd));
    }
  }, [rovingIso, todayIso]);

  const handleCalendarKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        closeCalendar(true);
        break;
      case 'ArrowLeft':
        e.preventDefault(); moveRoving(-1, 0); break;
      case 'ArrowRight':
        e.preventDefault(); moveRoving(1, 0); break;
      case 'ArrowUp':
        e.preventDefault(); moveRoving(-7, 0); break;
      case 'ArrowDown':
        e.preventDefault(); moveRoving(7, 0); break;
      case 'PageUp':
        e.preventDefault(); moveRoving(0, -1); break;
      case 'PageDown':
        e.preventDefault(); moveRoving(0, 1); break;
      case 'Home': {
        e.preventDefault();
        setRovingIso(toIso(view.y, view.m, 1));
        break;
      }
      case 'End': {
        e.preventDefault();
        const dim = new Date(view.y, view.m, 0).getDate();
        setRovingIso(toIso(view.y, view.m, dim));
        break;
      }
      case 'Tab':
        closeCalendar();
        break;
    }
  }, [closeCalendar, moveRoving, view]);

  const handleChange = (raw: string) => {
    setTouched(true);
    const isoPaste = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw.trim());
    if (isoPaste) {
      const iso = `${isoPaste[1]}-${isoPaste[2].padStart(2, '0')}-${isoPaste[3].padStart(2, '0')}`;
      const dmy = isoToDmY(iso);
      setDisplay(dmy);
      onChange(dmy ? iso : '');
      return;
    }
    const prevDigits = display.replace(/\D/g, '');
    let digits = raw.replace(/\D/g, '');
    const smart = smartYearDigitsRef.current;
    if (smart !== null && digits.length > 8 && digits.startsWith(smart)) {
      digits = smart + digits.slice(8);
    }
    smartYearDigitsRef.current = null;
    digits = digits.slice(0, 8);
    if (digits.length === 6 && prevDigits.length <= 5) {
      const d = parseInt(digits.slice(0, 2), 10);
      const mo = parseInt(digits.slice(2, 4), 10);
      const yy = parseInt(digits.slice(4, 6), 10);
      const y = yy < 70 ? 2000 + yy : 1900 + yy;
      if (isValidDmy(d, mo, y)) {
        const expanded = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${y}`;
        setDisplay(expanded);
        onChange(`${y}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`);
        smartYearDigitsRef.current = digits;
        return;
      }
    }
    const formatted = formatDmY(digits);
    setDisplay(formatted);
    const p = parseDmY(formatted);
    if (p && isValidDmy(p.d, p.m, p.y)) {
      onChange(toIso(p.y, p.m, p.d));
    } else {
      onChange('');
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setTouched(true);
    const p = parseDmY(display);
    if (display.trim() !== '' && (!p || !isValidDmy(p.d, p.m, p.y))) {
      setDisplay(isoToDmY(value || ''));
      if (value) onChange(value);
    }
    onBlur?.(e);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      if (!calOpen) openCalendar();
    } else if (e.key === 'Escape' && calOpen) {
      e.preventDefault();
      closeCalendar();
    }
  };

  const grid = (() => {
    const firstDow = new Date(view.y, view.m - 1, 1).getDay(); 
    const daysInMonth = new Date(view.y, view.m, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return cells;
  })();

  const selectedIso = (() => {
    const p = parseDmY(display);
    return p && isValidDmy(p.d, p.m, p.y) ? toIso(p.y, p.m, p.d) : '';
  })();

  return (
    <div ref={wrapRef} className="dcal-wrap relative w-full">
      <input
        {...rest}
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={display}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleInputKeyDown}
        placeholder={placeholder ?? 'dd/mm/yyyy'}
        maxLength={10}
        min={min}
        max={max}
        aria-invalid={hasError || ariaInvalid || undefined}
        title={outOfRange ? `Date must be between ${isoToDmY(min || '') || '—'} and ${isoToDmY(max || '') || '—'}` : rest.title}
        className={cn(
          'input-field dcal-input',
          hasError && 'border-destructive focus:border-destructive',
          className,
        )}
      />
      <button
        type="button"
        className="dcal-btn"
        aria-label="Open calendar"
        aria-haspopup="dialog"
        aria-expanded={calOpen}
        disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
        onClick={() => (calOpen ? closeCalendar() : openCalendar())}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && calOpen) {
            e.preventDefault();
            closeCalendar(true);
          }
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      </button>

      {calOpen && pos && createPortal(
        <div
          ref={popRef}
          className="dcal-pop"
          role="dialog"
          aria-label="Choose date"
          style={{ position: 'fixed', top: pos.top, bottom: pos.bottom, left: pos.left }}
          onKeyDown={handleCalendarKeyDown}
          onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button[data-date]')) e.preventDefault(); }}
        >
          <div className="dcal-head">
            <button type="button" className="dcal-nav" aria-label="Previous month" onClick={() => moveRoving(0, -1)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><polyline points="15 18 9 12 15 6" /></svg>
            </button>
            <span className="dcal-label" aria-live="polite">{MONTH_NAMES[view.m - 1]} {view.y}</span>
            <button type="button" className="dcal-nav" aria-label="Next month" onClick={() => moveRoving(0, 1)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><polyline points="9 18 15 12 9 6" /></svg>
            </button>
          </div>
          <div className="dcal-dows" aria-hidden="true">
            {DOW_LABELS.map((d) => (<span key={d} className="dcal-dow">{d}</span>))}
          </div>
          <div className="dcal-grid" role="grid" aria-label={`${MONTH_NAMES[view.m - 1]} ${view.y}`}>
            {grid.map((d, i) => {
              if (d === null) return <span key={`b${i}`} className="dcal-day dcal-blank" aria-hidden="true" />;
              const iso = toIso(view.y, view.m, d);
              const out = (min && iso < min) || (max && iso > max);
              return (
                <button
                  key={iso}
                  type="button"
                  role="gridcell"
                  data-date={iso}
                  className={cn(
                    'dcal-day',
                    iso === selectedIso && 'is-selected',
                    iso === todayIso && 'is-today',
                  )}
                  aria-selected={iso === selectedIso}
                  aria-disabled={out || undefined}
                  tabIndex={-1}
                  disabled={out || undefined}
                  onClick={() => pickDay(iso)}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="dcal-foot">
            <button type="button" className="dcal-foot-btn" onClick={() => pickDay(todayIso)}>Today</button>
            <button type="button" className="dcal-foot-btn" onClick={() => { setTouched(true); setDisplay(''); onChange(''); closeCalendar(true); }}>Clear</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

export default DateInput;
