import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LabelInput } from './label-input';

describe('LabelInput', () => {
  it('associates a real label with the input', () => {
    render(<LabelInput label="Email" value="" onChange={() => {}} />);
    expect(screen.getByLabelText('Email')).toBeTruthy();
  });

  it('reports typed values through onChange', async () => {
    const onChange = vi.fn();
    render(<LabelInput label="Email" value="" onChange={onChange} />);
    await userEvent.type(screen.getByLabelText('Email'), 'a');
    expect(onChange).toHaveBeenCalled();
  });

  it('toggles password visibility', async () => {
    render(<LabelInput label="Senha" type="password" value="" onChange={() => {}} />);
    const input = screen.getByLabelText('Senha') as HTMLInputElement;
    expect(input.type).toBe('password');
    await userEvent.click(screen.getByRole('button'));
    expect(input.type).toBe('text');
  });
});
