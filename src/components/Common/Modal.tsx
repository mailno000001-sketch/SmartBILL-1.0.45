'use client';

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '@/hooks';

let openModalCount = 0;

export interface ModalProps {
  open?: boolean;
  isOpen?: boolean;
  onClose: () => void;
  title: React.ReactNode;
  titleId?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl';
  closeOnBackdrop?: boolean;
  className?: string;
  backdropClassName?: string;
  unmountOnClose?: boolean;
  role?: 'dialog' | 'alertdialog';
  describedById?: string;
  disableEscape?: boolean;
  zIndexClass?: string;
}

const maxWidthClass: Record<NonNullable<ModalProps['maxWidth']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
};

export default function Modal({
  open,
  isOpen,
  onClose,
  title,
  titleId,
  children,
  footer,
  maxWidth = 'md',
  closeOnBackdrop = true,
  className = '',
  backdropClassName = '',
  unmountOnClose = true,
  role = 'dialog',
  describedById,
  disableEscape = false,
  zIndexClass = 'z-[var(--z-modal)]',
}: ModalProps) {
  const isOpenResolved = open ?? isOpen ?? false;
  const modalRef = useRef<HTMLDivElement>(null);
  const titleId_ = React.useId();
  const effectiveTitleId = titleId || `modal-title-${titleId_}`;

  useFocusTrap(modalRef, isOpenResolved);

  useEffect(() => {
    if (!isOpenResolved || disableEscape) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpenResolved, onClose, disableEscape]);

  useEffect(() => {
    if (!isOpenResolved) return;
    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
    };
  }, [isOpenResolved]);

  useEffect(() => {
    if (!isOpenResolved) return;
    const main = document.getElementById('main-content') || document.querySelector('main');
    if (!main) return;
    openModalCount += 1;
    main.setAttribute('aria-hidden', 'true');
    return () => {
      openModalCount -= 1;
      if (openModalCount > 0) return;
      main.removeAttribute('aria-hidden');
    };
  }, [isOpenResolved]);

  if (!isOpenResolved && unmountOnClose) return null;

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className={`fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center ${zIndexClass} p-4 modal-backdrop animate-fade-in ${backdropClassName}`}
      onClick={closeOnBackdrop ? onClose : undefined}
      role={role}
      aria-modal="true"
      aria-labelledby={effectiveTitleId}
      aria-describedby={describedById}
      aria-hidden={!isOpenResolved}
      style={!isOpenResolved ? { visibility: 'hidden', pointerEvents: 'none' } : undefined}
    >
      <div
        ref={modalRef}
        className={`bg-card rounded-2xl shadow-xl w-full ${maxWidthClass[maxWidth]} overflow-hidden ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h3 id={effectiveTitleId} className="text-base font-bold text-foreground">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg p-1.5 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Close dialog"
          >
            <i className="fa-solid fa-xmark text-sm" aria-hidden="true"></i>
          </button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto scrollbar-thin">
          {children}
        </div>

        {footer ? <div className="border-t border-border">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
