// I03: the phone is the classroom beacon (UC-06, SCN-04). A calm screen with
// the current window, the time left and how many students were recorded.
// On iOS the app must stay in the foreground with the screen on.

import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { useSessionCommands } from '@/features/instructor/commands';
import { QrPanel } from '@/features/instructor/QrPanel';
import { RosterSheet } from '@/features/instructor/Roster';
import { useNow } from '@/features/student/progress';
import { describeError } from '@/lib/api/problem';
import { useLive, useSession } from '@/lib/api/queries';
import { countdown } from '@/lib/format';
import { useMobileMaster } from '@/lib/master/use-mobile-master';

const NIGHT = '#0B1020';
const MUTED = 'rgba(235,235,245,0.6)';

export default function Broadcast() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useSession(id, 5000);
  const session = query.data;
  const master = useMobileMaster(session);
  const over = session?.state === 'ENDED' || session?.state === 'CANCELLED';
  const live = useLive(id, !!session && !over);
  const commands = useSessionCommands(session);
  const now = useNow(1000);
  const [busy, setBusy] = useState<string | null>(null);
  const [roster, setRoster] = useState(false);

  // The session is over: ended here, by the clock after the last window, by a
  // colleague, or a pause that ran out. Close the broadcaster and show the
  // session in the Sessions tab underneath (I02 shows the summary of an ended
  // session). A route pushed or replaced from here would open a second set of
  // tabs on top of this screen instead.
  const left = useRef(false);
  useEffect(() => {
    if (!over || left.current) return;
    left.current = true;
    if (router.canGoBack()) {
      router.back();
      router.navigate(`/sessions/${id}`);
    } else {
      router.replace(`/sessions/${id}`);
    }
  }, [over, id]);

  const act = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name);
    try {
      await fn();
    } catch (e) {
      Alert.alert('Could not update the session', describeError(e));
      void query.refetch();
    } finally {
      setBusy(null);
    }
  };

  const close = () => {
    if (session?.state !== 'ACTIVE') return router.back();
    Alert.alert('Stop broadcasting?', 'Students cannot be recorded while the broadcaster is closed. The session stays live.', [
      { text: 'Keep broadcasting', style: 'cancel' },
      { text: 'Close', style: 'destructive', onPress: () => router.back() },
    ]);
  };

  const end = () =>
    Alert.alert('End session?', 'Windows that have not started are dropped. Records are evaluated right away.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End session',
        style: 'destructive',
        // The ended session then closes this screen (see above).
        onPress: () => void act('end', commands.end),
      },
    ]);

  const window = master.window;
  const total = master.windows.length || session?.windows.length || 0;
  const thisWindow = live.data?.windows.find((w) => w.index === window?.index)?.studentsWithEvidence;
  const pill =
    master.status === 'broadcasting'
      ? { label: 'Broadcasting', color: '#30D158' }
      : master.status === 'paused'
        ? { label: 'Paused', color: '#FF9F0A' }
        : master.status === 'error'
          ? { label: 'Not broadcasting', color: '#FF453A' }
          : {
              label:
                session?.masterType === 'PHYSICAL'
                  ? 'Device broadcasts'
                  : master.status === 'stopped'
                    ? 'Ended'
                    : 'Between windows',
              color: MUTED,
            };

  return (
    <View style={{ flex: 1, backgroundColor: NIGHT }}>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.top}>
          <Pressable onPress={close} accessibilityLabel="Close broadcaster" hitSlop={10} style={styles.close}>
            <Ionicons name="close" size={20} color="#fff" />
          </Pressable>
          <View style={[styles.pill, { borderColor: pill.color }]}>
            <View style={[styles.dot, { backgroundColor: pill.color }]} />
            <Text style={[styles.pillText, { color: pill.color }]}>{pill.label}</Text>
          </View>
          <Text style={styles.course} numberOfLines={1}>
            {session ? `${session.courseCode} · ${session.roomName}` : ''}
          </Text>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <Pulse active={master.status === 'broadcasting'} />
          <Text style={styles.window}>
            {window
              ? `Window ${window.index} of ${total}`
              : master.status === 'paused'
                ? 'Paused'
                : master.status === 'stopped'
                  ? over
                    ? 'Session ended'
                    : 'Not broadcasting'
                  : 'Waiting for the next window'}
          </Text>
          {window ? (
            <Text style={styles.time}>
              {countdown(Date.parse(window.endsAt) - now)} <Text style={styles.timeUnit}>left</Text>
            </Text>
          ) : null}
          {master.error ? <Text style={styles.error}>{master.error}</Text> : null}
          {session?.masterType === 'PHYSICAL' && session.state !== 'ENDED' ? (
            <Text style={styles.handover}>The classroom device broadcasts the remaining windows. You can close this screen.</Text>
          ) : null}

          <View style={styles.kpis}>
            <Kpi value={thisWindow ?? '—'} label="recorded this window" />
            <Kpi value={live.data?.enrolled ?? '—'} label="enrolled" />
          </View>

          <View style={styles.note}>
            <Ionicons name="information-circle-outline" size={15} color={MUTED} />
            <Text style={styles.noteText}>
              {Platform.OS === 'ios'
                ? 'Keep PRUVISION open with the screen on while broadcasting.'
                : 'Keep PRUVISION open while broadcasting.'}
            </Text>
          </View>

          <View style={styles.actions}>
            <Button
              title="Students"
              kind="glass"
              icon="people-outline"
              disabled={!session}
              onPress={() => setRoster(true)}
              style={{ flex: 1 }}
            />
            <Button
              title={session?.additionalEvidenceEnabled ? 'Hide QR' : 'Show QR'}
              kind="glass"
              icon="qr-code-outline"
              disabled={!session || session.state === 'ENDED' || (session.policy ? !session.policy.additionalEvidenceAllowed : false)}
              busy={busy === 'qr'}
              onPress={() =>
                void act('qr', () => commands.update({ additionalEvidenceEnabled: !session?.additionalEvidenceEnabled }))
              }
              style={{ flex: 1 }}
            />
          </View>

          {session?.additionalEvidenceEnabled && session.state === 'ACTIVE' ? <QrPanel sessionId={id} dark /> : null}
        </ScrollView>

        <View style={styles.buttons}>
          {session?.state === 'PAUSED' ? (
            <Button title="Resume" kind="glass" icon="play" busy={busy === 'resume'} onPress={() => void act('resume', commands.resume)} style={{ flex: 1 }} />
          ) : (
            <Button
              title="Pause"
              kind="glass"
              icon="pause"
              disabled={session?.state !== 'ACTIVE'}
              busy={busy === 'pause'}
              onPress={() => void act('pause', commands.pause)}
              style={{ flex: 1 }}
            />
          )}
          <Button
            title="End session"
            kind="destructive"
            icon="stop"
            disabled={!session || over}
            busy={busy === 'end'}
            onPress={end}
            style={{ flex: 1 }}
          />
        </View>
      </SafeAreaView>
      {/* A sheet of this screen: leaving it for the class list would stop the broadcast. */}
      <RosterSheet session={session} visible={roster && !over} onClose={() => setRoster(false)} />
    </View>
  );
}

