/**
 * Vitest global setup — runs once before each test file.
 *
 * - Pulls in `@testing-library/jest-dom` matchers (`toBeInTheDocument`, etc.)
 * - Polyfills browser APIs that jsdom doesn't implement (matchMedia,
 *   ResizeObserver, IntersectionObserver, PointerEvent, IndexedDB) so the
 *   SmartBILL component tree mounts cleanly under test.
 */
import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';
// child of this node") and vitest fails the whole file. Calling cleanup()
import { cleanup } from '@testing-library/react';

if (!globalThis.matchMedia) {
  globalThis.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

if (!globalThis.IntersectionObserver) {
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
}

if (typeof globalThis.PointerEvent === 'undefined') {
  class PointerEvent extends MouseEvent {}
  // @ts-expect-error — augmenting the global namespace in a node context
  globalThis.PointerEvent = PointerEvent;
}

if (!Element.prototype.scrollTo) {
  Element.prototype.scrollTo = function () {};
}
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function () {};
}

if (!globalThis.localStorage) {
  const store = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
}

// written by one test file could bleed into the next (vitest re-uses the
afterEach(() => {
  try { cleanup(); } catch {  }
  try { localStorage.clear(); } catch {  }
  try { sessionStorage.clear(); } catch {  }
  try { document.cookie = ''; } catch {  }
  try { document.body.innerHTML = ''; } catch {  }
});
