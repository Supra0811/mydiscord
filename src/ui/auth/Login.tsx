import { useState } from 'react';
import { FlowButton } from '@/components/spellui/flow-button';
import { Kbd } from '@/components/spellui/kbd';
import { LabelInput } from '@/components/spellui/label-input';
import { RichButton } from '@/components/spellui/rich-button';
import { Spinner } from '@/components/spellui/spinner';
import { message } from '@/lib/errors';
import { AuthLayout } from './AuthLayout';

export interface LoginProps {
  onLogin: (email: string, password: string) => Promise<void>;
  onSignup: (email: string, password: string) => Promise<void>;
  onGoogle: () => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  error: string;
  setError: (value: string) => void;
}

export function Login({ onLogin, onSignup, onGoogle, onResetPassword, error, setError }: LoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [create, setCreate] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    try {
      setError('');
      setBusy(true);
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!email.trim()) {
      setError('Digite seu email para receber o link de recuperação.');
      return;
    }
    try {
      setError('');
      await onResetPassword(email);
      setError('Email de recuperação enviado. Verifique sua caixa de entrada e spam.');
    } catch (cause) {
      setError(message(cause));
    }
  };

  return (
    <AuthLayout
      heading={create ? 'Crie sua conta' : 'Boas-vindas de volta!'}
      subtitle={
        create
          ? 'Um nome, um brilho. Comece a conversar em segundos.'
          : 'Entre e continue de onde parou.'
      }
    >
      <form
        className="authForm"
        onSubmit={event => {
          event.preventDefault();
          void run(() => (create ? onSignup(email, password) : onLogin(email, password)));
        }}
      >
        <LabelInput
          label="E-mail"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={event => setEmail(event.target.value)}
        />
        {!create && (
          <button className="textButton forgotPassword" type="button" onClick={() => void reset()}>
            Esqueci minha senha
          </button>
        )}
        <LabelInput
          label="Senha"
          type="password"
          autoComplete={create ? 'new-password' : 'current-password'}
          required
          minLength={6}
          value={password}
          onChange={event => setPassword(event.target.value)}
        />
        {error && (
          <div className="formError" role="alert">
            {error}
          </div>
        )}
        <RichButton type="submit" className="full authSubmit" disabled={busy}>
          {busy ? (
            <>
              <Spinner size={16} label="Entrando" />
              <span>{create ? 'Criando…' : 'Entrando…'}</span>
            </>
          ) : (
            <span>{create ? 'Criar conta' : 'Entrar'}</span>
          )}
        </RichButton>
      </form>

      <FlowButton
        className="full authGoogle"
        variant="secondary"
        onClick={() => void run(onGoogle)}
        disabled={busy}
      >
        Continuar com Google
      </FlowButton>

      <div className="authHint">
        <Kbd keys={['Enter']} />
        <span>para enviar</span>
      </div>

      <p className="authSwitch">
        {create ? 'Já tem uma conta?' : 'Precisa de uma conta?'}{' '}
        <button
          type="button"
          onClick={() => {
            setCreate(value => !value);
            setError('');
          }}
        >
          {create ? 'Entrar' : 'Cadastre-se'}
        </button>
      </p>
    </AuthLayout>
  );
}
