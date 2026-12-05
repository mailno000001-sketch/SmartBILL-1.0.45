import { defineConfig } from 'vitest/config';
import path from 'node:path';

/**
 * Vitest configuration for the SmartBILL project.
 *
 * - jsdom environment for DOM-based component tests
 * - `@/` path alias mirrors tsconfig.json
 * - setupFiles wires up jest-dom matchers + common polyfills
 * - `cssStub` plugin intercepts all CSS imports (including @fontsource
 *   woff2 bundles and FontAwesome CSS) so Vitest doesn't try to run them
 *   through PostCSS/Tailwind — which would fail because Vitest doesn't
 *   load the project's postcss.config.mjs plugins.
 * - `coverage.exclude` skips the (intentionally huge) test fixtures
 */
export default defineConfig({
  // '@tailwindcss/postcss' breaks vite:css in vitest ("Invalid PostCSS
  css: {
    postcss: {
      plugins: [],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [
    {
      name: 'css-stub',
      enforce: 'pre',
      // CSS plugin runs them through PostCSS (which fails in Vitest because
      // Vitest doesn't load postcss.config.mjs's Tailwind plugin).
      load(id) {
        if (/\.(?:css|scss|sass|less|styl)$/.test(id)) {
          return '';
        }
        return undefined;
      },
    },
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.ts'],
    css: false,
    // Inline @fontsource + @fortawesome packages so Vitest's esbuild
    server: {
      deps: {
        inline: [/@fontsource\//, /@fortawesome\//],
      },
    },
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      thresholds: {
        lines: 75,
        branches: 70,
        functions: 75,
        statements: 75,
      },
      exclude: [
        'node_modules/',
        'src/__tests__/**',
        'src/**/*.d.ts',
        'mini-services/**',
        'dist/**',
        'scripts/**',
      ],
    },
  },
});
