import type { Metadata } from "next";
import { headers } from "next/headers";
import Script from "next/script";
import "../styles/design-tokens.css";
import "./globals.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/600.css";
import "@fontsource/roboto/700.css";
import "@fontsource/open-sans/400.css";
import "@fontsource/open-sans/500.css";
import "@fontsource/open-sans/600.css";
import "@fontsource/open-sans/700.css";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "@fontsource/montserrat/400.css";
import "@fontsource/montserrat/500.css";
import "@fontsource/montserrat/600.css";
import "@fontsource/montserrat/700.css";
import "@fontsource/source-sans-3/400.css";
import "@fontsource/source-sans-3/500.css";
import "@fontsource/source-sans-3/600.css";
import "@fontsource/source-sans-3/700.css";
import "@fontsource/nunito-sans/400.css";
import "@fontsource/nunito-sans/500.css";
import "@fontsource/nunito-sans/600.css";
import "@fontsource/nunito-sans/700.css";
import "@fontsource/lato/400.css";
import "@fontsource/lato/700.css";
import "@fontsource/merriweather/400.css";
import "@fontsource/merriweather/500.css";
import "@fontsource/merriweather/600.css";
import "@fontsource/merriweather/700.css";
import "@fontsource/lora/400.css";
import "@fontsource/lora/500.css";
import "@fontsource/lora/600.css";
import "@fontsource/lora/700.css";
import "@fontsource/playfair-display/400.css";
import "@fontsource/playfair-display/500.css";
import "@fontsource/playfair-display/600.css";
import "@fontsource/playfair-display/700.css";
import "@fontsource/fira-code/400.css";
import "@fontsource/fira-code/500.css";
import "@fontsource/fira-code/600.css";
import "@fontsource/fira-code/700.css";
import "@fontsource/source-code-pro/400.css";
import "@fontsource/source-code-pro/500.css";
import "@fontsource/source-code-pro/600.css";
import "@fontsource/source-code-pro/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@fontsource/ibm-plex-mono/700.css";
import "@fontsource/cascadia-code/400.css";
import "@fontsource/cascadia-code/500.css";
import "@fontsource/cascadia-code/600.css";
import "@fontsource/cascadia-code/700.css";
import "@fontsource/ubuntu-mono/400.css";
import "@fontsource/ubuntu-mono/700.css";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "@fontsource/vt323/400.css";
import "@fortawesome/fontawesome-free/css/fontawesome.min.css";
import "@fortawesome/fontawesome-free/css/solid.min.css";
import "@fortawesome/fontawesome-free/css/regular.min.css";
import "@fortawesome/fontawesome-free/css/brands.min.css";
import "../styles/fa-font-display.css";

