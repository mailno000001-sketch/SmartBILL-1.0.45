# SmartBILL — Auto-Math Design-System Engine v4.3

> **Permanent, automatic, build-time enforcement** of the 4pt grid, the
> modular type scale, the radius scale, and WCAG AA contrast on every CSS
> file in the project (UI + themes + Tailwind-generated utilities +
> third-party). Future CSS that someone writes tomorrow auto-complies —
> no one has to think about the grid.

## What it is

Five pieces, working together:

```
┌──────────────────────────────┐    ┌──────────────────────────────────┐
│  design-system.config.ts     │    │  scripts/postcss-math-engine.mjs │
│  (single source of truth)    │───►│  (the engine — 6 passes)         │
│  • grid: 4                   │read│  P1 line-height auto-compute     │
│  • type: base/ratio/tolerance│ at │  P2 spacing px snap (4pt)        │
│  • viewport: {min, max}      │bld │  P3 Tailwind fractional snap     │
│  • space/radius/zIndex       │time│  P4 border-radius snap (4pt)     │
│  • contrast: AA thresholds   │    │  P5 font-size → type scale       │
│  • fractionalPolicy (ties ↓)  │    │  P2b rem-literal snap (0.25rem) │
└──────────────────────────────┘    └──────────────────────────────────┘
            │                                    │
            │ run                                │ wired into
            ▼                                    ▼
┌──────────────────────────────┐    ┌──────────────────────────────────┐
│  scripts/gen-design-tokens   │    │  postcss.config.mjs              │
│  .ts (token generator)       │    │  plugins: [                       │
│  emits src/styles/           │    │    "@tailwindcss/postcss",       │
│  design-tokens.css           │    │    smartbillMathEngine(),         │
└──────────────────────────────┘    │  ]                               │
            │                        └──────────────────────────────────┘
            │ @import                             │
            ▼                                     ▼
┌──────────────────────────────┐    ┌──────────────────────────────────┐
│  src/app/globals.css         │    │  scripts/audit-theme-contrast.ts │
│  @import design-tokens.css   │    │  WCAG math: OKLCH → linear sRGB → │
└──────────────────────────────┘    │  luminance → contrast ratio for 5 │
                                    │  themes × 15 token pairs + token │
                                    │  completeness (bun audit:contrast)│
                                    └──────────────────────────────────┘
```

## The 5 build-time passes

### P1 — Line-height auto-compute (always on)

When a rule has BOTH `font-size: Npx` AND `line-height: M` (unitless):

```
LH = ⌈FontSize × M ÷ 4⌉ × 4
```

`font-size: 16px; line-height: 1.6` → `line-height: 28px`. Prevents the
baseline drift between adjacent text blocks (the v16 page's most visible
bug — paragraphs at 1.6 vs 1.7 LH rendered 3.12px apart on the y-axis).

### P2b — Rem-literal snap (new in v4.3, always on)

Bare rem literals in spacing declarations snap to the **0.25rem grid**
(= 4pt at the default 16px root). The v2 px pass matched `<number>px`
only, so a hand-authored `padding-right: 0.875rem` (14px) escaped every
pass while Tailwind's `px-3.5` twin (calc → PASS 3) tightened to 12px —
producing the 12/14 asymmetry the runtime geometry probe found 270 times
across every panel and every theme (one root cause: the ThemedSelect
trigger). PASS 2b closes the hole:

```
0.875rem (14px) → 0.75rem (12px)   tie rounds DOWN, like PASS 3
0.625rem (10px) → 0.5rem  (8px)    nearest, ties tighten
```

- **Preserved**: 0, hairlines ≤ 0.25rem, Tailwind steps (0.5/0.75/1/1.25/
  1.5/1.75/2/2.5/3rem …), anything within 1px of the grid
- **rem unit preserved** — the Settings font-scale feature (root
  14/18/20px) keeps scaling paddings with text; the grid is authored at
  the default 16px root, like every other token
- Same conservative policy as the px pass; `em`/`%`/`vw`/`var()` untouched

### P2 — Spacing snap (default ON since v2; was opt-in in v1)

Raw px values in padding/margin/gap/inset/size props snap to the nearest
4pt multiple with a conservative policy that never breaks intent:

