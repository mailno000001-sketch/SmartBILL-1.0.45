import { describe, it, expect, beforeAll } from 'vitest';
import postcss from 'postcss';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const GLOBALS_PATH = join(ROOT, 'src/app/globals.css');

const RAISED_BUTTON =
  'inset -1px -1px #0a0a0a, inset 1px 1px #ffffff, inset -2px -2px #808080, inset 2px 2px #dfdfdf';
const RAISED_PANEL = 'inset 1px 1px #ffffff, inset -1px -1px #808080';
const SUNKEN_PRESS =
  'inset -1px -1px #ffffff, inset 1px 1px #0a0a0a, inset -2px -2px #dfdfdf, inset 2px 2px #808080';
const SUNKEN_WELL =
  'inset -1px -1px #ffffff, inset 1px 1px #808080, inset -2px -2px #dfdfdf, inset 2px 2px #0a0a0a';
const RECESSED_PLATE = 'inset -1px -1px #ffffff, inset 1px 1px #808080';

const SILVER = '#c0c0c0';
const SILVER_HOT = '#d4d4d4';
const BEVEL_EDGE = '#808080';

let css = '';
let ast: postcss.Root;

beforeAll(async () => {
  css = await readFile(GLOBALS_PATH, 'utf8');
  ast = postcss.parse(css);
});

function ruleWith(selector: string): postcss.Rule | undefined {
  let found: postcss.Rule | undefined;
  ast.walkRules((rule) => {
    const selectors = rule.selector.split(',').map((s) => s.trim());
    if (selectors.includes(selector)) found = rule;
  });
  return found;
}

function decl(rule: postcss.Rule | undefined, prop: string): postcss.Declaration | undefined {
  return rule?.nodes?.find(
    (n): n is postcss.Declaration => n.type === 'decl' && n.prop === prop,
  );
}

function norm(value: string | undefined): string | undefined {
  return value?.replace(/\s+/g, ' ').trim();
}

function shadowOf(rule: postcss.Rule | undefined): string | undefined {
  return norm(decl(rule, 'box-shadow')?.value);
}

describe('retro skins — §26e titlebar command buttons', () => {
  const btn = () => ruleWith('html.theme-win98 .win-titlebar button');

  it('the raised command-button rule exists', () => {
    expect(btn()).toBeDefined();
  });

  it('silver face + black ink (the 98 toolbar button look)', () => {
    expect(norm(decl(btn(), 'background-color')?.value)).toBe(SILVER);
    expect(norm(decl(btn(), 'color')?.value)).toBe('#000000');
    expect(norm(decl(btn(), 'border-color')?.value)).toBe(SILVER);
  });

  it('carries the classic 4-layer raised button bevel', () => {
    expect(shadowOf(btn())).toBe(RAISED_BUTTON);
  });

  it('kills any gradient wash on the face (background-image: none)', () => {
    expect(norm(decl(btn(), 'background-image')?.value)).toBe('none');
  });

  it('hover brightens the face to #d4d4d4 and KEEPS the bevel', () => {
    const hover = ruleWith('html.theme-win98 .win-titlebar button:hover');
    expect(norm(decl(hover, 'background-color')?.value)).toBe(SILVER_HOT);
    expect(shadowOf(hover)).toBe(RAISED_BUTTON);
  });

  it('disabled buttons keep the raised face with dimmed #808080 ink', () => {
    const disabled = ruleWith('html.theme-win98 .win-titlebar button:disabled');
    expect(norm(decl(disabled, 'color')?.value)).toBe(BEVEL_EDGE);
  });
});

describe('retro skins — §26e breadcrumb contrast fix (flat white text)', () => {
  it('the whole nav trail is pinned to white ink on the navy bar', () => {
    const nav = ruleWith('html.theme-win98 .win-titlebar nav');
    expect(norm(decl(nav, 'color')?.value)).toBe('#ffffff');
  });

  it('nav crumbs are TEXT navigation, not command buttons — flat + unboxed', () => {
    const navBtn = ruleWith('html.theme-win98 .win-titlebar nav button');
    expect(norm(decl(navBtn, 'background-color')?.value)).toBe('transparent');
    expect(norm(decl(navBtn, 'border-color')?.value)).toBe('transparent');
    expect(norm(decl(navBtn, 'color')?.value)).toBe('#ffffff');
    expect(shadowOf(navBtn)).toBe('none');
  });

  it('nav hover = underline, never a raised bevel', () => {
    const hover = ruleWith('html.theme-win98 .win-titlebar nav button:hover');
    expect(shadowOf(hover)).toBe('none');
    expect(norm(decl(hover, 'text-decoration')?.value)).toBe('underline');
  });
});