export const metadata: Metadata = {
  title: "SmartBILL — Invoice Manager (Desktop)",
  description:
    "SmartBILL desktop invoice manager. Create, scan, and manage GST invoices, parties, products and ledgers.",
  keywords: [
    "SmartBILL",
    "Invoice",
    "GST",
    "Billing",
    "Desktop",
    "Next.js",
  ],
  authors: [{ name: "SmartBILL" }],
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/smartbill-favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
      { url: "/favicon-32.png", type: "image/png", sizes: "32x32" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get('x-nonce') ?? '';
  return (
    <html lang="en" suppressHydrationWarning>
      <head>

        <meta name="application-name" content="SmartBILL" />

        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#006FFC" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#020617" />

        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `
          (function() {
            try {
              var fs = localStorage.getItem('smartbill_a11y_font_size') || localStorage.getItem('smartbill_font_size');
              if (fs) {
                var px = fs === 'small' ? '14px' : fs === 'large' ? '18px' : fs === 'xl' ? '20px' : '16px';
                document.documentElement.style.fontSize = px;
              }
              /* Font SCALE (the Ctrl +/-/0 system) — restore before paint.
                 FOUC FIX: the continuous scale (0.85–1.30, stored by
                 setFontScale in src/utils/ui-utils.ts) was previously NOT
                 read here, so a keyboard-set scale was silently lost on
                 every reload (nothing re-applied it post-mount either).
                 Reads AFTER the legacy block so the newer continuous system
                 wins whenever both keys exist (the Preferences dropdown
                 writes both in sync). KEEP IN SYNC with getFontScale() +
                 applyFontScale() in src/utils/ui-utils.ts (clamps + NaN
                 guard). */
              var fsc = parseFloat(localStorage.getItem('smartbill_font_scale'));
              if (!isNaN(fsc)) {
                fsc = Math.max(0.85, Math.min(1.3, fsc));
                document.documentElement.style.fontSize = String(fsc * 100) + '%';
              }
              /* Smooth scrolling: restore from localStorage before paint.
                 FIX: use toggle (not just add) so the 'off' state is respected. */
              var smoothVal = localStorage.getItem('smartbill_smooth_scroll');
              document.documentElement.classList.toggle('smooth-scroll', smoothVal !== '0');
              /* Animation speed: restore from localStorage before paint. */
              var animSpeed = localStorage.getItem('smartbill_animation_speed') || '1x';
              var animMult = parseFloat(animSpeed) || 1;
              document.documentElement.style.setProperty('--animation-speed', String(1 / animMult));
              /* Text Style (v22): restore the font-family choice before paint.
                 The raw key goes on <html data-font="...">; globals.css maps
                 every [data-font='<key>'] to a --app-font-family stack which
                 --font-sans resolves through — no per-key stack duplication
                 here (KEEP keys in sync with TEXT_STYLES in
                 src/utils/textStyles.ts). Unknown/missing key → attribute
                 not written → :root default (Inter) applies. */
              var tsKey = localStorage.getItem('smartbill_text_style');
              if (tsKey) { document.documentElement.setAttribute('data-font', tsKey); }
              /* Reduce Motion: now driven entirely by the OS-level
                 prefers-reduced-motion setting (globals.css has 3
                 @media blocks that disable all animations). The manual
                 Settings toggle was removed; legacy localStorage keys
                 are no longer read. */
              var html = document.documentElement;
              var pref = localStorage.getItem('smartbill_theme_pref');
              var darkMode = localStorage.getItem('smartbill_dark_mode');
              /* Warm/cool slider — v10 "Daylight": REAL Planckian-locus white
                 point (Tanner Helland blackbody Kelvin→RGB→OKLCH).
                 0% → 10000K cool daylight, 50% → 6500K D65 neutral,
                 100% → 2700K warm bulb. Tints every WHITE surface (globals.css
                 reads --sb-warmth-hue/chroma); text + accents stay fixed.
                 Keep in sync with warmthToOklch() in src/utils/color-temp.ts. */
              var warmth = parseInt(localStorage.getItem('smartbill_warmth') || '50', 10);
              if (!isNaN(warmth)) {
                warmth = Math.max(0, Math.min(100, warmth));
                var wKelvin = warmth <= 50 ? 10000 - (warmth / 50) * 3500 : 6500 - ((warmth - 50) / 50) * 3800;
                var wT = wKelvin / 100, wR, wG, wB;
                if (wT <= 66) { wR = 255; } else { wR = 329.698727446 * Math.pow(wT - 60, -0.1332047592); }
                if (wT <= 66) { wG = 99.4708025861 * Math.log(wT) - 161.1195681661; } else { wG = 288.1221695283 * Math.pow(wT - 60, -0.0755148492); }
                if (wT >= 66) { wB = 255; } else if (wT <= 19) { wB = 0; } else { wB = 138.5177312231 * Math.log(wT - 10) - 305.0447927307; }
                var wCl = function(x) { return Math.min(255, Math.max(0, x)); };
                var wLin = function(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
                var wLr = wLin(wCl(wR) / 255), wLg = wLin(wCl(wG) / 255), wLb = wLin(wCl(wB) / 255);
                var wL = 0.4122214708 * wLr + 0.5363325363 * wLg + 0.0514459929 * wLb;
                var wM = 0.2119034982 * wLr + 0.6806995451 * wLg + 0.1073969566 * wLb;
                var wS = 0.0883024619 * wLr + 0.2817188376 * wLg + 0.6299787005 * wLb;
                var wLc = Math.cbrt(wL), wMc = Math.cbrt(wM), wSc = Math.cbrt(wS);
                var wA = 1.9779984951 * wLc - 2.428592205 * wMc + 0.4505937099 * wSc;
                var wBv = 0.0259040371 * wLc + 0.7827717662 * wMc - 0.808675766 * wSc;
                var wHue = Math.atan2(wBv, wA) * 180 / Math.PI; if (wHue < 0) wHue += 360;
                var wChroma = Math.sqrt(wA * wA + wBv * wBv) * (wKelvin <= 6500 ? 0.2 : 0.26);
                if (wChroma < 0.006) { wChroma = 0.003; wHue = 70; }
                html.style.setProperty('--sb-warmth-hue', String(wHue));
                html.style.setProperty('--sb-warmth-chroma', String(wChroma));
              }
              /* Accent color (light AND dark themes — not grayscale or the
                 retro win98/winxp skins, which ship fixed authentic palettes) —
                 overrides --primary etc. NOTE: isDark mirrors the theme-class
                 block below — when pref is system/unset it ALSO honors the
                 legacy smartbill_dark_mode key (E-016), so a legacy-key dark
                 user gets the DARK-tuned accent tokens at first paint instead
                 of light ones until React mounts. KEEP IN SYNC with that block. */
              var accent = localStorage.getItem('smartbill_accent');
              var isDark = (pref === 'dark') ||
                ((pref === 'system' || pref === null || pref === '' || pref === undefined) &&
                  ((darkMode === 'true' || darkMode === '1') ||
                    (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)));
              var isColored = (pref === 'grayscale' || pref === 'win98' || pref === 'winxp');
              var accentApplies = !isColored && accent && accent !== 'emerald' && accent !== 'default';
              if (accentApplies) {
                var accentMap = {
                  teal:    {L:0.48,C:0.13,dL:0.66,dC:0.13,H:185,dt:false},
                  cyan:    {L:0.50,C:0.15,dL:0.72,dC:0.15,H:200,dt:false},
                  sky:     {L:0.50,C:0.16,dL:0.72,dC:0.16,H:220,dt:false},
                  blue:    {L:0.46,C:0.18,dL:0.68,dC:0.18,H:250,dt:false},
                  indigo:  {L:0.43,C:0.20,dL:0.65,dC:0.20,H:265,dt:false},
                  violet:  {L:0.53,C:0.22,dL:0.70,dC:0.22,H:280,dt:false},
                  purple:  {L:0.48,C:0.19,dL:0.68,dC:0.19,H:305,dt:false},
                  magenta: {L:0.51,C:0.24,dL:0.70,dC:0.24,H:330,dt:false},
                  pink:    {L:0.60,C:0.18,dL:0.72,dC:0.18,H:355,dt:true},
                  rose:    {L:0.53,C:0.17,dL:0.70,dC:0.17,H:15,dt:false},
                  red:     {L:0.46,C:0.22,dL:0.66,dC:0.22,H:27,dt:false},
                  coral:   {L:0.60,C:0.16,dL:0.72,dC:0.16,H:35,dt:true},
                  orange:  {L:0.53,C:0.18,dL:0.70,dC:0.18,H:50,dt:false},
                  amber:   {L:0.60,C:0.15,dL:0.75,dC:0.15,H:70,dt:true},
                  yellow:  {L:0.66,C:0.16,dL:0.78,dC:0.16,H:90,dt:true},
                  lime:    {L:0.63,C:0.14,dL:0.75,dC:0.14,H:120,dt:true},
                  green:   {L:0.48,C:0.16,dL:0.68,dC:0.16,H:140,dt:false},
                  forest:  {L:0.40,C:0.12,dL:0.62,dC:0.12,H:155,dt:false},
                  mint:    {L:0.60,C:0.12,dL:0.75,dC:0.12,H:170,dt:true}
                };
                var ac = accentMap[accent];
                if (ac !== undefined) {
                  var aL = isDark ? ac.dL : ac.L;
                  var aC = isDark ? ac.dC : ac.C;
                  var p = 'oklch(' + aL + ' ' + aC + ' ' + ac.H + ')';
                  var pf = isDark ? 'oklch(0.14 0.02 ' + ac.H + ')' : (ac.dt ? 'oklch(0.14 0 0)' : 'oklch(0.99 0.01 ' + ac.H + ')');
                  var accL = isDark ? Math.min(aL + 0.05, 0.85) : Math.min(aL + 0.35, 0.92);
                  var accC = isDark ? aC * 0.3 : aC * 0.25;
                  var av = 'oklch(' + accL + ' ' + accC + ' ' + ac.H + ')';
                  var af = isDark ? 'oklch(0.14 0.02 ' + ac.H + ')' : (ac.dt ? 'oklch(0.20 0 0)' : 'oklch(0.25 0.08 ' + ac.H + ')');
                  var sL = isDark ? Math.max(aL - 0.08, 0.50) : Math.max(aL - 0.06, 0.35);
                  var sv = 'oklch(' + sL + ' ' + aC + ' ' + ac.H + ')';
                  html.style.setProperty('--primary', p);
                  html.style.setProperty('--primary-foreground', pf);
                  html.style.setProperty('--ring', p);
                  html.style.setProperty('--accent', av);
                  html.style.setProperty('--accent-foreground', af);
                  html.style.setProperty('--sidebar-primary', p);
                  html.style.setProperty('--sidebar-primary-foreground', pf);
                  html.style.setProperty('--sidebar-accent', av);
                  html.style.setProperty('--sidebar-accent-foreground', af);
                  html.style.setProperty('--sidebar-ring', p);
                  html.style.setProperty('--win-accent', p);
                  html.style.setProperty('--win-accent-strong', sv);
                  html.style.setProperty('--win-accent-soft', av);
                  html.style.setProperty('--sb-success', p);
                  html.style.setProperty('--chart-1', p);
                }
              }
              /* F6 FIX: theme-class application — KEEP IN SYNC with
                 src/utils/theme.ts applyTheme(). See the F6 FIX comment
                 in the surrounding <script> tag for the matching rules.
                 Any unrecognized persisted preference falls through to
                 the light default below. The remove list also clears the
                 LEGACY theme classes (colorful/ocean/sunset/berry — the
                 retired variants) matching usePersistence's defensive
                 clear, so a stale class from a pre-removal session can
                 never survive a reload (THEME AUDIT 1.0.36 parity fix). */
              html.classList.remove('dark', 'grayscale', 'theme-win98', 'theme-winxp', 'theme-colorful', 'theme-ocean', 'theme-sunset', 'theme-berry');
              if (pref === 'grayscale') {
                html.classList.add('grayscale');
              } else if (pref === 'dark') {
                html.classList.add('dark');
              } else if (pref === 'win98') {
                /* Retro skin — Windows 98 (silver bevels, navy title bar).
                   KEEP IN SYNC with THEME_CLASSES in src/utils/theme.ts. */
                html.classList.add('theme-win98');
              } else if (pref === 'winxp') {
                /* Retro skin — Windows XP Luna (blue gradients, beige face). */
                html.classList.add('theme-winxp');
              } else if (pref === 'system' || pref === null || pref === '' || pref === undefined) {
                /* AUDIT-VISUAL C-4 FIX: resolve 'system' (the default) against
                   the OS prefers-color-scheme BEFORE paint so OS-dark users
                   don't see a light flash on every reload. Previously this
                   branch was missing → FOUC for the most common preference. */
                var darkActive = false;
                if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
                  darkActive = true;
                }
                /* E-016 FIX (Phase 2): also honor the legacy
                   smartbill_dark_mode boolean key (the persistence layer
                   writes 'true'/'1' when the user toggles dark mode via the
                   title-bar button). F6 FIX: this check was previously in a
                   separate else-if branch that only fired when pref was
                   something OTHER than the named themes — so it never fired
                   for the system/null case it was meant for. Moved INSIDE
                   this branch to match theme.ts applyTheme(). */
                if (!darkActive && (darkMode === 'true' || darkMode === '1')) {
                  darkActive = true;
                }
                if (darkActive) {
                  html.classList.add('dark');
                }
              }
              /* pref === 'light' or any other value → no class added (light
                 is the default). Matches theme.ts applyTheme() which
                 returns early for 'light'. */
              /* High-contrast mode (Ctrl+Shift+D) — restore before paint so
                 low-vision users do not see a normal-contrast flash on reload.
                 Mirrors applyHighContrast() in src/utils/ui-utils.ts. */
              if (localStorage.getItem('smartbill_high_contrast') === '1') {
                html.classList.add('high-contrast');
              }
              /* JS-powered smooth scrolling — see smooth-scroll.js for the engine.
                 The script is loaded as a separate file after the body renders. */
            } catch (e) { /* ignore */ }
          })();
        ` }} />
      </head>
      <body
        className="font-sans antialiased bg-background text-foreground"
      >
        {children}

        <Script src="/smooth-scroll.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
