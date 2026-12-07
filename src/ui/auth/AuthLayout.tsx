import type { ReactNode } from 'react';
import { AuroraBackground } from '@/components/brand/AuroraBackground';
import { BrandMark, BrandWordmark } from '@/components/brand/Logo';
import { AnimatedGradient, AURORA_GRADIENT_CONFIG } from '@/components/spellui/animated-gradient';
import { BlurReveal } from '@/components/spellui/blur-reveal';
import { ShimmerText } from '@/components/spellui/shimmer-text';
import { BRAND } from '@/lib/brand';

export function AuthLayout({
  heading,
  subtitle,
  children,
}: {
  heading: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="authPage">
      <AnimatedGradient config={AURORA_GRADIENT_CONFIG} className="authGradient" />
      <AuroraBackground className="authAurora" />
      <main className="authCard" aria-labelledby="auth-title">
        <div className="authBrand">
          <BrandMark size={44} />
          <BrandWordmark className="authWordmark" />
        </div>
        <ShimmerText className="authTagline">{BRAND.tagline}</ShimmerText>
        <BlurReveal as="h1" id="auth-title" className="authTitle">
          {heading}
        </BlurReveal>
        <p className="authSubtitle">{subtitle}</p>
        {children}
      </main>
    </div>
  );
}
