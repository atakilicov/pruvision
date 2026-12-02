// Attendance per course (S05): a ring and plain numbers, nothing more.

import { StyleSheet, Text, View } from 'react-native';

import { ProgressRing, Row, useColors } from '@/components/ui';
import type { CourseAttendance } from '@/lib/api/queries';

import { tally } from './course-stats';

type Tally = ReturnType<typeof tally>;

function percent(t: Tally) {
  return t.ratio === null ? '—' : `${Math.round(t.ratio * 100)}%`;
}

function counted(t: Tally) {
  return t.evaluated === 0 ? 'No classes evaluated yet' : `${t.present} of ${t.evaluated} classes counted`;
}

export function CourseRow({ course, onPress }: { course: CourseAttendance; onPress: () => void }) {
  const c = useColors();
  const t = tally(course.counts);
  return (
    <Row
      lead={<ProgressRing size={30} stroke={4} progress={t.ratio ?? 0} color={c.green} track={c.fill} />}
      title={`${course.courseCode} ${course.courseTitle}`}
      subtitle={t.review > 0 ? `${counted(t)} · ${t.review} in review` : counted(t)}
      right={percent(t)}
      onPress={onPress}
      accessibilityLabel={`${course.courseCode}: ${t.ratio === null ? 'no classes evaluated yet' : `${percent(t)}, ${counted(t)}`}`}
    />
  );
}

/** The ratio as a ring with the two numbers that explain it. */
export function AttendanceSummary({ counts, caption }: { counts: CourseAttendance['counts']; caption: string }) {
  const c = useColors();
  const t = tally(counts);
  return (
    <View style={[styles.card, { backgroundColor: c.surface }]} accessible accessibilityLabel={`${caption}: ${percent(t)}. ${counted(t)}.`}>
      <ProgressRing size={84} stroke={10} progress={t.ratio ?? 0} color={c.green} track={c.fill} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.caption, { color: c.secondary }]}>{caption}</Text>
        <Text style={[styles.value, { color: c.label }]}>{percent(t)}</Text>
        <Text style={[styles.line, { color: c.secondary }]}>{counted(t)}</Text>
        {t.review > 0 ? <Text style={[styles.line, { color: c.orange }]}>{t.review} waiting for your instructor</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 18, marginHorizontal: 16, marginTop: 16, padding: 16, borderRadius: 22 },
  caption: { fontSize: 13, fontWeight: '600' },
  value: { fontSize: 34, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  line: { fontSize: 15 },
});
