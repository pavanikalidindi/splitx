import React from 'react';
import { cn } from '@/lib/utils';

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  hoverable?: boolean;
}

export function GlassCard({
  children,
  className,
  hoverable = false,
  ...props
}: GlassCardProps) {
  return (
    <div
      className={cn(
        'glass-panel p-6',
        hoverable && 'glass-panel-hover',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
