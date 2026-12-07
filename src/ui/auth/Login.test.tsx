import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Login } from './Login';

function props() {
  return {
    onLogin: vi.fn().mockResolvedValue(undefined),
    onSignup: vi.fn().mockResolvedValue(undefined),
    onGoogle: vi.fn().mockResolvedValue(undefined),
    onResetPassword: vi.fn().mockResolvedValue(undefined),
    error: '',
    setError: vi.fn(),
  };
}

describe('Login', () => {
  it('submits email and password to onLogin', async () => {
    const p = props();
    render(<Login {...p} />);
    await userEvent.type(screen.getByLabelText(/e-mail/i), 'a@b.com');
    await userEvent.type(screen.getByLabelText(/^senha$/i), 'segredo');
    await userEvent.click(screen.getByRole('button', { name: /entrar/i }));
    await waitFor(() => expect(p.onLogin).toHaveBeenCalledWith('a@b.com', 'segredo'));
  });

  it('switches to signup mode and calls onSignup', async () => {
    const p = props();
    render(<Login {...p} />);
    await userEvent.click(screen.getByRole('button', { name: /cadastre-se/i }));
    await userEvent.type(screen.getByLabelText(/e-mail/i), 'a@b.com');
    await userEvent.type(screen.getByLabelText(/^senha$/i), 'segredo');
    await userEvent.click(screen.getByRole('button', { name: /criar conta/i }));
    await waitFor(() => expect(p.onSignup).toHaveBeenCalledWith('a@b.com', 'segredo'));
  });

  it('starts Google sign-in', async () => {
    const p = props();
    render(<Login {...p} />);
    await userEvent.click(screen.getByRole('button', { name: /continuar com google/i }));
    await waitFor(() => expect(p.onGoogle).toHaveBeenCalled());
  });

  it('keeps the password recovery flow', async () => {
    const p = props();
    render(<Login {...p} />);
    await userEvent.type(screen.getByLabelText(/e-mail/i), 'a@b.com');
    await userEvent.click(screen.getByRole('button', { name: /esqueci minha senha/i }));
    await waitFor(() => expect(p.onResetPassword).toHaveBeenCalledWith('a@b.com'));
  });
});
