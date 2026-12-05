
const SPACING_PROPS = new Set([
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'padding-inline', 'padding-block', 'padding-inline-start', 'padding-inline-end',
  'padding-block-start', 'padding-block-end',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'margin-inline', 'margin-block', 'margin-inline-start', 'margin-inline-end',
  'margin-block-start', 'margin-block-end',
  'gap', 'row-gap', 'column-gap',
  'top', 'right', 'bottom', 'left',
  'inset', 'inset-block', 'inset-inline',
  'inset-block-start', 'inset-block-end', 'inset-inline-start', 'inset-inline-end',
  'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
  'block-size', 'inline-size', 'min-block-size', 'min-inline-size',
  'max-block-size', 'max-inline-size',
  'border-width', 'border-top-width', 'border-right-width',
  'border-bottom-width', 'border-left-width',
  'outline-width', 'outline-offset',
  'translate',
  'perspective', 'perspective-origin',
]);

const SHADOW_PROPS = new Set([
  'box-shadow', 'text-shadow', 'filter', 'drop-shadow', '-webkit-box-shadow',
]);

const TAILWIND_SCALE = new Set([
  0, 1, 2, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 72, 80, 96,
  112, 128, 144, 160, 176, 192, 208, 224, 240, 256, 288, 320, 384,
  12, 14, 16, 18, 20, 24, 30, 36, 48, 60, 72, 80, 96,
]);

const REM_SPACING_OK = new Set([
  8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 72, 80, 96,
  112, 128, 144, 160, 176, 192, 208, 224, 240, 256, 288, 320, 384,
]);

const RADIUS_OK = new Set([0, 2, 4, 8, 12, 16, 20, 24, 28, 32, 9999]);

const FONT_OK = new Set([
  10, 11, 12, 13, 14, 16, 18, 20, 24, 25, 30, 31, 32, 36, 39, 48, 60, 72, 96,
]);

const DEFAULTS = {
  grid: 4,                   
  lhMultiplier: 1.4,         
  snapLineHeight: true,      
  snapSpacing: process.env.SMARTBILL_MATH_SNAP !== '0',
  log: process.env.SMARTBILL_MATH_LOG === '1',
};

function snapPx(px, grid, log, prop) {
  if (px === 0) return 0;
  if (Math.abs(px) <= 4) return px;            
  if (TAILWIND_SCALE.has(px)) return px;        
  const sign = px < 0 ? -1 : 1;
  const snapped = sign * Math.round(Math.abs(px) / grid) * grid;
  const delta = Math.abs(snapped - px);
  if (delta < 2) return px;                     
  if (log) {
    console.error(`[math-engine] ${prop}: ${px}px → ${snapped}px (4pt snap, Δ=${delta}px)`);
  }
  return snapped;
}

function snapPxInValue(value, grid, log, prop) {
  return value.replace(/(-?\d*\.?\d+)px/g, (match, numStr) => {
    const px = parseFloat(numStr);
    const snapped = snapPx(px, grid, log, prop);
    return snapped + 'px';
  });
}

function snapRemInValue(value, grid, log, prop) {
  return value.replace(/(-?\d*\.?\d+)rem/g, (match, numStr) => {
    const rem = parseFloat(numStr);
    if (!Number.isFinite(rem)) return match;
    const px = rem * 16;                          
    if (px === 0) return match;
    if (Math.abs(px) <= 4) return match;          
    if (REM_SPACING_OK.has(px)) return match;     
    const sign = px < 0 ? -1 : 1;
    const abs = Math.abs(px);
    const down = Math.floor(abs / grid) * grid;
    const up = Math.ceil(abs / grid) * grid;
    let snappedPx;
    if (abs - down < up - abs) snappedPx = down;
    else if (abs - down > up - abs) snappedPx = up;
    else snappedPx = down;
    const delta = Math.abs(snappedPx - px);
    if (delta < 2) return match;                  
    const snappedRem = (sign * snappedPx) / 16;
    const out = (Math.round(snappedRem * 10000) / 10000) + 'rem';
    if (log) {
      console.error(
        `[math-engine] ${prop}: ${numStr}rem → ${out} (rem 4pt snap, ` +
        `${px}px → ${snappedPx}px, Δ=${delta}px, tie-down)`,
      );
    }
    return out;
  });
}

