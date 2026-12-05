import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import React from 'react';
import { useSwUpdatePrompt } from '@/components/smartbill/useSwUpdatePrompt';

type ShowToast = Parameters<typeof useSwUpdatePrompt>[0];

function makeFakeContainer() {
  const listeners = new Map<string, (_ev?: unknown) => void>();
  const container = {
    register: vi.fn(),
    addEventListener: vi.fn((type: string, cb: (_ev?: unknown) => void) => {
      listeners.set(type, cb);
    }),
    removeEventListener: vi.fn(),
    controller: null as unknown,
  };
  return { container, listeners };
}

function makeFakeRegistration(overrides: { waiting?: unknown; installing?: unknown } = {}) {
  const listeners = new Map<string, (_ev?: unknown) => void>();
  const reg = {
    addEventListener: vi.fn((type: string, cb: (_ev?: unknown) => void) => {
      listeners.set(type, cb);
    }),
    removeEventListener: vi.fn(),
    waiting: (overrides.waiting ?? null) as unknown,
    installing: (overrides.installing ?? null) as unknown,
  };
  return { reg, listeners };
}

function makeFakeWorker(state = 'installing') {
  const listeners = new Map<string, (_ev?: unknown) => void>();
  const worker = {
    state,
    addEventListener: vi.fn((type: string, cb: (_ev?: unknown) => void) => {
      listeners.set(type, cb);
    }),
    removeEventListener: vi.fn((type: string) => {
      listeners.delete(type);
    }),
    postMessage: vi.fn(),
  };
  return { worker, listeners };
}

function Harness({ showToast }: { showToast: ShowToast }) {
  useSwUpdatePrompt(showToast);
  return null;
}

let reloadMock: ReturnType<typeof vi.fn> | undefined;
let originalLocation: Location | undefined;
let mounted: ReturnType<typeof render> | undefined;

function renderHarness(showToast: ShowToast) {
  mounted = render(<Harness showToast={showToast} />);
  return mounted;
}

