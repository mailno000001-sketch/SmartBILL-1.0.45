
import type { Invoice, Company } from '@/types';
import { logger } from './logger';

type PluginHookName =
  | 'beforeSave'
  | 'afterSave'
  | 'beforeDelete'
  | 'afterDelete'
  | 'onCompanySwitch'
  | 'customPanel'
  | 'customReport';

const PLUGIN_HOOK_NAMES: readonly PluginHookName[] = [
  'beforeSave', 'afterSave', 'beforeDelete', 'afterDelete',
  'onCompanySwitch', 'customPanel', 'customReport',
];

export interface PluginHookContext {
  invoice?: Invoice;
  companyId?: string;
  company?: Company;
  [key: string]: unknown;
}

interface PluginHookResult {
  block?: boolean;
  reason?: string;
  modifiedInvoice?: Invoice;
}

export type PluginHookFn = (_ctx: PluginHookContext) => Promise<PluginHookResult | void> | PluginHookResult | void;

export interface PluginCustomPanel {
  id: string;
  label: string;
  icon?: string;
  render: () => unknown; 
}

export interface PluginCustomReport {
  id: string;
  label: string;
  generate: (_params: Record<string, unknown>) => Promise<unknown>;
}

export interface Plugin {
  name: string;
  version: string;
  author?: string;
  description?: string;
  hooks?: Partial<Record<PluginHookName, PluginHookFn>>;
  panels?: PluginCustomPanel[];
  reports?: PluginCustomReport[];
  onRegister?: () => void;
  onUnregister?: () => void;
}

export interface PluginRegisterOptions {
  trusted?: boolean;
}

export interface PluginPermissions {
  invoiceRead?: boolean;
  invoiceWrite?: boolean;
}

export interface SandboxedPluginSpec {
  name: string;
  version: string;
  author?: string;
  description?: string;
  source: string;
  permissions?: PluginPermissions;
}

export interface SandboxDataBridge {
  readInvoices: () => Promise<Invoice[]>;
  writeInvoice: (_invoice: Invoice) => Promise<void>;
}

const SANDBOX_PRELUDE = `/* SmartBILL plugin sandbox prelude (v39/v1.0.41-Fix-2) — capability strip. */
(function () {
  function kill(target, name) {
    try { delete target[name]; } catch (e) {}
    try { target[name] = undefined; } catch (e) {}
  }
  // v1.0.41 Fix 2 — HARD BLOCK (deny accessors): the kill() belt
  // (delete + undefined-override) is vulnerable when the engine exposes a
  // NON-CONFIGURABLE accessor — a sloppy-mode assignment silently no-ops
  // and delete cannot remove it, so self.indexedDB would still return
  // the REAL IDB factory. Instead we define a throwing getter + setter
  // with configurable: false:
  //   • any READ of self.indexedDB / self.caches / self.localStorage /
  //     self.sessionStorage throws 'Access Denied';
  //   • any WRITE throws (no silent no-op);
  //   • configurable: false means plugin code can NEVER re-define the
  //     property to restore or replace the accessor.
  // If Object.defineProperty itself fails on a hypothetically frozen
  // global (returns false / throws in strict mode), the deny is skipped —
  // the per-op validation + permission gates on the main thread remain
  // the final backstop in that (unobserved) case.
  function deny(target, name) {
    try {
      Object.defineProperty(target, name, {
        get: function () { throw new Error('Access Denied'); },
        set: function (v) { void v; throw new Error('Access Denied'); },
        enumerable: true,
        configurable: false
      });
    } catch (e) {}
  }
  // Dedicated workers expose NEITHER localStorage NOR sessionStorage by
  // spec — but the strip is EXPLICIT (v1.0.40 Fix 6) so the guarantee holds
  // even if the blob is ever executed in a realm that has them (a future
  // module-worker path, an importScripts polyfill, or a test harness):
  // a plugin must never reach storage the registry did not gate.
  ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts',
   'Worker', 'SharedWorker', 'indexedDB', 'caches', 'localStorage',
   'sessionStorage', 'RTCPeerConnection', 'WebTransport',
   'Notification'].forEach(function (n) { kill(self, n); });
  try {
    if (typeof navigator === 'object' && navigator) {
      kill(navigator, 'sendBeacon');
      kill(navigator, 'serviceWorker');
    }
  } catch (e) {}
  // The kill() belt (delete + undefined-override) above is the suspenders;
  // these NON-CONFIGURABLE THROWING accessors are the belt — they replace
  // the v1.0.40 self.indexedDB = undefined assignments with strict
  // deny-accessors (see the deny() comment above for the full rationale).
  deny(self, 'indexedDB');
  deny(self, 'caches');
  deny(self, 'localStorage');
  deny(self, 'sessionStorage');
})();
`;

