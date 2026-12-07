import { cn } from '@/lib/utils';

export interface BarsSpinnerProps {
  className?: string;
  label?: string;
}

export function BarsSpinner({ className, label = 'Carregando' }: BarsSpinnerProps) {
  return (
    <span role="status" aria-label={label} className={cn('barsSpinner', className)}>
      {Array.from({ length: 12 }, (_, index) => (
        <span
          key={`bar-${index}`}
          className="barsSpinnerBar"
          style={{ transform: `rotate(${index * 30}deg) translateY(-130%)`, animationDelay: `${-1.2 + index * 0.1}s` }}
        />
      ))}
    </span>
  );
}

export default BarsSpinner;
