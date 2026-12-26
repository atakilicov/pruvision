// One course for the student (S05): its attendance, when and where it meets
// and with whom, the next class and every past one.

import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { Badge, DetailHeader, EmptyState, Group, QueryView, Row, Screen } from '@/components/ui';
import { RECORD_STATUS } from '@/features/attendance/labels';
import { AttendanceSummary } from '@/features/student/CourseAttendance';
import { tally, weeklySlots } from '@/features/student/course-stats';
import { useNow } from '@/features/student/progress';
import { keys, useMyAttendance, useMyRecords, useMySchedule } from '@/lib/api/queries';
import { useRefreshOnFocus } from '@/lib/api/refresh';
import { addDays, day, startOfDay, startsIn, timeRange, weekday } from '@/lib/format';

const ON_FOCUS = [keys.myAttendance] as const;

export default function CourseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useRefreshOnFocus(ON_FOCUS);
  const courses = useMyAttendance();
  const records = useMyRecords(id);
  const from = useMemo(() => startOfDay(new Date()), []);
  const upcoming = useMySchedule(from, addDays(from, 14));
  const now = useNow(30_000);

  return (
    <Screen
      refreshing={records.isRefetching}
      onRefresh={() => {
        void courses.refetch();
        void records.refetch();
        void upcoming.refetch();
      }}
    >
      <QueryView query={courses}>
        {(list) => {
          const course = list.find((x) => x.courseId === id);
          if (!course) return <EmptyState icon="school-outline" title="Course not found" />;
          const t = tally(course.counts);
          const sessions = (upcoming.data ?? []).filter((s) => s.courseId === id);
          const slots = weeklySlots(sessions, id);
          const next = sessions.find((s) => s.state !== 'CANCELLED' && Date.parse(s.endsAt) > now);
          const instructor = sessions.find((s) => s.instructorName)?.instructorName;
          return (
            <>
              <DetailHeader overline={course.courseCode} title={course.courseTitle} />
              <AttendanceSummary counts={course.counts} caption="Attendance" />

              <Group header="Classes">
                <Row title="Verified" right={String(t.verified)} />
                <Row title="Approved by instructor" right={String(t.approved)} />
                <Row title="In review" right={String(t.review)} />
                <Row title="Rejected" right={String(t.rejected)} />
              </Group>

              {slots.length > 0 || instructor ? (
                <Group header="When and where">
                  {slots.map((s) => (
                    <Row key={s.key} title={`${s.day} ${s.starts} – ${s.ends}`} subtitle={`Room ${s.room}`} />
                  ))}
                  {instructor ? <Row title="Instructor" right={instructor} /> : null}
                  {sessions[0] ? <Row title="Students" right={String(sessions[0].enrolledCount)} /> : null}
                </Group>
              ) : null}

              {next ? (
                <Group header="Next class">
                  <Row
                    title={`${weekday(next.startsAt)} ${timeRange(next.startsAt, next.endsAt)}`}
                    subtitle={`Room ${next.roomName}`}
                    right={startsIn(next.startsAt, now)}
                    onPress={() => router.push(`/attendance/session/${next.id}`)}
                  />
                </Group>
              ) : null}

              <QueryView query={records}>
                {(page) =>
                  page.items.length === 0 ? null : (
                    <Group header="History">
                      {page.items.map((r) => (
                        <Row
                          key={r.recordId}
                          title={r.sessionStartsAt ? `${weekday(r.sessionStartsAt, 'short')} ${day(r.sessionStartsAt)}` : 'Class'}
                          right={<Badge label={RECORD_STATUS[r.status].label} tone={RECORD_STATUS[r.status].tone} />}
                          onPress={() => router.push(`/attendance/record/${r.recordId}`)}
                        />
                      ))}
                    </Group>
                  )
                }
              </QueryView>
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}
