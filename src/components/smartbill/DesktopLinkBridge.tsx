'use client';

import { useEffect } from 'react';
import { isDesktop, tryOpenViaShell } from '@/lib/tauri';

const HTTP_URL_RE = /^https?:\/\//i;

function createPrintWindowShim(): Window | null {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.setAttribute('title', 'SmartBILL print preview');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  if (!doc) {
    try { iframe.remove(); } catch {  }
    return null;
  }

  let removed = false;
  let docOpened = false;
  let onloadHandler: ((..._args: unknown[]) => unknown) | null = null;

  const scheduleRemoval = () => {
    if (removed) return;
    removed = true;
    window.setTimeout(() => {
      try { iframe.remove(); } catch {  }
    }, 90_000);
  };

  const printWindow = {
    document: {
      write: (html: string) => {
        try {
          if (!docOpened) {
            doc.open();
            docOpened = true;
          }
          doc.write(html);
        } catch {  }
      },
      close: () => {
        try { doc.close(); } catch {  }
        window.setTimeout(() => {
          try { onloadHandler?.(); } catch {  }
        }, 200);
      },
    },
    focus: () => {  },
    print: () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {  }
      scheduleRemoval();
    },
    close: () => scheduleRemoval(),
    get onload() { return onloadHandler; },
    set onload(fn: ((..._args: unknown[]) => unknown) | null) { onloadHandler = fn; },
  };

  return printWindow as unknown as Window;
}

export default function DesktopLinkBridge(): null {
  useEffect(() => {
    if (!isDesktop()) return;

    const onClickCapture = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as Element | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href') ?? '';
      if (!HTTP_URL_RE.test(href)) return;
      e.preventDefault();
      void tryOpenViaShell(href);
    };
    document.addEventListener('click', onClickCapture, true);

    const originalOpen = window.open.bind(window);
    const patchedOpen = ((url?: string | URL, target?: string, features?: string) => {
      const urlStr =
        typeof url === 'string'
          ? url
          : url instanceof URL
            ? url.href
            : url != null
              ? String(url)
              : '';
      if (urlStr === '' || urlStr === 'about:blank') {
        return createPrintWindowShim();
      }
      if (HTTP_URL_RE.test(urlStr)) {
        void tryOpenViaShell(urlStr);
        return null;
      }
      return originalOpen(url as string | URL, target, features);
    }) as typeof window.open;
    window.open = patchedOpen;

    return () => {
      document.removeEventListener('click', onClickCapture, true);
      window.open = originalOpen;
    };
  }, []);

  return null;
}
