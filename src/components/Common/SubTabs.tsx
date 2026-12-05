'use client';

import { useRef, useState, type ReactNode, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

export interface SubTabItem {
  id: string;
  label: string;
  icon?: ReactNode;
  count?: number;
}

export interface SubTabsProps {
  tabs: SubTabItem[];
  activeTab: string;
  onChange: (_tabId: string) => void;
  ariaLabel?: string;
  className?: string;
  children?: ReactNode; 
}

export function SubTabs({
  tabs,
  activeTab,
  onChange,
  ariaLabel = 'Sub-navigation',
  className,
  children,
}: SubTabsProps) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [focusedIndex, setFocusedIndex] = useState(() =>
    Math.max(0, tabs.findIndex((t) => t.id === activeTab))
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const count = tabs.length;
    const current = Math.min(focusedIndex, count - 1);
    let newIndex = current;

    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        e.preventDefault();
        newIndex = (current + 1) % count;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        e.preventDefault();
        newIndex = (current - 1 + count) % count;
        break;
      case 'Home':
        e.preventDefault();
        newIndex = 0;
        break;
      case 'End':
        e.preventDefault();
        newIndex = count - 1;
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        onChange(tabs[current]?.id ?? activeTab);
        return;
      default:
        return;
    }

    setFocusedIndex(newIndex);
    tabRefs.current[newIndex]?.focus();
  };

  const handleFocus = (index: number) => {
    setFocusedIndex(index);
  };

  const handleClick = (tabId: string, index: number) => {
    onChange(tabId);
    setFocusedIndex(index);
  };

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex items-center gap-1 flex-wrap"
        onKeyDown={handleKeyDown}
      >
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`tabpanel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onFocus={() => handleFocus(index)}
              onClick={() => handleClick(tab.id, index)}
              className={cn(
                'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-[var(--transition-press)] min-h-[40px]',
                isActive
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted border border-transparent hover:border-border'
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={cn(
                    'text-xs px-1.5 py-0.5 rounded-full tabular-nums',
                    isActive ? 'bg-primary-foreground/20' : 'bg-muted'
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {children && (
        <div
          role="tabpanel"
          id={`tabpanel-${activeTab}`}
          aria-labelledby={`tab-${activeTab}`}
          tabIndex={0}
          className="mt-4 focus:outline-none"
        >
          {children}
        </div>
      )}
    </div>
  );
}