describe('retro skins — §26e kbd keycaps (recessed silver plate)', () => {
  const kbd = () => ruleWith('html.theme-win98 kbd');

  it('the recessed keycap rule exists', () => {
    expect(kbd()).toBeDefined();
  });

  it('silver plate + black ink, no border, no radius (98 had neither)', () => {
    expect(norm(decl(kbd(), 'background-color')?.value)).toBe(SILVER);
    expect(norm(decl(kbd(), 'color')?.value)).toBe('#000000');
    expect(norm(decl(kbd(), 'border')?.value)).toBe('none');
    expect(norm(decl(kbd(), 'border-radius')?.value)).toBe('0');
  });

  it('carries the 2-layer recessed plate shadow', () => {
    expect(shadowOf(kbd())).toBe(RECESSED_PLATE);
  });
});

describe('retro skins — §26f .sb-elevate panel bevel (cards match .card)', () => {
  const elevate = () => ruleWith('html.theme-win98 .sb-elevate');

  it('the .sb-elevate bevel rule exists', () => {
    expect(elevate()).toBeDefined();
  });

  it('carries the 2-layer raised PANEL bevel (the .card recipe)', () => {
    expect(shadowOf(elevate())).toBe(RAISED_PANEL);
  });

  it('edge color matches the .card border (#808080)', () => {
    expect(norm(decl(elevate(), 'border-color')?.value)).toBe(BEVEL_EDGE);
  });

  it('THE CARD-MATCH GUARANTEE: .sb-elevate box-shadow === .card box-shadow', () => {
    const card = ruleWith('html.theme-win98 .card');
    expect(card).toBeDefined();
    expect(shadowOf(elevate())).toBe(shadowOf(card));
  });

  it('hover never lifts or re-tints the card (transform: none, same bevel)', () => {
    const hover = ruleWith('html.theme-win98 .sb-elevate:hover');
    expect(norm(decl(hover, 'transform')?.value)).toBe('none');
    expect(shadowOf(hover)).toBe(RAISED_PANEL);
    expect(norm(decl(hover, 'border-color')?.value)).toBe(BEVEL_EDGE);
  });
});

describe('retro skins — §26g utility button family (raised bevel)', () => {
  const family = () =>
    ruleWith('html.theme-win98 button[aria-pressed="false"]:not([class*="btn-"])');

  it('the one family rule exists', () => {
    expect(family()).toBeDefined();
  });

  it('covers EVERY enumerated utility face in ONE selector list (17 shapes)', () => {
    const expected = [
      'html.theme-win98 button[class~="bg-secondary"]',
      'html.theme-win98 button[class~="bg-muted"]',
      'html.theme-win98 button[class~="bg-primary/5"]',
      'html.theme-win98 button[class~="bg-primary/20"]',
      'html.theme-win98 button[class~="bg-primary/30"]',
      'html.theme-win98 button[class~="bg-destructive/5"]',
      'html.theme-win98 button[class~="bg-destructive/10"]',
      'html.theme-win98 button[class~="bg-destructive/20"]',
      'html.theme-win98 button[class~="border-border"][class~="hover:bg-secondary"]',
      'html.theme-win98 button[aria-pressed="false"]:not([class*="btn-"])',
      'html.theme-win98 button[class~="border"][class~="hover:bg-muted"]:not([class*="btn-"])',
      'html.theme-win98 button[class~="border"][class~="hover:bg-accent"]:not([class*="btn-"])',
      'html.theme-win98 label[class~="bg-muted"]',
      'html.theme-win98 label[class~="bg-card"]',
      'html.theme-win98 label[class~="bg-secondary"]',
      'html.theme-win98 label[class~="bg-primary/5"]',
      'html.theme-win98 label[class~="bg-destructive/5"]',
    ];
    const selectors = family()!.selector.split(',').map((s) => s.trim());
    expect(selectors).toEqual(expect.arrayContaining(expected));
    expect(selectors).toHaveLength(expected.length);
  });

  it('silver face + black ink + the raised button bevel', () => {
    expect(norm(decl(family(), 'background-color')?.value)).toBe(SILVER);
    expect(norm(decl(family(), 'color')?.value)).toBe('#000000');
    expect(shadowOf(family())).toBe(RAISED_BUTTON);
  });

  it('hover brightens to #d4d4d4 and keeps the bevel', () => {
    const hover = ruleWith(
      'html.theme-win98 button[aria-pressed="false"]:not([class*="btn-"]):hover',
    );
    expect(norm(decl(hover, 'background-color')?.value)).toBe(SILVER_HOT);
    expect(shadowOf(hover)).toBe(RAISED_BUTTON);
  });
});

