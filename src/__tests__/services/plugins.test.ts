import { describe, it, expect, vi, beforeEach } from 'vitest';
import { pluginRegistry } from '@/services/plugins';
import { logger } from '@/services/logger';
import type { Plugin, PluginCustomPanel, PluginCustomReport, PluginHookContext, PluginHookFn } from '@/services/plugins';
import type { Invoice } from '@/types';

const registerTrusted = (plugin: Plugin) => pluginRegistry.register(plugin, { trusted: true });

function makePlugin(overrides: Partial<Plugin> = {}): Plugin {
  return {
    name: 'test-plugin',
    version: '1.0.0',
    author: 'Test Author',
    description: 'A test plugin',
    ...overrides,
  };
}

function makeInvoice(overrides: Partial<Invoice> & Record<string, unknown> = {}): Invoice {
  const base = {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-01-15', dueDate: '', sellerName: 'Seller', sellerAddress: '',
    sellerGst: '27ABCDE1234F1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '27-Maharashtra', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [], discount: 0, discountType: 'flat', insurance: 0, packingCharges: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0, roundOffMode: 'nearest', lockTotal: false,
    lockedGrandTotal: '', amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false, notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    templateId: null, sellerStateCode: '27', buyerStateCode: '27',
  } as unknown as Invoice;
  return { ...base, ...overrides } as Invoice;
}

describe('pluginRegistry.register', () => {
  beforeEach(() => {
    pluginRegistry.clear();
  });

  it('adds a plugin to the registry (retrievable via get)', async () => {
    const p = makePlugin({ name: 'alpha' });
    await registerTrusted(p);
    expect(pluginRegistry.get('alpha')).toBe(p);
  });

  it('calls the plugin\'s onRegister hook during registration', async () => {
    const onRegister = vi.fn();
    await registerTrusted(makePlugin({ name: 'beta', onRegister }));
    expect(onRegister).toHaveBeenCalledTimes(1);
  });

  it('awaits an async onRegister hook before resolving', async () => {
    let resolved = false;
    const onRegister = vi.fn(async () => {
      await new Promise(r => setTimeout(r, 10));
      resolved = true;
    });
    await registerTrusted(makePlugin({ name: 'gamma', onRegister }));
    expect(resolved).toBe(true);
  });

  it('re-registering a plugin does not terminate a session inserted after register resolves', async () => {
    const oldOnUnregister = vi.fn();
    await registerTrusted(makePlugin({ name: 'sandbox-reorder', onUnregister: oldOnUnregister }));
    await registerTrusted(makePlugin({ name: 'sandbox-reorder', version: '2.0.0' }));
    expect(pluginRegistry.get('sandbox-reorder')?.version).toBe('2.0.0');
    expect(oldOnUnregister).toHaveBeenCalledTimes(1);
    const fakeSession = { terminate: vi.fn() };
    // @ts-expect-error probing internal map with a fake session
    pluginRegistry._sandboxSessions.set('sandbox-reorder', fakeSession);
    await registerTrusted(makePlugin({ name: 'sandbox-reorder', version: '3.0.0' }));
    expect(fakeSession.terminate).toHaveBeenCalledTimes(1);
    expect(pluginRegistry.get('sandbox-reorder')?.version).toBe('3.0.0');
    // @ts-expect-error cleanup
    pluginRegistry._sandboxSessions.delete('sandbox-reorder');
  });

  it('replaces an existing plugin with the same name (calls onUnregister on the old one)', async () => {
    const oldOnUnregister = vi.fn();
    await registerTrusted(makePlugin({ name: 'delta', version: '1.0.0', onUnregister: oldOnUnregister }));
    await registerTrusted(makePlugin({ name: 'delta', version: '2.0.0' }));
    expect(oldOnUnregister).toHaveBeenCalledTimes(1);
    const current = pluginRegistry.get('delta');
    expect(current?.version).toBe('2.0.0');
  });

  it('removes the plugin and re-throws when onRegister throws', async () => {
    const onRegister = vi.fn(() => { throw new Error('init failed'); });
    await expect(registerTrusted(makePlugin({ name: 'epsilon', onRegister }))).rejects.toThrow('init failed');
    expect(pluginRegistry.get('epsilon')).toBeUndefined();
  });

  it('removes the plugin and re-throws when async onRegister rejects', async () => {
    const onRegister = vi.fn(async () => { throw new Error('async init failed'); });
    await expect(registerTrusted(makePlugin({ name: 'zeta', onRegister }))).rejects.toThrow('async init failed');
    expect(pluginRegistry.get('zeta')).toBeUndefined();
  });

  it('logs a security warning to logger.warn when author is provided', async () => {
    logger.clear();
    await registerTrusted(makePlugin({ name: 'auth-test', author: 'Acme Corp' }));
    const log = logger.getSessionLog();
    const warn = log.find(e => e.message.includes('Acme Corp') && e.message.includes('FULL page privileges'));
    expect(warn).toBeDefined();
    expect(warn?.extra).toMatchObject({ name: 'auth-test', version: '1.0.0', author: 'Acme Corp' });
  });

  it('logs a security warning without author mention when author is omitted', async () => {
    logger.clear();
    await registerTrusted(makePlugin({ name: 'no-author', author: undefined }));
    const log = logger.getSessionLog();
    const warn = log.find(e => e.message.includes('Registering TRUSTED plugin "no-author"') && e.message.includes('FULL page privileges'));
    expect(warn).toBeDefined();
    expect(warn?.message).not.toContain(' by ');
  });

  it('notifies subscribers AFTER successful onRegister', async () => {
    const order: string[] = [];
    const onRegister = vi.fn(async () => { order.push('onRegister'); });
    const listener = vi.fn(() => { order.push('listener'); });
    pluginRegistry.subscribe(listener);
    await registerTrusted(makePlugin({ name: 'order-test', onRegister }));
    expect(order).toEqual(['onRegister', 'listener']);
  });

  it('does NOT notify subscribers when onRegister throws', async () => {
    const listener = vi.fn();
    pluginRegistry.subscribe(listener);
    const onRegister = vi.fn(() => { throw new Error('boom'); });
    await expect(registerTrusted(makePlugin({ name: 'no-notify', onRegister }))).rejects.toThrow('boom');
    expect(listener).not.toHaveBeenCalled();
  });

  it('onUnregister called on the OLD plugin is NOT awaited (sync void return)', async () => {
    let oldOnUnregisterCalled = false;
    const oldOnUnregister = vi.fn(() => { oldOnUnregisterCalled = true; });
    await registerTrusted(makePlugin({ name: 'replace-sync', onUnregister: oldOnUnregister }));
    await registerTrusted(makePlugin({ name: 'replace-sync', version: '2.0.0' }));
    expect(oldOnUnregisterCalled).toBe(true);
  });

  it('registering a plugin with no onRegister hook still succeeds', async () => {
    await registerTrusted(makePlugin({ name: 'no-hook', onRegister: undefined }));
    expect(pluginRegistry.get('no-hook')).toBeDefined();
  });

  it('logs to console.error when onRegister throws', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onRegister = vi.fn(() => { throw new Error('crash'); });
    await expect(registerTrusted(makePlugin({ name: 'console-err', onRegister }))).rejects.toThrow('crash');
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy.mock.calls[0][0]).toContain('[plugins]');
    expect(consoleSpy.mock.calls[0][0]).toContain('console-err');
    consoleSpy.mockRestore();
  });
});

