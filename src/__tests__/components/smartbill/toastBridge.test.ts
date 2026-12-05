import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { emitSmartBillToast, SB_TOAST_EVENT, type SbToastPayload } from '@/components/smartbill/toastBridge';
import { useToasts } from '@/components/smartbill/useToasts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('toastBridge — event contract', () => {
  it('dispatches the sb:toast CustomEvent with a data-only payload', () => {
    const heard: SbToastPayload[] = [];
    const listener = (e: Event) => heard.push((e as CustomEvent<SbToastPayload>).detail);
    window.addEventListener(SB_TOAST_EVENT, listener);
    try {
      emitSmartBillToast('Access denied', 'error');
    } finally {
      window.removeEventListener(SB_TOAST_EVENT, listener);
    }
    expect(heard).toEqual([{ message: 'Access denied', type: 'error' }]);
  });

  it('defaults the type to "info" when omitted', () => {
    const heard: SbToastPayload[] = [];
    const listener = (e: Event) => heard.push((e as CustomEvent<SbToastPayload>).detail);
    window.addEventListener(SB_TOAST_EVENT, listener);
    try {
      emitSmartBillToast('Something happened');
    } finally {
      window.removeEventListener(SB_TOAST_EVENT, listener);
    }
    expect(heard).toEqual([{ message: 'Something happened', type: 'info' }]);
  });

  it('never exposes a callable on window (the P3.3 security property)', () => {
    emitSmartBillToast('probe', 'info');
    expect((window as unknown as Record<string, unknown>).__smartbill_show_toast).toBeUndefined();
  });

  it('survives a stripped CustomEvent (console fallback, no throw)', () => {
    const original = window.CustomEvent;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    (window as unknown as { CustomEvent: unknown }).CustomEvent = undefined;
    try {
      expect(() => emitSmartBillToast('fallback path', 'warn')).not.toThrow();
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      (window as unknown as { CustomEvent: unknown }).CustomEvent = original;
    }
  });
});

describe('toastBridge — useToasts integration (production toast path)', () => {
  it('a bridged event enqueues a real toast through useToasts', () => {
    const { result } = renderHook(() => useToasts());
    act(() => {
      emitSmartBillToast('Undo failed — data left unchanged', 'error');
    });
    const queue = result.current.toastQueue;
    const messages = queue.map((t) => t.message);
    expect(messages).toContain('Undo failed — data left unchanged');
    act(() => {
      for (let i = 0; i < 6; i++) emitSmartBillToast(`flood ${i}`, 'info');
    });
    expect(result.current.toastQueue.length).toBeLessThanOrEqual(3);
  });
});
