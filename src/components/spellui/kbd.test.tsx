import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Kbd } from './kbd';

describe('Kbd', () => {
  it('renders every key', () => {
    render(<Kbd keys={['Shift', 'Enter']} />);
    expect(screen.getByText('SHIFT')).toBeTruthy();
    expect(screen.getByText('ENTER')).toBeTruthy();
  });
});
