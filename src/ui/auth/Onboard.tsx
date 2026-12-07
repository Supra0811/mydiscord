import { useState } from 'react';
import { LabelInput } from '@/components/spellui/label-input';
import { RichButton } from '@/components/spellui/rich-button';
import { message } from '@/lib/errors';
import { AuthLayout } from './AuthLayout';

export interface OnboardProps {
  save: (username: string, display: string) => Promise<void>;
  error: string;
  setError: (value: string) => void;
}

export function Onboard({ save, error, setError }: OnboardProps) {
  const [username, setUsername] = useState('');
  const [display, setDisplay] = useState('');

  return (
    <AuthLayout heading="Escolha seu nome" subtitle="Seu username será único e fácil de encontrar.">
      <form
        className="authForm"
        onSubmit={async event => {
          event.preventDefault();
          try {
            await save(username, display);
          } catch (cause) {
            setError(message(cause));
          }
        }}
      >
        <LabelInput
          label="Username"
          required
          minLength={3}
          maxLength={24}
          value={username}
          placeholder="joao_faria"
          autoComplete="username"
          onChange={event => setUsername(event.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
        />
        <LabelInput
          label="Nome de exibição"
          value={display}
          placeholder="Como as pessoas verão você"
          autoComplete="name"
          onChange={event => setDisplay(event.target.value)}
        />
        {error && (
          <div className="formError" role="alert">
            {error}
          </div>
        )}
        <RichButton type="submit" className="full authSubmit">
          Continuar
        </RichButton>
      </form>
    </AuthLayout>
  );
}
