import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Onboard } from './Onboard';

describe('Onboard', () => {
  it('saves the username and display name', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<Onboard save={save} error="" setError={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/username/i), 'qa_alice');
    await userEvent.type(screen.getByLabelText(/nome de exibição/i), 'Alice QA');
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }));
    await waitFor(() => expect(save).toHaveBeenCalledWith('qa_alice', 'Alice QA'));
  });

  it('shows the error passed in', () => {
    render(<Onboard save={vi.fn()} error="Nome já em uso" setError={vi.fn()} />);
    expect(screen.getByRole('alert').textContent).toContain('Nome já em uso');
  });
});