function snapSpacingCalcMultiplier(value, log, prop) {
  return value.replace(
    /calc\(var\((--spacing|spacing)\)\s*\*\s*(-?\d*\.?\d+)\)/g,
    (match, varName, numStr) => {
      const m = parseFloat(numStr);
      if (!Number.isFinite(m)) return match;
      const isInt = Math.abs(m - Math.round(m)) < 1e-9;
      if (isInt || m === 0.5 || m === -0.5) return match;   
      const snapped = m > 0 ? Math.floor(m) : Math.ceil(m); 
      if (log) {
        console.error(
          `[math-engine] ${prop}: calc(var(${varName}) * ${numStr}) → * ${snapped} ` +
          `(${m * 4}px → ${snapped * 4}px, tie-down)`,
        );
      }
      return `calc(var(${varName}) * ${snapped})`;
    },
  );
}

function snapRadiusValue(value, grid, log, prop) {
  if (value.includes('var(') || value.includes('calc(') || value.includes('%')) return value;
  return value.replace(/(-?\d*\.?\d+)px/g, (match, numStr) => {
    const px = parseFloat(numStr);
    if (!Number.isFinite(px)) return match;
    if (px >= 9999) return match;               
    if (RADIUS_OK.has(px)) return match;        
    const sign = px < 0 ? -1 : 1;
    const abs = Math.abs(px);
    const down = Math.floor(abs / grid) * grid;
    const up = Math.ceil(abs / grid) * grid;
    let snapped;
    if (abs - down < up - abs) snapped = down;
    else if (abs - down > up - abs) snapped = up;
    else snapped = down;
    snapped = sign * snapped;
    if (log) {
      console.error(`[math-engine] ${prop}: ${px}px → ${snapped}px (radius 4pt snap, tie-down)`);
    }
    return snapped + 'px';
  });
}

function snapFontSize(value, log, prop) {
  const m = value.match(/^(-?\d*\.?\d+)px$/);
  if (!m) return value;
  const px = parseFloat(m[1]);
  if (!Number.isFinite(px) || px < 12) return value;
  if (FONT_OK.has(px)) return value;
  let best = null;
  let bestDelta = Infinity;
  for (const step of FONT_OK) {
    const d = Math.abs(step - px);
    if (d <= bestDelta) { bestDelta = d; best = step; }
  }
  if (best === null || bestDelta > 1) return value;   
  if (log) {
    console.error(`[math-engine] ${prop}: ${px}px → ${best}px (type-scale snap, Δ=${bestDelta}px)`);
  }
  return best + 'px';
}

function findFontSizeInRule(decl) {
  const parent = decl.parent;
  if (!parent || typeof parent.walkDecls !== 'function') return null;
  let found = null;
  parent.walkDecls('font-size', (fsDecl) => {
    if (found !== null) return;
    const m = fsDecl.value.match(/^(\d*\.?\d+)px$/);
    if (m) found = parseFloat(m[1]);
  });
  return found;
}

