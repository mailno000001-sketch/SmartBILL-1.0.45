'use client';
import type React from 'react';
import { useState, useEffect } from 'react';
import { useAppShellStore } from '../../useAppShellStore';
import { applyTheme, applyAccent, isAccentSupported, ACCENT_OPTIONS, DEFAULT_ACCENT } from '@/utils/theme';
import { warmthToOklch } from '@/utils/color-temp';
import { setFontScale } from '@/utils/ui-utils';
import {
  TEXT_STYLES,
  DEFAULT_TEXT_STYLE,
  applyTextStyle,
} from '@/utils/textStyles';
import { Toggle } from '@/components/Common';
import { LOCAL_STORAGE_KEYS } from '@/constants';
import ThemedSelect from '@/components/Common/ThemedSelect';

type FontSizeKey = 'small' | 'medium' | 'large' | 'xl';
type ShowToast = (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;

export interface PreferencesTabProps {
  darkMode: boolean;
  setDarkMode: (_v: boolean | ((_p: boolean) => boolean)) => void;
  animationsEnabled: boolean;
  setAnimationsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: ShowToast;
  fontSize: FontSizeKey;
  setFontSize: React.Dispatch<React.SetStateAction<FontSizeKey>>;
  smoothScroll: boolean;
  setSmoothScroll: React.Dispatch<React.SetStateAction<boolean>>;
  animationSpeed: string;
  setAnimationSpeed: React.Dispatch<React.SetStateAction<string>>;
}

type ThemeChoice = 'system' | 'light' | 'dark' | 'grayscale' | 'win98' | 'winxp';

const THEME_OPTIONS: Array<{ key: ThemeChoice; label: string; icon: string; desc: string; swatchStyle: React.CSSProperties }> = [
  { key: 'system', label: 'System', icon: 'fa-circle-half-stroke', desc: 'Follow OS', swatchStyle: { background: 'linear-gradient(135deg, #fef3c7 0%, #334155 100%)', color: '#64748b' } },
  { key: 'light', label: 'Light', icon: 'fa-sun', desc: 'Warm soothing', swatchStyle: { background: '#fffbeb', color: '#d97706' } },
  { key: 'dark', label: 'Dark', icon: 'fa-moon', desc: 'Deep charcoal', swatchStyle: { background: '#0f172a', color: '#cbd5e1' } },
  { key: 'grayscale', label: 'Grayscale', icon: 'fa-circle-half-stroke', desc: 'Black & white', swatchStyle: { background: '#ffffff', color: '#4d4d4d', border: '1px solid #d4d4d4' } },
  { key: 'win98', label: 'Windows 98', icon: 'fa-window-restore', desc: 'Classic retro', swatchStyle: { background: '#000080', color: '#ffffff', border: '1px solid #808080' } },
  { key: 'winxp', label: 'Windows XP', icon: 'fa-window-maximize', desc: 'Luna blue', swatchStyle: { background: 'linear-gradient(180deg, #3a93ff 0%, #0058e6 100%)', color: '#ffffff', border: '1px solid #003c74' } },
];

export default function PreferencesTab(props: PreferencesTabProps) {
  const {
    setDarkMode,
    animationsEnabled, setAnimationsEnabled,
    showToast,
    fontSize, setFontSize,
    smoothScroll, setSmoothScroll,
    animationSpeed, setAnimationSpeed,
  } = props;

  const [themePref, setThemePref] = useState<ThemeChoice>(() => {
    if (typeof window === 'undefined') return 'system';
    try { return (localStorage.getItem(LOCAL_STORAGE_KEYS.THEME_PREF) as ThemeChoice) || 'system'; } catch { return 'system'; }
  });

  useEffect(() => {
    const resync = () => {
      try {
        const stored = localStorage.getItem(LOCAL_STORAGE_KEYS.THEME_PREF) as ThemeChoice | null;
        if (stored && stored !== themePref) setThemePref(stored);
      } catch {  }
    };
    const observer = new MutationObserver(resync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('storage', resync);
    return () => {
      observer.disconnect();
      window.removeEventListener('storage', resync);
    };
  }, [themePref]);

  const [warmth, setWarmth] = useState<number>(() => {
    if (typeof window === 'undefined') return 50;
    try { const v = parseInt(localStorage.getItem(LOCAL_STORAGE_KEYS.WARMTH) || '50', 10); return isNaN(v) ? 50 : Math.max(0, Math.min(100, v)); } catch { return 50; }
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const { hue, chroma } = warmthToOklch(warmth);
    document.documentElement.style.setProperty('--sb-warmth-hue', String(hue));
    document.documentElement.style.setProperty('--sb-warmth-chroma', String(chroma));
    const t = window.setTimeout(() => {
      try { localStorage.setItem(LOCAL_STORAGE_KEYS.WARMTH, String(warmth)); } catch {  }
    }, 300);
    return () => window.clearTimeout(t);
  }, [warmth]);

  const [accentKey, setAccentKey] = useState<string>(() => {
    if (typeof window === 'undefined') return DEFAULT_ACCENT;
    try { return localStorage.getItem(LOCAL_STORAGE_KEYS.ACCENT) || DEFAULT_ACCENT; } catch { return DEFAULT_ACCENT; }
  });

  const [textStyle, setTextStyle] = useState<string>(() => {
    if (typeof window === 'undefined') return DEFAULT_TEXT_STYLE;
    try { return localStorage.getItem(LOCAL_STORAGE_KEYS.TEXT_STYLE) || DEFAULT_TEXT_STYLE; } catch { return DEFAULT_TEXT_STYLE; }
  });

  const handleTextStyleChange = (key: string) => {
    const applied = applyTextStyle(key);
    if (!applied) return;
    setTextStyle(key);
    try { localStorage.setItem(LOCAL_STORAGE_KEYS.TEXT_STYLE, key); } catch {  }
    const opt = TEXT_STYLES.find((o) => o.key === key);
    showToast(`Text style set to ${opt?.label || key}.`);
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isAccentSupported(themePref)) {
      applyAccent(accentKey);
    } else {
      applyAccent(null);
    }
  }, [accentKey, themePref]);

  const handleThemeChange = (theme: ThemeChoice) => {
    setThemePref(theme);
    try { localStorage.setItem(LOCAL_STORAGE_KEYS.THEME_PREF, theme); } catch {  }
    applyTheme(theme);
    const html = document.documentElement;
    html.classList.add('theme-transitioning');
    window.setTimeout(() => html.classList.remove('theme-transitioning'), 500);
    const nextDark =
      theme === 'dark' ||
      (theme === 'system' &&
        typeof window !== 'undefined' &&
        !!window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    setDarkMode(nextDark);
    try {
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        const bg = getComputedStyle(document.body).backgroundColor;
        if (bg) meta.setAttribute('content', bg);
      }
    } catch {  }
  };

  const handleAccentChange = (key: string) => {
    setAccentKey(key);
    try { localStorage.setItem(LOCAL_STORAGE_KEYS.ACCENT, key); } catch {  }
    const html = document.documentElement;
    html.classList.add('theme-transitioning');
    window.setTimeout(() => html.classList.remove('theme-transitioning'), 500);
    const opt = ACCENT_OPTIONS.find((o) => o.key === key);
    showToast(`Accent color set to ${opt?.label || key}.`);
  };

  const isAccentAllowed = isAccentSupported(themePref);
  const isRetroTheme = themePref === 'win98' || themePref === 'winxp';
  const isDarkActive = themePref === 'dark' || (themePref === 'system' && typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const isLightVariant = !isDarkActive && !isRetroTheme;

return (
<>
<h3 className="text-lg font-semibold text-foreground mb-4 border-b border-border pb-2">Appearance</h3>
<div className="space-y-4 mb-6">

<div className="p-4 rounded-xl border border-border bg-muted">
  <div className="flex items-center gap-3 mb-3">
    <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-secondary shrink-0"><i className="fa-solid fa-palette text-sm" aria-hidden="true"></i></span>
    <div className="flex flex-col">
      <span className="font-semibold text-foreground text-sm leading-5">Theme</span>
      <span className="text-xs text-muted-foreground font-medium mt-0.5">Choose the workspace appearance. Press Ctrl+Shift+L to cycle.</span>
    </div>
  </div>

  <div className="flex flex-wrap gap-2 mt-2">
    {THEME_OPTIONS.map((opt) => {
      const isActive = themePref === opt.key;
      return (
        <button
          key={opt.key}
          type="button"
          onClick={() => { handleThemeChange(opt.key); showToast(`Theme set to ${opt.label}.`); }}
          className={`relative flex flex-col items-center justify-center gap-1.5 p-3 rounded-lg border text-center transition-all flex-1 min-w-[100px] ${isActive ? 'border-primary bg-primary/5 ring-1 ring-primary/30' : 'border-border hover:border-primary/40 hover:bg-secondary'}`}
          aria-pressed={isActive}
        >
          {isActive && (
            <i className="fa-solid fa-check text-primary text-xs leading-none absolute top-1.5 right-1.5" aria-hidden="true"></i>
          )}
          <span className="flex items-center justify-center w-8 h-8 rounded-full shrink-0" style={opt.swatchStyle}>
            <i className={`fa-solid ${opt.icon} text-xs`} aria-hidden="true"></i>
          </span>
          <span className="font-semibold text-foreground text-sm leading-5 text-center truncate w-full">{opt.label}</span>
          <span className="text-xs text-muted-foreground leading-4 text-center">{opt.desc}</span>
        </button>
      );
    })}
  </div>
</div>

{isAccentAllowed && (
<div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-border bg-muted">
  <div className="flex items-center gap-3 min-w-[200px] flex-1">
    <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-secondary shrink-0"><i className="fa-solid fa-droplet text-sm" aria-hidden="true"></i></span>
    <div className="flex flex-col flex-1">
      <span className="font-semibold text-foreground text-sm leading-5">Accent Color</span>
      <span className="text-xs text-muted-foreground font-medium mt-0.5">Replace the default emerald with any of {ACCENT_OPTIONS.length} colors — each option shows its swatch dot. Light and dark themes.</span>
    </div>
  </div>
  <ThemedSelect
    value={accentKey}
    onChange={(e) => handleAccentChange(e.target.value)}
    className="input-field text-sm shadow-none w-full sm:w-auto sm:min-w-[172px] cursor-pointer"
    aria-label="Accent color"
  >
    {ACCENT_OPTIONS.map((opt) => (
      <option key={opt.key} value={opt.key} data-swatch={opt.swatch}>
        {opt.label}
      </option>
    ))}
  </ThemedSelect>
</div>
)}

{isLightVariant && (
<div className="p-4 rounded-xl border border-border bg-muted">
  <div className="flex items-center gap-3 mb-3">
    <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-secondary shrink-0"><i className="fa-solid fa-temperature-half text-sm" aria-hidden="true"></i></span>
    <div className="flex flex-col flex-1">
      <span className="font-semibold text-foreground text-sm">Warm / Cool Tone</span>
      <span className="text-xs text-muted-foreground font-medium mt-0.5">Shifts the white point of every white surface — pages, cards and menus — like daylight vs. a warm bulb. Text and accent colours stay true.</span>
    </div>
    <span className="text-xs font-bold text-muted-foreground tabular-nums shrink-0">{warmthToOklch(warmth).kelvin}K</span>
  </div>
  <div className="flex items-center gap-3 px-4">
    <i className="fa-solid fa-snowflake text-xs text-[var(--sb-info-ink)] shrink-0" aria-hidden="true"></i>
    <input
      type="range"
      min={0}
      max={100}
      value={warmth}
      onChange={(e) => setWarmth(parseInt(e.target.value, 10))}
      aria-label="Warm to cool tone slider"
      className="flex-1 accent-primary"
    />
    <i className="fa-solid fa-sun text-xs text-[var(--sb-warning-ink)] shrink-0" aria-hidden="true"></i>
  </div>
  <div className="flex justify-between text-xs text-muted-foreground mt-1 px-4">
    <span>Cool · 10000K</span>
    <span>Neutral · 6500K</span>
    <span>Warm · 2700K</span>
  </div>
</div>
)}

<div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-border bg-muted">
  <div className="flex items-center gap-3 min-w-[200px] flex-1">
    <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-secondary shrink-0"><i className="fa-solid fa-font text-sm" aria-hidden="true"></i></span>
    <div className="flex flex-col flex-1">
      <span className="font-semibold text-foreground text-sm leading-5">Text Style</span>
      <span className="text-xs text-muted-foreground font-medium mt-0.5">Typeface for the entire workspace — {TEXT_STYLES.length} styles incl. retro Windows 95/98/2000/XP & coding fonts. Applied instantly, offline.</span>
    </div>
  </div>
  <ThemedSelect
    value={textStyle}
    onChange={(e) => handleTextStyleChange(e.target.value)}
    className="input-field text-sm shadow-none w-full sm:w-auto sm:min-w-[232px] cursor-pointer"
    aria-label="Text style"
  >
    {TEXT_STYLES.map((opt) => (
      <option key={opt.key} value={opt.key} data-font={opt.stack}>
        {opt.label} — {opt.desc}
      </option>
    ))}
  </ThemedSelect>
</div>
</div>

<h3 className="text-lg font-semibold text-foreground mb-4 border-b border-border pb-2 mt-8">Accessibility</h3>
<div className="space-y-4 mb-6">

<label className="flex items-center justify-between p-4 rounded-xl border border-border bg-muted cursor-pointer hover:bg-secondary transition-colors">
<div className="flex items-center gap-3">
<span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-secondary text-muted-foreground shrink-0"><i className="fa-solid fa-wand-magic-sparkles text-sm" aria-hidden="true"></i></span>
<div className="flex flex-col">
<span className="font-semibold text-foreground text-sm">Enable Animations</span>
<span className="text-xs text-muted-foreground font-medium mt-0.5">Toggle sliding, fading, and micro-interaction effects.</span>
</div>
</div>
<Toggle checked={animationsEnabled} onChange={(val) => { setAnimationsEnabled(val); showToast(val ? 'Animations enabled.' : 'Animations disabled.'); }} />
</label>

<div className="flex items-center justify-between p-4 rounded-xl border border-border bg-muted">
<div className="flex items-center gap-3">
<span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-secondary text-muted-foreground shrink-0"><i className="fa-solid fa-gauge-high text-sm" aria-hidden="true"></i></span>
<div className="flex flex-col">
<span className="font-semibold text-foreground text-sm">Animation Speed</span>
<span className="text-xs text-muted-foreground font-medium mt-0.5">Control how fast animations play.</span>
</div>
</div>
<ThemedSelect
value={animationSpeed}
onChange={(e) => {
  const speed = e.target.value;
  setAnimationSpeed(speed);
  if (typeof document !== 'undefined') {
    const multiplier = parseFloat(speed) || 1;
    const val = String(1 / multiplier);
    document.documentElement.style.setProperty('--animation-speed', val);
    try { window.localStorage.setItem(LOCAL_STORAGE_KEYS.ANIMATION_SPEED, speed); } catch {  }
  }
  showToast(`Animation speed set to ${speed}.`);
}}
className="input-field text-sm shadow-none w-auto min-w-[120px] cursor-pointer"
aria-label="Animation speed"
>
<option value="0.5x">0.5x</option>
<option value="1x">1x</option>
<option value="1.5x">1.5x</option>
<option value="2x">2x</option>
<option value="2.5x">2.5x</option>
<option value="3x">3x</option>
<option value="3.5x">3.5x</option>
<option value="4x">4x</option>
<option value="4.5x">4.5x</option>
<option value="5x">5x</option>
</ThemedSelect>
</div>

<label className="flex items-center justify-between p-4 rounded-xl border border-border bg-muted cursor-pointer hover:bg-secondary transition-colors">
<div className="flex items-center gap-3">
<span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-secondary text-muted-foreground shrink-0"><i className="fa-solid fa-arrows-up-down text-sm" aria-hidden="true"></i></span>
<div className="flex flex-col">
<span className="font-semibold text-foreground text-sm">Smooth Scrolling</span>
<span className="text-xs text-muted-foreground font-medium mt-0.5">Animate scroll movement for a polished feel.</span>
</div>
</div>
<Toggle checked={smoothScroll} onChange={(next) => {
  setSmoothScroll(next);
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('smooth-scroll', next);
    try { window.localStorage.setItem(LOCAL_STORAGE_KEYS.SMOOTH_SCROLL, next ? '1' : '0'); } catch {  }
  }
  showToast(next ? 'Smooth scrolling enabled.' : 'Smooth scrolling disabled.');
}} />
</label>

<div className="flex items-center justify-between p-4 rounded-xl border border-border bg-muted">
<div className="flex items-center gap-3">
<span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-secondary text-muted-foreground shrink-0"><i className="fa-solid fa-text-height text-sm" aria-hidden="true"></i></span>
<div className="flex flex-col">
<span className="font-semibold text-foreground text-sm">Font Size</span>
<span className="text-xs text-muted-foreground font-medium mt-0.5">Adjust text size for better readability.</span>
</div>
</div>
<ThemedSelect
value={fontSize}
onChange={(e) => {
  const sizeKey = e.target.value as 'small' | 'medium' | 'large' | 'xl';
  setFontSize(sizeKey);
  const px = sizeKey === 'small' ? '14px' : sizeKey === 'large' ? '18px' : sizeKey === 'xl' ? '20px' : '16px';
  const scale = sizeKey === 'small' ? 0.875 : sizeKey === 'large' ? 1.125 : sizeKey === 'xl' ? 1.25 : 1.0;
  if (typeof document !== 'undefined') {
    document.documentElement.style.fontSize = px;
    try { window.localStorage.setItem(LOCAL_STORAGE_KEYS.A11Y_FONT_SIZE, sizeKey); } catch {  }
    setFontScale(scale);
  }
  showToast(`Font size set to ${px}.`);
}}
className="input-field text-sm shadow-none w-auto min-w-[200px] cursor-pointer"
aria-label="Font size"
>
<option value="small">Small (14px)</option>
<option value="medium">Medium (16px) — Default</option>
<option value="large">Large (18px)</option>
<option value="xl">Extra Large (20px)</option>
</ThemedSelect>
</div>
</div>

<div className="flex items-center justify-between p-4 rounded-xl border border-border bg-muted">
<div className="flex items-center gap-3">
<span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-primary text-primary-foreground shrink-0"><i className="fa-solid fa-route text-sm" aria-hidden="true"></i></span>
<div className="flex flex-col">
<span className="font-semibold text-foreground text-sm">Replay Welcome Tour</span>
<span className="text-xs text-muted-foreground font-medium mt-0.5">Re-introduce the key features: invoices, AI scanner, command palette, shortcuts, themes.</span>
</div>
</div>
<button type="button" onClick={() => useAppShellStore.getState().startTour()} className="btn-secondary text-sm py-2 px-4 shadow-none"><i className="fa-solid fa-play mr-2 text-xs" aria-hidden="true"></i> Replay</button>
</div>

<div className="mt-8 p-6 rounded-2xl border border-border bg-card">
<div className="flex items-center gap-4 mb-4">

<div className="w-14 h-14 shrink-0"><img src="/smartbill-logo.png" alt="SmartBILL logo" className="w-full h-full" /> {/* eslint-disable-line @next/next/no-img-element */}</div>
<div>
<h3 className="text-xl font-extrabold tracking-tight"><span className="text-[var(--brand-word-smart)]">Smart</span><span className="text-[var(--brand-word-bill)]">BILL</span></h3>
<p className="text-sm text-muted-foreground font-medium mt-0.5">SmartBILL is a comprehensive GST invoice management system designed for Indian packaging material manufacturers.</p>
</div>
</div>
<div className="grid grid-cols-3 gap-2 mb-4">
{['Sales/Purchase', 'GST Compliance', 'AI Scanner', 'Production Orders', 'Stock', 'P&L'].map(f => (
<div key={f} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-card border border-border text-xs font-semibold text-muted-foreground"><i className="fa-solid fa-circle-check text-primary text-xs" aria-hidden="true"></i>{f}</div>
))}
</div>
<div className="text-xs text-muted-foreground font-medium mb-4">
<span className="font-bold text-muted-foreground">Tech stack:</span> Next.js 16 · React 19 · TypeScript · Tailwind CSS · IndexedDB
</div>
<div className="flex flex-row items-center justify-between gap-2.5">
<span className="text-xs text-muted-foreground font-medium">© 2026 SmartBILL. All rights reserved.</span>
</div>
</div>
</>
);
}
