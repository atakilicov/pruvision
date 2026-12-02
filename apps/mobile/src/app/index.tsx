import { Redirect } from 'expo-router';

import { useSession } from '@/lib/auth/hooks';

/** Sends people to the screen their sign-in state allows. */
export default function Index() {
  const s = useSession();
  if (s.phase === 'signedOut') return <Redirect href="/sign-in" />;
  if (s.phase === 'selecting' || !s.mode) return <Redirect href="/accounts" />;
  if (s.mode === 'STUDENT') return <Redirect href={s.onboarded ? '/today' : '/onboarding'} />;
  return <Redirect href="/sessions" />;
}