const SANDBOX_GLUE = `
/* SmartBILL plugin sandbox RPC glue (v39). Runs AFTER the plugin source. */
(function () {
  function post(m) { m.__sb = 1; self.postMessage(m); }
  var sb = self.__sb_plugin__ || {};
  var hookNames = (sb && sb.hooks) ? Object.keys(sb.hooks) : [];
  var opSeq = 0;
  var opPending = {};
  function opAsync(op, args) {
    return new Promise(function (resolve, reject) {
      var id = 'op' + (++opSeq);
      opPending[id] = { resolve: resolve, reject: reject };
      post({ type: 'op', id: id, op: op, args: args });
    });
  }
  function makeApi() {
    return {
      readInvoices: function () { return opAsync('readInvoices', undefined); },
      writeInvoice: function (invoice) { return opAsync('writeInvoice', { invoice: invoice }); },
      log: function (level, message) { return opAsync('log', { level: level, message: message }); }
    };
  }
  self.onmessage = function (e) {
    var d = e.data;
    if (!d || d.__sb !== 1 || typeof d.type !== 'string') return;
    if (d.type === 'op-result') {
      var p = opPending[d.id];
      if (p) {
        delete opPending[d.id];
        if (d.ok) p.resolve(d.value); else p.reject(new Error(d.error || 'operation denied'));
      }
      return;
    }
    if (d.type === 'hook') {
      var fn = (sb.hooks || {})[d.hookName];
      if (typeof fn !== 'function') { post({ type: 'hook-result', id: d.id, result: undefined }); return; }
      try {
        Promise.resolve(fn(d.ctx, makeApi())).then(function (r) {
          post({ type: 'hook-result', id: d.id, result: r });
        }, function (err) {
          post({ type: 'hook-error', id: d.id, message: String((err && err.message) || err) });
        });
      } catch (err) {
        post({ type: 'hook-error', id: d.id, message: String((err && err.message) || err) });
      }
      return;
    }
    if (d.type === 'lifecycle') {
      var ph = d.phase === 'register' ? 'onRegister' : 'onUnregister';
      var lf = sb[ph];
      if (typeof lf !== 'function') { post({ type: 'lifecycle-result', id: d.id, ok: true }); return; }
      try {
        Promise.resolve(lf(makeApi())).then(function () {
          post({ type: 'lifecycle-result', id: d.id, ok: true });
        }, function (err) {
          post({ type: 'lifecycle-result', id: d.id, ok: false, error: String((err && err.message) || err) });
        });
      } catch (err) {
        post({ type: 'lifecycle-result', id: d.id, ok: false, error: String((err && err.message) || err) });
      }
      return;
    }
  };
  post({
    type: 'ready',
    hooks: hookNames,
    hasOnRegister: !!(sb && typeof sb.onRegister === 'function'),
    hasOnUnregister: !!(sb && typeof sb.onUnregister === 'function')
  });
})();
`;

const SANDBOX_RPC_TIMEOUT_MS = 5_000;

