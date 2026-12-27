// Account sheet: who is signed in, switching membership (M03) and signing out.

import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar, BrandMark, Button, Group, Row, useColors } from '@/components/ui';
import { BackgroundSetup } from '@/features/student/BackgroundSetup';
import { API_ORIGIN } from '@/config';
import { useMe } from '@/lib/api/queries';
import { useSession } from '@/lib/auth/hooks';
import { session } from '@/lib/auth/session';
import { useCollector } from '@/lib/evidence/hooks';

export default function Settings() {
  const c = useColors();
  const s = useSession();
  const me = useMe();
  const collector = useCollector();
  const options = s.memberships.flatMap((m) => m.roles.map((role) => `${m.institutionId}:${role}`));
  const institution = s.memberships.find((m) => m.institutionId === s.institutionId)?.institutionName ?? me.data?.institution?.name;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={styles.bar}>
        <Text style={[styles.title, { color: c.label }]}>Account</Text>
        <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
          <Text style={{ color: c.blue, fontSize: 17, fontWeight: '600' }}>Done</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {me.data ? (
          <View style={styles.person}>
            <Avatar name={me.data.fullName} tone={s.mode === 'INSTRUCTOR' ? 'indigo' : 'blue'} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: c.label }]}>{me.data.fullName}</Text>
              <Text style={{ color: c.secondary }}>{me.data.email}</Text>
            </View>
          </View>
        ) : null}

        <Group header="Membership">
          <Row title="Institution" right={institution ?? '—'} />
          <Row title="Role" right={s.mode === 'INSTRUCTOR' ? 'Instructor' : 'Student'} />
          {options.length > 1 ? <Row title="Switch account" onPress={() => router.push('/accounts')} /> : null}
        </Group>

        {s.mode === 'STUDENT' ? (
          <Group
            header="This phone"
            footer="Attendance is recorded only on the phone linked to your account. Signing in on another phone moves the link there."
          >
            <Row title="Linked for attendance" right={me.data?.phoneBound ? 'Yes' : 'No'} />
            <Row title="Bluetooth" right={collector.bluetooth === 'on' ? 'On' : collector.permission === 'denied' ? 'Not allowed' : 'Off'} />
            <Row title="Waiting to be sent" right={String(collector.pending)} />
          </Group>
        ) : null}
        {s.mode === 'STUDENT' ? <BackgroundSetup /> : null}

        {s.mode === 'INSTRUCTOR' ? (
          <Group header="Classroom device" footer="For a device that shows “No Wi-Fi” and a code on its screen.">
            <Row title="Set up Wi-Fi" onPress={() => router.push('/device-setup')} />
          </Group>
        ) : null}

        {__DEV__ ? (
          <Group header="Development" footer={`API ${API_ORIGIN} · app ${Constants.expoConfig?.version ?? ''}`}>
            <Row title="BLE spike" subtitle="Step 1 measurements; pauses evidence capture while a case runs" onPress={() => router.push('/dev/ble-spike')} />
          </Group>
        ) : null}

        <View style={{ marginHorizontal: 16, marginTop: 28 }}>
          <Button title="Sign out" kind="tintedRed" onPress={() => void session.signOut()} />
        </View>
        <View style={styles.about} accessible accessibilityLabel={`PRUVISION, version ${Constants.expoConfig?.version ?? ''}`}>
          <BrandMark size={28} color={c.tertiary} decorative />
          <Text style={{ color: c.secondary, fontSize: 13 }}>PRUVISION {Constants.expoConfig?.version}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 6 },
  title: { fontSize: 20, fontWeight: '700' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 20, marginTop: 16 },
  name: { fontSize: 20, fontWeight: '600' },
  about: { alignItems: 'center', gap: 8, marginTop: 32 },
});
