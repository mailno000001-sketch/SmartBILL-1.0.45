'use client';
import { useEffect } from 'react';
import { initDiagnosticsEngine } from '@/engines/diagnostics';

export default function DiagnosticsProvider(): null {
  useEffect(() => {
    initDiagnosticsEngine().catch((e: unknown) => {
      console.warn('[diagnostics] engine init failed:', e);
    });
    return undefined;
  }, []);
  return null;
}
