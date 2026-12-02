// The top of Today (S01): the class in progress or the next one, and for a
// class in progress one line on whether attendance has been taken.

import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { PressableScale, useColors, type IconName } from '@/components/ui';
import type { ClassSession } from '@/lib/api/queries';
import { useCollector } from '@/lib/evidence/hooks';
import { addDays, sameDay, startsIn, time, weekday } from '@/lib/format';

import { courseLine } from '../attendance/labels';
import { useSessionProgress } from './progress';

export function UpNext({ live, next, now, onOpen }: { live?: ClassSession; next?: ClassSession; now: number; onOpen: (s: ClassSession) => void }) {
  const c = useColors();
  const session = live ?? next;
  if (!session) return null;
  return (
    <PressableScale
      onPress={() => onOpen(session)}
      style={[styles.card, { backgroundColor: c.surface }]}
      accessibilityLabel={`${courseLine(session)}, ${live ? 'live' : startsIn(session.startsAt, now)}`}
    >
      <View style={styles.caption}>
        {live ? <View style={[styles.dot, { backgroundColor: live.state === 'PAUSED' ? c.orange : c.green }]} /> : null}
        <Text style={[styles.captionText, { color: live ? (live.state === 'PAUSED' ? c.orange : c.greenText) : c.secondary }]}>
          {live ? (live.state === 'PAUSED' ? `Paused · until ${time(live.endsAt)}` : `Now · until ${time(live.endsAt)}`) : `Next · ${nextDay(session.startsAt, now)}`}
        </Text>
      </View>
      <Text style={[styles.code, { color: c.label }]}>{session.courseCode}</Text>
      <Text style={[styles.title, { color: c.label }]} numberOfLines={2}>
        {session.courseTitle}
      </Text>
      <Text style={[styles.meta, { color: c.secondary }]}>
        {live ? `Room ${session.roomName}` : `${time(session.startsAt)} · Room ${session.roomName}`}
      </Text>
      {live ? <LiveAttendance session={live} /> : null}
    </PressableScale>
  );
}

/** "in 25 min" today, else the day: the time is on the line below. */
function nextDay(iso: string, now: number) {
  if (sameDay(iso, new Date(now))) return startsIn(iso, now);
  if (sameDay(iso, addDays(new Date(now), 1))) return 'Tomorrow';
  return weekday(iso);
}

function LiveAttendance({ session }: { session: ClassSession }) {
  const c = useColors();
  const { windows, recorded } = useSessionProgress(session);
  const listening = useCollector().scanning;
  const required = session.policy?.requiredCount ?? windows.length;
  let icon: IconName = 'ellipsis-horizontal-circle';
  let color = c.secondary;
  let text = 'Waiting for the classroom signal';
  if (windows.length > 0 && recorded >= required) {
    icon = 'checkmark-circle';
    color = c.green;
    text = 'Your attendance is recorded';
  } else if (recorded > 0) {
    icon = 'time';
    color = c.blue;
    text = 'Recording your attendance';
  } else if (!listening) {
    icon = 'alert-circle';
    color = c.orange;
    text = 'Not listening: check Bluetooth';
  }
  return (
    <View style={[styles.status, { borderTopColor: c.separator }]}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[styles.statusText, { color: c.label }]}>{text}</Text>
      <Ionicons name="chevron-forward" size={17} color={c.tertiary} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginTop: 16, borderRadius: 22, padding: 16 },
  caption: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  captionText: { fontSize: 13, fontWeight: '600' },
  code: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
  title: { fontSize: 17, marginTop: 1 },
  meta: { fontSize: 15, marginTop: 6 },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  statusText: { flex: 1, fontSize: 15 },
});
