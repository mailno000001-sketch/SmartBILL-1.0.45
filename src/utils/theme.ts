
export const THEME_CLASSES: Record<string, string[]> = {
  grayscale: ['grayscale'],
  dark: ['dark'],
  win98: ['theme-win98'],
  winxp: ['theme-winxp'],
};

export const THEME_ORDER = [
  'light',
  'grayscale',
  'dark',
  'win98',
  'winxp',
  'system',
] as const;
export type ThemePref = (typeof THEME_ORDER)[number];

export const EXPLICIT_THEME_CYCLE: ThemePref[] = [
  'light',
  'dark',
  'grayscale',
  'win98',
  'winxp',
];

export const ALL_THEME_CLASSES: string[] = [
  'dark',
  'grayscale',
  'theme-win98',
  'theme-winxp',
];

export interface AccentOption {
  key: string;
  label: string;
  L: number;       
  C: number;       
  darkL: number;   
  darkC: number;   
  hue: number;     
  darkText?: boolean;  
  swatch: string;
}

export const ACCENT_OPTIONS: AccentOption[] = [
  { key: 'emerald',  label: 'Emerald',  L: 0.52, C: 0.14, darkL: 0.70, darkC: 0.14, hue: 162, swatch: 'oklch(0.52 0.14 162)' },
  { key: 'teal',     label: 'Teal',     L: 0.48, C: 0.13, darkL: 0.66, darkC: 0.13, hue: 185, swatch: 'oklch(0.48 0.13 185)' },
  { key: 'cyan',     label: 'Cyan',     L: 0.50, C: 0.15, darkL: 0.72, darkC: 0.15, hue: 200, swatch: 'oklch(0.50 0.15 200)' },
  { key: 'sky',      label: 'Sky',      L: 0.50, C: 0.16, darkL: 0.72, darkC: 0.16, hue: 220, swatch: 'oklch(0.50 0.16 220)' },
  { key: 'blue',     label: 'Blue',     L: 0.46, C: 0.18, darkL: 0.68, darkC: 0.18, hue: 250, swatch: 'oklch(0.46 0.18 250)' },
  { key: 'indigo',   label: 'Indigo',   L: 0.43, C: 0.20, darkL: 0.65, darkC: 0.20, hue: 265, swatch: 'oklch(0.43 0.20 265)' },
  { key: 'violet',   label: 'Violet',   L: 0.53, C: 0.22, darkL: 0.70, darkC: 0.22, hue: 280, swatch: 'oklch(0.53 0.22 280)' },
  { key: 'purple',   label: 'Purple',   L: 0.48, C: 0.19, darkL: 0.68, darkC: 0.19, hue: 305, swatch: 'oklch(0.48 0.19 305)' },
  { key: 'magenta',  label: 'Magenta',  L: 0.51, C: 0.24, darkL: 0.70, darkC: 0.24, hue: 330, swatch: 'oklch(0.51 0.24 330)' },
  { key: 'pink',     label: 'Pink',     L: 0.60, C: 0.18, darkL: 0.72, darkC: 0.18, hue: 355, darkText: true, swatch: 'oklch(0.60 0.18 355)' },
  { key: 'rose',     label: 'Rose',     L: 0.53, C: 0.17, darkL: 0.70, darkC: 0.17, hue: 15,  swatch: 'oklch(0.53 0.17 15)' },
  { key: 'red',      label: 'Red',      L: 0.46, C: 0.22, darkL: 0.66, darkC: 0.22, hue: 27,  swatch: 'oklch(0.46 0.22 27)' },
  { key: 'coral',    label: 'Coral',    L: 0.60, C: 0.16, darkL: 0.72, darkC: 0.16, hue: 35,  darkText: true, swatch: 'oklch(0.60 0.16 35)' },
  { key: 'orange',   label: 'Orange',   L: 0.53, C: 0.18, darkL: 0.70, darkC: 0.18, hue: 50,  swatch: 'oklch(0.53 0.18 50)' },
  { key: 'amber',    label: 'Amber',    L: 0.60, C: 0.15, darkL: 0.75, darkC: 0.15, hue: 70,  darkText: true, swatch: 'oklch(0.60 0.15 70)' },
  { key: 'yellow',   label: 'Yellow',   L: 0.66, C: 0.16, darkL: 0.78, darkC: 0.16, hue: 90,  darkText: true, swatch: 'oklch(0.66 0.16 90)' },
  { key: 'lime',     label: 'Lime',     L: 0.63, C: 0.14, darkL: 0.75, darkC: 0.14, hue: 120, darkText: true, swatch: 'oklch(0.63 0.14 120)' },
  { key: 'green',    label: 'Green',    L: 0.48, C: 0.16, darkL: 0.68, darkC: 0.16, hue: 140, swatch: 'oklch(0.48 0.16 140)' },
  { key: 'forest',   label: 'Forest',   L: 0.40, C: 0.12, darkL: 0.62, darkC: 0.12, hue: 155, swatch: 'oklch(0.40 0.12 155)' },
  { key: 'mint',     label: 'Mint',     L: 0.60, C: 0.12, darkL: 0.75, darkC: 0.12, hue: 170, darkText: true, swatch: 'oklch(0.60 0.12 170)' },
];

