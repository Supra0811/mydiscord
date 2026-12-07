import { useCallback, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export interface TiltCardProps {
  children?: React.ReactNode;
  className?: string;
  disabled?: boolean;
}

const MAX_TILT = 6;

function isCoarsePointer(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
}

export function TiltCard({ children, className, disabled = false }: TiltCardProps) {
  const reduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const enabled = !disabled && !reduced && !isCoarsePointer();
  const [transform, setTransform] = useState('perspective(900px) rotateX(0deg) rotateY(0deg)');

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const element = cardRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    setTransform(
      `perspective(900px) rotateX(${(-y * MAX_TILT).toFixed(2)}deg) rotateY(${(x * MAX_TILT).toFixed(2)}deg)`,
    );
  }, []);

  const onPointerLeave = useCallback(() => {
    setTransform('perspective(900px) rotateX(0deg) rotateY(0deg)');
  }, []);

  return (
    <div
      ref={cardRef}
      data-tilt={enabled ? 'on' : 'off'}
      onPointerMove={enabled ? onPointerMove : undefined}
      onPointerLeave={enabled ? onPointerLeave : undefined}
      className={cn('tiltCard', className)}
      style={{ transform, transition: 'transform 220ms ease-out' }}
    >
      {children}
    </div>
  );
}

export default TiltCard;