describe('retro skins — §26g label-controls get the sunken press', () => {
  it('label :active rules invert the bevel (the §24 pressed recipe)', () => {
    const press = ruleWith('html.theme-win98 label[class~="bg-muted"]:active');
    expect(press).toBeDefined();
    expect(shadowOf(press)).toBe(SUNKEN_PRESS);
  });

  it('the press rule covers the label family (bg-muted + 4 siblings)', () => {
    const press = ruleWith('html.theme-win98 label[class~="bg-muted"]:active');
    const selectors = press!.selector.split(',').map((s) => s.trim());
    expect(selectors).toHaveLength(5);
    expect(selectors).toContain('html.theme-win98 label[class~="bg-card"]:active');
    expect(selectors).toContain('html.theme-win98 label[class~="bg-secondary"]:active');
    expect(selectors).toContain('html.theme-win98 label[class~="bg-primary/5"]:active');
    expect(selectors).toContain('html.theme-win98 label[class~="bg-destructive/5"]:active');
  });
});

describe('retro skins — §26g sidebar pin scope guard', () => {
  it('the sidebar pin (aria-pressed) is exempt from the raised face', () => {
    const guard = ruleWith(
      'html.theme-win98 [role="navigation"] button[aria-pressed="false"]',
    );
    expect(guard).toBeDefined();
    expect(norm(decl(guard, 'background-color')?.value)).toBe('transparent');
    expect(shadowOf(guard)).toBe('none');
    expect(norm(decl(guard, 'color')?.value)).toBe('var(--sidebar-foreground)');
  });

  it('the guard hover uses the sidebar accent tokens, never a bevel', () => {
    const hover = ruleWith(
      'html.theme-win98 [role="navigation"] button[aria-pressed="false"]:hover',
    );
    expect(norm(decl(hover, 'background-color')?.value)).toBe('var(--sidebar-accent)');
    expect(norm(decl(hover, 'color')?.value)).toBe('var(--sidebar-accent-foreground)');
    expect(shadowOf(hover)).toBe('none');
  });
});

describe('retro skins — §26h clickable stat cards (raised panel bevel)', () => {
  const statCard = () => ruleWith('html.theme-win98 [role="button"][class~="bg-primary/5"]');

  it('the stat-card family rule exists', () => {
    expect(statCard()).toBeDefined();
  });

  it('covers the tinted stat-card faces in ONE selector list', () => {
    const selectors = statCard()!.selector.split(',').map((s) => s.trim());
    expect(selectors).toContain('html.theme-win98 [role="button"][class~="bg-[var(--sb-info-soft)]"]');
    expect(selectors).toContain('html.theme-win98 [role="button"][class~="bg-destructive/10"]');
    expect(selectors).toContain('html.theme-win98 [role="button"][class~="bg-muted/50"]');
  });

  it('cards first, buttons second: the 2-layer PANEL bevel + silver face', () => {
    expect(shadowOf(statCard())).toBe(RAISED_PANEL);
    expect(norm(decl(statCard(), 'background-color')?.value)).toBe(SILVER);
    expect(norm(decl(statCard(), 'border-color')?.value)).toBe(BEVEL_EDGE);
  });

  it('hover never lifts the stat card (transform: none, same bevel)', () => {
    const hover = ruleWith('html.theme-win98 [role="button"][class~="bg-primary/5"]:hover');
    expect(norm(decl(hover, 'transform')?.value)).toBe('none');
    expect(shadowOf(hover)).toBe(RAISED_PANEL);
  });
});

