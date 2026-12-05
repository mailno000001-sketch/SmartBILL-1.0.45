'use client';
import { useEffect, useRef } from 'react';
import {
  applyStockMovementForInvoice,
  applyStockMovementDeltaForInvoice,
  reverseStockMovementForInvoice,
} from '../../editorHandlers';
import type { Invoice, Company, Product } from '@/types';
import type { EditorCompany } from './editorTypes';

type ShowToastFn = (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;

type UpdateActiveCompanyFn = ((_fn: (_cur: EditorCompany) => Partial<EditorCompany> | null) => void) | undefined;

export function reverseStockMovement(
  invoice: Invoice,
  activeCompany: Company | EditorCompany | undefined,
  updateActiveCompanyFn: UpdateActiveCompanyFn,
  showToast: ShowToastFn,
): void {
  if (!updateActiveCompanyFn || !activeCompany) return;
  const products = (activeCompany as Company & { products?: Product[] }).products || [];
  reverseStockMovementForInvoice(invoice, products, updateActiveCompanyFn as unknown as (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void, showToast);
}

export function useStockMovementOnSave(
  isSaving: boolean,
  invoiceId: string,
  activeCompany: EditorCompany | undefined,
  updateActiveCompanyFn: UpdateActiveCompanyFn,
  showToast: ShowToastFn,
): void {
  const prevIsSavingRef = useRef<boolean>(false);
  const appliedStockForInvoiceIdRef = useRef<string | null>(null);
  const preSaveLedgerIdsRef = useRef<Set<string>>(new Set());
  const preSaveInvoiceItemsRef = useRef<Invoice['items'] | null>(null);

  useEffect(() => {
    if (!prevIsSavingRef.current && isSaving) {
      appliedStockForInvoiceIdRef.current = null;
      const ledger = activeCompany?.ledger || [];
      preSaveLedgerIdsRef.current = new Set(ledger.map(inv => inv.id));
      const existingInv = ledger.find(inv => inv.id === invoiceId);
      if (existingInv) {
        try {
          preSaveInvoiceItemsRef.current = (structuredClone(existingInv.items) as Invoice['items']) || [];
        } catch {
          preSaveInvoiceItemsRef.current = JSON.parse(JSON.stringify(existingInv.items || [])) as Invoice['items'];
        }
      } else {
        preSaveInvoiceItemsRef.current = null;
      }
    }
    if (prevIsSavingRef.current && !isSaving) {
      const ledger = activeCompany?.ledger || [];
      const savedInv = ledger.find(inv => inv.id === invoiceId);
      if (
        savedInv &&
        updateActiveCompanyFn &&
        appliedStockForInvoiceIdRef.current !== savedInv.id &&
        savedInv.transactionType &&
        ['sale', 'purchase', 'credit_note', 'debit_note', 'purchase_debit_note'].includes(savedInv.transactionType)
      ) {
        const wasNew = !preSaveLedgerIdsRef.current.has(savedInv.id);
        if (wasNew) {
          appliedStockForInvoiceIdRef.current = savedInv.id;
          applyStockMovementForInvoice(
            savedInv,
            activeCompany?.products || [],
            updateActiveCompanyFn as unknown as (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void,
            showToast,
          );
        } else {
          const oldItems = preSaveInvoiceItemsRef.current ?? [];
          appliedStockForInvoiceIdRef.current = savedInv.id;
          applyStockMovementDeltaForInvoice(
            savedInv,
            oldItems,
            activeCompany?.products || [],
            updateActiveCompanyFn as unknown as (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void,
            showToast,
          );
        }
      }
    }
    prevIsSavingRef.current = isSaving;
  }, [isSaving, invoiceId, activeCompany, updateActiveCompanyFn, showToast]);
}
