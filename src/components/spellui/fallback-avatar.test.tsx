import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FallbackAvatar } from './fallback-avatar';

describe('FallbackAvatar', () => {
  it('shows the initials of up to two words', () => {
    render(<FallbackAvatar name="Ana Silva" />);
    expect(screen.getByText('AS')).toBeTruthy();
  });

  it('is deterministic for the same name', () => {
    const first = render(<FallbackAvatar name="Ana Silva" />);
    const firstStyle = first.container.firstElementChild?.getAttribute('style');
    first.unmount();
    const second = render(<FallbackAvatar name="Ana Silva" />);
    expect(second.container.firstElementChild?.getAttribute('style')).toBe(firstStyle);
  });

  it('falls back to ? when the name is empty', () => {
    render(<FallbackAvatar name="   " />);
    expect(screen.getByText('?')).toBeTruthy();
  });
});
