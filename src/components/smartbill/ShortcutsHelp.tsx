'use client';

import { useRef, useEffect } from 'react';
import { KEYBOARD_SHORTCUTS } from './useAppShellStore';
import { useFocusTrap } from '@/hooks';

export default function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  const contentRef = useRef<HTMLDivElement>(null);
  useFocusTrap(contentRef, true);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div
      className="absolute inset-0 z-[var(--z-overlay)] flex items-start justify-center pt-[10vh] px-4 bg-black/60 backdrop-blur-sm animate-fade-in modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      onClick={onClose}
    >
      <div
        ref={contentRef}
        className="bg-card rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-border"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-primary text-primary-foreground shadow-sm">
              <i className="fa-solid fa-keyboard text-sm" aria-hidden="true" />
            </span>
            <div>
              <h3 id="shortcuts-title" className="text-lg font-bold text-foreground leading-tight">Keyboard Shortcuts</h3>
              <p className="text-xs text-muted-foreground font-medium">Work faster with SmartBILL</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-muted-foreground transition-colors p-1.5 rounded-lg hover:bg-secondary"
            aria-label="Close shortcuts"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>
        <div className="p-2 max-h-[60vh] overflow-y-auto scrollbar-thin">
          {KEYBOARD_SHORTCUTS.map((sec) => (
            <div key={sec.group} className="px-3 py-2">
              <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground px-1 mb-1.5">
                {sec.group}
              </div>
              <div className="divide-y divide-border">
                {sec.items.map((it) => (
                  <div
                    key={it.keys}
                    className="flex items-center justify-between gap-3 py-2 px-1"
                  >
                    <span className="text-sm text-muted-foreground font-medium">{it.label}</span>
                    <kbd className="text-xs whitespace-nowrap">{it.keys}</kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="px-5 py-2.5 border-t border-border bg-muted/70 flex items-center justify-between text-xs text-muted-foreground font-medium">
          <span>Press <kbd>Esc</kbd> to close</span>
          <span className="flex items-center gap-1 text-muted-foreground">
            <i className="fa-solid fa-keyboard text-muted-foreground" aria-hidden="true" /> SmartBILL
          </span>
        </div>
      </div>
    </div>
  );
}
