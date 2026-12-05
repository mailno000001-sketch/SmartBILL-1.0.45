'use client';

import { useState, useRef } from 'react';
import { cn } from '@/lib/utils';

export interface HelpIconProps {
  text: string;
  learnMoreUrl?: string;
  learnMoreLabel?: string;
  className?: string;
  label?: string; 
}

export function HelpIcon({
  text,
  learnMoreUrl,
  learnMoreLabel = 'Learn more',
  className,
  label = 'Help',
}: HelpIconProps) {
  const [visible, setVisible] = useState(false);
  const [flipDown, setFlipDown] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const showTooltip = () => {
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setFlipDown(rect.top < 160);
    }
    setVisible(true);
  };

  return (
    <span className={cn('relative inline-flex', className)}>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors min-w-[24px] min-h-[24px]"
        onMouseEnter={() => showTooltip()}
        onMouseLeave={() => setVisible(false)}
        onFocus={() => showTooltip()}
        onBlur={() => setVisible(false)}
        onClick={(e) => {
          e.preventDefault();
          setVisible((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            setVisible(false);
            btnRef.current?.blur();
          }
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <path d="M12 17h.01" />
        </svg>
      </button>
      {visible && (
        <span
          role="tooltip"
          className={cn(
            'absolute z-[200] left-1/2 -translate-x-1/2 w-64 p-3 rounded-lg bg-popover text-popover-foreground text-xs font-normal shadow-lg border border-border normal-case tracking-normal text-left',
            flipDown ? 'top-full mt-2' : 'bottom-full mb-2'
          )}
          style={{ textTransform: 'none', letterSpacing: 'normal' }}
        >
          {text}
          {learnMoreUrl && (
            <a
              href={learnMoreUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block mt-2 text-primary hover:underline font-semibold"
            >
              {learnMoreLabel} →
            </a>
          )}
        </span>
      )}
    </span>
  );
}
