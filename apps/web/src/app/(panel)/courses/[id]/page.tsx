import type { Metadata } from 'next';
import { ActionButton } from '@/components/ui/action-button';
import { FormDialog, InlineForm, type FieldSpec } from '@/components/ui/form-dialog';
import {
  Actions,
  BackLink,
  ButtonLink,
  Card,
  Grid,
  Muted,
  PageHeader,
  Status,
  Table,
} from '@/components/ui/primitives';
import {
  addSlot,
  deleteSlot,
  enrollStudents,
  setInstructors,
  updateSlot,
  withdraw,
} from '@/features/courses/actions';
import { getCourse, listMembers, listRooms, upcomingSessions } from '@/features/courses/queries';
import { DAY_OPTIONS } from '@/features/courses/tabs';
import { TimetableGrid } from '@/features/courses/timetable-grid';
import { formatDateTime, formatTime } from '@/lib/format';

export const metadata: Metadata = { title: 'Course' };

const SESSION_STATE = {
  SCHEDULED: { label: 'Scheduled', tone: 'gray' },
  ACTIVE: { label: 'Running', tone: 'blue' },
  PAUSED: { label: 'Paused', tone: 'orange' },
  ENDED: { label: 'Ended', tone: 'green' },
  CANCELLED: { label: 'Cancelled', tone: 'red' },
} as const;

type SlotDefaults = {
  dayOfWeek?: number;
  startTime?: string;
  endTime?: string;
  roomId?: string;
  instructorUserId?: string | null;
  masterType?: string;
};

function slotFields(
  rooms: { id: string; name: string }[],
  instructors: { userId: string; fullName: string }[],
  d: SlotDefaults = {},
): FieldSpec[] {
  return [
    {
      name: 'dayOfWeek',
      label: 'Day',
      type: 'select',
      options: DAY_OPTIONS,
      defaultValue: d.dayOfWeek?.toString(),
    },
    { name: 'startTime', label: 'Starts', type: 'time', defaultValue: d.startTime ?? '09:00' },
    {
      name: 'endTime',
      label: 'Ends',
      type: 'time',
      defaultValue: d.endTime ?? '09:50',
      hint: 'At least one minute per verification window.',
    },
    {
      name: 'roomId',
      label: 'Room',
      type: 'select',
      options: rooms.map((r) => ({ value: r.id, label: r.name })),
      defaultValue: d.roomId,
    },
    {
      name: 'instructorUserId',
      label: 'Instructor',
      type: 'select',
      options: instructors.map((i) => ({ value: i.userId, label: i.fullName })),
      defaultValue: d.instructorUserId ?? (instructors.length === 1 ? instructors[0].userId : undefined),
      hint: instructors.length === 0 ? 'Assign an instructor to the course first.' : undefined,
    },
    {
      name: 'masterType',
      label: 'Attendance',
      type: 'select',
      defaultValue: d.masterType ?? 'PHYSICAL',
      options: [
        { value: 'PHYSICAL', label: 'Physical Master in the room' },
        { value: 'MOBILE', label: 'Mobile Master on the instructor’s phone' },
      ],
    },
  ];
}

/** W04 / UC-12: instructors, enrolments and the weekly timetable of one course. */
export default async function CoursePage({ params }: PageProps<'/courses/[id]'>) {
  const { id } = await params;
  const [{ course, slots, enrollments }, rooms, instructors, students, upcoming] = await Promise.all([
    getCourse(id),
    listRooms(),
    listMembers('INSTRUCTOR'),
    listMembers('STUDENT'),
    upcomingSessions(id),
  ]);
  const roomName = new Map(rooms.map((r) => [r.id, r.name]));
  const enrolled = new Set(enrollments.map((e) => e.studentUserId));
  const candidates = students.filter((s) => !enrolled.has(s.id));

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
      <Card title="Weekly timetable">
        {slots.length === 0 ? (
          <p style={{ marginBottom: 12 }}>
            <Muted>No slots yet. Sessions are generated from these slots for every week of the term.</Muted>
          </p>
        ) : (
          <TimetableGrid
            slots={slots.map((s) => ({
              ...s,
              title: roomName.get(s.roomId) ?? 'Room',
              subtitle: s.masterType === 'PHYSICAL' ? 'Physical Master' : 'Mobile Master',
              href: `/courses/rooms/${s.roomId}?term=${course.termId}`,
            }))}
          />
        )}
        {slots.length > 0 && (
          <Table head={['Day', 'Time', 'Room', 'Attendance', '']}>
            {slots.map((s) => (
              <tr key={s.id}>
                <td>{DAY_OPTIONS[s.dayOfWeek - 1].label}</td>
                <td>
                  {s.startTime}–{s.endTime}
                </td>
                <td>{roomName.get(s.roomId)}</td>
                <td>{s.masterType === 'PHYSICAL' ? 'Physical Master' : 'Mobile Master'}</td>
                <td>
                  <Actions>
                    <FormDialog
                      trigger="Edit"
                      triggerVariant="secondary"
                      title="Edit slot"
                      intro="Upcoming sessions of this slot move with it and the room’s Physical Master gets the new schedule. Sessions that already started stay as they were."
                      submitLabel="Save slot"
                      action={updateSlot.bind(null, id, s.id)}
                      fields={slotFields(rooms, course.instructors, s)}
                    />
                    <ActionButton
                      action={deleteSlot.bind(null, id, s.id)}
                      label="Delete"
                      variant="destructive"
                      confirm={{
                        title: 'Delete this slot?',
                        intro:
                          'Its upcoming sessions are removed. Sessions that already started or ended stay with their attendance.',
                        confirmLabel: 'Delete slot',
                      }}
                    />
                  </Actions>
                </td>
              </tr>
            ))}
          </Table>
        )}
        <div style={{ marginTop: 14 }}>
          <FormDialog
            trigger="Add slot"
            triggerIcon="plus"
            triggerVariant="secondary"
            title="Add a weekly slot"
            intro="Its sessions for the rest of the term are created at once and sent to the room’s Physical Master. Overlaps with another course in the same room or for the same instructor are shown before anything is saved."
            submitLabel="Add slot"
            action={addSlot.bind(null, id)}
            fields={slotFields(rooms, course.instructors)}
          />
        </div>
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Upcoming sessions">
        {upcoming.length === 0 ? (
          <Muted>
            No upcoming sessions. A slot creates its sessions for the rest of the term as soon as it is saved;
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
                options: instructors.map((i) => ({ value: i.id, label: i.name })),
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
          <div style={{ marginTop: 12 }}>
            <FormDialog
              trigger="Enrol students"
              triggerIcon="plus"
              triggerVariant="secondary"
              title="Enrol students"
              intro="For many students, use Data import with the enrolment list instead."
              submitLabel="Enrol"
              action={enrollStudents.bind(null, id)}
              fields={[
                {
                  name: 'students',
                  label: 'Students',
                  type: 'checkboxes',
                  options: candidates.map((s) => ({
                    value: s.id,
                    label: s.number ? `${s.name} (${s.number})` : s.name,
                  })),
                  hint: 'Every active student is already enrolled.',
                },
              ]}
            />
          </div>
        </Card>
      </Grid>
    </>
  );
}
