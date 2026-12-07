import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export interface ShimmerTextProps {
  children: React.ReactNode;
  className?: string;
  duration?: number;
  delay?: number;
}

export function ShimmerText({ children, className, duration = 1.5, delay = 1.5 }: ShimmerTextProps) {
  const reduced = useReducedMotion();

  if (reduced) {
    return <span className={cn('inline-block', className)}>{children}</span>;
  }

  return (
    <motion.span
      className={cn('inline-block', className)}
      style={{
        WebkitTextFillColor: 'transparent',
        background:
          'currentColor linear-gradient(to right, currentColor 0%, var(--shimmer-contrast, rgba(255,255,255,0.65)) 40%, var(--shimmer-contrast, rgba(255,255,255,0.65)) 60%, currentColor 100%)',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        backgroundRepeat: 'no-repeat',
        backgroundSize: '50% 200%',
      }}
      initial={{ backgroundPositionX: '250%' }}
      animate={{ backgroundPositionX: ['-100%', '250%'] }}
      transition={{ duration, delay, repeat: Infinity, repeatDelay: 1.5, ease: 'linear' }}
    >
      {children}
    </motion.span>
  );
}

export default ShimmerText;
