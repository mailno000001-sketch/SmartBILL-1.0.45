'use client';

import { useCallback } from 'react';
import type { Expense } from '@/types';
import { uuid, safeNum, todayISO } from '@/utils';
import { useAppShellStore } from './useAppShellStore';

export interface ExpenseModalState {
  id: string | null;
  date: string;
  category: string;
  description: string;
  amount: string | number;
  paymentMode: string;
  notes: string;
}

export interface ExpenseHandlersDeps {
  expenseModal: ExpenseModalState | null;
  setExpenseModal: (_m: ExpenseModalState | null) => void;
  setExpenses: React.Dispatch<React.SetStateAction<Expense[]>>;
  showToast: (_message: string, _type?: string) => void;
  confirmAction: (_message: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
}

export function useExpenseHandlers(deps: ExpenseHandlersDeps) {
  const { expenseModal, setExpenseModal, setExpenses, showToast, confirmAction } = deps;

  const openNewExpense = useCallback(() => {
    setExpenseModal({ id: null, date: todayISO(), category: 'Rent', description: '', amount: 0, paymentMode: 'Bank', notes: '' });
  }, [setExpenseModal]);

  const openEditExpense = useCallback((exp: Expense) => {
    setExpenseModal({ id: exp.id, date: exp.date, category: exp.category, description: exp.description, amount: exp.amount, paymentMode: exp.paymentMode, notes: exp.notes ?? '' });
  }, [setExpenseModal]);

  const handleSaveExpense = useCallback(() => {
    const m = expenseModal; if (!m) return;
    if (!m.date) return showToast('Please select an expense date.', 'error');
    if (!m.category) return showToast('Please select a category.', 'error');
    if (safeNum(m.amount) <= 0) return showToast('Amount must be greater than zero.', 'error');
    const finalized = { ...m, amount: safeNum(m.amount) };
    setExpenses(prev => finalized.id ? prev.map(e => e.id === finalized.id ? { ...e, ...finalized } as Expense : e) : [...prev, { ...finalized, id: uuid(), createdAt: Date.now() } as Expense]);
    setExpenseModal(null);
    showToast(finalized.id ? 'Expense updated.' : 'Expense added.');
  }, [expenseModal, setExpenseModal, setExpenses, showToast]);

  const handleDeleteExpense = useCallback((exp: Expense) => {
    const snapshot = exp;
    confirmAction(`Delete expense "${exp.description || exp.category}"?`, () => {
      setExpenses(prev => prev.filter(e => e.id !== exp.id));
      showToast('Expense deleted. (Undo available for 10s — click the toast.)');
      try {
        useAppShellStore.getState().pushUndo({
          label: `Delete expense: ${exp.description || exp.category || exp.id}`,
          undo: () => {
            setExpenses(prev => {
              if (prev.some(e => e.id === snapshot.id)) return prev;
              return [...prev, snapshot];
            });
            showToast('Expense restored.', 'success');
          },
        });
      } catch {  }
    });
  }, [confirmAction, setExpenses, showToast]);

  return { openNewExpense, openEditExpense, handleSaveExpense, handleDeleteExpense };
}
