import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('motion/react', () => ({ useReducedMotion: () => true }));

import { AnimatedGradient } from './animated-gradient';

describe('AnimatedGradient', () => {
  it('falls back to CSS and never mounts a canvas when reduced motion is on', () => {
    const { container } = render(<AnimatedGradient />);
    expect(screen.getByTestId('animated-gradient-fallback')).toBeTruthy();
    expect(container.querySelector('canvas')).toBeNull();
  });
});