describe('retro skins — §26h scanner drop-zone (classic sunken well)', () => {
  const dropzone = () => ruleWith('html.theme-win98 [role="button"][class~="border-dashed"]');

  it('the drop-zone well rule exists', () => {
    expect(dropzone()).toBeDefined();
  });

  it('98 had no dashed borders — the border becomes a SOLID 1px #808080', () => {
    expect(norm(decl(dropzone(), 'border')?.value)).toBe(`1px solid ${BEVEL_EDGE}`);
  });

  it('white recessed field face (the "drop into this recess" metaphor)', () => {
    expect(norm(decl(dropzone(), 'background-color')?.value)).toBe('#ffffff');
    expect(shadowOf(dropzone())).toBe(SUNKEN_WELL);
  });

  it('hover keeps the well (no lift, no re-tint)', () => {
    const hover = ruleWith('html.theme-win98 [role="button"][class~="border-dashed"]:hover');
    expect(norm(decl(hover, 'background-color')?.value)).toBe('#ffffff');
    expect(shadowOf(hover)).toBe(SUNKEN_WELL);
  });
});

describe('retro skins — §26i tinted color-mix chips (raised bevel)', () => {
  it('label chips carrying a bg-[color-mix(…)] face get the raised bevel', () => {
    const chip = ruleWith('html.theme-win98 label[class*="bg-[color-mix"]');
    expect(chip).toBeDefined();
    expect(shadowOf(chip)).toBe(RAISED_BUTTON);
    expect(norm(decl(chip, 'background-color')?.value)).toBe(SILVER);
    expect(norm(decl(chip, 'color')?.value)).toBe('#000000');
  });

  it('button chips get the same treatment in the same rule', () => {
    const chip = ruleWith('html.theme-win98 label[class*="bg-[color-mix"]');
    const selectors = chip!.selector.split(',').map((s) => s.trim());
    expect(selectors).toContain('html.theme-win98 button[class*="bg-[color-mix"]');
  });

  it('chip hover brightens to #d4d4d4 with the bevel intact', () => {
    const hover = ruleWith('html.theme-win98 label[class*="bg-[color-mix"]:hover');
    expect(norm(decl(hover, 'background-color')?.value)).toBe(SILVER_HOT);
    expect(shadowOf(hover)).toBe(RAISED_BUTTON);
  });
});

