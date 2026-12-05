
import React from 'react';

export interface SkeletonProps {
  rows?: number;
  cols?: number;
}

export const Skeleton: React.FC<SkeletonProps> = ({ rows = 5, cols = 6 }) => (
  <div className="card p-0 overflow-hidden animate-pulse" aria-hidden="true">
    <div className="h-10 bg-muted border-b border-muted" />
    {[...Array(rows)].map((_, i) => (
      <div key={i} className="flex border-b border-muted gap-px">
        {[...Array(cols)].map((_, j) => (
          <div key={j} className="flex-1 h-12 bg-muted rounded" />
        ))}
      </div>
    ))}
  </div>
);