describe('pluginRegistry.get', () => {
  beforeEach(() => {
    pluginRegistry.clear();
  });

  it('returns undefined for an unknown plugin name', () => {
    expect(pluginRegistry.get('does-not-exist')).toBeUndefined();
  });

  it('returns the registered plugin by name', async () => {
    const p = makePlugin({ name: 'zeta' });
    await registerTrusted(p);
    expect(pluginRegistry.get('zeta')).toBe(p);
  });

  it('returns the latest plugin after a re-registration', async () => {
    await registerTrusted(makePlugin({ name: 'eta', version: '1.0.0' }));
    const p2 = makePlugin({ name: 'eta', version: '2.0.0' });
    await registerTrusted(p2);
    expect(pluginRegistry.get('eta')).toBe(p2);
    expect(pluginRegistry.get('eta')?.version).toBe('2.0.0');
  });

  it('returns undefined after unregister', async () => {
    await registerTrusted(makePlugin({ name: 'theta' }));
    pluginRegistry.unregister('theta');
    expect(pluginRegistry.get('theta')).toBeUndefined();
  });
});

describe('pluginRegistry.getAll (listPlugins)', () => {
  beforeEach(() => {
    pluginRegistry.clear();
  });

  it('returns an empty array when no plugins are registered', () => {
    expect(pluginRegistry.getAll()).toEqual([]);
  });

  it('returns all registered plugins', async () => {
    await registerTrusted(makePlugin({ name: 'p1' }));
    await registerTrusted(makePlugin({ name: 'p2' }));
    await registerTrusted(makePlugin({ name: 'p3' }));
    const all = pluginRegistry.getAll();
    expect(all).toHaveLength(3);
    expect(all.map(p => p.name).sort()).toEqual(['p1', 'p2', 'p3']);
  });

  it('returns a fresh array each call (not the internal Map)', async () => {
    await registerTrusted(makePlugin({ name: 'fresh' }));
    const a1 = pluginRegistry.getAll();
    const a2 = pluginRegistry.getAll();
    expect(a1).not.toBe(a2); 
    expect(a1).toEqual(a2); 
  });
});