- `0` stays `0` (zero is on-grid)
- hairlines `|px| ≤ 4` stay (borders, bevels, the 2px sub-grid)
- Tailwind's intentional scale values stay (12, 14, 16, 18, 20, 24, …)
- values within 1px of a grid multiple stay (5, 7, 9, 11, 13, …)
- only clearly-off values snap: `22→24`, `38→40`, `14.4→16`

### P3 — Tailwind fractional-spacing snap (new in v2, always on)

Tailwind v4 emits utilities as `calc(var(--spacing) * 1.5)` = 6px. The
half-steps (1.5/2.5/3.5/4.5 = 6/10/14/18px) are OFF the 4pt grid, and the
runtime geometry probe found them to be the #1 source of off-grid values
in the rendered app. The engine rewrites the multiplier:

```
calc(var(--spacing) * 1.5) → * 1    (6px  → 4px)
calc(var(--spacing) * 2.5) → * 2    (10px → 8px)
calc(var(--spacing) * 3.5) → * 3    (14px → 12px)
calc(var(--spacing) * 0.5) stays    (2px hairline sub-grid)
integer multipliers stay
```

Ties always round DOWN (tighter) — matching the app's compact-density
direction. This pass is why `gap-1.5`, `px-2.5`, `mb-3.5` etc. render
on-grid WITHOUT touching a single source file.

### P4 — Border-radius snap (new in v2, always on)

Raw px radii snap to the 4pt radius scale, ties DOWN (10→8 — sharper):

- `6px → 4px`, `10px → 8px`, `14px → 12px`, `18px → 16px`
- preserved: on-grid values, `50%` (circle), `9999px` (pill), `var()`/`calc()`
  (the @theme radius chain is expressed relative to `--radius`)

### P5 — Font-size snap (new in v2, always on)

Raw px font-sizes within 1px of a scale step snap to the step, ties UP
(text grows a hair rather than clipping in fixed-height controls):

```
allowed = Major-Third steps {13,16,20,25,31,39}
        ∪ Tailwind text scale {12,14,16,18,20,24,30,36,48,60,72,96}
        ∪ {10,11,32} (micro-labels + icon glyphs — sub-12px stays as-is)

15→16, 17→18, 19→20, 21→20, 23→24, 26→25, 29→30
```

## The WCAG contrast math (`bun run audit:contrast`)

Themes are colours, and readable colours are MATH. The audit (v3):

1. Parses all FIVE theme blocks (`:root`, `.dark`, `html.grayscale`,
   `html.theme-win98`, `html.theme-winxp`) from globals.css — the retro
   desktop skins are held to the same AA math as the modern themes
