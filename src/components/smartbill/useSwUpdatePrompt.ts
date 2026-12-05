'use client';
import { useEffect } from 'react';

type ShowToast = (
  _message: string,
  _type?: string,
  _opts?: {
    retryAction?: () => void;
    retryLabel?: string;
    persistent?: boolean;
    undoAction?: () => void;
    undoLabel?: string;
  },
) => void;

const AUTO_ACTIVATED_KEY = 'sb:sw-auto-activated';

function alreadyAutoActivated(): boolean {
  try {
    return window.sessionStorage.getItem(AUTO_ACTIVATED_KEY) === '1';
  } catch {
    return false; 
  }
}

function markAutoActivated(): void {
  try {
    window.sessionStorage.setItem(AUTO_ACTIVATED_KEY, '1');
  } catch {
  }
}

export function useSwUpdatePrompt(showToast: ShowToast) {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let registration: ServiceWorkerRegistration | undefined;
    let reloadPending = false;
    let disposed = false;
    let installingWorker: ServiceWorker | undefined;

    const onControllerChange = () => {
      if (reloadPending) {
        reloadPending = false;
        location.reload();
      }
    };

    const onInstallingStateChange = (ev: Event) => {
      const sw = ev.target as ServiceWorker;
      if (sw.state === 'installed') {
        if (!navigator.serviceWorker.controller) return;
        showToast(
          'SmartBILL update available — reload to apply.',
          'info',
          {
            persistent: true,
            retryLabel: 'Reload',
            retryAction: () => {
              const waiting = registration?.waiting;
              if (!waiting) {
                location.reload();
                return;
              }
              reloadPending = true;
              waiting.postMessage('SKIP_WAITING');
            },
          },
        );
      }
    };

    const onUpdateFound = () => {
      const installing = registration?.installing;
      if (installing) {
        installingWorker = installing;
        installing.addEventListener('statechange', onInstallingStateChange);
      }
    };

    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        if (disposed) return;
        registration = reg;
        reg.addEventListener('updatefound', onUpdateFound);
        if (reg.waiting && !alreadyAutoActivated()) {
          markAutoActivated();
          reloadPending = true;
          reg.waiting.postMessage('SKIP_WAITING');
        }
      })
      .catch(() => {
      });

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    return () => {
      disposed = true;
      registration?.removeEventListener('updatefound', onUpdateFound);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      if (installingWorker && typeof installingWorker.removeEventListener === 'function') {
        installingWorker.removeEventListener('statechange', onInstallingStateChange);
      }
    };
  }, [showToast]);
}
