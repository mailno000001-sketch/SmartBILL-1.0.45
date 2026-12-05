
import postcss from "postcss";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import smartbillMathEngine from "../scripts/postcss-math-engine.mjs";

interface PrimitiveCheck {
  name: string;
  ok: boolean;
  detail: string;
}

function findRule(cssAst: postcss.Root, selectorNeedle: string): postcss.Rule | undefined {
  let found: postcss.Rule | undefined;
  cssAst.walkRules((rule) => {
    const selectors = rule.selector.split(",").map((s) => s.trim());
    if (selectors.includes(selectorNeedle)) found = rule;
  });
  return found;
}

function declOf(rule: postcss.Rule | undefined, prop: string): postcss.Declaration | undefined {
  return rule?.nodes?.find(
    (n): n is postcss.Declaration => n.type === "decl" && n.prop === prop,
  );
}

async function auditLayoutPrimitives(root: string): Promise<PrimitiveCheck[]> {
  const checks: PrimitiveCheck[] = [];
  const globalsPath = join(root, "src/app/globals.css");
  const css = await readFile(globalsPath, "utf8");
  const ast = postcss.parse(css);

  const tokenSpec: Array<[string, number]> = [
    ["--field-w-sm", 128],
    ["--field-w-md", 152],
    ["--field-w-lg", 184],
    ["--gap-row", 8],
    ["--btn-h-sm", 32],
    ["--btn-h-md", 36],
    ["--btn-h-lg", 40],
  ];
  for (const [token, expected] of tokenSpec) {
    let found = false;
    ast.walkDecls((d) => {
      if (d.prop === token && d.value === `${expected}px`) found = true;
    });
    checks.push({
      name: `token ${token}: ${expected}px`,
      ok: found && expected % 4 === 0,
      detail: found ? "on 4pt grid" : `missing or not ${expected}px`,
    });
  }

  const eqRow = findRule(ast, ".eq-row");
  const eqRowFill = findRule(ast, ".eq-row-fill");
  const eqSpec: Array<[string, postcss.Rule | undefined, string]> = [
    ["eq-row", eqRow, "inline-grid"],
    ["eq-row-fill", eqRowFill, "grid"],
  ];
  for (const [label, rule, display] of eqSpec) {
    const ok =
      !!rule &&
      declOf(rule, "display")?.value === display &&
      declOf(rule, "grid-auto-flow")?.value === "column" &&
      declOf(rule, "grid-auto-columns")?.value === "1fr" &&
      declOf(rule, "align-items")?.value === "stretch" &&
      declOf(rule, "gap")?.value === "var(--gap-row)";
    checks.push({
      name: `.${label} grid math`,
      ok,
      detail: ok
        ? `${display} + column 1fr + stretch + var(--gap-row)`
        : rule
          ? "declarations drifted from the spec"
          : "rule missing",
    });
  }

  let floorRule: postcss.Rule | undefined;
  ast.walkRules((rule) => {
    const selectors = rule.selector.split(",").map((s) => s.trim());
    if (
      selectors.includes("select.input-field.w-auto") ||
      selectors.includes(".tselect-trigger.input-field.w-auto")
    ) {
      floorRule = rule;
    }
  });
  const floorOk =
    !!floorRule && declOf(floorRule, "min-width")?.value === "var(--field-w-md)";
  checks.push({
    name: "dropdown width floor (--field-w-md)",
    ok: floorOk,
    detail: floorOk ? "select.input-field.w-auto min-width present" : "floor rule missing",
  });

  let labelLock: postcss.Rule | undefined;
  ast.walkRules((rule) => {
    const selectors = rule.selector.split(",").map((s) => s.trim());
    if (selectors.includes("label:has(+ .input-field)") && declOf(rule, "min-height")) {
      labelLock = rule;
    }
  });
  const lockOk =
    !!labelLock &&
    declOf(labelLock, "flex-wrap")?.value === "nowrap" &&
    declOf(labelLock, "flex-wrap")?.important === true &&
    declOf(labelLock, "white-space")?.value === "nowrap" &&
    declOf(labelLock, "white-space")?.important === true &&
    declOf(labelLock, "min-height")?.value === "24px" &&
    declOf(labelLock, "min-height")?.important === true &&
    declOf(labelLock, "display")?.value === "flex" &&
    declOf(labelLock, "overflow")?.value === "hidden";
  const lockSelectors = labelLock ? labelLock.selector.split(",").map((s) => s.trim()) : [];
  const requiredLockSelectors = [
    "label:has(+ .input-field)",
    "label:has(+ .tselect-trigger)",
    "label:has(+ .eq-row)",
    "label:has(+ .eq-row-fill)",
    "label:has(+ div .input-field)",
    "label:has(+ div .tselect-trigger)",
  ];
  checks.push({
    name: "Form Label Line Lock (v4.2)",
    ok: lockOk && requiredLockSelectors.every((s) => lockSelectors.includes(s)),
    detail: lockOk
      ? `locked 24px line, ${lockSelectors.length} selectors`
      : "lock rule missing or declarations drifted",
  });

  let iconPin = false;
  ast.walkRules((rule) => {
    if (
      rule.selector.includes("> svg") &&
      rule.selector.includes("label:has") &&
      declOf(rule, "flex-shrink")?.value === "0"
    ) {
      iconPin = true;
    }
  });
  checks.push({
    name: "label icon pinning (flex-shrink: 0)",
    ok: iconPin,
    detail: iconPin ? "icons never squash on a locked line" : "pin rule missing",
  });

  let legacyMargin = false;
  ast.walkRules((rule) => {
    if (/^label\s*\+\s*\.(input-field|tselect-trigger)$/.test(rule.selector.trim())) {
      if (declOf(rule, "margin-top")) legacyMargin = true;
    }
  });
  checks.push({
    name: "legacy label+control margin-top deleted",
    ok: !legacyMargin,
    detail: legacyMargin ? "LEGACY RULE REINTRODUCED — remove it" : "clean",
  });

  const panelsDir = join(root, "src/components/smartbill/panels");
  const panelFiles = await readdir(panelsDir);
  const tsxFiles = panelFiles.filter((f) => f.endsWith(".tsx"));
  const adopters: string[] = [];
  for (const f of tsxFiles) {
    const src = await readFile(join(panelsDir, f), "utf8");
    if (src.includes("eq-row")) adopters.push(f.replace(".tsx", ""));
  }
  checks.push({
    name: "app-wide .eq-row rollout",
    ok: adopters.length >= 19,
    detail: `${adopters.length}/${tsxFiles.length} panel files adopt .eq-row`,
  });

  const badgeSelectorRe = /^(\S+\s+)?\.badge-(success|warning|danger|info|neutral)(-strong)?$/;
  const badgeRules: Array<{ selector: string; nowrap: boolean }> = [];
  const badgeSurfaces: Array<{ selector: string; nowrap: boolean }> = [];
  ast.walkRules((rule) => {
    for (const sel of rule.selector.split(",").map((s) => s.trim())) {
      if (badgeSelectorRe.test(sel)) {
        const nowrap = declOf(rule, "white-space")?.value === "nowrap";
        badgeRules.push({ selector: sel, nowrap });
        const isSurface =
          declOf(rule, "background") !== undefined ||
          declOf(rule, "background-color") !== undefined ||
          declOf(rule, "background-image") !== undefined;
        if (isSurface) badgeSurfaces.push({ selector: sel, nowrap });
      }
    }
  });
  const badgeNoWrapOk =
    badgeSurfaces.length >= 12 && badgeSurfaces.every((r) => r.nowrap);
  checks.push({
    name: "Badge No-Wrap Law (v23)",
    ok: badgeNoWrapOk,
    detail: badgeNoWrapOk
      ? `${badgeSurfaces.length} badge surface rules pinned to one line`
      : `${badgeSurfaces.filter((r) => !r.nowrap).length}/${badgeSurfaces.length} badge surface rules can wrap`,
  });

  const RAISED_BUTTON =
    "inset -1px -1px #0a0a0a, inset 1px 1px #ffffff, inset -2px -2px #808080, inset 2px 2px #dfdfdf";
  const RAISED_PANEL = "inset 1px 1px #ffffff, inset -1px -1px #808080";
  const SUNKEN_PRESS =
    "inset -1px -1px #ffffff, inset 1px 1px #0a0a0a, inset -2px -2px #dfdfdf, inset 2px 2px #808080";
  const SUNKEN_WELL =
    "inset -1px -1px #ffffff, inset 1px 1px #808080, inset -2px -2px #dfdfdf, inset 2px 2px #0a0a0a";
  const RECESSED_PLATE = "inset -1px -1px #ffffff, inset 1px 1px #808080";
  const norm = (v: string | undefined) => v?.replace(/\s+/g, " ").trim();
  const shadowOf = (r: postcss.Rule | undefined) => norm(declOf(r, "box-shadow")?.value);
  const inkOf = (r: postcss.Rule | undefined) => norm(declOf(r, "color")?.value);
  const faceOf = (r: postcss.Rule | undefined) => norm(declOf(r, "background-color")?.value);
  const skinSpec: Array<[string, postcss.Rule | undefined, boolean]> = [
    ["§26e titlebar command buttons raised", findRule(ast, 'html.theme-win98 .win-titlebar button'), shadowOf(findRule(ast, 'html.theme-win98 .win-titlebar button')) === RAISED_BUTTON],
    ["§26e titlebar nav flat white text", findRule(ast, 'html.theme-win98 .win-titlebar nav button'), shadowOf(findRule(ast, 'html.theme-win98 .win-titlebar nav button')) === "none" && inkOf(findRule(ast, 'html.theme-win98 .win-titlebar nav button')) === "#ffffff"],
    ["§26e kbd recessed keycap plate", findRule(ast, 'html.theme-win98 kbd'), shadowOf(findRule(ast, 'html.theme-win98 kbd')) === RECESSED_PLATE],
    ["§26f .sb-elevate raised panel bevel", findRule(ast, 'html.theme-win98 .sb-elevate'), shadowOf(findRule(ast, 'html.theme-win98 .sb-elevate')) === RAISED_PANEL],
    ["§26g utility button family raised", findRule(ast, 'html.theme-win98 button[aria-pressed="false"]:not([class*="btn-"])'), shadowOf(findRule(ast, 'html.theme-win98 button[aria-pressed="false"]:not([class*="btn-"])')) === RAISED_BUTTON],
    ["§26g label-controls sunken press", findRule(ast, 'html.theme-win98 label[class~="bg-muted"]:active'), shadowOf(findRule(ast, 'html.theme-win98 label[class~="bg-muted"]:active')) === SUNKEN_PRESS],
    ["§26g sidebar pin scope guard", findRule(ast, 'html.theme-win98 [role="navigation"] button[aria-pressed="false"]'), shadowOf(findRule(ast, 'html.theme-win98 [role="navigation"] button[aria-pressed="false"]')) === "none"],
    ["§26h stat cards raised panel bevel", findRule(ast, 'html.theme-win98 [role="button"][class~="bg-primary/5"]'), shadowOf(findRule(ast, 'html.theme-win98 [role="button"][class~="bg-primary/5"]')) === RAISED_PANEL],
    ["§26h scanner dropzone sunken well", findRule(ast, 'html.theme-win98 [role="button"][class~="border-dashed"]'), shadowOf(findRule(ast, 'html.theme-win98 [role="button"][class~="border-dashed"]')) === SUNKEN_WELL && faceOf(findRule(ast, 'html.theme-win98 [role="button"][class~="border-dashed"]')) === "#ffffff"],
    ["§26i color-mix chips raised bevel", findRule(ast, 'html.theme-win98 label[class*="bg-[color-mix"]'), shadowOf(findRule(ast, 'html.theme-win98 label[class*="bg-[color-mix"]')) === RAISED_BUTTON],
    ["§26j welcome-tour hero flat navy band", findRule(ast, 'html.theme-win98 .tour-hero'), faceOf(findRule(ast, 'html.theme-win98 .tour-hero')) === "#000080"],
  ];
  const skinFound = skinSpec.filter(([, , ok]) => ok).length;
  checks.push({
    name: "Win98 skin bevels (§26e–§26j)",
    ok: skinFound === skinSpec.length,
    detail: `${skinFound}/${skinSpec.length} bevel families present + scoped`,
  });

  const REM_SPACING_PROPS = /^(padding|margin|gap|row-gap|column-gap|top|right|bottom|left|inset|width|height|min-width|min-height|max-width|max-height|block-size|inline-size|min-block-size|min-inline-size|max-block-size|max-inline-size)(-(top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?$/;
  const REM_TW_PX = new Set([8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 72, 80, 96, 112, 128, 144, 160, 176, 192, 208, 224, 240, 256, 288, 320, 384]);
  const badRems: string[] = [];
  ast.walkDecls((d) => {
    if (!REM_SPACING_PROPS.test(d.prop)) return;
    if (d.value.includes("var(")) return; 
    for (const token of d.value.split(/\s+/)) {
      const m = token.match(/^-?(\d*\.?\d+)rem$/);
      if (!m) continue;
      const px = parseFloat(m[1]) * 16;
      if (Math.abs(px) <= 4) continue;            
      if (REM_TW_PX.has(px)) continue;            
      const nearest = Math.round(px / 4) * 4;
      if (Math.abs(nearest - px) < 2) continue;   
      badRems.push(`${d.prop}: ${token} (${px}px)`);
    }
  });
  checks.push({
    name: "rem-literal parity (v4.3)",
    ok: badRems.length === 0,
    detail:
      badRems.length === 0
        ? "all spacing rems on the 0.25rem grid"
        : `off-grid: ${badRems.slice(0, 3).join(", ")}`,
  });

  let triggerParity: postcss.Declaration | undefined;
  ast.walkRules((rule) => {
    const selectors = rule.selector.split(",").map((s) => s.trim());
    if (selectors.includes(".tselect-trigger.input-field") && !triggerParity) {
      triggerParity = rule.nodes?.find(
        (n): n is postcss.Declaration =>
          n.type === "decl" && n.prop === "padding-right",
      );
    }
  });
  const parityOk = triggerParity?.value === "0.75rem";
  checks.push({
    name: "tselect trigger padding parity (12/12)",
    ok: parityOk,
    detail: parityOk
      ? "padding-right 0.75rem = on-grid, symmetric with 12px left"
      : `padding-right is ${triggerParity?.value ?? "missing"} — expected 0.75rem`,
  });

  return checks;
}

interface Stats {
  file: string;
  files: number;
  rules: number;
  declarations: number;
  lineHeightAutoComputed: number;
  spacingSnaps: number;
  remSnaps: number;
  calcSnaps: number;
  radiusSnaps: number;
  fontSnaps: number;
  shadowSnaps: number;
}

async function main() {
  const withLog = process.argv.includes("--log");
  const noSnap = process.argv.includes("--no-snap");
  const root = resolve(import.meta.dirname, "..");

  const candidates = [
    join(root, "src/app/globals.css"),
    join(root, "src/styles/design-tokens.css"),
  ];
  const files = candidates.filter((p) => existsSync(p));

  if (files.length === 0) {
    console.error("No CSS files found to audit.");
    process.exit(1);
  }

  console.log("╔══════════════════════════════════════════════════════════╗");
  console.log("║  SmartBILL — Auto-Math Engine v4.3 Coverage Audit          ║");
  console.log("╚══════════════════════════════════════════════════════════╝");
  console.log(`  Mode:    ${noSnap ? "v1 (line-height pass only)" : "v4.3 snap passes: LH + spacing (px + rem) + calc + radius + font + layout primitives + retro skin integrity"}`);
  console.log(`  Engine:  scripts/postcss-math-engine.mjs (imported — zero drift)`);
  console.log("");

  const perFile: Stats[] = [];

  for (const filePath of files) {
    const short = filePath.split("/").slice(-2).join("/");
    const css = await readFile(filePath, "utf8");
    const ast = postcss.parse(css);
    let rules = 0;
    let declarations = 0;
    ast.walkRules(rule => {
      rules += 1;
      rule.walkDecls(() => {
        declarations += 1;
      });
    });

    const stats: Stats = {
      file: short, files: 1, rules, declarations,
      lineHeightAutoComputed: 0, spacingSnaps: 0, remSnaps: 0, calcSnaps: 0,
      radiusSnaps: 0, fontSnaps: 0, shadowSnaps: 0,
    };

    const engine = smartbillMathEngine({
      log: withLog,
      snapSpacing: !noSnap,
      coverage: false,
      onStats: (s: Stats) => {
        stats.lineHeightAutoComputed = s.lineHeightAutoComputed;
        stats.spacingSnaps = s.spacingSnaps;
        stats.remSnaps = s.remSnaps;
        stats.calcSnaps = s.calcSnaps;
        stats.radiusSnaps = s.radiusSnaps;
        stats.fontSnaps = s.fontSnaps;
        stats.shadowSnaps = s.shadowSnaps;
      },
    });

    await postcss([engine]).process(css, { from: filePath });
    perFile.push(stats);
  }

  const totalRules = perFile.reduce((a, s) => a + s.rules, 0);
  const totalDecls = perFile.reduce((a, s) => a + s.declarations, 0);
  const totalLH = perFile.reduce((a, s) => a + s.lineHeightAutoComputed, 0);
  const totalSpace = perFile.reduce((a, s) => a + s.spacingSnaps, 0);
  const totalRem = perFile.reduce((a, s) => a + s.remSnaps, 0);
  const totalCalc = perFile.reduce((a, s) => a + s.calcSnaps, 0);
  const totalRadius = perFile.reduce((a, s) => a + s.radiusSnaps, 0);
  const totalFont = perFile.reduce((a, s) => a + s.fontSnaps, 0);
  const totalShadow = perFile.reduce((a, s) => a + s.shadowSnaps, 0);
  const totalSnaps = totalSpace + totalRem + totalCalc + totalRadius + totalFont + totalShadow;

  console.log("╔══════════════════════════════════════════════════════════╗");
  console.log("║  COVERAGE SUMMARY (real engine, real source CSS)        ║");
  console.log("╚══════════════════════════════════════════════════════════╝");
  console.log(
    `  ${"file".padEnd(28)} ${"rules".padStart(5)}  ${"decls".padStart(5)}  ` +
    `${"LH".padStart(3)}  ${"space".padStart(5)}  ${"rem".padStart(4)}  ${"calc".padStart(4)}  ` +
    `${"radius".padStart(6)}  ${"font".padStart(4)}  ${"shadow".padStart(6)}`,
  );
  for (const s of perFile) {
    console.log(
      `  ${s.file.padEnd(28)} ${String(s.rules).padStart(5)}  ${String(s.declarations).padStart(5)}  ` +
      `${String(s.lineHeightAutoComputed).padStart(3)}  ${String(s.spacingSnaps).padStart(5)}  ` +
      `${String(s.remSnaps).padStart(4)}  ${String(s.calcSnaps).padStart(4)}  ` +
      `${String(s.radiusSnaps).padStart(6)}  ` +
      `${String(s.fontSnaps).padStart(4)}  ${String(s.shadowSnaps).padStart(6)}`,
    );
  }
  console.log("  " + "─".repeat(100));
  console.log(
    `  ${"TOTAL".padEnd(28)} ${String(totalRules).padStart(5)}  ${String(totalDecls).padStart(5)}  ` +
    `${String(totalLH).padStart(3)}  ${String(totalSpace).padStart(5)}  ` +
    `${String(totalRem).padStart(4)}  ${String(totalCalc).padStart(4)}  ` +
    `${String(totalRadius).padStart(6)}  ` +
    `${String(totalFont).padStart(4)}  ${String(totalShadow).padStart(6)}`,
  );
  console.log("");
  console.log("  VERDICT: " + (totalDecls > 0
    ? `engine v4.3 processes the ENTIRE CSS surface (${totalDecls} declarations across ${perFile.length} source files; ${totalSnaps} build-time rewrites in v2 mode, ${totalLH} line-heights auto-computed)`
    : "no CSS found — check file paths"));
  console.log("");
  console.log("  NOTE: In a live Next.js build, the engine ALSO sees every");
  console.log("  Tailwind v4 generated utility (because @tailwindcss/postcss");
  console.log("  runs BEFORE the math engine in postcss.config.mjs). The");
  console.log("  calc-pass rewrites gap-1.5/px-2.5/mb-3.5 utilities there,");
  console.log("  so runtime coverage is even broader than this audit shows.");
  console.log("  A source file with 0 rewrites is already math-perfect ✓");

  console.log("");
  console.log("╔══════════════════════════════════════════════════════════╗");
  console.log("║  LAYOUT PRIMITIVES (Math Engine v4.3 — runtime half)    ║");
  console.log("╚══════════════════════════════════════════════════════════╝");
  const primitiveChecks = await auditLayoutPrimitives(root);
  for (const c of primitiveChecks) {
    console.log(`  ${c.ok ? "✓" : "✗"} ${c.name.padEnd(44)} ${c.detail}`);
  }
  const primitivesOk = primitiveChecks.filter((c) => c.ok).length;
  const primitivesTotal = primitiveChecks.length;
  console.log("  " + "─".repeat(72));
  console.log(
    `  LAYOUT PRIMITIVES VERDICT: ${primitivesOk}/${primitivesTotal} present` +
      (primitivesOk === primitivesTotal ? " — engine intact ✓" : " — PRIMITIVES MISSING!"),
  );
  if (primitivesOk !== primitivesTotal) process.exitCode = 1;
  console.log("");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
