import { useId } from 'react';
import { cn } from '@/lib/utils';
import { BRAND } from '@/lib/brand';

export function BrandMark({ size = 40, className }: { size?: number; className?: string }) {
  const gradientId = `lume-gradient-${useId().replace(/:/g, '')}`;

  return (
    <svg
      data-testid="brand-mark"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={cn('brandGlyph', className)}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="18"
        fill={`url(#${gradientId})`}
        opacity="0.16"
      />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="18"
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth="1.5"
        opacity="0.55"
      />
      <path
        d="M32 9C33.9 21 43 30.1 55 32C43 33.9 33.9 43 32 55C30.1 43 21 33.9 9 32C21 30.1 30.1 21 32 9Z"
        fill={`url(#${gradientId})`}
      />
    </svg>
  );
}

export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={cn('brandWordmark', className)} title={BRAND.tagline}>
      {BRAND.name}
    </span>
  );
}
