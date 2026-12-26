// I04: right after the end. Records below the required count are In review,
// never absent, with a direct path to the review queue (UC-06, UC-09).

import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Badge, Button, DetailHeader, Group, Hint, Row, Screen, layout, useColors } from '@/components/ui';
import { useSessionRecords, type ClassSession } from '@/lib/api/queries';
import { day } from '@/lib/format';

export function SessionSummary({ session }: { session: ClassSession }) {
  const c = useColors();
  const records = useSessionRecords(session.id, (list) => list.some((r) => r.status === 'PENDING'));
  const list = records.data ?? [];
  const verified = list.filter((r) => r.status === 'VERIFIED' || r.status === 'MANUALLY_APPROVED').length;
  const review = list.filter((r) => r.status === 'REVIEW_REQUIRED');
  const pending = list.filter((r) => r.status === 'PENDING').length;
  const rejected = list.filter((r) => r.status === 'REJECTED').length;
  const held = session.windows.length;

  return (
    <Screen onRefresh={() => void records.refetch()} refreshing={records.isRefetching}>
      <DetailHeader
        overline={`${session.courseCode} · ${day(session.startsAt)} · ${session.roomName}`}
        title={session.state === 'ENDED' ? 'Session ended' : 'Session summary'}
      />
      <View style={[styles.bar, { backgroundColor: c.fill }]}>
        {verified > 0 ? <View style={{ flex: verified, backgroundColor: c.green }} /> : null}
        {review.length > 0 ? <View style={{ flex: review.length, backgroundColor: c.orange }} /> : null}
        {pending + rejected > 0 ? <View style={{ flex: pending + rejected, backgroundColor: c.tertiary }} /> : null}
      </View>
      <View style={styles.kpis}>
        <Kpi value={verified} label="Verified" color={c.green} />
        <Kpi value={review.length} label="In review" color={c.orange} />
        <Kpi value={list.length} label="Enrolled" color={c.label} />
      </View>
      {pending > 0 ? <Hint icon="hourglass-outline" text={`Evaluating ${pending} records…`} /> : null}

      {review.length > 0 ? (
        <Group header="Needs your review">
          {review.slice(0, 3).map((r) => (
            <Row
              key={r.recordId}
              title={r.studentName ?? r.memberNumber ?? 'Student'}
              subtitle={`${r.validWindowCount} of ${held} windows`}
              right={<Badge label="In review" tone="orange" />}
              // In this tab's stack: opened in the Review tab it would be that tab's only screen.
              onPress={() => router.push(`/sessions/record/${r.recordId}`)}
            />
          ))}
          {review.length > 3 ? (
            <Row title={`${review.length - 3} more`} onPress={() => router.push(`/review?sessionId=${session.id}`)} />
          ) : null}
        </Group>
      ) : null}

      <Group footer="Correct anyone by hand, e.g. a student who was present without their phone.">
        <Row
          title="All students"
          subtitle={`${verified} present · ${rejected} absent`}
          onPress={() => router.push(`/sessions/students/${session.id}`)}
        />
      </Group>

      <View style={layout.buttons}>
        {review.length > 0 ? (
          <Button
            title={`Review ${review.length} ${review.length === 1 ? 'record' : 'records'}`}
            onPress={() => router.push(`/review?sessionId=${session.id}`)}
          />
        ) : null}
        <Button title="Done" kind="plain" onPress={() => router.dismissTo('/sessions')} />
      </View>
    </Screen>
  );
}

function Kpi({ value, label, color }: { value: number; label: string; color: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={[styles.kpi, { color }]}>{value}</Text>
      <Text style={{ color: c.secondary, fontSize: 13 }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', marginHorizontal: 20, marginTop: 18 },
  kpis: { flexDirection: 'row', marginHorizontal: 16, marginTop: 14 },
  kpi: { fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
});
