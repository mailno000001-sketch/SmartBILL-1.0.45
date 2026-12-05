'use client';

export const SB_TOAST_EVENT = 'sb:toast';

export interface SbToastPayload {
  message: string;
  type?: string;
}

export function emitSmartBillToast(message: string, type: string = 'info'): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    const detail: SbToastPayload = { message, type };
    window.dispatchEvent(new CustomEvent<SbToastPayload>(SB_TOAST_EVENT, { detail }));
  } catch {
    console.warn('[toastBridge] dispatch failed:', message);
  }
}
