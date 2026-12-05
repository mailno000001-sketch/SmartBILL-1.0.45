
export const designSystem = {
  grid: 4,

  type: {
    base: 16,       
    ratio: 1.25,    
    minK: -1,       
    maxK: 4,        
    snapTolerance: 1, 
  },

  lineHeight: {
    multiplier: 1.4,  
    snap: true,       
  },

  viewport: {
    min: 320,   
    max: 1024,  
  },

  space: [4, 8, 12, 16, 24, 32, 48],

  radius: [0, 4, 8, 12, 16, 20, 9999],

  fractionalPolicy: 'round-down-to-grid',

  zIndex: {
    ladder: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 9999],
    tokens: { base: 0, sticky: 20, dropdown: 50, modal: 70, popover: 80, overlay: 90, toast: 100 },
  },

  optical: {
    descenderRatio: 0.25,  
  },

  contrast: {
    textMin: 4.5,   
    uiMin: 3.0,     
  },
} as const;

export type DesignSystem = {
  grid: number;
  type: { base: number; ratio: number; minK: number; maxK: number; snapTolerance?: number };
  lineHeight: { multiplier: number; snap: boolean };
  viewport: { min: number; max: number };
  space: readonly number[];
  radius: readonly number[];
  fractionalPolicy: 'round-down-to-grid' | (string & {});
  zIndex: {
    ladder: readonly number[];
    tokens: { base: number; sticky: number; dropdown: number; modal: number; popover: number; overlay: number; toast: number };
  };
  optical: { descenderRatio: number };
  contrast: { textMin: number; uiMin: number };
};

export const typeScale = (ds: DesignSystem = designSystem) => {
  const { base, ratio, minK, maxK } = ds.type;
  const out: Array<{ k: number; px: number }> = [];
  for (let k = minK; k <= maxK; k++) {
    out.push({ k, px: Math.round(base * Math.pow(ratio, k)) });
  }
  return out;
};

export const lineHeightFor = (fontSizePx: number, ds: DesignSystem = designSystem) => {
  const raw = fontSizePx * ds.lineHeight.multiplier;
  if (!ds.lineHeight.snap) return Math.round(raw * 100) / 100;
  return Math.ceil(raw / ds.grid) * ds.grid;
};

export const fluidInterpolation = (
  sMin: number,
  sMax: number,
  ds: DesignSystem = designSystem,
) => {
  const { min: vMin, max: vMax } = ds.viewport;
  const m = (sMax - sMin) / (vMax - vMin);
  const b = sMin - m * vMin;
  return {
    m,                       
    b,                       
    mVw: Math.round(m * 100 * 100) / 100,  
    bPx: Math.round(b * 100) / 100,        
    css: `clamp(${sMin}px, ${Math.round(b * 100) / 100}px + ${Math.round(m * 100 * 100) / 100}vw, ${sMax}px)`,
  };
};
