import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AuroraBackground } from './AuroraBackground';

describe('AuroraBackground', () => {
  it('renders a decorative, non-interactive backdrop', () => {
    render(<AuroraBackground />);
    const el = screen.getByTestId('aurora-background');
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });
});
