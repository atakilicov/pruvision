// One class in a list (Today, Schedule): time, course code, room and whether
// attendance was taken. Title, instructor and windows are one tap away.

import { StyleSheet, Text } from 'react-native';

import { Row, useColors } from '@/components/ui';
import type { AttendanceRecord, ClassSession } from '@/lib/api/queries';
import { time } from '@/lib/format';

import { courseLine } from '../attendance/labels';
import { SessionStatus, sessionStatusLabel } from './SessionStatus';

export function ClassRow({ session, record, onPress }: { session: ClassSession; record?: AttendanceRecord; onPress: () => void }) {
  const c = useColors();
  const status = sessionStatusLabel(session, record);
  return (
    <Row
      lead={<Text style={[styles.time, { color: c.secondary }]}>{time(session.startsAt)}</Text>}
      title={session.courseCode}
      subtitle={session.roomName}
      right={<SessionStatus session={session} record={record} />}
      onPress={onPress}
      chevron={false}
      accessibilityLabel={`${courseLine(session)}, ${time(session.startsAt)}, room ${session.roomName}${status ? `, ${status}` : ''}`}
    />
  );
}

const styles = StyleSheet.create({
  time: { width: 46, fontSize: 15, fontVariant: ['tabular-nums'] },
});
