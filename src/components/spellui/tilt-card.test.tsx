import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const motionState = vi.hoisted(() => ({ reduced: true }));

vi.mock('motion/react', () => ({ useReducedMotion: () => motionState.reduced }));

import { TiltCard } from './tilt-card';

describe('TiltCard', () => {
  it('renders children and disables tilt under reduced motion', () => {
    motionState.reduced = true;
    const { container } = render(<TiltCard>Cartão</TiltCard>);
    const card = container.firstElementChild as HTMLElement;
    expect(screen.getByText('Cartão')).toBeTruthy();
    expect(card.getAttribute('data-tilt')).toBe('off');
    const before = card.getAttribute('style');
    fireEvent.pointerMove(card, { clientX: 10, clientY: 10 });
    expect(card.getAttribute('style')).toBe(before);
  });

  it('renders children when tilt is enabled', () => {
    motionState.reduced = false;
    const { container } = render(<TiltCard>Cartão</TiltCard>);
    expect(screen.getByText('Cartão')).toBeTruthy();
    expect(container.firstElementChild?.getAttribute('data-tilt')).toBe('on');
  });
});
