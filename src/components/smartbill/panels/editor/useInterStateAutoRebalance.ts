'use client';
import { useEffect, useRef } from 'react';
import { isInterState, safeNum } from '@/utils';
import type { InvoiceItem } from '@/types';
import type { EditorInvoice } from './editorTypes';

export function useInterStateAutoRebalance(
  invoice: EditorInvoice,
  setInvoice: (_updater: (_prev: EditorInvoice) => EditorInvoice) => void,
): void {
  const prevInterStateKeyRef = useRef<string>('');
  const prevInterStateValueRef = useRef<boolean | null>(null);
  const interStateDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const interState: boolean | null = isInterState(invoice.sellerGst || '', invoice.placeOfSupply || '');

  useEffect(() => {
    if (interState === null) return;
    const key = `${invoice.sellerGst || ''}|${invoice.placeOfSupply || ''}|${interState}`;
    if (key === prevInterStateKeyRef.current) return;
    if (prevInterStateValueRef.current === interState && prevInterStateKeyRef.current) {
      prevInterStateKeyRef.current = key;
      return;
    }
    const gst = (invoice.sellerGst || '').replace(/\s/g, '');
    if (gst.length > 0 && gst.length < 15) return;
    if (interStateDebounceRef.current) clearTimeout(interStateDebounceRef.current);
    interStateDebounceRef.current = setTimeout(() => {
      prevInterStateKeyRef.current = key;
      prevInterStateValueRef.current = interState;
      setInvoice(prev => {
        if (!prev || !Array.isArray(prev.items) || prev.items.length === 0) return prev;
        let changed = false;
        const newItems = prev.items.map((item: InvoiceItem) => {
          const cgst = safeNum(item.cgst), sgst = safeNum(item.sgst), igst = safeNum(item.igst);
          if (cgst > 0 && sgst > 0 && igst > 0) return item;
          if (interState === true && (cgst > 0 || sgst > 0) && igst === 0) {
            changed = true;
            return { ...item, cgst: 0, sgst: 0, igst: cgst + sgst };
          }
          if (interState === false && igst > 0 && cgst === 0 && sgst === 0) {
            changed = true;
            const half = igst / 2;
            return { ...item, cgst: half, sgst: half, igst: 0 };
          }
          return item;
        });
        return changed ? { ...prev, items: newItems } : prev;
      });
    }, 500);
    return () => {
      if (interStateDebounceRef.current) {
        clearTimeout(interStateDebounceRef.current);
        interStateDebounceRef.current = null;
      }
    };
  }, [interState, invoice.sellerGst, invoice.placeOfSupply, setInvoice]);
}
