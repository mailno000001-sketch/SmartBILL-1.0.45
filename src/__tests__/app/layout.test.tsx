import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { readFileSync, existsSync } from 'node:fs';
import { join as pathJoin } from 'node:path';

const ROOT = pathJoin(__dirname, '..', '..', '..');

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers({ 'x-nonce': 'test-nonce-123' })),
}));

// Mock the CSS imports (PostCSS isn't available in vitest)
vi.mock('@fontsource/inter/400.css', () => ({}));
vi.mock('@fontsource/inter/500.css', () => ({}));
vi.mock('@fontsource/inter/600.css', () => ({}));
vi.mock('@fontsource/inter/700.css', () => ({}));
vi.mock('@fontsource/inter/800.css', () => ({}));
vi.mock('@fontsource/jetbrains-mono/400.css', () => ({}));
vi.mock('@fontsource/jetbrains-mono/500.css', () => ({}));
vi.mock('@fontsource/jetbrains-mono/700.css', () => ({}));
vi.mock('@fortawesome/fontawesome-free/css/fontawesome.min.css', () => ({}));
vi.mock('@fortawesome/fontawesome-free/css/solid.min.css', () => ({}));
vi.mock('@fortawesome/fontawesome-free/css/regular.min.css', () => ({}));
vi.mock('@fortawesome/fontawesome-free/css/brands.min.css', () => ({}));
vi.mock('@/app/globals.css', () => ({}));
vi.mock('@/styles/design-tokens.css', () => ({}));

import RootLayout from '@/app/layout';

describe('app/layout.tsx', () => {
  it('renders children', async () => {
    const { container } = render(await RootLayout({ children: <div>Test Child</div> }));
    expect(container.textContent).toContain('Test Child');
  });

  it('renders an inline FOUC-prevention script (checked in document.head)', async () => {
    render(await RootLayout({ children: <div>x</div> }));
    const scripts = document.head.querySelectorAll('script');
    const allScripts = Array.from(scripts).concat(Array.from(document.body.querySelectorAll('script')));
    const hasInlineScript = allScripts.some(s => s.textContent?.includes('localStorage') && s.textContent.length > 100);
    expect(hasInlineScript).toBe(true);
  });

  it('includes the smooth-scroll.js script', async () => {
    const layoutSource = readFileSync(pathJoin(ROOT, 'src/app/layout.tsx'), 'utf8');
    expect(layoutSource).toContain('next/script');
    expect(layoutSource).toContain('"/smooth-scroll.js"');
    expect(layoutSource).toContain('afterInteractive');
    expect(existsSync(pathJoin(ROOT, 'public/smooth-scroll.js'))).toBe(true);
  });

  it('inline script references smartbill_theme_pref localStorage key', async () => {
    render(await RootLayout({ children: <div>x</div> }));
    const allScripts = Array.from(document.querySelectorAll('script'));
    const inline = allScripts.map(s => s.textContent || '').join('');
    expect(inline).toContain('smartbill_theme_pref');
  });

  it('inline script references smartbill_dark_mode localStorage key', async () => {
    render(await RootLayout({ children: <div>x</div> }));
    const allScripts = Array.from(document.querySelectorAll('script'));
    const inline = allScripts.map(s => s.textContent || '').join('');
    expect(inline).toContain('smartbill_dark_mode');
  });

  it('inline script references smartbill_a11y_font_size localStorage key', async () => {
    render(await RootLayout({ children: <div>x</div> }));
    const allScripts = Array.from(document.querySelectorAll('script'));
    const inline = allScripts.map(s => s.textContent || '').join('');
    expect(inline).toContain('smartbill_a11y_font_size');
  });

  it('inline script references smartbill_font_scale localStorage key (FOUC fix)', async () => {
    render(await RootLayout({ children: <div>x</div> }));
    const allScripts = Array.from(document.querySelectorAll('script'));
    const inline = allScripts.map(s => s.textContent || '').join('');
    expect(inline).toContain('smartbill_font_scale');
    expect(inline).toContain('Math.max(0.85, Math.min(1.3, fsc))');
  });

  it('does not emit manual <link> tags for icons/manifest (Next metadata owns them)', async () => {
    render(await RootLayout({ children: <div>x</div> }));
    const links = document.querySelectorAll('link');
    expect(links.length).toBe(0);
    const mod = await import('@/app/layout');
    expect(mod.metadata.manifest).toBe('/manifest.json');
    const icons = mod.metadata.icons as
      | { icon?: Array<{ url: string }>; apple?: string }
      | undefined;
    const urls = icons?.icon?.map((i) => i.url);
    expect(urls).toContain('/smartbill-favicon.svg');
    expect(urls).toContain('/icon-192.png');
    expect(urls).toContain('/icon-512.png');
    expect(urls).toContain('/favicon-32.png');
    expect(icons?.apple).toBe('/apple-touch-icon.png');
  });

  it('renders meta theme-color tag with the brand blue (v1.0.18: new logo)', async () => {
    render(await RootLayout({ children: <div>x</div> }));
    const meta = document.querySelector('meta[name="theme-color"]');
    expect(meta?.getAttribute('content')).toBe('#006FFC');
  });

  it('renders meta application-name "SmartBILL"', async () => {
    render(await RootLayout({ children: <div>x</div> }));
    const meta = document.querySelector('meta[name="application-name"]');
    expect(meta?.getAttribute('content')).toBe('SmartBILL');
  });

  it('renders the body element with children', async () => {
    const { container } = render(await RootLayout({ children: <div data-testid="child">Body Child</div> }));
    expect(container.textContent).toContain('Body Child');
  });

  it('default export is a function (the layout component)', async () => {
    const mod = await import('@/app/layout');
    expect(typeof mod.default).toBe('function');
  });

  it('stamps the x-nonce header value on the inline FOUC script', async () => {
    render(await RootLayout({ children: <div>x</div> }));
    const allScripts = Array.from(document.querySelectorAll('script'));
    const inline = allScripts.find(s => s.textContent?.includes('smartbill_theme_pref'));
    expect(inline).toBeDefined();
    expect(inline?.getAttribute('nonce')).toBe('test-nonce-123');
  });

  it('the nonce-stamped script IS the FOUC script (only inline script carries a nonce)', async () => {
    render(await RootLayout({ children: <div>x</div> }));
    const allScripts = Array.from(document.querySelectorAll('script'));
    const withNonce = allScripts.filter(s => s.getAttribute('nonce') === 'test-nonce-123');
    expect(withNonce.length).toBe(1);
    expect(withNonce[0].textContent).toContain('smartbill_theme_pref');
  });

  it('exports the SmartBILL metadata (title, description, manifest)', async () => {
    const mod = await import('@/app/layout');
    expect(mod.metadata.title).toContain('SmartBILL');
    expect(mod.metadata.description).toContain('GST');
    expect(mod.metadata.manifest).toBe('/manifest.json');
    const icons = mod.metadata.icons as
      | { icon?: Array<{ url: string }>; apple?: string }
      | undefined;
    expect(icons?.icon).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ url: '/smartbill-favicon.svg' }),
        expect.objectContaining({ url: '/icon-192.png' }),
        expect.objectContaining({ url: '/icon-512.png' }),
        expect.objectContaining({ url: '/favicon-32.png' }),
      ]),
    );
    expect(icons?.apple).toBe('/apple-touch-icon.png');
  });
});
