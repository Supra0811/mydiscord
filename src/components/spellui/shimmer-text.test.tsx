import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ShimmerText } from './shimmer-text';

describe('ShimmerText', () => {
  it('renders its children', () => {
    render(<ShimmerText>Bem-vindo</ShimmerText>);
    expect(screen.getByText('Bem-vindo')).toBeTruthy();
  });

  it('merges extra classes', () => {
    render(<ShimmerText className="custom-shimmer">Olá</ShimmerText>);
    expect(screen.getByText('Olá').className).toContain('custom-shimmer');
  });
});