describe('pluginRegistry.unregister', () => {
  beforeEach(() => {
    pluginRegistry.clear();
  });

  it('removes a plugin by name', async () => {
    await registerTrusted(makePlugin({ name: 'removable' }));
    expect(pluginRegistry.get('removable')).toBeDefined();
    pluginRegistry.unregister('removable');
    expect(pluginRegistry.get('removable')).toBeUndefined();
  });

  it('calls the plugin\'s onUnregister hook', async () => {
    const onUnregister = vi.fn();
    await registerTrusted(makePlugin({ name: 'with-hook', onUnregister }));
    pluginRegistry.unregister('with-hook');
    expect(onUnregister).toHaveBeenCalledTimes(1);
  });

  it('is a no-op for an unknown plugin name', () => {
    expect(() => pluginRegistry.unregister('never-registered')).not.toThrow();
  });

  it('notifies subscribers on unregister', async () => {
    const listener = vi.fn();
    await registerTrusted(makePlugin({ name: 'notify-unreg' }));
    const unsubscribe = pluginRegistry.subscribe(listener);
    pluginRegistry.unregister('notify-unreg');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('does NOT notify subscribers when unregistering an unknown plugin', () => {
    const listener = vi.fn();
    const unsubscribe = pluginRegistry.subscribe(listener);
    pluginRegistry.unregister('never-registered');
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('does not call onUnregister when plugin not found', async () => {
    const onUnregister = vi.fn();
    await registerTrusted(makePlugin({ name: 'real', onUnregister }));
    pluginRegistry.unregister('imaginary');
    expect(onUnregister).not.toHaveBeenCalled();
  });

  it('unregistering an already-unregistered plugin is a no-op', async () => {
    await registerTrusted(makePlugin({ name: 'once' }));
    pluginRegistry.unregister('once');
    pluginRegistry.unregister('once'); 
    expect(pluginRegistry.get('once')).toBeUndefined();
  });
});

describe('pluginRegistry.getAllPanels (duplicate panel id detection)', () => {
  beforeEach(() => {
    pluginRegistry.clear();
  });

  it('returns an empty array when no plugins register panels', async () => {
    await registerTrusted(makePlugin({ name: 'no-panels' }));
    expect(pluginRegistry.getAllPanels()).toEqual([]);
  });

  it('returns an empty array when plugin.panels is an empty array', async () => {
    await registerTrusted(makePlugin({ name: 'empty-panels', panels: [] }));
    expect(pluginRegistry.getAllPanels()).toEqual([]);
  });

  it('returns an empty array when plugin.panels is undefined', async () => {
    await registerTrusted(makePlugin({ name: 'undef-panels', panels: undefined }));
    expect(pluginRegistry.getAllPanels()).toEqual([]);
  });

  it('collects panels from all plugins', async () => {
    const panelA: PluginCustomPanel = { id: 'a', label: 'Panel A', render: () => null };
    const panelB: PluginCustomPanel = { id: 'b', label: 'Panel B', render: () => null };
    await registerTrusted(makePlugin({ name: 'p1', panels: [panelA] }));
    await registerTrusted(makePlugin({ name: 'p2', panels: [panelB] }));
    const panels = pluginRegistry.getAllPanels();
    expect(panels).toHaveLength(2);
    expect(panels.map(p => p.id).sort()).toEqual(['a', 'b']);
  });

  it('deduplicates by panel ID — keeps the FIRST registered, ignores later duplicates', async () => {
    const first: PluginCustomPanel = { id: 'dup', label: 'First', render: () => null };
    const second: PluginCustomPanel = { id: 'dup', label: 'Second', render: () => null };
    await registerTrusted(makePlugin({ name: 'p1', panels: [first] }));
    await registerTrusted(makePlugin({ name: 'p2', panels: [second] }));
    const panels = pluginRegistry.getAllPanels();
    expect(panels).toHaveLength(1);
    expect(panels[0].label).toBe('First');
  });

  it('logs a warning when a duplicate panel id is detected', async () => {
    logger.clear();
    const first: PluginCustomPanel = { id: 'dup-warn', label: 'First', render: () => null };
    const second: PluginCustomPanel = { id: 'dup-warn', label: 'Second', render: () => null };
    await registerTrusted(makePlugin({ name: 'p1', panels: [first] }));
    await registerTrusted(makePlugin({ name: 'p2', panels: [second] }));
    pluginRegistry.getAllPanels();
    const log = logger.getSessionLog();
    const dupWarning = log.find(e => e.message.includes('dup-warn'));
    expect(dupWarning).toBeDefined();
  });

  it('handles multiple panels in a single plugin', async () => {
    const panels: PluginCustomPanel[] = [
      { id: 'm1', label: 'M1', render: () => null },
      { id: 'm2', label: 'M2', render: () => null },
      { id: 'm3', label: 'M3', render: () => null },
    ];
    await registerTrusted(makePlugin({ name: 'multi', panels }));
    expect(pluginRegistry.getAllPanels()).toHaveLength(3);
  });

  it('skips duplicate panel IDs WITHIN the same plugin (first-wins)', async () => {
    const sameId1: PluginCustomPanel = { id: 'same', label: 'A', render: () => null };
    const sameId2: PluginCustomPanel = { id: 'same', label: 'B', render: () => null };
    await registerTrusted(makePlugin({ name: 'intra', panels: [sameId1, sameId2] }));
    const panels = pluginRegistry.getAllPanels();
    expect(panels).toHaveLength(1);
    expect(panels[0].label).toBe('A');
  });

  it('preserves panel.icon when present', async () => {
    const panel: PluginCustomPanel = { id: 'icon-test', label: 'Icon', icon: 'chart-bar', render: () => null };
    await registerTrusted(makePlugin({ name: 'icon-plugin', panels: [panel] }));
    const r = pluginRegistry.getAllPanels();
    expect(r[0].icon).toBe('chart-bar');
  });

  it('deduplicates across 3 plugins (only first kept)', async () => {
    const a: PluginCustomPanel = { id: 'triple', label: 'A', render: () => null };
    const b: PluginCustomPanel = { id: 'triple', label: 'B', render: () => null };
    const c: PluginCustomPanel = { id: 'triple', label: 'C', render: () => null };
    await registerTrusted(makePlugin({ name: 'p1', panels: [a] }));
    await registerTrusted(makePlugin({ name: 'p2', panels: [b] }));
    await registerTrusted(makePlugin({ name: 'p3', panels: [c] }));
    const panels = pluginRegistry.getAllPanels();
    expect(panels).toHaveLength(1);
    expect(panels[0].label).toBe('A');
  });
});

describe('pluginRegistry.getAllReports', () => {
  beforeEach(() => {
    pluginRegistry.clear();
  });

  it('returns an empty array when no plugins register reports', async () => {
    await registerTrusted(makePlugin({ name: 'no-reports' }));
    expect(pluginRegistry.getAllReports()).toEqual([]);
  });

  it('returns an empty array when plugin.reports is undefined', async () => {
    await registerTrusted(makePlugin({ name: 'undef-reports', reports: undefined }));
    expect(pluginRegistry.getAllReports()).toEqual([]);
  });

  it('returns an empty array when plugin.reports is an empty array', async () => {
    await registerTrusted(makePlugin({ name: 'empty-reports', reports: [] }));
    expect(pluginRegistry.getAllReports()).toEqual([]);
  });

  it('collects reports from all plugins', async () => {
    const r1: PluginCustomReport = { id: 'r1', label: 'Report 1', generate: async () => null };
    const r2: PluginCustomReport = { id: 'r2', label: 'Report 2', generate: async () => null };
    await registerTrusted(makePlugin({ name: 'p1', reports: [r1] }));
    await registerTrusted(makePlugin({ name: 'p2', reports: [r2] }));
    const reports = pluginRegistry.getAllReports();
    expect(reports).toHaveLength(2);
    expect(reports.map(r => r.id).sort()).toEqual(['r1', 'r2']);
  });

  it('collects multiple reports from a single plugin', async () => {
    const reports: PluginCustomReport[] = [
      { id: 'a', label: 'A', generate: async () => null },
      { id: 'b', label: 'B', generate: async () => null },
      { id: 'c', label: 'C', generate: async () => null },
    ];
    await registerTrusted(makePlugin({ name: 'multi-reports', reports }));
    expect(pluginRegistry.getAllReports()).toHaveLength(3);
  });

  it('does NOT deduplicate reports (unlike getAllPanels)', async () => {
    const r1: PluginCustomReport = { id: 'dup', label: 'First', generate: async () => null };
    const r2: PluginCustomReport = { id: 'dup', label: 'Second', generate: async () => null };
    await registerTrusted(makePlugin({ name: 'p1', reports: [r1] }));
    await registerTrusted(makePlugin({ name: 'p2', reports: [r2] }));
    const reports = pluginRegistry.getAllReports();
    expect(reports).toHaveLength(2);
  });

  it('preserves the generate function', async () => {
    const generate = async (params: Record<string, unknown>) => ({ params, ok: true });
    const report: PluginCustomReport = { id: 'gen', label: 'Gen', generate };
    await registerTrusted(makePlugin({ name: 'gen-plugin', reports: [report] }));
    const reports = pluginRegistry.getAllReports();
    const result = await reports[0].generate({ foo: 'bar' });
    expect(result).toEqual({ params: { foo: 'bar' }, ok: true });
  });

  it('combines reports from a plugin with reports AND another with both panels+reports', async () => {
    const panel: PluginCustomPanel = { id: 'panel-1', label: 'P', render: () => null };
    const report: PluginCustomReport = { id: 'rep-1', label: 'R', generate: async () => null };
    await registerTrusted(makePlugin({ name: 'mixed', panels: [panel], reports: [report] }));
    expect(pluginRegistry.getAllPanels()).toHaveLength(1);
    expect(pluginRegistry.getAllReports()).toHaveLength(1);
  });
});

describe('pluginRegistry.invokeHooks', () => {
  beforeEach(() => {
    pluginRegistry.clear();
  });

  it('returns an empty array when no plugins are registered', async () => {
    const results = await pluginRegistry.invokeHooks('beforeSave', {});
    expect(results).toEqual([]);
  });

  it('returns an empty array when no plugin defines the requested hook', async () => {
    await registerTrusted(makePlugin({ name: 'no-hooks' }));
    const results = await pluginRegistry.invokeHooks('beforeSave', {});
    expect(results).toEqual([]);
  });

  it('returns an empty array when plugin.hooks is undefined', async () => {
    await registerTrusted(makePlugin({ name: 'undef-hooks', hooks: undefined }));
    const results = await pluginRegistry.invokeHooks('beforeSave', {});
    expect(results).toEqual([]);
  });

  it('returns an empty array when plugin.hooks has no matching hookName', async () => {
    const afterSave: PluginHookFn = vi.fn(async () => undefined);
    await registerTrusted(makePlugin({ name: 'other-hook', hooks: { afterSave } }));
    const results = await pluginRegistry.invokeHooks('beforeSave', {});
    expect(results).toEqual([]);
    expect(afterSave).not.toHaveBeenCalled();
  });

  it('invokes a single hook and pushes a void result → empty results array', async () => {
    const hook: PluginHookFn = vi.fn(async () => undefined);
    await registerTrusted(makePlugin({ name: 'p1', hooks: { afterSave: hook } }));
    const ctx: PluginHookContext = { invoice: makeInvoice() };
    const results = await pluginRegistry.invokeHooks('afterSave', ctx);
    expect(hook).toHaveBeenCalledTimes(1);
    expect(hook).toHaveBeenCalledWith(ctx);
    expect(results).toEqual([]); 
  });

  it('invokes a single hook and pushes a non-void result', async () => {
    const hook: PluginHookFn = vi.fn(async () => ({ block: false, reason: 'ok' }));
    await registerTrusted(makePlugin({ name: 'p1', hooks: { afterSave: hook } }));
    const results = await pluginRegistry.invokeHooks('afterSave', {});
    expect(results).toEqual([{ block: false, reason: 'ok' }]);
  });

  it('invokes hooks across multiple plugins in registration order', async () => {
    const calls: string[] = [];
    const h1: PluginHookFn = vi.fn(async () => { calls.push('p1'); return undefined; });
    const h2: PluginHookFn = vi.fn(async () => { calls.push('p2'); return undefined; });
    const h3: PluginHookFn = vi.fn(async () => { calls.push('p3'); return undefined; });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { afterSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { afterSave: h2 } }));
    await registerTrusted(makePlugin({ name: 'p3', hooks: { afterSave: h3 } }));
    await pluginRegistry.invokeHooks('afterSave', {});
    expect(calls).toEqual(['p1', 'p2', 'p3']);
  });

  it('skips plugins that do not define the requested hook', async () => {
    const calls: string[] = [];
    const h1: PluginHookFn = vi.fn(async () => { calls.push('p1'); return undefined; });
    const h3: PluginHookFn = vi.fn(async () => { calls.push('p3'); return undefined; });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { afterSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { beforeSave: vi.fn() } }));
    await registerTrusted(makePlugin({ name: 'p3', hooks: { afterSave: h3 } }));
    await pluginRegistry.invokeHooks('afterSave', {});
    expect(calls).toEqual(['p1', 'p3']);
  });

  it('beforeSave: STOPS on first block (does not invoke subsequent hooks)', async () => {
    const calls: string[] = [];
    const h1: PluginHookFn = vi.fn(async () => { calls.push('p1'); return { block: true, reason: 'blocked by p1' }; });
    const h2: PluginHookFn = vi.fn(async () => { calls.push('p2'); return undefined; });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { beforeSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { beforeSave: h2 } }));
    const results = await pluginRegistry.invokeHooks('beforeSave', {});
    expect(calls).toEqual(['p1']); 
    expect(results).toEqual([{ block: true, reason: 'blocked by p1' }]);
  });

  it('beforeSave: continues when block is false or undefined', async () => {
    const calls: string[] = [];
    const h1: PluginHookFn = vi.fn(async () => { calls.push('p1'); return { block: false }; });
    const h2: PluginHookFn = vi.fn(async () => { calls.push('p2'); return { block: false, reason: 'ok' }; });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { beforeSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { beforeSave: h2 } }));
    const results = await pluginRegistry.invokeHooks('beforeSave', {});
    expect(calls).toEqual(['p1', 'p2']);
    expect(results).toEqual([{ block: false }, { block: false, reason: 'ok' }]);
  });

  it('beforeDelete: stops on block (hookName starts with "before")', async () => {
    const calls: string[] = [];
    const h1: PluginHookFn = vi.fn(async () => { calls.push('p1'); return { block: true, reason: 'no' }; });
    const h2: PluginHookFn = vi.fn(async () => { calls.push('p2'); return undefined; });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { beforeDelete: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { beforeDelete: h2 } }));
    const results = await pluginRegistry.invokeHooks('beforeDelete', {});
    expect(calls).toEqual(['p1']);
    expect(results).toEqual([{ block: true, reason: 'no' }]);
  });

  it('afterSave: does NOT stop on block (hookName does NOT start with "before")', async () => {
    const calls: string[] = [];
    const h1: PluginHookFn = vi.fn(async () => { calls.push('p1'); return { block: true, reason: 'ignored' }; });
    const h2: PluginHookFn = vi.fn(async () => { calls.push('p2'); return undefined; });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { afterSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { afterSave: h2 } }));
    const results = await pluginRegistry.invokeHooks('afterSave', {});
    expect(calls).toEqual(['p1', 'p2']); 
    expect(results).toEqual([{ block: true, reason: 'ignored' }]);
  });

  it('propagates modifiedInvoice to the next plugin via ctx.invoice', async () => {
    const original = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const modified = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001-MODIFIED' });
    let seenByP2: Invoice | undefined;
    const h1: PluginHookFn = vi.fn(async () => ({ modifiedInvoice: modified }));
    const h2: PluginHookFn = vi.fn(async (ctx) => { seenByP2 = ctx.invoice; return undefined; });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { beforeSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { beforeSave: h2 } }));
    const ctx: PluginHookContext = { invoice: original };
    await pluginRegistry.invokeHooks('beforeSave', ctx);
    expect(seenByP2).toBe(modified);
    expect(ctx.invoice).toBe(modified); 
  });

  it('does NOT propagate modifiedInvoice when ctx.invoice is undefined', async () => {
    const modified = makeInvoice({ id: 'inv-2' });
    const h1: PluginHookFn = vi.fn(async () => ({ modifiedInvoice: modified }));
    const h2: PluginHookFn = vi.fn(async () => undefined);
    await registerTrusted(makePlugin({ name: 'p1', hooks: { beforeSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { beforeSave: h2 } }));
    const ctx: PluginHookContext = {}; 
    await pluginRegistry.invokeHooks('beforeSave', ctx);
    expect(ctx.invoice).toBeUndefined(); 
  });

  it('does NOT propagate when result has no modifiedInvoice (even if ctx.invoice exists)', async () => {
    const original = makeInvoice({ id: 'inv-3' });
    let seenByP2: Invoice | undefined;
    const h1: PluginHookFn = vi.fn(async () => ({ block: false }));
    const h2: PluginHookFn = vi.fn(async (ctx) => { seenByP2 = ctx.invoice; return undefined; });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { beforeSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { beforeSave: h2 } }));
    const ctx: PluginHookContext = { invoice: original };
    await pluginRegistry.invokeHooks('beforeSave', ctx);
    expect(seenByP2).toBe(original); 
  });

  it('catches hook errors and pushes an error result with block:true for before* hooks', async () => {
    const h1: PluginHookFn = vi.fn(async () => { throw new Error('hook crashed'); });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { beforeSave: h1 } }));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const results = await pluginRegistry.invokeHooks('beforeSave', {});
    expect(results).toHaveLength(1);
    expect(results[0].block).toBe(true); 
    expect(results[0].reason).toContain('p1');
    expect(results[0].reason).toContain('beforeSave');
    expect(results[0].reason).toContain('hook crashed');
    consoleSpy.mockRestore();
  });

  it('catches hook errors and pushes an error result with block:false for non-before hooks', async () => {
    const h1: PluginHookFn = vi.fn(async () => { throw new Error('afterSave boom'); });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { afterSave: h1 } }));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const results = await pluginRegistry.invokeHooks('afterSave', {});
    expect(results).toHaveLength(1);
    expect(results[0].block).toBe(false); 
    expect(results[0].reason).toContain('afterSave boom');
    consoleSpy.mockRestore();
  });

  it('catches hook errors thrown with a non-Error value (uses String(err))', async () => {
    const h1: PluginHookFn = vi.fn(async () => { throw 'string error';
    });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { afterSave: h1 } }));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const results = await pluginRegistry.invokeHooks('afterSave', {});
    expect(results[0].reason).toContain('string error');
    consoleSpy.mockRestore();
  });

  it('logs the hook error to console.error with plugin name + hookName', async () => {
    const h1: PluginHookFn = vi.fn(async () => { throw new Error('boom'); });
    await registerTrusted(makePlugin({ name: 'err-plugin', hooks: { afterSave: h1 } }));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await pluginRegistry.invokeHooks('afterSave', {});
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    const firstArg = consoleSpy.mock.calls[0][0];
    expect(firstArg).toContain('err-plugin');
    expect(firstArg).toContain('afterSave');
    consoleSpy.mockRestore();
  });

  it('continues to the next plugin after a hook error (does not stop)', async () => {
    const calls: string[] = [];
    const h1: PluginHookFn = vi.fn(async () => { calls.push('p1'); throw new Error('fail'); });
    const h2: PluginHookFn = vi.fn(async () => { calls.push('p2'); return undefined; });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { afterSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { afterSave: h2 } }));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await pluginRegistry.invokeHooks('afterSave', {});
    expect(calls).toEqual(['p1', 'p2']);
    consoleSpy.mockRestore();
  });

  it('supports sync hooks (returns void directly, not a Promise)', async () => {
    const hook: PluginHookFn = vi.fn(() => undefined); 
    await registerTrusted(makePlugin({ name: 'sync', hooks: { afterSave: hook } }));
    const results = await pluginRegistry.invokeHooks('afterSave', {});
    expect(hook).toHaveBeenCalledTimes(1);
    expect(results).toEqual([]);
  });

  it('supports sync hooks returning a result object', async () => {
    const hook: PluginHookFn = vi.fn(() => ({ block: false, reason: 'sync ok' }));
    await registerTrusted(makePlugin({ name: 'sync-result', hooks: { afterSave: hook } }));
    const results = await pluginRegistry.invokeHooks('afterSave', {});
    expect(results).toEqual([{ block: false, reason: 'sync ok' }]);
  });

  it('supports sync hooks that throw (caught by invokeHooks)', async () => {
    const hook: PluginHookFn = vi.fn(() => { throw new Error('sync throw'); });
    await registerTrusted(makePlugin({ name: 'sync-throw', hooks: { afterSave: hook } }));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const results = await pluginRegistry.invokeHooks('afterSave', {});
    expect(results).toHaveLength(1);
    expect(results[0].reason).toContain('sync throw');
    consoleSpy.mockRestore();
  });

  it('passes the ctx object through to each hook unchanged (when no modifiedInvoice)', async () => {
    let receivedCtx: PluginHookContext | undefined;
    const h1: PluginHookFn = vi.fn(async (ctx) => { receivedCtx = ctx; return undefined; });
    await registerTrusted(makePlugin({ name: 'ctx-pass', hooks: { afterSave: h1 } }));
    const ctx: PluginHookContext = { companyId: 'c1', invoice: makeInvoice() };
    await pluginRegistry.invokeHooks('afterSave', ctx);
    expect(receivedCtx).toBe(ctx);
    expect(receivedCtx?.companyId).toBe('c1');
  });

  it('handles customPanel hook (registered via hooks map)', async () => {
    const hook: PluginHookFn = vi.fn(async () => undefined);
    await registerTrusted(makePlugin({ name: 'panel-hook', hooks: { customPanel: hook } }));
    const ctx: PluginHookContext = { companyId: 'c1' };
    await pluginRegistry.invokeHooks('customPanel', ctx);
    expect(hook).toHaveBeenCalledWith(ctx);
  });

  it('handles customReport hook', async () => {
    const hook: PluginHookFn = vi.fn(async () => undefined);
    await registerTrusted(makePlugin({ name: 'report-hook', hooks: { customReport: hook } }));
    await pluginRegistry.invokeHooks('customReport', {});
    expect(hook).toHaveBeenCalledTimes(1);
  });

  it('handles onCompanySwitch hook', async () => {
    const hook: PluginHookFn = vi.fn(async () => undefined);
    await registerTrusted(makePlugin({ name: 'switch-hook', hooks: { onCompanySwitch: hook } }));
    const ctx: PluginHookContext = { company: { id: 'c2', name: 'New Co' } as unknown as import('@/types').Company };
    await pluginRegistry.invokeHooks('onCompanySwitch', ctx);
    expect(hook).toHaveBeenCalledWith(ctx);
  });

  it('modifiedInvoice propagation chains across 3 plugins', async () => {
    const inv1 = makeInvoice({ id: 'inv', invoiceNumber: 'A' });
    const inv2 = makeInvoice({ id: 'inv', invoiceNumber: 'B' });
    const inv3 = makeInvoice({ id: 'inv', invoiceNumber: 'C' });
    const seen: string[] = [];
    const h1: PluginHookFn = vi.fn(async () => ({ modifiedInvoice: inv1 }));
    const h2: PluginHookFn = vi.fn(async (ctx) => { seen.push(ctx.invoice?.invoiceNumber || ''); return { modifiedInvoice: inv2 }; });
    const h3: PluginHookFn = vi.fn(async (ctx) => { seen.push(ctx.invoice?.invoiceNumber || ''); return { modifiedInvoice: inv3 }; });
    await registerTrusted(makePlugin({ name: 'p1', hooks: { beforeSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { beforeSave: h2 } }));
    await registerTrusted(makePlugin({ name: 'p3', hooks: { beforeSave: h3 } }));
    const ctx: PluginHookContext = { invoice: inv1 };
    await pluginRegistry.invokeHooks('beforeSave', ctx);
    expect(seen).toEqual(['A', 'B']);
    expect(ctx.invoice).toBe(inv3);
  });

  it('stops on first block even when later plugins would modify the invoice', async () => {
    const inv1 = makeInvoice({ id: 'inv', invoiceNumber: 'A' });
    const modified = makeInvoice({ id: 'inv', invoiceNumber: 'B' });
    const h1: PluginHookFn = vi.fn(async () => ({ block: true, reason: 'blocked' }));
    const h2: PluginHookFn = vi.fn(async () => ({ modifiedInvoice: modified }));
    await registerTrusted(makePlugin({ name: 'p1', hooks: { beforeSave: h1 } }));
    await registerTrusted(makePlugin({ name: 'p2', hooks: { beforeSave: h2 } }));
    const ctx: PluginHookContext = { invoice: inv1 };
    const results = await pluginRegistry.invokeHooks('beforeSave', ctx);
    expect(h2).not.toHaveBeenCalled();
    expect(ctx.invoice).toBe(inv1); 
    expect(results).toEqual([{ block: true, reason: 'blocked' }]);
  });

  it('a single plugin with hooks object containing ALL 7 hook names fires correctly for each', async () => {
    const hookNames = ['beforeSave', 'afterSave', 'beforeDelete', 'afterDelete', 'onCompanySwitch', 'customPanel', 'customReport'] as const;
    const hooks: Record<string, PluginHookFn> = {};
    for (const name of hookNames) {
      hooks[name] = vi.fn(async () => ({ block: name.startsWith('before') ? false : undefined }));
    }
    await registerTrusted(makePlugin({ name: 'all-hooks', hooks: hooks as Partial<Record<typeof hookNames[number], PluginHookFn>> }));
    for (const name of hookNames) {
      const results = await pluginRegistry.invokeHooks(name, {});
      expect(hooks[name]).toHaveBeenCalledTimes(1);
      expect(results).toHaveLength(1);
    }
  });

  it('a void-returning hook result with a falsy block is NOT pushed (undefined result is filtered)', async () => {
    const h1: PluginHookFn = vi.fn(async () => undefined);
    await registerTrusted(makePlugin({ name: 'p1', hooks: { afterSave: h1 } }));
    const results = await pluginRegistry.invokeHooks('afterSave', {});
    expect(results).toEqual([]);
  });

  it('a result with only `reason` (no block/modifiedInvoice) IS pushed', async () => {
    const h1: PluginHookFn = vi.fn(async () => ({ reason: 'just a note' }));
    await registerTrusted(makePlugin({ name: 'p1', hooks: { afterSave: h1 } }));
    const results = await pluginRegistry.invokeHooks('afterSave', {});
    expect(results).toEqual([{ reason: 'just a note' }]);
  });
});

