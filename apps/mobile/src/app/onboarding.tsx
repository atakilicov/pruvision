// M02: permissions and privacy, once before any evidence is collected
// (NFR-U2, NFR-L1). Bluetooth is asked for here, in context.

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, TileIcon, useColors, type IconName, type Tone } from '@/components/ui';
import { session } from '@/lib/auth/session';
import { startBle } from '@/lib/ble/manager';
import { requestNotificationPermission } from '@/lib/ble/permissions';

const POINTS: { icon: IconName; tone: Tone; title: string; text: string }[] = [
  {
    icon: 'bluetooth',
    tone: 'blue',
    title: 'Bluetooth',
    text: 'Uses the classroom signal only during your scheduled sessions, with the phone in your pocket.',
  },
  ...(Platform.OS === 'ios'
    ? [
        {
          icon: 'apps' as const,
          tone: 'orange' as const,
          title: 'Keep it in the app switcher',
          text: 'If you swipe PRUVISION away, iOS stops it until you open it again.',
        },
      ]
    : []),
  {
    icon: 'notifications',
    tone: 'red',
    title: 'Alerts',
    text: 'Tells you when a record is verified or needs review.',
  },
  {
    icon: 'shield-checkmark',
    tone: 'green',
    title: 'What we never collect',
    text: 'No GPS location, no contacts, no tracking outside class. Only the classroom code, the time and the signal strength are sent.',
  },
];

export default function Onboarding() {
  const c = useColors();
  const [busy, setBusy] = useState(false);

  const finish = async (ask: boolean) => {
    setBusy(true);
    if (ask) {
      await startBle();
      await requestNotificationPermission();
    }
    await session.setOnboarded();
    router.replace('/today');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={[styles.hero, { backgroundColor: `${c.blue}1F` }]}>
          <Ionicons name="bluetooth" size={34} color={c.blue} />
        </View>
        <Text style={[styles.title, { color: c.label }]} accessibilityRole="header">
          Attendance, without roll calls
        </Text>
        <Text style={[styles.text, { color: c.secondary }]}>
          During class, PRUVISION listens for your classroom&apos;s Bluetooth signal and records that you are present.
        </Text>
        <View style={styles.points}>
          {POINTS.map((p) => (
            <View key={p.title} style={styles.point}>
              <TileIcon name={p.icon} tone={p.tone} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.pointTitle, { color: c.label }]}>{p.title}</Text>
                <Text style={[styles.pointText, { color: c.secondary }]}>{p.text}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={styles.cta}>
          <Button title="Continue" onPress={() => void finish(true)} busy={busy} />
          <Pressable onPress={() => void finish(false)} disabled={busy} style={styles.later} accessibilityRole="button">
            <Text style={{ color: c.blue, fontSize: 15 }}>Not now</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 28, paddingTop: 40, paddingBottom: 20 },
  hero: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  title: { fontSize: 28, fontWeight: '700', textAlign: 'center', marginTop: 20, letterSpacing: -0.4 },
  text: { fontSize: 16, textAlign: 'center', marginTop: 10, lineHeight: 22 },
  points: { marginTop: 30, gap: 20 },
  point: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  pointTitle: { fontSize: 16, fontWeight: '600' },
  pointText: { fontSize: 14, marginTop: 2, lineHeight: 19 },
  cta: { marginTop: 'auto', paddingTop: 30 },
  later: { alignSelf: 'center', paddingVertical: 14 },
});
