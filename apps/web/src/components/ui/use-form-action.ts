'use client';

import { startTransition, useActionState, type FormEvent } from 'react';

/**
 * Runs a server action from a form without React's automatic form reset, so
 * a failed attempt keeps what the person typed (with <form action>, React
 * resets the fields when the action finishes).
 */
export function useFormAction<State>(
  action: (state: Awaited<State>, form: FormData) => Promise<State>,
  initial: Awaited<State>,
) {
  const [state, dispatch, pending] = useActionState<State, FormData>(action, initial);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => dispatch(form));
  };
  return { state, pending, onSubmit };
}
