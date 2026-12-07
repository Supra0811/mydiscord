import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandMark, BrandWordmark } from './Logo';
import { BRAND } from '../../lib/brand';

describe('brand', () => {
  it('exposes the approved name and tagline', () => {
    expect(BRAND.name).toBe('Lume');
    expect(BRAND.tagline).toBe('Conversas que brilham');
  });
  it('renders a decorative mark and the wordmark text', () => {
    render(<><BrandMark /><BrandWordmark /></>);
    expect(screen.getByTestId('brand-mark').getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Lume')).toBeTruthy();
  });
});
