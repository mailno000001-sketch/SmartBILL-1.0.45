'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import type { Invoice } from '@/types';

export type InvoiceLockStatus = 'pending' | 'acquired' | 'denied' | 'unsupported';

export function invoiceLockName(invoiceId: string): string {
  return `smartbill_invoice_${invoiceId}`;
}

interface InvoiceEditLockState {
  status: InvoiceLockStatus;
  invoiceId: string | null;
  setLock: (_invoiceId: string | null, _status: InvoiceLockStatus) => void;
}

export const useInvoiceEditLockStore = create<InvoiceEditLockState>((set) => ({
  status: 'pending',
  invoiceId: null,
  setLock: (invoiceId, status) => set({ invoiceId, status }),
}));

export function isInvoiceEditLockedElsewhere(invoice: Invoice | null | undefined): boolean {
  if (!invoice?.id) return false;
  const s = useInvoiceEditLockStore.getState();
  return s.status === 'denied' && s.invoiceId === invoice.id;
}

const held: { id: string | null; release: (() => void) | null } = { id: null, release: null };
let releaseTimer: ReturnType<typeof setTimeout> | null = null;

function releaseHeldNow(): void {
  if (releaseTimer) { clearTimeout(releaseTimer); releaseTimer = null; }
  try { held.release?.(); } catch {  }
  held.id = null;
  held.release = null;
}

function scheduleHeldRelease(): void {
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    releaseTimer = null;
    try { held.release?.(); } catch {  }
    held.id = null;
    held.release = null;
  }, 300);
}

export function useInvoiceEditLock(invoiceId: string | null | undefined): InvoiceLockStatus {
  const rawStatus = useInvoiceEditLockStore((s) => s.status);
  const rawInvoiceId = useInvoiceEditLockStore((s) => s.invoiceId);
  const status: InvoiceLockStatus = rawInvoiceId === invoiceId ? rawStatus : 'pending';

  useEffect(() => {
    if (!invoiceId) {
      releaseHeldNow();
      useInvoiceEditLockStore.getState().setLock(null, 'pending');
      return undefined;
    }
    const locks = (navigator as Navigator).locks;
    if (!locks || typeof locks.request !== 'function') {
      releaseHeldNow();
      useInvoiceEditLockStore.getState().setLock(invoiceId, 'unsupported');
      return undefined;
    }

    if (held.id === invoiceId && held.release && releaseTimer) {
      clearTimeout(releaseTimer);
      releaseTimer = null;
      useInvoiceEditLockStore.getState().setLock(invoiceId, 'acquired');
      return () => { scheduleHeldRelease(); };
    }

    if (held.id && held.id !== invoiceId) releaseHeldNow();

    let cancelled = false;
    let acquired = false;
    const MAX_ATTEMPTS = 4;
    const RETRY_DELAY_MS = 150;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const tryAcquire = () => {
      if (cancelled) return;
      locks
        .request(
          invoiceLockName(invoiceId),
          { ifAvailable: true },
          (lock) => {
            if (!lock) return Promise.resolve(); 
            acquired = true;
            if (!cancelled) useInvoiceEditLockStore.getState().setLock(invoiceId, 'acquired');
            return new Promise<void>((resolve) => {
              held.id = invoiceId;
              held.release = resolve;
            });
          },
        )
        .then(() => {
          if (cancelled || acquired) return;
          attempt += 1;
          if (attempt < MAX_ATTEMPTS) {
            retryTimer = setTimeout(tryAcquire, RETRY_DELAY_MS);
          } else {
            useInvoiceEditLockStore.getState().setLock(invoiceId, 'denied');
          }
        })
        .catch(() => {
          if (!cancelled) useInvoiceEditLockStore.getState().setLock(invoiceId, 'unsupported');
        });
    };
    tryAcquire();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      scheduleHeldRelease();
    };
  }, [invoiceId]);

  return status;
}
