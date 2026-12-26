import type { Metadata } from 'next';
import { ActionButton } from '@/components/ui/action-button';
import { FormDialog, InlineForm } from '@/components/ui/form-dialog';
import { Icon } from '@/components/ui/icon';
import {
  Actions,
  BackLink,
  ButtonLink,
  Card,
  FormError,
  Grid,
  Muted,
  PageHeader,
  Status,
  Table,
} from '@/components/ui/primitives';
import { enrollStudents, setInstructors, withdraw } from '@/features/courses/actions';
import {
  getCourse,
  listMembers,
  listRooms,
  memberStatuses,
  upcomingSessions,
} from '@/features/courses/queries';
import { WeekPlanner } from '@/features/courses/week-planner';
import { listDevices } from '@/features/devices/queries';
import search from '@/features/users/users.module.css';
import { formatDateTime, formatTime } from '@/lib/format';

export const metadata: Metadata = { title: 'Course' };

const SESSION_STATE = {
  SCHEDULED: { label: 'Scheduled', tone: 'gray' },
  ACTIVE: { label: 'Running', tone: 'blue' },
  PAUSED: { label: 'Paused', tone: 'orange' },
  ENDED: { label: 'Ended', tone: 'green' },
  CANCELLED: { label: 'Cancelled', tone: 'red' },
} as const;

