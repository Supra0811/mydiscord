import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('motion/react', async () => {
  const React = await import('react');
  const animatedProps = new Set([
    'initial',
    'animate',
    'exit',
    'variants',
    'transition',
    'whileInView',
    'viewport',
    'onAnimationComplete',
    'onAnimationStart',
  ]);
  const make = (tag: string) => ({ children, ...props }: Record<string, unknown>) => {
    const clean = Object.fromEntries(
      Object.entries(props).filter(([key]) => !animatedProps.has(key)),
    );
    return React.createElement(tag, clean, children as React.ReactNode);
  };
  return {
    motion: new Proxy(
      {},
      {
        get: (_target, tag) => (typeof tag === 'string' ? make(tag) : undefined),
      },
    ),
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    useReducedMotion: () => true,
  };
});

const { BlurReveal } = await import('./blur-reveal');

describe('BlurReveal', () => {
  it('renders its children', () => {
    render(<BlurReveal>Escolha seu nome</BlurReveal>);
    expect(screen.getByText('Escolha seu nome')).toBeTruthy();
  });

  it('renders a plain wrapper with no animation styles when reduced motion is on', () => {
    const { container } = render(<BlurReveal>Escolha seu nome</BlurReveal>);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.tagName).toBe('P');
    expect(wrapper.getAttribute('style')).toBeNull();
    expect(wrapper.getAttribute('aria-hidden')).toBeNull();
  });
});
