// M03: choose the membership and role to use (UC-01). Also reached from
// Settings to switch; another institution needs new tokens (switch-context).

import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Group, Row, TileIcon, useColors } from '@/components/ui';
import { confirmRebind } from '@/features/auth/confirm-rebind';
import { describeError, isApiError } from '@/lib/api/problem';
import { useSession } from '@/lib/auth/hooks';
import { session, type Role } from '@/lib/auth/session';

const ROLE_LABEL: Record<Role, string> = { STUDENT: 'Student', INSTRUCTOR: 'Instructor' };

export default function Accounts() {
  const c = useColors();
  const s = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const options = s.memberships.flatMap((m) => m.roles.map((role) => ({ ...m, role })));
  const switching = s.phase === 'signedIn' && s.mode !== null;

  const choose = async (institutionId: string, role: Role, rebind = false) => {
    const key = `${institutionId}:${role}`;
    setBusy(key);
    setError(null);
    try {
      await session.choose(institutionId, role, rebind);
      // Moving the phone link needs the password: signed out, on to sign-in.
      if (session.getState().phase !== 'signedIn') return;
      // From Settings this screen lies on the Account sheet: without closing
      // that first it would stay under the new role's tabs, one swipe back away.
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    } catch (e) {
      if (isApiError(e, 'DEVICE_BINDING_CONFLICT')) confirmRebind(() => void choose(institutionId, role, true));
      else setError(describeError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {switching ? (
          <Pressable onPress={() => router.back()} style={styles.done} accessibilityRole="button">
            <Text style={{ color: c.blue, fontSize: 17, fontWeight: '600' }}>Done</Text>
          </Pressable>
        ) : null}
        <Text style={[styles.title, { color: c.label }]} accessibilityRole="header">
          Choose account
        </Text>
        {s.email ? <Text style={[styles.sub, { color: c.secondary }]}>Signed in as {s.email}</Text> : null}

        {options.length > 0 ? (
          <Group
            header="Memberships"
            footer="Your role and the data you can see depend on the membership you choose. You can switch at any time in Settings."
          >
            {options.map((o) => {
              const key = `${o.institutionId}:${o.role}`;
              const current = s.institutionId === o.institutionId && s.mode === o.role;
              return (
                <Row
                  key={key}
                  title={o.institutionName}
                  subtitle={ROLE_LABEL[o.role]}
                  lead={<TileIcon name={o.role === 'STUDENT' ? 'person' : 'people'} tone={o.role === 'STUDENT' ? 'blue' : 'indigo'} />}
                  right={busy === key ? <ActivityIndicator /> : current ? <Text style={{ color: c.blue }}>Current</Text> : undefined}
                  onPress={busy ? undefined : () => void choose(o.institutionId, o.role)}
                />
              );
            })}
          </Group>
        ) : (
          <View style={styles.none}>
            <Text style={[styles.noneText, { color: c.secondary }]}>
              This account has no student or instructor membership. Administrator accounts use the PRUVISION web panel.
            </Text>
          </View>
        )}
        {error ? <Text style={[styles.error, { color: c.red }]}>{error}</Text> : null}
        <View style={styles.signOut}>
          <Button title="Sign out" kind="plain" onPress={() => void session.signOut()} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  done: { alignSelf: 'flex-end', paddingHorizontal: 20, paddingTop: 8 },
  title: { fontSize: 34, fontWeight: '700', marginHorizontal: 20, marginTop: 16, letterSpacing: -0.4 },
  sub: { fontSize: 15, marginHorizontal: 20, marginTop: 4 },
  none: { marginHorizontal: 20, marginTop: 28 },
  noneText: { fontSize: 15, lineHeight: 21 },
  error: { marginHorizontal: 20, marginTop: 14, fontSize: 14 },
  signOut: { marginTop: 24, marginHorizontal: 16 },
});