interface SandboxPending {
  resolve: (_value: unknown) => void;
  reject: (_err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class SandboxedPluginSession {
  private _worker: Worker | null = null;
  private _blobUrl: string | null = null;
  private _pending = new Map<string, SandboxPending>();
  private _msgId = 0;
  private _ready = false;
  hookNames: string[] = [];
  hasOnRegister = false;
  hasOnUnregister = false;

  constructor(
    private readonly _spec: SandboxedPluginSpec,
    private readonly _bridge: SandboxDataBridge | null,
    private readonly _onLog: (_message: string) => void,
  ) {}

  async init(): Promise<void> {
    const script = `${SANDBOX_PRELUDE}\n/* plugin source */\n${this._spec.source}\n${SANDBOX_GLUE}`;
    const blob = new Blob([script], { type: 'text/javascript' });
    this._blobUrl = URL.createObjectURL(blob);
    const worker = new Worker(this._blobUrl);
    this._worker = worker;
    worker.onmessage = (e: MessageEvent) => this._handleMessage(e);
    worker.onerror = () => {
      this._failAllPending('the sandbox worker crashed');
    };
    await this._awaitReady();
  }

  private _awaitReady(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this._readyWaiter = null;
        reject(new Error(`Sandboxed plugin "${this._spec.name}" did not signal ready within ${SANDBOX_RPC_TIMEOUT_MS} ms — its source likely failed to load or never assigned self.__sb_plugin__.`));
      }, SANDBOX_RPC_TIMEOUT_MS);
      this._readyWaiter = { resolve, reject, timer };
    });
  }
  private _readyWaiter: { resolve: () => void; reject: (_e: Error) => void; timer: ReturnType<typeof setTimeout> } | null = null;

  private _handleMessage(e: MessageEvent): void {
    const d = e.data as Record<string, unknown> | null;
    if (!d || d.__sb !== 1 || typeof d.type !== 'string') return;
    if (d.type === 'ready' && !this._ready) {
      const hooks = Array.isArray(d.hooks) ? d.hooks.filter((h): h is string => typeof h === 'string') : [];
      this.hookNames = hooks;
      this.hasOnRegister = d.hasOnRegister === true;
      this.hasOnUnregister = d.hasOnUnregister === true;
      this._ready = true;
      if (this._readyWaiter) {
        clearTimeout(this._readyWaiter.timer);
        const w = this._readyWaiter;
        this._readyWaiter = null;
        w.resolve();
      }
      return;
    }
    if (d.type === 'op') {
      void this._handleOp(d);
      return;
    }
    const id = typeof d.id === 'string' ? d.id : '';
    const pending = this._pending.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this._pending.delete(id);
    if (d.type === 'hook-result') pending.resolve(d.result);
    else if (d.type === 'hook-error') pending.reject(new Error(String(d.message ?? 'sandbox hook error')));
    else if (d.type === 'lifecycle-result') {
      if (d.ok === true) pending.resolve(undefined);
      else pending.reject(new Error(String(d.error ?? 'sandbox lifecycle hook failed')));
    } else {
      pending.reject(new Error(`sandbox sent an unknown message type "${d.type}"`));
    }
  }

  private async _handleOp(d: Record<string, unknown>): Promise<void> {
    const worker = this._worker;
    if (!worker) return;
    const id = String(d.id ?? '');
    const op = String(d.op ?? '');
    const args = (d.args ?? {}) as Record<string, unknown>;
    const reply = (ok: boolean, value?: unknown, error?: string): void => {
      const msg: Record<string, unknown> = { __sb: 1, type: 'op-result', id, ok };
      if (value !== undefined) msg.value = value;
      if (error !== undefined) msg.error = error;
      try { worker.postMessage(msg); } catch {  }
    };
    if (op === 'readInvoices') {
      if (!this._spec.permissions?.invoiceRead) return reply(false, undefined, 'permission denied: invoiceRead was not granted');
      if (!this._bridge) return reply(false, undefined, 'no sandbox data bridge is configured');
      try {
        const ledger = await this._bridge.readInvoices();
        reply(true, JSON.parse(JSON.stringify(ledger ?? [])) as Invoice[]);
      } catch (err) {
        reply(false, undefined, `readInvoices failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }
    if (op === 'writeInvoice') {
      if (!this._spec.permissions?.invoiceWrite) return reply(false, undefined, 'permission denied: invoiceWrite was not granted');
      if (!this._bridge) return reply(false, undefined, 'no sandbox data bridge is configured');
      const inv = args.invoice;
      const invId = (inv as { id?: unknown } | null | undefined)?.id;
      if (!inv || typeof inv !== 'object' || typeof invId !== 'string' || invId.length === 0) {
        return reply(false, undefined, 'writeInvoice requires an invoice object with a non-empty string id');
      }
      try {
        await this._bridge.writeInvoice(JSON.parse(JSON.stringify(inv)) as Invoice);
        reply(true, true);
      } catch (err) {
        reply(false, undefined, `writeInvoice failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }
    if (op === 'log') {
      const level = String(args.level ?? 'info').slice(0, 16);
      const message = String(args.message ?? '').slice(0, 500);
      this._onLog(`[${level}] ${message}`);
      reply(true, true);
      return;
    }
    reply(false, undefined, `unknown sandbox op "${op}"`);
  }

  private _request<T>(payload: Record<string, unknown>): Promise<T> {
    const worker = this._worker;
    if (!worker) return Promise.reject(new Error('the sandbox worker is not running'));
    const id = `r${++this._msgId}`;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new Error(`sandbox RPC timeout after ${SANDBOX_RPC_TIMEOUT_MS} ms`));
      }, SANDBOX_RPC_TIMEOUT_MS);
      this._pending.set(id, { resolve: resolve as (_v: unknown) => void, reject, timer });
      try {
        worker.postMessage({ __sb: 1, ...payload, id });
      } catch (err) {
        this._pending.delete(id);
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  invokeHook(hookName: string, ctx: PluginHookContext): Promise<PluginHookResult | undefined> {
    const ctxCopy = JSON.parse(JSON.stringify({ invoice: ctx.invoice ?? null, companyId: ctx.companyId ?? null, company: ctx.company ?? null }));
    return this._request<PluginHookResult | undefined>({ type: 'hook', hookName, ctx: ctxCopy });
  }

  lifecycle(phase: 'register' | 'unregister'): Promise<void> {
    return this._request<void>({ type: 'lifecycle', phase });
  }

  terminate(reason = 'unregistered'): void {
    this._failAllPending(`the sandbox was terminated (${reason})`);
    try { this._worker?.terminate(); } catch {  }
    this._worker = null;
    if (this._blobUrl) {
      try { URL.revokeObjectURL(this._blobUrl); } catch {  }
      this._blobUrl = null;
    }
  }

  private _failAllPending(message: string): void {
    for (const [, p] of this._pending) {
      clearTimeout(p.timer);
      p.reject(new Error(message));
    }
    this._pending.clear();
    if (this._readyWaiter) {
      clearTimeout(this._readyWaiter.timer);
      const w = this._readyWaiter;
      this._readyWaiter = null;
      w.reject(new Error(message));
    }
  }
}

