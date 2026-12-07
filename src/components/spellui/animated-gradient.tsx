import { Suspense, lazy, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

export interface AnimatedGradientConfig {
  preset: 'custom';
  color1: string;
  color2: string;
  color3: string;
  speed: number;
  swirl: number;
}

export const AURORA_GRADIENT_CONFIG: AnimatedGradientConfig = {
  preset: 'custom',
  color1: '#07070b',
  color2: '#1b0b3a',
  color3: '#062a3a',
  speed: 18,
  swirl: 55,
};

let webglSupport: boolean | undefined;

function supportsWebGL(): boolean {
  if (webglSupport !== undefined) return webglSupport;
  try {
    const canvas = document.createElement('canvas');
    webglSupport = Boolean(canvas.getContext('webgl2'));
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}

const LazyCanvas = lazy(() => import('./animated-gradient-canvas'));

export interface AnimatedGradientProps {
  config?: AnimatedGradientConfig;
  className?: string;
  style?: React.CSSProperties;
}

export function AnimatedGradient({
  config = AURORA_GRADIENT_CONFIG,
  className,
  style,
}: AnimatedGradientProps) {
  const reduced = useReducedMotion();
  const [canRenderCanvas] = useState(() => !reduced && supportsWebGL());

  if (!canRenderCanvas) {
    return (
      <div
        data-testid="animated-gradient-fallback"
        aria-hidden="true"
        className={cn('animatedGradientFallback', className)}
        style={style}
      />
    );
  }

  return (
    <div className={cn('animatedGradient', className)} style={style}>
      <Suspense fallback={<div data-testid="animated-gradient-fallback" aria-hidden="true" className="animatedGradientFallback" />}>
        <LazyCanvas config={config} />
      </Suspense>
    </div>
  );
}

export default AnimatedGradient;
