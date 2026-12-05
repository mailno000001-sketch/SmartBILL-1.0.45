'use client';

import React, { memo } from 'react';

interface SidebarItemProps {
  id: string;
  icon: React.ReactNode;
  label: string;
  badge?: number;
  isActive: boolean;
  showFullSidebar: boolean;
  onClick: (_id: string) => void;
  isPinned?: boolean;
  onTogglePin?: (_id: string) => void;
  reserveTrailing?: boolean;
}

function SidebarItemInner({ id, icon, label, badge = 0, isActive, showFullSidebar, onClick, isPinned = false, onTogglePin, reserveTrailing = false }: SidebarItemProps) {
  const hasTrailingSlot = showFullSidebar && (!!onTogglePin || reserveTrailing);
  const navButton = (
    <button
      type="button"
      onClick={() => onClick(id)}
      aria-current={isActive ? 'page' : undefined}
      title={!showFullSidebar ? label : undefined}
      aria-label={!showFullSidebar ? label : undefined}
      className={`group relative w-full flex items-center min-h-[44px] rounded-xl mb-1 transition-all duration-150 text-sm font-medium ${showFullSidebar ? (hasTrailingSlot ? 'gap-3 pl-3 pr-10 py-2' : 'gap-3 px-3 py-2') : 'justify-center px-0 py-2.5'} ${
        isActive
          ? 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold shadow-sm'
          : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground'
      }`}
    >

      <div className={`flex items-center justify-center min-w-[36px] min-h-[36px] w-4.5 shrink-0 leading-none transition-colors ${isActive ? 'text-sidebar-primary' : 'text-sidebar-foreground/70 group-hover:text-sidebar-foreground'}`}>
        {icon}
      </div>
      {showFullSidebar && <span className="truncate flex-1 text-left tracking-tight leading-5">{label}</span>}
      {showFullSidebar && badge > 0 && (
        <span className={`px-1.5 py-0.5 rounded-full text-xs font-bold tracking-wide shadow-sm shrink-0 ${isActive ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'bg-[var(--sb-warning)] text-[var(--sb-warning-foreground)]'}`}>
          {badge}
        </span>
      )}
      {!showFullSidebar && badge > 0 && (
        <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[var(--sb-warning)]"></span>
      )}
    </button>
  );

  if (!(showFullSidebar && onTogglePin)) return navButton;

  return (
    <div className="relative group/pin w-full">
      {navButton}

      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onTogglePin(id); }}
        className={`absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-5 h-5 shrink-0 rounded transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          isPinned
            ? 'text-[var(--sb-warning-ink)] opacity-0 group-hover/pin:opacity-100 focus:opacity-100'
            : 'text-muted-foreground opacity-0 group-hover/pin:opacity-100 focus:opacity-100'
        } hover:text-[var(--sb-warning-ink)]`}
        aria-label={isPinned ? `Unpin ${label}` : `Pin ${label}`}
        title={isPinned ? 'Unpin' : 'Pin to top'}
      >
        <i className={`${isPinned ? 'fa-solid' : 'fa-regular'} fa-star text-xs leading-none`} aria-hidden="true" />
      </button>
    </div>
  );
}

export const SidebarItem = memo(SidebarItemInner, (prev, next) => {
  return (
    prev.id === next.id &&
    prev.isActive === next.isActive &&
    prev.showFullSidebar === next.showFullSidebar &&
    prev.badge === next.badge &&
    prev.label === next.label &&
    prev.onClick === next.onClick &&
    prev.isPinned === next.isPinned &&
    prev.onTogglePin === next.onTogglePin &&
    prev.reserveTrailing === next.reserveTrailing &&
    prev.icon === next.icon
  );
});

export default SidebarItem;