function Kpi({ value, label }: { value: number | string; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={styles.kpi}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
    </View>
  );
}

/** Three rings that expand while the phone broadcasts. */
function Pulse({ active }: { active: boolean }) {
  const [rings] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  useEffect(() => {
    if (!active) {
      rings.forEach((r) => r.setValue(0));
      return;
    }
    const loops = rings.map((r, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 700),
          Animated.timing(r, { toValue: 1, duration: 2100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [active, rings]);

  return (
    <View style={styles.pulse} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {rings.map((r, i) => (
        <Animated.View
          key={i}
          style={[
            styles.ring,
            {
              opacity: r.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
              transform: [{ scale: r.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.6] }) }],
            },
          ]}
        />
      ))}
      <View style={[styles.center, !active && { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
        <Ionicons name="radio-outline" size={34} color="#fff" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 8 },
  close: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontSize: 12, fontWeight: '600' },
  course: { color: MUTED, fontSize: 13, flex: 1, textAlign: 'right' },
  body: { alignItems: 'center', paddingTop: 28, paddingBottom: 24 },
  pulse: { width: 200, height: 200, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: '#0A84FF' },
  center: { width: 88, height: 88, borderRadius: 44, backgroundColor: '#0A84FF', alignItems: 'center', justifyContent: 'center' },
  window: { color: '#fff', fontSize: 17, fontWeight: '600', marginTop: 18 },
  time: { color: '#fff', fontSize: 54, fontWeight: '300', fontVariant: ['tabular-nums'], marginTop: 4 },
  timeUnit: { fontSize: 20, color: MUTED },
  error: { color: '#FF453A', fontSize: 14, textAlign: 'center', marginHorizontal: 32, marginTop: 10 },
  kpis: { flexDirection: 'row', marginTop: 26, marginHorizontal: 24 },
  kpi: { color: '#fff', fontSize: 30, fontWeight: '600' },
  kpiLabel: { color: MUTED, fontSize: 12, marginTop: 2 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 22, marginHorizontal: 32 },
  noteText: { color: MUTED, fontSize: 13, flexShrink: 1 },
  buttons: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 22, paddingHorizontal: 16, alignSelf: 'stretch' },
  handover: { color: '#fff', fontSize: 14, textAlign: 'center', marginHorizontal: 32, marginTop: 10 },
});