/** W04 / UC-12: instructors, enrolments and the weekly timetable of one course. */
export default async function CoursePage({ params, searchParams }: PageProps<'/courses/[id]'>) {
  const { id } = await params;
  const { unsaved, student } = await searchParams;
  const studentQuery = typeof student === 'string' ? student.trim() : '';
  const [{ course, slots, enrollments }, rooms, instructorList, students, upcoming, devices] =
    await Promise.all([
      getCourse(id),
      listRooms(),
      listMembers('INSTRUCTOR'),
      listMembers('STUDENT', studentQuery || undefined),
      upcomingSessions(id),
      listDevices(),
    ]);
  const instructors = instructorList.items;
  const withDevice = new Set(devices.map((d) => d.roomId).filter(Boolean));
  const assigned = new Set(course.instructors.map((i) => i.userId));
  // On the course but not in the picker: deactivated since (or beyond the picker's first 200).
  const unlisted = course.instructors.filter((i) => !instructors.some((m) => m.id === i.userId));
  const unlistedStatus = await memberStatuses(unlisted.map((i) => i.userId));
  const people = [
    ...instructors.map((i) => ({ id: i.id, name: i.name, assigned: assigned.has(i.id) })),
    // Still shown on their lectures.
    ...unlisted.map((i) => ({ id: i.userId, name: i.fullName, assigned: true })),
  ];
  // Everyone on the course is listed (and ticked), so saving never drops someone who was not shown.
  const instructorOptions = [
    ...instructors.map((i) => ({ value: i.id, label: i.invited ? `${i.name} (invited)` : i.name })),
    ...unlisted.map((i) => {
      const status = unlistedStatus.get(i.userId);
      const note = status === 'INVITED' ? ' (invited)' : status === 'ACTIVE' ? '' : ' (deactivated)';
      return { value: i.userId, label: `${i.fullName}${note}` };
    }),
  ];
  const enrolled = new Set(enrollments.map((e) => e.studentUserId));
  const candidates = students.items.filter((s) => !enrolled.has(s.id));

  return (
    <>
      <BackLink href={`/courses?term=${course.termId}`}>Courses</BackLink>
      <PageHeader
        title={`${course.code} · ${course.title}`}
        subtitle={course.department ?? undefined}
        actions={
          <Actions>
            <ButtonLink href={`/reports/courses/${course.id}`} icon="archive">
              Attendance report
            </ButtonLink>
          </Actions>
        }
      />
      <Card title="Weekly lectures">
        {typeof unsaved === 'string' && (
          <FormError>
            Some lectures were not added. {unsaved.split('\n').join(' ')}
          </FormError>
        )}
        <WeekPlanner
          courseId={id}
          slots={slots}
          rooms={rooms.map((r) => ({ id: r.id, name: r.name, hasDevice: withDevice.has(r.id) }))}
          people={people}
        />
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Upcoming sessions">
        {upcoming.length === 0 ? (
          <Muted>
            No upcoming sessions. A weekly lecture creates its sessions for the rest of the term as soon as it is saved;
            a lecture that has already started is created only while every verification window can still last
            a minute.
          </Muted>
        ) : (
          <Table head={['When', 'Room', 'Attendance', 'State']}>
            {upcoming.map((s) => (
              <tr key={s.id}>
                <td>
                  {formatDateTime(s.startsAt)}–{formatTime(s.endsAt)}
                </td>
                <td>{s.roomName}</td>
                <td>{s.masterType === 'PHYSICAL' ? 'Physical Master' : 'Mobile Master'}</td>
                <td>
                  <Status tone={SESSION_STATE[s.state].tone}>{SESSION_STATE[s.state].label}</Status>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <div style={{ height: 14 }} />
      <Grid>
        <Card title="Instructors">
          <InlineForm
            action={setInstructors.bind(null, id)}
            submitLabel="Save instructors"
            variant="secondary"
            fields={[
              {
                name: 'instructors',
                label: 'Assigned instructors',
                type: 'checkboxes',
                options: instructorOptions,
                defaultValue: course.instructors.map((i) => i.userId),
                hint: 'No active instructors yet. Invite them in Users & roles.',
              },
            ]}
          />
        </Card>
        <Card title={`Students (${enrollments.length})`}>
          {enrollments.length === 0 ? (
            <p style={{ marginBottom: 12 }}>
              <Muted>No students enrolled.</Muted>
            </p>
          ) : (
            <Table head={['Name', 'Number', '']}>
              {enrollments.map((e) => (
                <tr key={e.studentUserId}>
                  <td>{e.fullName}</td>
                  <td>{e.memberNumber ?? <Muted>—</Muted>}</td>
                  <td>
                    <ActionButton
                      action={withdraw.bind(null, id, e.studentUserId)}
                      label="Withdraw"
                      confirm={{
                        title: `Withdraw ${e.fullName}?`,
                        intro: 'They are no longer expected in future sessions. Their past records stay.',
                        confirmLabel: 'Withdraw',
                      }}
                    />
                  </td>
                </tr>
              ))}
            </Table>
          )}
          <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <FormDialog
              trigger="Enrol students"
              triggerIcon="plus"
              triggerVariant="secondary"
              title="Enrol students"
              intro={
                studentQuery
                  ? `Students matching “${studentQuery}”. For many students, use Data import with the enrolment list instead.`
                  : students.more
                    ? 'Only the first 200 students are listed. To find someone else, close this and search by name or number next to the button. For many students, use Data import with the enrolment list instead.'
                    : 'For many students, use Data import with the enrolment list instead.'
              }
              submitLabel="Enrol"
              action={enrollStudents.bind(null, id)}
              fields={[
                {
                  name: 'students',
                  label: 'Students',
                  type: 'checkboxes',
                  options: candidates.map((s) => ({
                    value: s.id,
                    label: `${s.name}${s.number ? ` (${s.number})` : ''}${s.invited ? ' (invited)' : ''}`,
                  })),
                  hint: studentQuery
                    ? `No student who is not enrolled yet matches “${studentQuery}”.`
                    : 'Every student is already enrolled.',
                },
              ]}
            />
            {(students.more || studentQuery) && (
              <form className={search.search} role="search" action={`/courses/${id}`}>
                <Icon name="search" size={14} />
                <label className="visually-hidden" htmlFor="student-search">
                  Search students to enrol by name or number
                </label>
                <input
                  id="student-search"
                  name="student"
                  defaultValue={studentQuery}
                  placeholder="Search students to enrol"
                />
              </form>
            )}
          </div>
        </Card>
      </Grid>
    </>
  );
}
