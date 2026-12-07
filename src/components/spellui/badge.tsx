import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'info';
export type BadgeSize = 'sm' | 'md';

export interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  size?: BadgeSize;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'badgeDefault',
  success: 'badgeSuccess',
  warning: 'badgeWarning',
  danger: 'badgeDanger',
  info: 'badgeInfo',
};

const sizeClasses: Record<BadgeSize, string> = {
  sm: 'badgeSm',
  md: 'badgeMd',
};

export function Badge({ children, variant = 'default', size = 'md', className }: BadgeProps) {
  return (
    <span className={cn('badge', variantClasses[variant], sizeClasses[size], className)}>
      {children}
    </span>
  );
}

export default Badge;