beforeEach(() => {
  window.sessionStorage.clear();
  originalLocation = window.location;
  reloadMock = vi.fn();
  Object.defineProperty(window, 'location', {
    value: { ...window.location, reload: reloadMock },
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
  if (originalLocation) {
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      configurable: true,
      writable: true,
    });
  }
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function installServiceWorker(container: ReturnType<typeof makeFakeContainer>['container']) {
  Object.defineProperty(navigator, 'serviceWorker', {
    value: container,
    configurable: true,
    enumerable: true,
  });
}

describe('useSwUpdatePrompt — no serviceWorker support', () => {
  it('does nothing when navigator has no serviceWorker container (browser guard)', async () => {
    delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
    const showToast = vi.fn();
    renderHarness(showToast);
    await act(async () => {});
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('useSwUpdatePrompt — registration', () => {
  it('registers /sw.js on mount', async () => {
    const { container: swc } = makeFakeContainer();
    const { reg } = makeFakeRegistration();
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    const showToast = vi.fn();
    renderHarness(showToast);
    await act(async () => {}); 

    expect(swc.register).toHaveBeenCalledTimes(1);
    expect(swc.register).toHaveBeenCalledWith('/sw.js');
  });

  it('registers only once while mounted (stable showToast dep)', async () => {
    const { container: swc } = makeFakeContainer();
    const { reg } = makeFakeRegistration();
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    const showToast = vi.fn();
    const { rerender } = renderHarness(showToast);
    await act(async () => {});
    rerender(<Harness showToast={showToast} />);
    rerender(<Harness showToast={showToast} />);
    expect(swc.register).toHaveBeenCalledTimes(1);
  });

  it('listens for controllerchange on the container + updatefound on the registration', async () => {
    const { container: swc, listeners: containerListeners } = makeFakeContainer();
    const { reg, listeners: regListeners } = makeFakeRegistration();
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    renderHarness(vi.fn());
    await act(async () => {});

    expect(containerListeners.has('controllerchange')).toBe(true);
    expect(regListeners.has('updatefound')).toBe(true);
  });

  it('swallows registration failures (register rejects → no toast, no crash)', async () => {
    const { container: swc } = makeFakeContainer();
    swc.register.mockRejectedValue(new Error('SW blocked'));
    installServiceWorker(swc);

    const showToast = vi.fn();
    renderHarness(showToast);
    await act(async () => {});
    expect(showToast).not.toHaveBeenCalled();
  });

  it('a SW ALREADY waiting at mount is activated SILENTLY — no toast (update-nag fix)', async () => {
    const { container: swc } = makeFakeContainer();
    const waiting = makeFakeWorker('installed').worker;
    const { reg } = makeFakeRegistration({ waiting });
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    const showToast = vi.fn();
    renderHarness(showToast);
    await act(async () => {});

    expect(showToast).not.toHaveBeenCalled();
    expect(waiting.postMessage).toHaveBeenCalledTimes(1);
    expect(waiting.postMessage).toHaveBeenCalledWith('SKIP_WAITING');
    expect(reloadMock).not.toHaveBeenCalled();
  });
});

describe('useSwUpdatePrompt — updatefound → installed flow', () => {
  function setupWithInstallingWorker() {
    const { container: swc, listeners: containerListeners } = makeFakeContainer();
    swc.controller = makeFakeWorker('activated').worker;
    const { worker, listeners: workerListeners } = makeFakeWorker('installing');
    const { reg, listeners: regListeners } = makeFakeRegistration({ installing: worker });
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    const showToast = vi.fn();
    renderHarness(showToast);
    return { swc, containerListeners, regListeners, workerListeners, worker, reg, showToast };
  }

  it('updatefound attaches a statechange listener to the installing worker', async () => {
    const s = setupWithInstallingWorker();
    await act(async () => {});
    expect(s.workerListeners.size).toBe(0); 

    act(() => {
      s.regListeners.get('updatefound')!();
    });
    expect(s.worker.addEventListener).toHaveBeenCalledWith('statechange', expect.any(Function));
    expect(s.workerListeners.has('statechange')).toBe(true);
  });

  it('worker reaching state "installed" shows the persistent reload toast', async () => {
    const s = setupWithInstallingWorker();
    await act(async () => {});
    act(() => s.regListeners.get('updatefound')!());

    act(() => {
      s.workerListeners.get('statechange')!({ target: { state: 'installed' } });
    });

    expect(s.showToast).toHaveBeenCalledTimes(1);
    const [message, type, opts] = s.showToast.mock.calls[0] as unknown as [
      string,
      string,
      { persistent: boolean; retryLabel: string; retryAction: () => void },
    ];
    expect(message).toBe('SmartBILL update available — reload to apply.');
    expect(type).toBe('info');
    expect(opts.persistent).toBe(true);
    expect(opts.retryLabel).toBe('Reload');
  });

  it('FRESH-INSTALL FIX (1.0.35): the VERY FIRST registration shows NO toast — nothing was updated', async () => {
    const s = setupWithInstallingWorker();
    (navigator.serviceWorker as unknown as { controller: unknown }).controller = null;
    await act(async () => {});
    act(() => s.regListeners.get('updatefound')!());

    act(() => {
      s.workerListeners.get('statechange')!({ target: { state: 'installed' } });
    });
    expect(s.showToast).not.toHaveBeenCalled();
  });

  it('intermediate states (installing) do NOT show the toast', async () => {
    const s = setupWithInstallingWorker();
    await act(async () => {});
    act(() => s.regListeners.get('updatefound')!());

    act(() => {
      s.workerListeners.get('statechange')!({ target: { state: 'installing' } });
    });
    expect(s.showToast).not.toHaveBeenCalled();

    act(() => {
      s.workerListeners.get('statechange')!({ target: { state: 'activating' } });
    });
    expect(s.showToast).not.toHaveBeenCalled();
  });

  it('updatefound with NO installing worker is a safe no-op', async () => {
    const { container: swc } = makeFakeContainer();
    const { reg, listeners: regListeners } = makeFakeRegistration({ installing: null });
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    const showToast = vi.fn();
    renderHarness(showToast);
    await act(async () => {});
    expect(() => act(() => regListeners.get('updatefound')!())).not.toThrow();
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('useSwUpdatePrompt — Retry ("Reload") action', () => {
  async function setupWaitingFlow() {
    const { container: swc, listeners: containerListeners } = makeFakeContainer();
    swc.controller = makeFakeWorker('activated').worker;
    const { worker: installing, listeners: workerListeners } = makeFakeWorker('installing');
    const { reg, listeners: regListeners } = makeFakeRegistration({ installing });
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    const showToast = vi.fn();
    renderHarness(showToast);
    await act(async () => {});
    act(() => regListeners.get('updatefound')!());
    act(() => workerListeners.get('statechange')!({ target: { state: 'installed' } }));
    const opts = (showToast.mock.calls[0] as unknown as unknown[])[2] as {
      retryAction: () => void;
    };
    return { swc, containerListeners, reg, showToast, opts };
  }

  it('posts SKIP_WAITING to the waiting worker when clicked', async () => {
    const s = await setupWaitingFlow();
    const waiting = makeFakeWorker('installed').worker;
    s.reg.waiting = waiting;

    act(() => s.opts.retryAction());
    expect(waiting.postMessage).toHaveBeenCalledTimes(1);
    expect(waiting.postMessage).toHaveBeenCalledWith('SKIP_WAITING');
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it('reloads when controllerchange fires AFTER the user opted in', async () => {
    const s = await setupWaitingFlow();
    const waiting = makeFakeWorker('installed').worker;
    s.reg.waiting = waiting;
    act(() => s.opts.retryAction());

    act(() => {
      s.containerListeners.get('controllerchange')!(new Event('controllerchange'));
    });
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('does NOT reload on a controllerchange the user did not trigger (other tab)', async () => {
    const s = await setupWaitingFlow();
    const waiting = makeFakeWorker('installed').worker;
    s.reg.waiting = waiting;
    act(() => {
      s.containerListeners.get('controllerchange')!(new Event('controllerchange'));
    });
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it('only reloads ONCE per opt-in (reloadPending is cleared after firing)', async () => {
    const s = await setupWaitingFlow();
    const waiting = makeFakeWorker('installed').worker;
    s.reg.waiting = waiting;
    act(() => s.opts.retryAction());

    act(() => s.containerListeners.get('controllerchange')!(new Event('controllerchange')));
    act(() => s.containerListeners.get('controllerchange')!(new Event('controllerchange')));
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('late click with no waiting SW reloads immediately (nothing to activate)', async () => {
    const s = await setupWaitingFlow();
    act(() => s.opts.retryAction());
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });
});

describe('useSwUpdatePrompt — cold-start auto-activation (OWNER FIX: update-nag)', () => {
  it('the silent auto-activation reloads on controllerchange (the update applies itself)', async () => {
    const { container: swc, listeners: containerListeners } = makeFakeContainer();
    const waiting = makeFakeWorker('installed').worker;
    const { reg } = makeFakeRegistration({ waiting });
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    const showToast = vi.fn();
    renderHarness(showToast);
    await act(async () => {});
    expect(showToast).not.toHaveBeenCalled();
    expect(waiting.postMessage).toHaveBeenCalledWith('SKIP_WAITING');

    act(() => containerListeners.get('controllerchange')!(new Event('controllerchange')));
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('auto-activation is skipped when the session guard is already set (one reload per session)', async () => {
    window.sessionStorage.setItem('sb:sw-auto-activated', '1');
    const { container: swc } = makeFakeContainer();
    const waiting = makeFakeWorker('installed').worker;
    const { reg } = makeFakeRegistration({ waiting });
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    const showToast = vi.fn();
    renderHarness(showToast);
    await act(async () => {});
    expect(showToast).not.toHaveBeenCalled();
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(reloadMock).not.toHaveBeenCalled();
  });
});

describe('useSwUpdatePrompt — cleanup on unmount', () => {
  it('removes the updatefound + controllerchange listeners', async () => {
    const { container: swc } = makeFakeContainer();
    const { reg } = makeFakeRegistration();
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    const { unmount } = renderHarness(vi.fn());
    await act(async () => {});
    unmount();

    expect(reg.removeEventListener).toHaveBeenCalledWith('updatefound', expect.any(Function));
    expect(swc.removeEventListener).toHaveBeenCalledWith('controllerchange', expect.any(Function));
  });

  it('removes the statechange listener from the installing worker on unmount (AUDIT FIX 1.0.14 listener-leak fix)', async () => {
    const { container: swc } = makeFakeContainer();
    const { worker, listeners: workerListeners } = makeFakeWorker('installing');
    const { reg, listeners: regListeners } = makeFakeRegistration({ installing: worker });
    swc.register.mockResolvedValue(reg);
    installServiceWorker(swc);

    renderHarness(vi.fn());
    await act(async () => {});
    act(() => regListeners.get('updatefound')!());
    expect(workerListeners.has('statechange')).toBe(true);

    act(() => {
      mounted?.unmount();
      mounted = undefined;
    });
    expect(worker.removeEventListener).toHaveBeenCalledWith('statechange', expect.any(Function));
    expect(workerListeners.has('statechange')).toBe(false);
  });
});

describe('useSwUpdatePrompt — module surface', () => {
  it('exports the hook; `export type { Toast }` re-export is compile-time only', async () => {
    const mod = await import('@/components/smartbill/useSwUpdatePrompt');
    expect(mod.useSwUpdatePrompt).toBeTypeOf('function');
    expect(mod).toBeDefined();
  });
});
