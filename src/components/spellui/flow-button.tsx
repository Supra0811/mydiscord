import * as React from 'react';
import { cn } from '@/lib/utils';

export type FlowButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type FlowButtonSize = 'sm' | 'md' | 'lg';

export interface FlowButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: FlowButtonVariant;
  size?: FlowButtonSize;
}

const variantClasses: Record<FlowButtonVariant, string> = {
  primary: 'text-[var(--foreground)]',
  secondary: 'text-[var(--foreground)]',
  ghost: 'text-[var(--muted-foreground)]',
  danger: 'text-[#fecdd3]',
};

const sizeClasses: Record<FlowButtonSize, string> = {
  sm: 'h-9 gap-1.5 rounded-xl px-3.5 text-sm',
  md: 'h-11 gap-2 rounded-xl px-5 text-sm',
  lg: 'h-12 gap-2 rounded-2xl px-6 text-base',
};

export const FlowButton = React.forwardRef<HTMLButtonElement, FlowButtonProps>(
  ({ variant = 'primary', size = 'md', className, type = 'button', children, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      data-variant={variant}
      className={cn(
        'flowButton relative isolate inline-flex cursor-pointer items-center justify-center overflow-hidden border border-white/10 bg-white/[0.04] font-medium backdrop-blur-sm transition-colors duration-200 hover:text-white',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-user)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]',
        'disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      <span aria-hidden="true" className="flowButtonGlow" />
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </button>
  ),
);

FlowButton.displayName = 'FlowButton';
