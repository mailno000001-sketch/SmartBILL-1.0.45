
const FONT_SIZE_KEY = 'smartbill_font_scale';
const MIN_FONT_SCALE = 0.85;
const MAX_FONT_SCALE = 1.3;
const DEFAULT_FONT_SCALE = 1.0;

export function getFontScale(): number {
  try {
    const scale = parseFloat(localStorage.getItem(FONT_SIZE_KEY) || String(DEFAULT_FONT_SCALE));
    if (isNaN(scale)) return DEFAULT_FONT_SCALE;
    return Math.max(MIN_FONT_SCALE, Math.min(MAX_FONT_SCALE, scale));
  } catch {
    return DEFAULT_FONT_SCALE;
  }
}

export function setFontScale(scale: number): void {
  const clamped = Math.max(MIN_FONT_SCALE, Math.min(MAX_FONT_SCALE, scale));
  try { localStorage.setItem(FONT_SIZE_KEY, String(clamped)); } catch {  }
  applyFontScale(clamped);
}

export function applyFontScale(scale: number): void {
  if (typeof document === 'undefined') return;
  document.documentElement.style.fontSize = `${scale * 100}%`;
}

export function increaseFontSize(): void { setFontScale(getFontScale() + 0.05); }
export function decreaseFontSize(): void { setFontScale(getFontScale() - 0.05); }
export function resetFontSize(): void { setFontScale(DEFAULT_FONT_SCALE); }

const CONTRAST_KEY = 'smartbill_high_contrast';

function isHighContrast(): boolean {
  try {
    return localStorage.getItem(CONTRAST_KEY) === '1';
  } catch {
    return false;
  }
}

function applyHighContrast(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('high-contrast', enabled);
}

export function toggleHighContrast(): boolean {
  const next = !isHighContrast();
  try {
    localStorage.setItem(CONTRAST_KEY, next ? '1' : '0');
  } catch {
  }
  applyHighContrast(next);
  return next;
}