export default function smartbillMathEngine(userOpts = {}) {
  const opts = { ...DEFAULTS, ...userOpts };
  const { grid, snapLineHeight, snapSpacing, log } = opts;
  const coverage = opts.coverage ?? process.env.SMARTBILL_MATH_COVERAGE === '1';
  const onStats = typeof opts.onStats === 'function' ? opts.onStats : null;

  const stats = {
    files: 0,
    rules: 0,
    declarations: 0,
    lineHeightAutoComputed: 0,
    spacingSnaps: 0,
    remSnaps: 0,
    calcSnaps: 0,
    radiusSnaps: 0,
    fontSnaps: 0,
    shadowSnaps: 0,
  };

  return {
    postcssPlugin: 'smartbill-math-engine',
    Once(root) {
      if (coverage) {
        stats.files += 1;
        root.walkRules((rule) => {
          stats.rules += 1;
          rule.walkDecls(() => {
            stats.declarations += 1;
          });
        });
      }
    },
    Declaration(decl) {
      if (snapLineHeight && decl.prop === 'line-height') {
        const v = decl.value.trim();
        if (/^\d+(\.\d+)?$/.test(v)) {
          const fsPx = findFontSizeInRule(decl);
          if (fsPx !== null && fsPx !== undefined) {
            const mult = parseFloat(v);
            const raw = fsPx * mult;
            const snapped = Math.ceil(raw / grid) * grid;
            if (log) {
              console.error(
                `[math-engine] line-height: ${v} → ${snapped}px ` +
                `(FS=${fsPx}, ⌈${fsPx}×${mult}÷${grid}⌉×${grid})`,
              );
            }
            decl.value = snapped + 'px';
            stats.lineHeightAutoComputed += 1;
          }
        }
        return;
      }

      if (!snapSpacing) return;

      if (decl.value.includes('calc(var(') && decl.value.includes('*')) {
        const rewritten = snapSpacingCalcMultiplier(decl.value, log, decl.prop);
        if (rewritten !== decl.value) {
          decl.value = rewritten;
          stats.calcSnaps += 1;
        }
      }

      const radiusProps = ['border-radius', 'border-start-start-radius',
        'border-start-end-radius', 'border-end-start-radius', 'border-end-end-radius',
        'border-top-left-radius', 'border-top-right-radius',
        'border-bottom-left-radius', 'border-bottom-right-radius'];
      if (radiusProps.includes(decl.prop) && decl.value.includes('px')) {
        const original = decl.value;
        const snapped = snapRadiusValue(original, grid, log, decl.prop);
        if (snapped !== original) {
          decl.value = snapped;
          stats.radiusSnaps += 1;
        }
        return;
      }

      if (decl.prop === 'font-size' && decl.value.includes('px')) {
        const original = decl.value;
        const snapped = snapFontSize(original, log, decl.prop);
        if (snapped !== original) {
          decl.value = snapped;
          stats.fontSnaps += 1;
        }
        return;
      }

      if (SPACING_PROPS.has(decl.prop) && decl.value.includes('px')) {
        const original = decl.value;
        const snapped = snapPxInValue(original, grid, log, decl.prop);
        if (snapped !== original) {
          decl.value = snapped;
          stats.spacingSnaps += 1;
        }
        return;
      }

      if (SPACING_PROPS.has(decl.prop) && /\drem/.test(decl.value)) {
        const original = decl.value;
        const snapped = snapRemInValue(original, grid, log, decl.prop);
        if (snapped !== original) {
          decl.value = snapped;
          stats.remSnaps += 1;
        }
        return;
      }

      if (SHADOW_PROPS.has(decl.prop) && decl.value.includes('px')) {
        const original = decl.value;
        const snapped = snapPxInValue(original, grid, log, decl.prop);
        if (snapped !== original) {
          decl.value = snapped;
          stats.shadowSnaps += 1;
        }
      }
    },
    OnceExit(root) {
      if (onStats) onStats({ ...stats, file: root.source?.input?.from ?? '<inline>' });
      if (!coverage) return;
      const src = root.source?.input?.from ?? '<inline>';
      const shortName = src.split('/').slice(-2).join('/');
      console.error(
        `[math-engine] coverage: ${shortName} ` +
        `(cumulative: ${stats.files} files, ${stats.rules} rules, ` +
        `${stats.declarations} decls, LH=${stats.lineHeightAutoComputed}, ` +
        `space=${stats.spacingSnaps}, rem=${stats.remSnaps}, ` +
        `calc=${stats.calcSnaps}, radius=${stats.radiusSnaps}, ` +
        `font=${stats.fontSnaps})`,
      );
    },
  };
}

smartbillMathEngine.postcss = true;