describe('pluginRegistry.subscribe', () => {
  beforeEach(() => {
    pluginRegistry.clear();
  });

  it('fires the listener when a plugin is registered', async () => {
    const listener = vi.fn();
    const unsubscribe = pluginRegistry.subscribe(listener);
    await registerTrusted(makePlugin({ name: 'sub-test' }));
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('fires the listener when a plugin is unregistered', async () => {
    const listener = vi.fn();
    await registerTrusted(makePlugin({ name: 'sub-test-2' }));
    const unsubscribe = pluginRegistry.subscribe(listener);
    pluginRegistry.unregister('sub-test-2');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('unsubscribe stops further notifications', async () => {
    const listener = vi.fn();
    const unsubscribe = pluginRegistry.subscribe(listener);
    unsubscribe();
    await registerTrusted(makePlugin({ name: 'after-unsub' }));
    expect(listener).not.toHaveBeenCalled();
  });

  it('multiple listeners all fire on register', async () => {
    const l1 = vi.fn();
    const l2 = vi.fn();
    const l3 = vi.fn();
    const u1 = pluginRegistry.subscribe(l1);
    const u2 = pluginRegistry.subscribe(l2);
    const u3 = pluginRegistry.subscribe(l3);
    await registerTrusted(makePlugin({ name: 'multi-listener' }));
    expect(l1).toHaveBeenCalledTimes(1);
    expect(l2).toHaveBeenCalledTimes(1);
    expect(l3).toHaveBeenCalledTimes(1);
    u1(); u2(); u3();
  });

  it('one listener unsubscribing does not affect others', async () => {
    const l1 = vi.fn();
    const l2 = vi.fn();
    const u1 = pluginRegistry.subscribe(l1);
    pluginRegistry.subscribe(l2);
    u1();
    await registerTrusted(makePlugin({ name: 'partial' }));
    expect(l1).not.toHaveBeenCalled();
    expect(l2).toHaveBeenCalledTimes(1);
  });

  it('listener fires on clear()', async () => {
    const listener = vi.fn();
    await registerTrusted(makePlugin({ name: 'pre-clear' }));
    const unsubscribe = pluginRegistry.subscribe(listener);
    pluginRegistry.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('subscribe returns a function', () => {
    const unsubscribe = pluginRegistry.subscribe(() => {});
    expect(typeof unsubscribe).toBe('function');
    unsubscribe();
  });

  it('subscribe + unsubscribe + re-subscribe works', async () => {
    const listener = vi.fn();
    const u1 = pluginRegistry.subscribe(listener);
    u1();
    const u2 = pluginRegistry.subscribe(listener);
    await registerTrusted(makePlugin({ name: 're-sub' }));
    expect(listener).toHaveBeenCalledTimes(1);
    u2();
  });
});

describe('pluginRegistry.clear', () => {
  beforeEach(() => {
    pluginRegistry.clear();
  });

  it('removes all registered plugins', async () => {
    await registerTrusted(makePlugin({ name: 'a' }));
    await registerTrusted(makePlugin({ name: 'b' }));
    expect(pluginRegistry.getAll()).toHaveLength(2);
    pluginRegistry.clear();
    expect(pluginRegistry.getAll()).toEqual([]);
  });

  it('calls onUnregister on every plugin during clear', async () => {
    const onUnregisterA = vi.fn();
    const onUnregisterB = vi.fn();
    await registerTrusted(makePlugin({ name: 'a', onUnregister: onUnregisterA }));
    await registerTrusted(makePlugin({ name: 'b', onUnregister: onUnregisterB }));
    pluginRegistry.clear();
    expect(onUnregisterA).toHaveBeenCalledTimes(1);
    expect(onUnregisterB).toHaveBeenCalledTimes(1);
  });

  it('skips onUnregister calls for plugins without the hook', async () => {
    await registerTrusted(makePlugin({ name: 'no-hook' }));
    expect(() => pluginRegistry.clear()).not.toThrow();
    expect(pluginRegistry.getAll()).toEqual([]);
  });

  it('notifies subscribers on clear', async () => {
    const listener = vi.fn();
    pluginRegistry.subscribe(listener);
    pluginRegistry.clear();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('clear on an empty registry is a no-op (still notifies listeners)', () => {
    const listener = vi.fn();
    pluginRegistry.subscribe(listener);
    pluginRegistry.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(pluginRegistry.getAll()).toEqual([]);
  });

  it('clear after clear is a no-op', () => {
    pluginRegistry.clear();
    pluginRegistry.clear();
    expect(pluginRegistry.getAll()).toEqual([]);
  });

  it('plugins registered AFTER clear are retrievable', async () => {
    await registerTrusted(makePlugin({ name: 'before' }));
    pluginRegistry.clear();
    await registerTrusted(makePlugin({ name: 'after' }));
    expect(pluginRegistry.get('before')).toBeUndefined();
    expect(pluginRegistry.get('after')).toBeDefined();
  });
});

describe('pluginRegistry integration', () => {
  beforeEach(() => {
    pluginRegistry.clear();
  });

  it('beforeSave block prevents invoice save (full lifecycle)', async () => {
    const blockHook: PluginHookFn = vi.fn(async () => ({ block: true, reason: 'Plugin vetoed save' }));
    await registerTrusted(makePlugin({
      name: 'validator',
      hooks: { beforeSave: blockHook },
    }));
    const ctx: PluginHookContext = { invoice: makeInvoice({ invoiceNumber: 'INV-X' }) };
    const results = await pluginRegistry.invokeHooks('beforeSave', ctx);
    expect(results[0].block).toBe(true);
    expect(results[0].reason).toBe('Plugin vetoed save');
    expect(results.some(r => r.block)).toBe(true);
  });

  it('afterSave side-effects fire after a successful save', async () => {
    const sideEffect = vi.fn(async () => undefined);
    await registerTrusted(makePlugin({
      name: 'auditor',
      hooks: { afterSave: sideEffect },
    }));
    const ctx: PluginHookContext = { invoice: makeInvoice() };
    await pluginRegistry.invokeHooks('afterSave', ctx);
    expect(sideEffect).toHaveBeenCalledTimes(1);
  });

  it('plugin with all 4 lifecycle hooks + panels + reports works end-to-end', async () => {
    const beforeSave: PluginHookFn = vi.fn(async () => undefined);
    const afterSave: PluginHookFn = vi.fn(async () => undefined);
    const beforeDelete: PluginHookFn = vi.fn(async () => undefined);
    const afterDelete: PluginHookFn = vi.fn(async () => undefined);
    const panel: PluginCustomPanel = { id: 'audit', label: 'Audit', render: () => null };
    const report: PluginCustomReport = { id: 'audit-summary', label: 'Audit Summary', generate: async () => ({ rows: 0 }) };

    await registerTrusted(makePlugin({
      name: 'audit-suite',
      version: '3.1.4',
      author: 'Audit Inc',
      hooks: { beforeSave, afterSave, beforeDelete, afterDelete },
      panels: [panel],
      reports: [report],
    }));

    expect(pluginRegistry.getAll()).toHaveLength(1);
    expect(pluginRegistry.getAllPanels()).toHaveLength(1);
    expect(pluginRegistry.getAllReports()).toHaveLength(1);

    const ctx: PluginHookContext = { invoice: makeInvoice() };
    await pluginRegistry.invokeHooks('beforeSave', ctx);
    await pluginRegistry.invokeHooks('afterSave', ctx);
    await pluginRegistry.invokeHooks('beforeDelete', ctx);
    await pluginRegistry.invokeHooks('afterDelete', ctx);

    expect(beforeSave).toHaveBeenCalledTimes(1);
    expect(afterSave).toHaveBeenCalledTimes(1);
    expect(beforeDelete).toHaveBeenCalledTimes(1);
    expect(afterDelete).toHaveBeenCalledTimes(1);

    const onUnregister = vi.fn();
    pluginRegistry.get('audit-suite')!.onUnregister = onUnregister;
    pluginRegistry.unregister('audit-suite');
    expect(onUnregister).toHaveBeenCalledTimes(1);
    expect(pluginRegistry.getAll()).toHaveLength(0);
  });
});