class PluginRegistry {
  private _plugins: Map<string, Plugin> = new Map();
  private _listeners: Set<() => void> = new Set();
  private _sandboxSessions = new Map<string, SandboxedPluginSession>();
  private _sandboxBridge: SandboxDataBridge | null = null;

  async register(plugin: Plugin, opts?: PluginRegisterOptions): Promise<void> {
    if (!opts?.trusted) {
      throw new Error(
        `Plugin "${plugin.name}" was NOT registered: the registry is deny-by-default (v39 strict sandbox). ` +
        `register() runs plugin code with FULL app privileges — pass { trusted: true } for first-party code you control, ` +
        `or use pluginRegistry.registerSandboxed() for untrusted plugins (Web Worker realm, capability-gated RPC).`
      );
    }
    logger.warn(
      `Registering TRUSTED plugin "${plugin.name}" v${plugin.version}${plugin.author ? ` by ${plugin.author}` : ''}. ` +
      `Trusted plugins run with FULL page privileges (DOM, IDB, network) — there is NO sandbox. ` +
      `Only register plugins from sources you trust completely.`,
      { module: 'plugins', extra: { name: plugin.name, version: plugin.version, author: plugin.author } }
    );
    if (this._plugins.has(plugin.name)) {
      const existing = this._plugins.get(plugin.name)!;
      void Promise.resolve(existing.onUnregister?.()).catch((err: unknown) => {
        console.warn(`[plugins] onUnregister hook for "${plugin.name}" failed:`, err);
      });
      const session = this._sandboxSessions.get(plugin.name);
      if (session) {
        session.terminate('replaced by a new registration');
        this._sandboxSessions.delete(plugin.name);
      }
    }
    this._plugins.set(plugin.name, plugin);
    try {
      await plugin.onRegister?.();
    } catch (err) {
      console.error(`[plugins] onRegister hook for "${plugin.name}" failed:`, err);
      this._plugins.delete(plugin.name);
      const session = this._sandboxSessions.get(plugin.name);
      if (session) {
        session.terminate('onRegister failed');
        this._sandboxSessions.delete(plugin.name);
      }
      throw err;
    }
    this._notifyListeners();
  }

