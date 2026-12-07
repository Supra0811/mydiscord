import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Spinner } from './spinner';

describe('Spinner', () => {
  it('exposes a status role with an accessible label', () => {
    render(<Spinner label="Carregando" />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-label')).toBe('Carregando');
  });
});
