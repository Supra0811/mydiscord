import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RichButton } from './rich-button';

describe('RichButton', () => {
  it('calls onClick when pressed', async () => {
    const onClick = vi.fn();
    render(<RichButton onClick={onClick}>Entrar</RichButton>);
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not call onClick while disabled', async () => {
    const onClick = vi.fn();
    render(<RichButton disabled onClick={onClick}>Entrar</RichButton>);
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(onClick).not.toHaveBeenCalled();
  });
});