  async registerSandboxed(spec: SandboxedPluginSpec): Promise<void> {
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      throw new Error('registerSandboxed requires a browser Worker/Blob environment (SSR-safe refusal).');
    }
    if (!spec || typeof spec.source !== 'string' || spec.source.trim().length === 0) {
      throw new Error('Sandboxed plugins require non-empty plugin source.');
    }
    const session = new SandboxedPluginSession(spec, this._sandboxBridge, (message) => {
      logger.warn(message, { module: 'plugin-sandbox', extra: { name: spec.name } });
    });
    try {
      await session.init();
    } catch (err) {
      session.terminate('init failed');
      throw err instanceof Error ? err : new Error(String(err));
    }
    const validHooks = session.hookNames.filter((h): h is PluginHookName =>
      (PLUGIN_HOOK_NAMES as readonly string[]).includes(h)
    );
    const hooks: Partial<Record<PluginHookName, PluginHookFn>> = {};
    for (const hn of validHooks) {
      hooks[hn] = (ctx: PluginHookContext) => session.invokeHook(hn, ctx);
    }
    const plugin: Plugin = {
      name: spec.name,
      version: spec.version,
      author: spec.author,
      description: spec.description,
      ...(Object.keys(hooks).length > 0 ? { hooks } : {}),
      onRegister: async () => { if (session.hasOnRegister) await session.lifecycle('register'); },
      onUnregister: async () => {
        if (session.hasOnUnregister) {
          try { await session.lifecycle('unregister'); } catch {  }
        }
        session.terminate('unregistered');
        this._sandboxSessions.delete(spec.name);
      },
    };
    try {
      await this.register(plugin, { trusted: true });
    } catch (err) {
      session.terminate('registration failed');
      this._sandboxSessions.delete(spec.name);
      throw err;
    }
    this._sandboxSessions.set(spec.name, session);
  }

  unregister(name: string): void {
    const plugin = this._plugins.get(name);
    if (plugin) {
      plugin.onUnregister?.();
      this._plugins.delete(name);
      this._notifyListeners();
    }
    const session = this._sandboxSessions.get(name);
    if (session) {
      session.terminate('unregistered');
      this._sandboxSessions.delete(name);
    }
  }

  configureSandboxBridge(bridge: SandboxDataBridge): void {
    if (!bridge || typeof bridge.readInvoices !== 'function' || typeof bridge.writeInvoice !== 'function') {
      throw new Error('configureSandboxBridge requires { readInvoices(), writeInvoice() }');
    }
    this._sandboxBridge = bridge;
  }

  getAll(): Plugin[] {
    return Array.from(this._plugins.values());
  }

  get(name: string): Plugin | undefined {
    return this._plugins.get(name);
  }

  async invokeHooks(hookName: PluginHookName, ctx: PluginHookContext): Promise<PluginHookResult[]> {
    const results: PluginHookResult[] = [];
    for (const plugin of this._plugins.values()) {
      const hook = plugin.hooks?.[hookName];
      if (!hook) continue;
      try {
        const result = await hook(ctx);
        if (result) {
          if (result.modifiedInvoice && ctx.invoice) {
            ctx.invoice = result.modifiedInvoice;
          }
          results.push(result);
          if (result.block && hookName.startsWith('before')) {
            break;
          }
        }
      } catch (err) {
        console.error(`[plugin:${plugin.name}] Hook "${hookName}" error:`, err);
        results.push({
          block: hookName.startsWith('before'),
          reason: `Plugin "${plugin.name}" hook "${hookName}" threw: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }
    return results;
  }

  getAllPanels(): PluginCustomPanel[] {
    const panels: PluginCustomPanel[] = [];
    const seenIds = new Set<string>();
    for (const plugin of this._plugins.values()) {
      if (!plugin.panels) continue;
      for (const panel of plugin.panels) {
        if (seenIds.has(panel.id)) {
          logger.warn(`Duplicate panel id "${panel.id}" — ignoring (already registered by another plugin).`, { module: 'plugins', extra: { panelId: panel.id } });
          continue;
        }
        seenIds.add(panel.id);
        panels.push(panel);
      }
    }
    return panels;
  }

  getAllReports(): PluginCustomReport[] {
    const reports: PluginCustomReport[] = [];
    for (const plugin of this._plugins.values()) {
      if (plugin.reports) reports.push(...plugin.reports);
    }
    return reports;
  }

  subscribe(listener: () => void): () => void {
    this._listeners.add(listener);
    return () => { this._listeners.delete(listener); };
  }

  private _notifyListeners(): void {
    this._listeners.forEach(l => l());
  }

  clear(): void {
    for (const plugin of this._plugins.values()) {
      plugin.onUnregister?.();
    }
    for (const [, session] of this._sandboxSessions) {
      session.terminate('registry cleared');
    }
    this._sandboxSessions.clear();
    this._plugins.clear();
    this._notifyListeners();
  }
}

export const pluginRegistry = new PluginRegistry();
