
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import {
  designSystem,
  typeScale,
  lineHeightFor,
  fluidInterpolation,
} from '../design-system.config';

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, 'src', 'styles', 'design-tokens.css');

async function main(): Promise<void> {
  const ds = designSystem;

  const ts = typeScale(ds);
  const kToName: Record<number, string> = { [-1]: 'xs', 0: 'sm', 1: 'md', 2: 'lg', 3: 'xl', 4: '2xl' };

  const lines: string[] = [];
  lines.push('/* ============================================================');
  lines.push('   SmartBILL — Design Tokens (AUTO-GENERATED — DO NOT EDIT BY HAND)');
  lines.push('   ============================================================');
  lines.push(`   Source:    design-system.config.ts`);
  lines.push(`   Grid:      ${ds.grid}px (8pt/4pt soft grid)`);
  lines.push(`   Type:      Major-Third r=${ds.type.ratio} (base ${ds.type.base}px)`);
  lines.push(`   Line-Ht:   LH = ⌈FS × ${ds.lineHeight.multiplier} ÷ ${ds.grid}⌉ × ${ds.grid}`);
  lines.push(`   Viewport:  V_min=${ds.viewport.min}, V_max=${ds.viewport.max}`);
  lines.push('');
  lines.push('   Regenerate:  bun run gen:tokens');
  lines.push('   ============================================================ */');
  lines.push('');
  lines.push(':root {');

  lines.push('  /* Config — exposed at runtime so dev tools can inspect the math. */');
  lines.push(`  --ds-grid: ${ds.grid};`);
  lines.push(`  --ds-base: ${ds.type.base};`);
  lines.push(`  --ds-ratio: ${ds.type.ratio};`);
  lines.push(`  --ds-viewport-min: ${ds.viewport.min};`);
  lines.push(`  --ds-viewport-max: ${ds.viewport.max};`);
  lines.push(`  --ds-lh-multiplier: ${ds.lineHeight.multiplier};`);
  lines.push('');

  lines.push('  /* Spacing scale — every step a 4pt multiple (the engine\'s grid). */');
  for (const step of ds.space) {
    lines.push(`  --ds-space-${step}: ${step}px;`);
  }
  lines.push('');

  lines.push('  /* Radius scale — 4pt multiples, expressed relative to --radius. */');
  for (const step of ds.radius) {
    const name = step === 9999 ? 'full' : String(step);
    lines.push(`  --ds-radius-${name}: ${step === 9999 ? '9999px' : step + 'px'};`);
  }
  lines.push('');

  lines.push('  /* Z-index ladder — multiples of 10 (see globals.css :root --z-*). */');
  for (const [name, value] of Object.entries(ds.zIndex.tokens)) {
    lines.push(`  --ds-z-${name}: ${value};`);
  }
  lines.push('');

  lines.push('  /* Type scale + line-height scale —');
  lines.push('     Size_k = base × ratio^k (Major Third);  LH = ⌈FS × 1.4 ÷ 4⌉ × 4.');
  lines.push('     Use var(--type-sm)/var(--lh-sm) pairs to prevent baseline drift');
  lines.push('     between adjacent text blocks. */');
  for (const { k, px } of ts) {
    const name = kToName[k];
    if (!name) continue;
    lines.push(`  --type-${name}: ${px}px;`);
  }
  lines.push('');
  for (const { k, px } of ts) {
    const name = kToName[k];
    if (!name) continue;
    const lh = lineHeightFor(px, ds);
    lines.push(`  --lh-${name}: ${lh}px;  /* ${px}px × ${ds.lineHeight.multiplier} = ${(px * ds.lineHeight.multiplier).toFixed(2)} → snap → ${lh}px */`);
  }
  lines.push('');

  lines.push('  /* Optical centering — descender depth ≈ descenderRatio × FontSize.');
  lines.push('     For button text: padding-bottom = padding-top + this. */');
  lines.push(`  --ds-optical-descender: ${Math.round(ds.type.base * ds.optical.descenderRatio)}px;`);
  lines.push('');

  lines.push('  /* Fluid interpolations — clamp(S_min, b + m·vw, S_max).');
  lines.push('     m = (S_max − S_min) / (V_max − V_min);  b = S_min − m · V_min.');
  lines.push('     Mobile → S_min;  Desktop → S_max;  between → linear. */');

  const bodyPad = fluidInterpolation(16, 48, ds);
  lines.push(`  --fluid-body-pad: ${bodyPad.css};  /* 16→48, m=${bodyPad.mVw}vw, b=${bodyPad.bPx}px */`);

  const cardPad = fluidInterpolation(24, 40, ds);
  lines.push(`  --fluid-card-pad: ${cardPad.css};  /* 24→40, m=${cardPad.mVw}vw, b=${cardPad.bPx}px */`);

  const h1Size = fluidInterpolation(20, 31, ds);
  lines.push(`  --fluid-h1: ${h1Size.css};  /* 20→31, m=${h1Size.mVw}vw, b=${h1Size.bPx}px */`);

  const logo = fluidInterpolation(48, 64, ds);
  lines.push(`  --fluid-logo: ${logo.css};  /* 48→64, m=${logo.mVw}vw, b=${logo.bPx}px (1:1) */`);

  lines.push('}');

  const content = lines.join('\n') + '\n';

  const outDir = path.dirname(OUT_FILE);
  if (!existsSync(outDir)) {
    await fs.mkdir(outDir, { recursive: true });
  }
  await fs.writeFile(OUT_FILE, content);

  console.log('\nSmartBILL design-tokens generator\n');
  console.log(`  Config:    design-system.config.ts`);
  console.log(`  Grid:      ${ds.grid}px`);
  console.log(`  Type:      Major-Third r=${ds.type.ratio} (base ${ds.type.base}px)`);
  console.log(`  Viewport:  ${ds.viewport.min}→${ds.viewport.max}px`);
  console.log('');
  console.log(`  Emitted:   ${path.relative(ROOT, OUT_FILE)}`);
  console.log(`  Tokens:    --lh-{xs,sm,md,lg,xl,2xl}, --type-{xs..2xl}, --fluid-{body-pad,card-pad,h1,logo},`);
  console.log(`             --ds-space-*, --ds-radius-*, --ds-z-*, --ds-optical-descender, --ds-* config`);
  console.log('');
}

main().catch((err) => {
  console.error('\nDesign-tokens generation failed:');
  console.error(err);
  process.exit(1);
});
