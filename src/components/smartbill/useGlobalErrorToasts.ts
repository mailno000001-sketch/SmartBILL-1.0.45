'use client';

import { useEffect } from 'react';
import { logger } from '@/services/logger';

export function useGlobalErrorToasts(showToast: (_message: string, _type?: string) => void): void {
  useEffect(() => {
    const lastToastAt = { current: 0 };
    const maybeToast = () => {
      const now = Date.now();
      if (now - lastToastAt.current > 5000) {
        lastToastAt.current = now;
        showToast('An unexpected error occurred — see Settings → Diagnostics for details.', 'error');
      }
    };
    const onError = (e: ErrorEvent) => {
      logger.error('window.error (uncaught)', {
        module: 'global',
        extra: {
          message: e.message,
          filename: e.filename,
          lineno: e.lineno,
          colno: e.colno,
          stack: e.error?.stack,
        },
      });
      maybeToast();
    };
    const onUnhandledRejection = (e: PromiseRejectionEvent) => {
      const reason = e.reason;
      logger.error('unhandledrejection', {
        module: 'global',
        extra: {
          reason: reason instanceof Error ? reason.message : String(reason),
          stack: reason instanceof Error ? reason.stack : undefined,
        },
      });
      maybeToast();
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, [showToast]);
}
