import { cn } from '@/lib/utils';

export function AuroraBackground({ className }: { className?: string }) {
  return (
    <div
      data-testid="aurora-background"
      aria-hidden="true"
      className={cn('auroraBackground', className)}
    />
  );
}
