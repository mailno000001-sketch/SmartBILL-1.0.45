
import React, { useRef, useEffect, useCallback } from 'react';

export interface AutoTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  value: string;
  onChange: (_e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  className?: string;
  placeholder?: string;
}

export const AutoTextarea = React.memo<AutoTextareaProps>(({
  value,
  onChange,
  className,
  placeholder,
  onKeyDown,
  ...rest
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const rafRef = useRef<number | null>(null);

  const adjustHeight = useCallback(() => {
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (!ref.current) return;
      ref.current.style.height = 'auto';
      ref.current.style.height = `${ref.current.scrollHeight}px`;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [value, adjustHeight]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => adjustHeight());
    ro.observe(el);
    return () => ro.disconnect();
  }, [adjustHeight]);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={onChange}
      className={`${className || ''} overflow-hidden resize-none`}
      placeholder={placeholder}
      onKeyDown={onKeyDown}
      {...rest}
    />
  );
});
AutoTextarea.displayName = 'AutoTextarea';
