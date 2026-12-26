// I08: course attendance per student, students below the threshold
// highlighted, and logged CSV/PDF exports (UC-10).

import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Button, EmptyState, Group, QueryView, Row, Screen, useColors } from '@/components/ui';
import { API_ORIGIN } from '@/config';
import { useCoursePicker } from '@/features/instructor/CoursePicker';
import { api, authHeaders, call } from '@/lib/api/client';
import { describeError } from '@/lib/api/problem';
import { useCourseReport, type CourseReport } from '@/lib/api/queries';
import { useRefreshOnFocus } from '@/lib/api/refresh';
import { percent, shortDay, startOfWeek } from '@/lib/format';

// Shown again (tab chosen, a detail closed): what is stale is read again.
const ON_FOCUS = [['course']] as const;

export default function Reports() {
  useRefreshOnFocus(ON_FOCUS);
  const { courses, course, picker } = useCoursePicker();
  const report = useCourseReport(course?.id);

  return (
    <Screen
      title="Reports"
      subtitle={report.data ? subtitle(report.data) : course?.code}
      refreshing={report.isRefetching}
      onRefresh={() => void report.refetch()}
    >
      <QueryView query={courses}>
        {(page) =>
          page.items.length === 0 ? (
            <EmptyState icon="bar-chart-outline" title="No courses" message="Courses you teach appear here." />
          ) : (
            <>
              {picker}
              <QueryView query={report}>{(r) => <ReportView report={r} />}</QueryView>
            </>
          )
        }
      </QueryView>
    </Screen>
  );
}

function subtitle(r: CourseReport) {
  const starts = r.sessions.map((s) => s.startsAt).sort();
  const from = r.from ?? starts[0];
  const to = r.to ?? starts.at(-1);
  return from && to ? `${r.course.code} · ${shortDay(from)} – ${shortDay(to)}` : r.course.code;
}

/** Attendance per week: verified and approved records out of decided ones. */
function weeks(r: CourseReport) {
  const byWeek = new Map<number, { ok: number; decided: number; label: string }>();
  for (const s of r.sessions) {
    const start = startOfWeek(new Date(s.startsAt));
    const key = start.getTime();
    const ok = (s.counts.VERIFIED ?? 0) + (s.counts.MANUALLY_APPROVED ?? 0);
    const decided = ok + (s.counts.REJECTED ?? 0);
    const w = byWeek.get(key) ?? { ok: 0, decided: 0, label: shortDay(start) };
    w.ok += ok;
    w.decided += decided;
    byWeek.set(key, w);
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => a - b)
    .slice(-6)
    .map(([, w]) => ({ ...w, ratio: w.decided > 0 ? w.ok / w.decided : null }));
}

function ReportView({ report }: { report: CourseReport }) {
  const c = useColors();
  const [exporting, setExporting] = useState<'CSV' | 'PDF' | null>(null);
  const bars = weeks(report);
  const students = [...report.students].sort((a, b) => (b.tally.ratio ?? -1) - (a.tally.ratio ?? -1));

  const exportAs = async (format: 'CSV' | 'PDF') => {
    setExporting(format);
    try {
      let job = await call(
        api.POST('/api/v1/reports/exports', {
          body: { scope: 'COURSE', format, filters: { courseId: report.course.id } },
        }),
      );
      for (let i = 0; i < 40 && (job.status === 'PENDING' || job.status === 'RUNNING'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        job = await call(api.GET('/api/v1/reports/exports/{id}', { params: { path: { id: job.id } } }));
      }
      if (job.status !== 'READY') throw new Error(job.error ?? 'The export is taking longer than expected. Try again later.');
      const target = new File(Paths.cache, `${report.course.code}-attendance.${format.toLowerCase()}`);
      if (target.exists) target.delete();
      const file = await File.downloadFileAsync(`${API_ORIGIN}/api/v1/reports/exports/${job.id}/file`, target, {
        headers: await authHeaders(),
      });
      await Sharing.shareAsync(file.uri, { mimeType: format === 'CSV' ? 'text/csv' : 'application/pdf' });
    } catch (e) {
      Alert.alert('Export failed', describeError(e));
    } finally {
      setExporting(null);
    }
  };

  return (
    <>
      {bars.length > 0 ? (
        <View style={[styles.bars, { backgroundColor: c.surface }]} accessibilityLabel="Attendance per week">
          {bars.map((b) => (
            <View key={b.label} style={styles.barCol}>
              <Text style={[styles.barValue, { color: c.label }]}>{percent(b.ratio)}</Text>
              <View style={[styles.barTrack, { backgroundColor: c.fill }]}>
                <View
                  style={[
                    styles.bar,
                    { height: `${Math.round((b.ratio ?? 0) * 100)}%`, backgroundColor: (b.ratio ?? 1) < report.minAttendanceRatio ? c.orange : c.blue },
                  ]}
                />
              </View>
              <Text style={[styles.barLabel, { color: c.secondary }]}>{b.label}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <Group header={`${report.students.length} students · threshold ${percent(report.minAttendanceRatio)}`}>
        {students.map((s) => (
          <Row
            key={s.userId}
            title={s.fullName}
            subtitle={s.tally.open > 0 ? `${s.tally.open} open` : undefined}
            right={
              <Text style={{ color: s.belowThreshold ? c.red : c.secondary, fontSize: 16, fontWeight: s.belowThreshold ? '600' : '400' }}>
                {percent(s.tally.ratio)}
              </Text>
            }
          />
        ))}
      </Group>
      <Text style={[styles.note, { color: c.secondary }]}>
        Open records are pending or in review and do not count yet. Exports contain only what you may see and are logged.
      </Text>

      <View style={styles.exports}>
        <Button title="CSV" kind="tinted" icon="share-outline" busy={exporting === 'CSV'} disabled={exporting !== null} onPress={() => void exportAs('CSV')} style={{ flex: 1 }} />
        <Button title="PDF" kind="tinted" icon="share-outline" busy={exporting === 'PDF'} disabled={exporting !== null} onPress={() => void exportAs('PDF')} style={{ flex: 1 }} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', marginHorizontal: 16, marginTop: 16, borderRadius: 14, padding: 14, gap: 10, height: 170 },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  barValue: { fontSize: 12, fontWeight: '600' },
  barTrack: { flex: 1, width: 22, borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: '100%', borderRadius: 6 },
  barLabel: { fontSize: 11 },
  note: { fontSize: 13, marginHorizontal: 32, marginTop: 7, lineHeight: 18 },
  exports: { flexDirection: 'row', gap: 10, marginHorizontal: 16, marginTop: 18 },
});
