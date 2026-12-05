import { describe, it, expect, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { GeminiLogo, MistralLogo, GoogleLogo } from '@/components/smartbill/BrandLogos';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('GeminiLogo', () => {
  it('renders an svg with role=img + the "Google Gemini logo" aria-label', () => {
    const { container } = render(<GeminiLogo />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toBe('Google Gemini logo');
  });

  it('defaults to 16×16 with the 24×24 viewBox', () => {
    const { container } = render(<GeminiLogo />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('16');
    expect(svg?.getAttribute('height')).toBe('16');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
  });

  it('accepts a custom size (applies to BOTH width and height)', () => {
    const { container } = render(<GeminiLogo size={32} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('32');
    expect(svg?.getAttribute('height')).toBe('32');
  });

  it('applies the className prop', () => {
    const { container } = render(<GeminiLogo className="ml-2 align-middle" />);
    expect(container.querySelector('svg.ml-2.align-middle')).not.toBeNull();
  });

  it('is marked focusable="false" (decorative — never joins the tab order)', () => {
    const { container } = render(<GeminiLogo />);
    expect(container.querySelector('svg')?.getAttribute('focusable')).toBe('false');
  });

  it('carries the blue→purple→rose brand gradient (4285F4 / 9B72CB / D96570)', () => {
    const { container } = render(<GeminiLogo />);
    const stops = Array.from(container.querySelectorAll('linearGradient stop'));
    expect(stops).toHaveLength(3);
    const colors = stops.map((s) => s.getAttribute('stop-color'));
    expect(colors).toEqual(['#4285F4', '#9B72CB', '#D96570']);
    const grad = container.querySelector('linearGradient');
    expect(grad?.getAttribute('x1')).toBe('0%');
    expect(grad?.getAttribute('y1')).toBe('0%');
    expect(grad?.getAttribute('x2')).toBe('100%');
    expect(grad?.getAttribute('y2')).toBe('100%');
  });

  it('the spark path is filled with the instance\u2019s OWN gradient (def/fill id pair)', () => {
    const { container } = render(<GeminiLogo />);
    const path = container.querySelector('path');
    const grad = container.querySelector('linearGradient');
    const fill = path?.getAttribute('fill') ?? '';
    const id = grad?.getAttribute('id') ?? '';
    expect(fill).toBe(`url(#${id})`);
    expect(id).toMatch(/^sb-gemini-grad-/);
  });

  it('two simultaneous instances get DISTINCT gradient ids (duplicate-id pitfall)', () => {
    const { container } = render(
      <>
        <GeminiLogo />
        <GeminiLogo size={24} />
      </>,
    );
    const grads = Array.from(container.querySelectorAll('linearGradient'));
    expect(grads).toHaveLength(2);
    const ids = grads.map((g) => g.getAttribute('id'));
    expect(new Set(ids).size).toBe(2);
    const svgs = Array.from(container.querySelectorAll('svg'));
    for (const svg of svgs) {
      const svgGradId = svg.querySelector('linearGradient')?.getAttribute('id');
      const svgPathFill = svg.querySelector('path')?.getAttribute('fill');
      expect(svgPathFill).toBe(`url(#${svgGradId})`);
    }
  });

  it('is screen-reader queryable via the accessible name', () => {
    render(<GeminiLogo />);
    expect(document.querySelector('svg[aria-label="Google Gemini logo"]')).not.toBeNull();
  });
});

describe('MistralLogo', () => {
  it('renders an svg with role=img + the "Mistral AI logo" aria-label', () => {
    const { container } = render(<MistralLogo />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toBe('Mistral AI logo');
  });

  it('defaults to 16×16 with the 24×24 viewBox', () => {
    const { container } = render(<MistralLogo />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('16');
    expect(svg?.getAttribute('height')).toBe('16');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
  });

  it('accepts a custom size (applies to BOTH width and height)', () => {
    const { container } = render(<MistralLogo size={24} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('24');
    expect(svg?.getAttribute('height')).toBe('24');
  });

  it('applies the className prop', () => {
    const { container } = render(<MistralLogo className="shrink-0" />);
    expect(container.querySelector('svg.shrink-0')).not.toBeNull();
  });

  it('is marked focusable="false" (decorative)', () => {
    const { container } = render(<MistralLogo />);
    expect(container.querySelector('svg')?.getAttribute('focusable')).toBe('false');
  });

  it('renders the 17-block pixel "M" (5+5+3+2+2 across 5 rows)', () => {
    const { container } = render(<MistralLogo />);
    const rects = container.querySelectorAll('rect');
    expect(rects).toHaveLength(17);
  });

  it('uses the yellow→orange→red brand ramp (FFE500 … E63312)', () => {
    const { container } = render(<MistralLogo />);
    const fills = Array.from(container.querySelectorAll('rect')).map((r) => r.getAttribute('fill'));
    expect(fills).toContain('#FFE500');
    expect(fills).toContain('#FFD800');
    expect(fills).toContain('#FFAF00');
    expect(fills).toContain('#FF8A00');
    expect(fills).toContain('#FF5F00');
    expect(fills).toContain('#E63312');
    expect(fills[0]).toBe('#FFE500');
    expect(fills[fills.length - 1]).toBe('#E63312');
  });

  it('lays the blocks on the 4px-cell / 0.9px-gap / 0.8px-origin grid', () => {
    const { container } = render(<MistralLogo />);
    const rects = Array.from(container.querySelectorAll('rect'));
    expect(rects[0].getAttribute('x')).toBe('0.8');
    expect(rects[0].getAttribute('y')).toBe('0.8');
    expect(rects[0].getAttribute('width')).toBe('4');
    expect(rects[0].getAttribute('height')).toBe('4');
    expect(rects[1].getAttribute('x')).toBe('5.7');
    expect(rects[5].getAttribute('y')).toBe('5.7');
    expect(rects[0].getAttribute('rx')).toBe('0.6');
  });

  it('the two outer pillars are full height (5 rows each) — the M silhouette', () => {
    const { container } = render(<MistralLogo />);
    const rects = Array.from(container.querySelectorAll('rect'));
    const col1Ys = [rects[0], rects[5], rects[10], rects[13], rects[15]].map(
      (r) => Number(r.getAttribute('y')),
    );
    col1Ys.forEach((y, i) => {
      expect(y).toBeCloseTo(0.8 + i * 4.9, 5);
    });
  });
});

describe('GoogleLogo', () => {
  it('renders an svg with role=img + the "Google logo" aria-label', () => {
    const { container } = render(<GoogleLogo />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toBe('Google logo');
  });

  it('defaults to 16×16 with the 24×24 viewBox', () => {
    const { container } = render(<GoogleLogo />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('16');
    expect(svg?.getAttribute('height')).toBe('16');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 24 24');
  });

  it('accepts a custom size (applies to BOTH width and height)', () => {
    const { container } = render(<GoogleLogo size={20} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('20');
    expect(svg?.getAttribute('height')).toBe('20');
  });

  it('applies the className prop', () => {
    const { container } = render(<GoogleLogo className="mt-1" />);
    expect(container.querySelector('svg.mt-1')).not.toBeNull();
  });

  it('is marked focusable="false" (decorative)', () => {
    const { container } = render(<GoogleLogo />);
    expect(container.querySelector('svg')?.getAttribute('focusable')).toBe('false');
  });

  it('renders the 4 official Google brand-color paths (blue/green/yellow/red)', () => {
    const { container } = render(<GoogleLogo />);
    const paths = Array.from(container.querySelectorAll('path'));
    expect(paths).toHaveLength(4);
    const fills = paths.map((p) => p.getAttribute('fill'));
    expect(fills).toEqual(['#4285F4', '#34A853', '#FBBC05', '#EA4335']);
  });
});

describe('BrandLogos — cross-brand contract', () => {
  it('all three logos share the same props surface (size + className)', () => {
    for (const Logo of [GeminiLogo, MistralLogo, GoogleLogo]) {
      const { container, rerender } = render(<Logo size={40} className="brand" />);
      const svg = container.querySelector('svg');
      expect(svg?.getAttribute('width')).toBe('40');
      expect(svg?.getAttribute('height')).toBe('40');
      expect(svg?.classList.contains('brand')).toBe(true);
      rerender(<Logo />);
      expect(container.querySelector('svg')?.getAttribute('width')).toBe('16');
    }
  });

  it('all three logos are decorative for assistive tech but labelled', () => {
    for (const Logo of [GeminiLogo, MistralLogo, GoogleLogo]) {
      const { container } = render(<Logo />);
      const svg = container.querySelector('svg');
      expect(svg?.getAttribute('role')).toBe('img');
      expect(svg?.getAttribute('aria-label')?.length ?? 0).toBeGreaterThan(0);
      expect(svg?.getAttribute('focusable')).toBe('false');
    }
  });
});
