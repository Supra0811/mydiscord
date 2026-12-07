import * as React from 'react';
import { cn } from '@/lib/utils';

export type RichButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type RichButtonSize = 'sm' | 'md' | 'lg';

export interface RichButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: RichButtonVariant;
  size?: RichButtonSize;
}

const variantClasses: Record<RichButtonVariant, string> = {
  primary:
    'richButtonPrimary border-transparent bg-[linear-gradient(135deg,var(--accent-user),color-mix(in_oklab,var(--accent-user),#22d3ee_45%))] text-[var(--accent-user-foreground)] shadow-[0_12px_32px_-14px_var(--accent-user)] hover:brightness-110',
  secondary:
    'border-white/10 bg-white/[0.06] text-[var(--foreground)] hover:border-white/20 hover:bg-white/[0.1]',
  ghost: 'border-transparent bg-transparent text-[var(--muted-foreground)] hover:bg-white/[0.06] hover:text-[var(--foreground)]',
  danger:
    'border-transparent bg-[linear-gradient(135deg,#fb7185,#f43f5e)] text-[#1a0509] shadow-[0_12px_32px_-16px_#fb7185] hover:brightness-110',
};

const sizeClasses: Record<RichButtonSize, string> = {
  sm: 'h-9 gap-1.5 rounded-xl px-3.5 text-sm',
  md: 'h-11 gap-2 rounded-xl px-5 text-sm',
  lg: 'h-12 gap-2 rounded-2xl px-6 text-base',
};

export const RichButton = React.forwardRef<HTMLButtonElement, RichButtonProps>(
  ({ variant = 'primary', size = 'md', className, type = 'button', children, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'richButton inline-flex cursor-pointer items-center justify-center border font-medium transition-[filter,background-color,border-color,color] duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-user)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]',
        'disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  ),
);

RichButton.displayName = 'RichButton';
