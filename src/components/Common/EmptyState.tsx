'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'empty-state flex flex-col items-center justify-center py-12 px-6 text-center',
        className
      )}
    >
      {icon && (
        <div className="mb-4 text-muted-foreground" aria-hidden="true">
          {icon}
        </div>
      )}
      <h3 className="text-lg font-semibold text-foreground mb-1">{title}</h3>
      {description && (
        <p className="text-sm text-muted-foreground max-w-md mb-4">
          {description}
        </p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export interface EmptyTableStateProps {
  cols: number;
  children: ReactNode;
  className?: string;
}

export function EmptyTableState({ cols, children, className }: EmptyTableStateProps) {
  return (
    <>

      <tr aria-hidden="true" className="sb-empty-cols-row">
        {Array.from({ length: cols }, (_, i) => (
          <td key={i} />
        ))}
      </tr>

      <tr>
        <td colSpan={cols} className={cn('sb-empty-msg-cell', className)}>
          {children}
        </td>
      </tr>
    </>
  );
}
