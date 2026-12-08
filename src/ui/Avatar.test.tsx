import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar } from './Avatar';

describe('Avatar', () => {
  it('renders initials through the fallback avatar when the photo is missing', () => {
    render(<Avatar name="Ana Silva" />);
    expect(screen.getByRole('img', { name: 'Ana Silva' })).toBeTruthy();
    expect(screen.getByText('AS')).toBeTruthy();
  });

  it('renders an image when a photo is provided', () => {
    const { container } = render(<Avatar name="Ana Silva" src="https://example.com/ana.png" />);
    const image = container.querySelector('img');
    expect(image).toBeTruthy();
    expect(image?.getAttribute('src')).toBe('https://example.com/ana.png');
    expect(image?.getAttribute('alt')).toBe('Ana Silva');
  });
});
