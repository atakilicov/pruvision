// S05: attendance per course (UC-05): the term as one ring, then one row per
// course.

import { router } from 'expo-router';

import { EmptyState, Group, QueryView, Screen } from '@/components/ui';
import { AttendanceSummary, CourseRow } from '@/features/student/CourseAttendance';
import { overall } from '@/features/student/course-stats';
import { keys, useMyAttendance } from '@/lib/api/queries';
import { useRefreshOnFocus } from '@/lib/api/refresh';

const ON_FOCUS = [keys.myAttendance] as const;

export default function Attendance() {
  const courses = useMyAttendance();
  useRefreshOnFocus(ON_FOCUS);
  return (
    <Screen title="Attendance" refreshing={courses.isRefetching} onRefresh={() => void courses.refetch()}>
      <QueryView query={courses}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState icon="school-outline" title="No courses yet" message="Courses you are enrolled in appear here." />
          ) : (
            <>
              <AttendanceSummary counts={overall(list)} caption="All courses" />
              <Group
                header="Courses"
                footer="Classes counted are verified or approved ones out of those evaluated. Classes in review wait for your instructor and can still be approved."
              >
                {list.map((course) => (
                  <CourseRow
                    key={course.courseId}
                    course={course}
                    onPress={() => router.push(`/attendance/course/${course.courseId}`)}
                  />
                ))}
              </Group>
            </>
          )
        }
      </QueryView>
    </Screen>
  );
}
