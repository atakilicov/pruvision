'use client';

import { Button, Field, FormError, inputClass } from '@/components/ui/primitives';
import { useFormAction } from '@/components/ui/use-form-action';
import { signIn, type SignInState } from './actions';

export function SignInForm({ notice }: { notice?: string }) {
  const { state, pending, onSubmit } = useFormAction<SignInState>(signIn, {});
  return (
    <form onSubmit={onSubmit} noValidate>
      {(state.error ?? notice) && <FormError>{state.error ?? notice}</FormError>}
      <Field label="E-mail" name="email">
        <input className={inputClass} name="email" type="email" autoComplete="username" required autoFocus />
      </Field>
      <Field label="Password" name="password">
        <input
          className={inputClass}
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </Field>
      <Button type="submit" wide disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