describe('retro skins — §26j welcome-tour hero (navy band + raised plate)', () => {
  it('the hero band paints flat navy (the classic 98 selection/title color)', () => {
    const r = ruleWith('html.theme-win98 .tour-hero');
    expect(r).toBeDefined();
    expect(norm(decl(r, 'background-color')?.value)).toBe('#000080');
  });

  it('the decorative glass-blur circles flatten to nothing (background only)', () => {
    const r = ruleWith('html.theme-win98 .tour-hero .blur-2xl');
    expect(r).toBeDefined();
    expect(norm(decl(r, 'background')?.value)).toBe('none');
  });

  it('the icon plate carries the raised panel bevel + a 1px outer edge ring', () => {
    const r = ruleWith('html.theme-win98 .tour-hero-plate');
    expect(r).toBeDefined();
    expect(shadowOf(r)).toBe(`${RAISED_PANEL}, 0 0 0 1px #808080`);
  });

  it('the step chip + Skip button are real 98 controls on the navy band (Rule 5 refine)', () => {
    const chip = ruleWith('html.theme-win98 .tour-step-chip');
    expect(norm(decl(chip, 'color')?.value)).toBe('#ffffff');
    expect(norm(decl(chip, 'background-color')?.value)).toBe('#000080');
    const skip = ruleWith('html.theme-win98 .tour-skip');
    expect(norm(decl(skip, 'color')?.value)).toBe('#000000');
    expect(norm(decl(skip, 'background-color')?.value)).toBe(SILVER);
    expect(shadowOf(skip)).toBe(RAISED_BUTTON);
  });

  it("Skip's hover = the barely-there hot state with the raised bevel intact", () => {
    const hover = ruleWith('html.theme-win98 .tour-skip:hover');
    expect(hover).toBeDefined();
    expect(norm(decl(hover, 'background-color')?.value)).toBe('#d4d4d4');
    expect(norm(decl(hover, 'color')?.value)).toBe('#000000');
    expect(shadowOf(hover)).toBe(RAISED_BUTTON);
  });

  it('XP skins the tour with Luna rules (§23e-refine — hero band + Luna Skip button)', () => {
    const hero = ruleWith('html.theme-winxp .tour-hero');
    expect(hero).toBeDefined();
    expect(decl(hero, 'background-image')?.value).toContain('linear-gradient');
    const skip = ruleWith('html.theme-winxp .tour-skip');
    expect(skip).toBeDefined();
    expect(norm(decl(skip, 'background-color')?.value)).toBe('#ece9d8');
    expect(decl(skip, 'background-image')?.value).toContain('linear-gradient');
    const chip = ruleWith('html.theme-winxp .tour-step-chip');
    expect(chip).toBeDefined();
    expect(norm(decl(chip, 'background-color')?.value)).toBe('#0033c0');
    const dots = ast.nodes?.find(
      (n) => n.type === 'rule' && (n as postcss.Rule).selector.includes('html.theme-winxp .tour-step-dots'),
    );
    expect(dots).toBeDefined();
  });
});