2. Converts every token through the OKLCH → OKLab → LMS³ → linear sRGB
   pipeline (Björn Ottosson's reference matrices)
3. Computes WCAG relative luminance `Y = 0.2126R + 0.7152G + 0.0722B`
   and contrast ratio `CR = (Y₁+0.05)/(Y₂+0.05)`
4. Verifies all 15 text pairs per theme ≥ 4.5:1 (AA) and that every theme
   defines the complete required token set (a missing token silently
   inherits the LIGHT theme value — the classic broken-dark-theme bug)

Exit code 1 on any failure → CI-ready. v2 fixed real AA failures:
white-on-green buttons (4.10→4.61), white-on-teal info chips (4.22→4.66),
and white-on-amber warning chips (3.39→5.56 via dark ink). v3 added the
retro themes — both pass 15/15 (their palettes were built with darkened
legacy values precisely so they clear AA on the silver/beige faces).

## Retro skin integrity (`bun run audit:math`, §Layout Primitives v4)

The Win98 theme's 3D language is now engine-guarded: the §26e–§26j bevel
families in globals.css (titlebar command buttons, `.sb-elevate` cards,
the utility button family, clickable stat cards, the scanner drop-zone
well, tinted chips, the welcome-tour hero band) are verified on every
audit run — present, carrying the authentic 98 recipes (raised 4-layer
button / 2-layer panel / sunken press / recessed well / flat navy hero
band), and scoped to `html.theme-win98` so they can never leak into
another theme. Regression safety net:
`src/__tests__/engine/theme-skins-retro.test.ts` (thorough) mirrored by
the audit's "Win98 skin bevels" check (smoke) — keep both in sync.

## Is the math permanent or temp?

**Permanent.** The engine runs on every build — `bun run dev` (hot
reload), `bun run build`, the GitHub Actions packaging step. There is no
opt-out short of `SMARTBILL_MATH_SNAP=0` (the v1 emergency escape hatch)
or removing the plugin from `postcss.config.mjs`.

## Will it work on future changes automatically?

**Yes.** Anyone who adds a component, a theme override block, a shadcn/ui
update, or a Tailwind arbitrary value gets auto-snapped at build time —
including the Tailwind-generated utilities themselves (P3/P4/P5 run
after `@tailwindcss/postcss` in the pipeline). No review needed.

## Is it UI-only or themes too?

**Both.** Themes are CSS classes on `<html>` (`.dark`, `.grayscale`)
— every declaration flows through the same 5 passes. Plus the
contrast audit holds every theme to WCAG AA math, and the token
completeness check prevents silent light-mode inheritance.

## Auditing

```sh
bun run audit:math          # coverage: per-file stats × per-pass rewrites
                                  + §Layout Primitives + Win98 skin bevels
                                  + rem-literal parity + trigger padding parity
bun run audit:math -- --log # stream every rewrite decision
bun run audit:math -- --no-snap # v1 mode (LH pass only)
bun run audit:contrast      # WCAG AA math over all 5 themes
bun run audit:contrast -- --verbose # show every pair, passing ones too
SMARTBILL_MATH_LOG=1 bun run dev  # stream engine decisions live
```

## Changing the math

1. Edit `design-system.config.ts` (grid, ratio, radius, z-ladder, AA
   thresholds — everything is there).
2. `bun run gen:tokens` — regenerates `src/styles/design-tokens.css`
   (now also `--type-*`, `--ds-space-*`, `--ds-radius-*`, `--ds-z-*`,
   `--ds-optical-descender`).
3. The PostCSS engine reads the config; every CSS file resnaps on the
   next build.
4. `bun run audit:contrast` must stay green.

## Files

| File | Purpose |
|---|---|
| `design-system.config.ts` | Single source of truth (all the math) |
| `scripts/postcss-math-engine.mjs` | The engine (5 PostCSS passes) |
| `scripts/gen-design-tokens.ts` | Generator: emits `design-tokens.css` |
| `src/styles/design-tokens.css` | Generated tokens (`--lh-*`, `--type-*`, `--fluid-*`, `--ds-*`) |
| `scripts/audit-math-coverage.ts` | Coverage audit (imports the real engine) |
| `scripts/audit-theme-contrast.ts` | WCAG contrast math + token completeness |
| `postcss.config.mjs` | Wires the engine into the build |
| `src/app/globals.css` | `@import`s the tokens; theme blocks |
| `package.json` | `gen:tokens`, `audit:math`, `audit:contrast` scripts |

## Version history

- **v4.3** — PASS 2b rem-literal snap added (0.875rem→0.75rem tie-down;
  rem unit preserved for font-scale). Found by the runtime geometry probe:
  270 rendered 12/14 trigger asymmetries, one off-grid rem root cause —
  fixed at the source AND guarded at build time. New audit primitives:
  rem-literal parity + tselect trigger padding parity (18/18 total).

- **v2** — engine upgraded: spacing snap default-ON; NEW passes for
  Tailwind fractional utilities, border-radius, and font-size; radius
  chain rebuilt as a clean arithmetic progression (sm/md = r−4, lg/xl = r,
  2xl = r+4, 3xl = r+8); WCAG contrast audit added (4 real AA failures
  fixed); token set expanded; runtime geometry probe; 234 tests (was 167).
- **audit v3/v4 (current)** — contrast audit v3: covers all 5 themes
  (Win98 + WinXP Luna added, both 15/15 AA). Coverage audit v4: NEW
  §Layout Primitives check "Win98 skin bevels (§26e–§26j)" — 16/16
  checks. New regression safety net: theme-skins-retro.test.ts.
- **v18** — engine introduced. Auto-snap + auto-LH on every build.
- **v17** — manual math pass on `download.html` only (superseded).
- **v16** — passive `--space-*` tokens (no enforcement).
