import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { useColors } from '@/components/ui/theme';
import { ApiError } from '@/lib/api/problem';
import { useSession } from '@/lib/auth/hooks';
import { session } from '@/lib/auth/session';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // Client errors do not get better by retrying.
      retry: (count, error) =>
        count < 2 && !(error instanceof ApiError && !error.isNetwork && error.problem.status < 500),
    },
  },
});

export default function RootLayout() {
  const s = useSession();
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  // Navigation draws tab bars and headers from its theme; without the dark
  // one, inactive tabs are dark text on a dark bar.
  const theme = useMemo(() => {
    const base = dark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, primary: c.blue, background: c.background, card: c.surface, text: c.label, border: c.separator },
    };
  }, [dark, c]);

  useEffect(() => {
    void session.restore();
  }, []);

  useEffect(() => {
    if (s.phase === 'signedOut') queryClient.clear();
  }, [s.phase]);

  if (s.phase === 'loading') return null;

  const signedIn = s.phase === 'signedIn';
  const student = signedIn && s.mode === 'STUDENT';
  const instructor = signedIn && s.mode === 'INSTRUCTOR';

  return (
    <ThemeProvider value={theme}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }}>
          <Stack.Screen name="index" />
          <Stack.Protected guard={s.phase === 'signedOut'}>
            <Stack.Screen name="sign-in" />
          </Stack.Protected>
          <Stack.Protected guard={s.phase === 'selecting' || signedIn}>
            <Stack.Screen name="accounts" />
          </Stack.Protected>
          <Stack.Protected guard={student}>
            <Stack.Screen name="onboarding" />
            <Stack.Screen name="(student)" />
            <Stack.Screen name="evidence/[sessionId]" options={{ presentation: 'fullScreenModal' }} />
          </Stack.Protected>
          <Stack.Protected guard={instructor}>
            <Stack.Screen name="(instructor)" />
            <Stack.Screen
              name="broadcast/[id]"
              options={{ presentation: 'fullScreenModal', gestureEnabled: false }}
            />
          </Stack.Protected>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="settings" options={{ presentation: 'modal' }} />
          </Stack.Protected>
          <Stack.Screen name="dev/ble-spike" options={{ headerShown: true, headerLargeTitleEnabled: true }} />
        </Stack>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