describe('retro skins — §26e–§26j scoping contract (no leaks)', () => {
  function collectSectionRules(): postcss.Rule[] {
    const rules: postcss.Rule[] = [];
    let section = ''; 
    for (const node of ast.nodes ?? []) {
      if (node.type === 'comment') {
        const text = (node as postcss.Comment).text;
        const m = text.match(/──\s*26([a-z])\./);
        if (m) {
          section = m[1];
        } else if (/──\s*§28/.test(text)) {
          section = 'done'; 
        } else if (/RETRO DESKTOP THEMES/.test(text)) {
          section = 'xp'; 
        }
      } else if (node.type === 'rule' && 'efghij'.includes(section) && section !== '') {
        rules.push(node as postcss.Rule);
      }
    }
    return rules;
  }

  it('the §26e–§26j region contains rules (the markers are found)', () => {
    const rules = collectSectionRules();
    expect(rules.length).toBeGreaterThanOrEqual(10);
  });

  it('EVERY rule in the region is scoped to html.theme-win98 (every selector)', () => {
    const offenders: string[] = [];
    for (const rule of collectSectionRules()) {
      for (const sel of rule.selector.split(',')) {
        if (!sel.trim().startsWith('html.theme-win98')) offenders.push(sel.trim());
      }
    }
    expect(offenders).toEqual([]);
  });

  it('EVERY rule in the region is UNLAYERED (top-level — beats @layer utilities)', () => {
    const offenders: string[] = [];
    for (const rule of collectSectionRules()) {
      if (rule.parent !== ast) offenders.push(rule.selector);
    }
    expect(offenders).toEqual([]);
  });

  it('no §26e–§26j rule touches layout metrics (paint-only overlay)', () => {
    const PAINT_PROPS = new Set([
      'background-color', 'background-image', 'background', 'border-color',
      'border', 'color', 'box-shadow', 'text-decoration', 'outline',
      'outline-offset', 'transform', 'border-radius', 'border-top-width',
    ]);
    const offenders: string[] = [];
    for (const rule of collectSectionRules()) {
      for (const node of rule.nodes ?? []) {
        if (node.type === 'decl' && !PAINT_PROPS.has((node as postcss.Declaration).prop)) {
          offenders.push(`${rule.selector.split(',')[0].trim()} { ${(node as postcss.Declaration).prop} }`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('retro skins — §28 v25 scoping contract (no leaks + sanctioned widget exception)', () => {
  function collectSection28Rules(): postcss.Rule[] {
    const rules: postcss.Rule[] = [];
    let in28 = false;
    for (const node of ast.nodes ?? []) {
      if (node.type === 'comment') {
        const text = (node as postcss.Comment).text;
        if (/──\s*§28/.test(text)) in28 = true;
        else if (/RETRO DESKTOP THEMES/.test(text)) in28 = false; 
      } else if (node.type === 'rule' && in28) {
        rules.push(node as postcss.Rule);
      }
    }
    return rules;
  }

  it('the §28 region exists and contains rules (the markers are found)', () => {
    expect(collectSection28Rules().length).toBeGreaterThanOrEqual(10);
  });

  it('EVERY §28 rule is scoped to html.theme-win98 (every selector)', () => {
    const offenders: string[] = [];
    for (const rule of collectSection28Rules()) {
      for (const sel of rule.selector.split(',')) {
        if (!sel.trim().startsWith('html.theme-win98')) offenders.push(sel.trim());
      }
    }
    expect(offenders).toEqual([]);
  });

  it('EVERY §28 rule is UNLAYERED (top-level)', () => {
    const offenders: string[] = [];
    for (const rule of collectSection28Rules()) {
      if (rule.parent !== ast) offenders.push(rule.selector);
    }
    expect(offenders).toEqual([]);
  });

  it('§28 stays paint-only EXCEPT the sanctioned native-widget reskin', () => {
    const PAINT_PROPS = new Set([
      'background-color', 'background-image', 'background', 'border-color',
      'border', 'color', 'box-shadow', 'text-decoration', 'outline',
      'outline-offset', 'transform', 'border-radius', 'border-top-width',
      'background-position', 'background-repeat', 
      'white-space',                               
      'border-top-color',                          
      'appearance', '-webkit-appearance', 'width', 'height', 'flex',
    ]);
    const offenders: string[] = [];
    for (const rule of collectSection28Rules()) {
      const isNativeWidget = /input\[type=("checkbox"|"radio"|checkbox|radio)\]/.test(rule.selector);
      for (const node of rule.nodes ?? []) {
        if (node.type === 'decl') {
          const prop = (node as postcss.Declaration).prop;
          const metric = ['width', 'height', 'flex', 'appearance', '-webkit-appearance'].includes(prop);
          if (!PAINT_PROPS.has(prop) || (metric && !isNativeWidget)) {
            offenders.push(`${rule.selector.split(',')[0].trim()} { ${prop} }`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('retro skins — Windows XP (Luna) twin contract', () => {
  it('the XP token block exists with the Luna face + 4px radius', () => {
    const xp = ruleWith('html.theme-winxp');
    expect(xp).toBeDefined();
    expect(norm(decl(xp, '--background')?.value)).toBe('#ece9d8');
    expect(norm(decl(xp, '--radius')?.value)).toBe('4px');
  });

  it('XP skins its own titlebar (the Luna gradient bar + buttons)', () => {
    expect(ruleWith('html.theme-winxp .win-titlebar')).toBeDefined();
    expect(ruleWith('html.theme-winxp .win-titlebar button')).toBeDefined();
  });

  it('the Win98 bevel recipes never appear unscoped anywhere in the file', () => {
    const offenders: string[] = [];
    ast.walkRules((rule) => {
      const shadow = shadowOf(rule);
      if (shadow === RAISED_BUTTON || shadow === RAISED_PANEL) {
        if (!rule.selector.includes('theme-win98')) offenders.push(rule.selector);
      }
    });
    expect(offenders).toEqual([]);
  });
});

describe('retro skins — v29 brand-pill caption flatten → owner removal', () => {

  it('WindowChrome.tsx no longer renders the win-brand-pill hook class (owner removal)', async () => {
    const tsx = await readFile(join(ROOT, 'src/components/smartbill/WindowChrome.tsx'), 'utf8');
    expect(tsx).not.toContain('win-brand-pill');
  });

  it('the dead win-brand-pill skin rules are gone from the stylesheet', () => {
    expect(ruleWith('html.theme-win98 .win-brand-pill')).toBeUndefined();
    expect(ruleWith('html.theme-winxp .win-brand-pill')).toBeUndefined();
  });
});
