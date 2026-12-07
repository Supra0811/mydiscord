import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from './badge';

describe('Badge', () => {
  it('applies the success style', () => {
    render(<Badge variant="success">Online</Badge>);
    expect(screen.getByText('Online').className).toContain('badgeSuccess');
  });
});