export const DEFAULT_ACCENT = 'emerald';

export function applyAccent(key: string | null | undefined): void {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  if (!key || key === DEFAULT_ACCENT || key === 'default') {
    el.style.removeProperty('--primary');
    el.style.removeProperty('--primary-foreground');
    el.style.removeProperty('--ring');
    el.style.removeProperty('--accent');
    el.style.removeProperty('--accent-foreground');
    el.style.removeProperty('--sidebar-primary');
    el.style.removeProperty('--sidebar-primary-foreground');
    el.style.removeProperty('--sidebar-accent');
    el.style.removeProperty('--sidebar-accent-foreground');
    el.style.removeProperty('--sidebar-ring');
    el.style.removeProperty('--win-accent');
    el.style.removeProperty('--win-accent-strong');
    el.style.removeProperty('--win-accent-soft');
    el.style.removeProperty('--sb-success');
    el.style.removeProperty('--chart-1');
    return;
  }
  const opt = ACCENT_OPTIONS.find((o) => o.key === key);
  if (!opt) return;
  const isDark = el.classList.contains('dark');
  const L = isDark ? opt.darkL : opt.L;
  const C = isDark ? opt.darkC : opt.C;
  const primary = `oklch(${L} ${C} ${opt.hue})`;
  const primaryFg = isDark
    ? `oklch(0.14 0.02 ${opt.hue})`  
    : (opt.darkText ? 'oklch(0.14 0 0)' : `oklch(0.99 0.01 ${opt.hue})`);
  const accentL = isDark ? Math.min(L + 0.05, 0.85) : Math.min(L + 0.35, 0.92);
  const accentC = isDark ? C * 0.3 : C * 0.25;
  const accent = `oklch(${accentL} ${accentC} ${opt.hue})`;
  const accentFg = isDark
    ? `oklch(0.14 0.02 ${opt.hue})`
    : (opt.darkText ? 'oklch(0.20 0 0)' : `oklch(0.25 0.08 ${opt.hue})`);
  const strongL = isDark ? Math.max(L - 0.08, 0.50) : Math.max(L - 0.06, 0.35);
  const strong = `oklch(${strongL} ${C} ${opt.hue})`;
  el.style.setProperty('--primary', primary);
  el.style.setProperty('--primary-foreground', primaryFg);
  el.style.setProperty('--ring', primary);
  el.style.setProperty('--accent', accent);
  el.style.setProperty('--accent-foreground', accentFg);
  el.style.setProperty('--sidebar-primary', primary);
  el.style.setProperty('--sidebar-primary-foreground', primaryFg);
  el.style.setProperty('--sidebar-accent', accent);
  el.style.setProperty('--sidebar-accent-foreground', accentFg);
  el.style.setProperty('--sidebar-ring', primary);
  el.style.setProperty('--win-accent', primary);
  el.style.setProperty('--win-accent-strong', strong);
  el.style.setProperty('--win-accent-soft', accent);
  el.style.setProperty('--sb-success', primary);
  el.style.setProperty('--chart-1', primary);
}

export function syncAccentToTheme(): void {
  if (typeof document === 'undefined') return;
  let pref: string | null = null;
  let key: string | null = null;
  try {
    pref = typeof localStorage !== 'undefined'
      ? localStorage.getItem('smartbill_theme_pref')
      : null;
    key = typeof localStorage !== 'undefined'
      ? localStorage.getItem('smartbill_accent')
      : null;
  } catch {
  }
  if (isAccentSupported(pref)) {
    applyAccent(key);
  } else {
    applyAccent(null);
  }
}

export function isAccentSupported(pref: string | null | undefined): boolean {
  if (pref === 'grayscale') return false;
  if (pref === 'win98' || pref === 'winxp') return false;
  if (pref === 'system' || pref === null || pref === undefined || pref === '') {
    return true; 
  }
  return true; 
}

export function applyTheme(
  pref: string | null | undefined,
  el: HTMLElement = typeof document !== 'undefined' ? document.documentElement : (undefined as unknown as HTMLElement),
): void {
  if (!el) return;
  el.classList.remove(...ALL_THEME_CLASSES);

  if (pref === 'system' || pref === null || pref === undefined || pref === '') {
    let darkActive = false;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      darkActive = true;
    }
    if (!darkActive) {
      try {
        const legacy =
          typeof window !== 'undefined' && typeof localStorage !== 'undefined'
            ? localStorage.getItem('smartbill_dark_mode')
            : null;
        if (legacy === 'true' || legacy === '1') darkActive = true;
      } catch {
      }
    }
    if (darkActive) el.classList.add('dark');
    return;
  }

  if (pref === 'light') return; 

  const classes = THEME_CLASSES[pref];
  if (classes) el.classList.add(...classes);
}
