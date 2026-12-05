import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../../../..');
const read = (rel: string): string => readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel: string): boolean => existsSync(path.join(ROOT, rel));

describe('Diagnostics Engine v1.0 — app registration', () => {
  it('engine source modules exist', () => {
    for (const file of [
      'src/engines/diagnostics/types.ts',
      'src/engines/diagnostics/constants.ts',
      'src/engines/diagnostics/store.ts',
      'src/engines/diagnostics/capture.ts',
      'src/engines/diagnostics/scanner.ts',
      'src/engines/diagnostics/repair.ts',
      'src/engines/diagnostics/exporter.ts',
      'src/engines/diagnostics/engine.ts',
      'src/engines/diagnostics/index.ts',
      'src/engines/diagnostics/checks/math.ts',
      'src/engines/diagnostics/checks/integrity.ts',
      'src/engines/diagnostics/checks/environment.ts',
    ]) {
      expect(exists(file), file).toBe(true);
    }
  });

  it('the Diagnostics panel exists and is lazy-loaded in TabContent', () => {
    expect(exists('src/components/smartbill/panels/DiagnosticsPanel.tsx')).toBe(true);
    const tabContent = read('src/components/smartbill/TabContent.tsx');
    expect(tabContent).toContain("import('./panels/DiagnosticsPanel')");
    expect(tabContent).toContain("tabs: ['diagnostics'], name: 'Diagnostics & Repair'");
  });

  it('the sidebar offers the panel in the System section', () => {
    const sidebar = read('src/components/smartbill/Sidebar.tsx');
    expect(sidebar).toMatch(/\{ id: 'diagnostics', label: 'Diagnostics & Repair', icon: <Icons\.HeartPulse \/>/);
  });

  it('KNOWN_TABS includes the diagnostics tab id (deep-link restore)', () => {
    const store = read('src/components/smartbill/useAppShellStore.ts');
    expect(store).toMatch(/'diagnostics',/);
  });

  it('the command palette exposes the panel with health/repair keywords', () => {
    const store = read('src/components/smartbill/useAppShellStore.ts');
    expect(store).toContain(`{ id: 'diagnostics', label: 'Diagnostics & Repair'`);
    expect(store).toContain("icon: 'heart-pulse'");
  });

  it('SmartBillApp mounts the DiagnosticsProvider at boot', () => {
    const app = read('src/components/smartbill/SmartBillApp.tsx');
    expect(app).toContain("import DiagnosticsProvider from './DiagnosticsProvider'");
    expect(app).toMatch(/<DiagnosticsProvider \/>/);
    expect(exists('src/components/smartbill/DiagnosticsProvider.tsx')).toBe(true);
  });

  it('all three error boundaries route crashes into the engine capture', () => {
    const boundary = read('src/components/smartbill/ErrorBoundary.tsx');
    expect(boundary).toContain("captureError('boundary'");
    const panelBoundary = read('src/components/smartbill/PanelErrorBoundary.tsx');
    expect(panelBoundary).toContain("captureError('boundary'");
    const globalError = read('src/app/global-error.tsx');
    expect(globalError).toContain("captureError('boundary'");
  });

  it('the Icon registry has the diagnostics icon set', () => {
    const icons = read('src/components/Common/Icon.tsx');
    for (const name of ['HeartPulse', 'Wrench', 'ScrewdriverWrench', 'Bug', 'ClipboardCheck', 'FileExport']) {
      expect(icons).toContain(`${name}: (p) =>`);
    }
  });

  it('documentation exists (docs/DIAGNOSTICS-ENGINE.md)', () => {
    expect(exists('docs/DIAGNOSTICS-ENGINE.md')).toBe(true);
    const doc = read('docs/DIAGNOSTICS-ENGINE.md');
    expect(doc).toContain('Diagnostics & Self-Repair Engine');
    expect(doc).toContain('smartbill_diagnostics_v1');
  });

  it('the persisted state uses its own IDB key (no collision with app keys)', () => {
    const constants = read('src/engines/diagnostics/constants.ts');
    expect(constants).toContain("export const DIAG_STATE_KEY = 'smartbill_diagnostics_v1'");
    const persistence = read('src/components/smartbill/usePersistence.ts');
    expect(persistence).not.toContain("'smartbill_diagnostics_v1'");
  });

  it('the engine never imports React (browser-only module boundary)', () => {
    for (const file of [
      'src/engines/diagnostics/types.ts',
      'src/engines/diagnostics/constants.ts',
      'src/engines/diagnostics/store.ts',
      'src/engines/diagnostics/capture.ts',
      'src/engines/diagnostics/scanner.ts',
      'src/engines/diagnostics/repair.ts',
      'src/engines/diagnostics/exporter.ts',
      'src/engines/diagnostics/engine.ts',
    ]) {
      expect(read(file), `${file} must not import React`).not.toMatch(/from ['"]react['"]/);
    }
  });
});
