'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api/client';
import { toProblem, type Problem } from '@/lib/api/problem';
import { int, text, type ActionState } from '@/lib/forms/action-state';

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function problem(result: { error?: unknown; response: Response }): Problem {
  return toProblem(result.error, result.response.status);
}

function required(form: FormData, names: Record<string, string>): ActionState['fieldErrors'] {
  const errors: Record<string, string> = {};
  for (const [name, message] of Object.entries(names)) if (!text(form, name)) errors[name] = message;
  return errors;
}

/** UC-12 step 1 */
export async function createTerm(_state: ActionState, form: FormData): Promise<ActionState> {
  const name = text(form, 'name');
  const startsOn = text(form, 'startsOn');
  const endsOn = text(form, 'endsOn');
  const fieldErrors = required(form, { name: 'Enter a name, e.g. 2026-27 Fall.' })!;
  if (!DATE.test(startsOn)) fieldErrors.startsOn = 'Choose the first day of classes.';
  if (!DATE.test(endsOn)) fieldErrors.endsOn = 'Choose the last day of classes.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  const client = await api();
  const result = await client.POST('/api/v1/terms', { body: { name, startsOn, endsOn } });
  if (!result.data) {
    switch (problem(result).code) {
      case 'TERM_NAME_TAKEN':
        return { fieldErrors: { name: 'A term with this name already exists.' } };
      case 'TERM_DATES_INVALID':
        return { fieldErrors: { endsOn: 'The last day must be after the first day.' } };
      default:
        return { error: 'The term could not be created.' };
    }
  }
  revalidatePath('/courses', 'layout');
  return { ok: true };
}

export async function addHoliday(termId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  const date = text(form, 'date');
  const reason = text(form, 'reason');
  const fieldErrors: Record<string, string> = {};
  if (!DATE.test(date)) fieldErrors.date = 'Choose a date.';
  if (!reason) fieldErrors.reason = 'Enter the reason, e.g. Republic Day.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  const client = await api();
  const result = await client.POST('/api/v1/terms/{id}/calendar-exceptions', {
    params: { path: { id: termId } },
    body: { date, reason },
  });
  if (!result.data) {
    switch (problem(result).code) {
      case 'DATE_OUTSIDE_TERM':
        return { fieldErrors: { date: 'The date is outside the term.' } };
      case 'DATE_ALREADY_EXCLUDED':
        return { fieldErrors: { date: 'This day is already marked as a day without classes.' } };
      default:
        return { error: 'The day could not be added.' };
    }
  }
  revalidatePath(`/courses/terms/${termId}`);
  return { ok: true, message: 'Added.' };
}

export async function removeHoliday(termId: string, date: string, _state: ActionState): Promise<ActionState> {
  const client = await api();
  const result = await client.DELETE('/api/v1/terms/{id}/calendar-exceptions/{date}', {
    params: { path: { id: termId, date } },
  });
  if (!result.response.ok) return { error: 'Could not remove the day.' };
  revalidatePath(`/courses/terms/${termId}`);
  return { ok: true };
}

/** UC-12 step 4: creates the term's sessions from the timetable (dry run first). */
export async function generateSessions(
  termId: string,
  dryRun: boolean,
  _state: ActionState,
): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/terms/{termId}/session-generation', {
    params: { path: { termId }, query: { dryRun } },
  });
  if (!result.data) return { error: 'Sessions could not be generated.' };
  const r = result.data;
  revalidatePath(`/courses/terms/${termId}`);
  const parts = [
    `${r.planned} lectures in the timetable`,
    `${r.alreadyExisting} already exist`,
    `${r.skippedHolidays} fall on days without classes`,
    `${r.skippedPast} are in the past`,
  ];
  return {
    ok: true,
    message: dryRun
      ? `${r.created} sessions would be created (${parts.join(', ')}).`
      : `${r.created} sessions created (${parts.join(', ')}).`,
  };
}

/** UC-12 step 2 */
export async function createCourse(_state: ActionState, form: FormData): Promise<ActionState> {
  const fieldErrors = required(form, {
    termId: 'Choose the term.',
    code: 'Enter the course code, e.g. COMP4902.',
    title: 'Enter the course title.',
  })!;
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
  const department = text(form, 'department');
  const instructorUserIds = form.getAll('instructors').map(String);
  const client = await api();
  const result = await client.POST('/api/v1/courses', {
    body: {
      termId: text(form, 'termId'),
      code: text(form, 'code').toUpperCase(),
      title: text(form, 'title'),
      ...(department && { department }),
      ...(instructorUserIds.length > 0 && { instructorUserIds }),
    },
  });
  if (!result.data) {
    switch (problem(result).code) {
      case 'COURSE_CODE_TAKEN':
        return { fieldErrors: { code: 'This term already has a course with this code.' } };
      case 'NOT_AN_INSTRUCTOR':
        return { fieldErrors: { instructors: 'Only active instructors can be assigned.' } };
      default:
        return { error: 'The course could not be created.' };
    }
  }
  revalidatePath('/courses');
  // Next step: its weekly slots, on the course page.
  redirect(`/courses/${result.data.id}`);
}

export async function setInstructors(
  courseId: string,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const userIds = form.getAll('instructors').map(String);
  const client = await api();
  const result = await client.PUT('/api/v1/courses/{id}/instructors', {
    params: { path: { id: courseId } },
    body: { userIds },
  });
  if (!result.data) {
    return problem(result).code === 'NOT_AN_INSTRUCTOR'
      ? { fieldErrors: { instructors: 'Only active instructors can be assigned.' } }
      : { error: 'The instructors could not be saved.' };
  }
  revalidatePath(`/courses/${courseId}`);
  return { ok: true, message: 'Instructors saved.' };
}

export async function enrollStudents(
  courseId: string,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const studentUserIds = form.getAll('students').map(String);
  if (studentUserIds.length === 0) return { fieldErrors: { students: 'Choose at least one student.' } };
  const client = await api();
  const result = await client.POST('/api/v1/courses/{courseId}/enrollments', {
    params: { path: { courseId } },
    body: { studentUserIds },
  });
  if (!result.data) {
    return problem(result).code === 'NOT_A_STUDENT'
      ? { fieldErrors: { students: 'Only active students can be enrolled.' } }
      : { error: 'The students could not be enrolled.' };
  }
  revalidatePath(`/courses/${courseId}`);
  return { ok: true };
}

export async function withdraw(
  courseId: string,
  studentUserId: string,
  _state: ActionState,
): Promise<ActionState> {
  const client = await api();
  const result = await client.POST('/api/v1/courses/{courseId}/enrollments/{studentUserId}/withdraw', {
    params: { path: { courseId, studentUserId } },
  });
  if (!result.response.ok) return { error: 'Could not withdraw the student.' };
  revalidatePath(`/courses/${courseId}`);
  return { ok: true };
}

/** UC-12 steps 2–3; 3a: overlaps are explained, not saved. */
/** UC-12 steps 2–3; 3a: overlaps are explained, not saved. The slot's upcoming sessions follow it. */
export async function addSlot(courseId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  return saveSlot(courseId, null, form);
}

export async function updateSlot(
  courseId: string,
  slotId: string,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  return saveSlot(courseId, slotId, form);
}

async function saveSlot(courseId: string, slotId: string | null, form: FormData): Promise<ActionState> {
  const dayOfWeek = int(form, 'dayOfWeek');
  const startTime = text(form, 'startTime');
  const endTime = text(form, 'endTime');
  const fieldErrors = required(form, {
    roomId: 'Choose the room.',
    instructorUserId: 'Choose the instructor.',
    masterType: 'Choose how attendance is taken.',
  })!;
  if (!dayOfWeek || Number.isNaN(dayOfWeek)) fieldErrors.dayOfWeek = 'Choose the day.';
  if (!TIME.test(startTime)) fieldErrors.startTime = 'Enter the start, e.g. 09:00.';
  if (!TIME.test(endTime)) fieldErrors.endTime = 'Enter the end, e.g. 09:50.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const body = {
    dayOfWeek: dayOfWeek!,
    startTime,
    endTime,
    roomId: text(form, 'roomId'),
    instructorUserId: text(form, 'instructorUserId'),
    masterType: text(form, 'masterType') === 'MOBILE' ? ('MOBILE' as const) : ('PHYSICAL' as const),
  };
  const client = await api();
  const result = slotId
    ? await client.PATCH('/api/v1/courses/{courseId}/timetable-slots/{slotId}', {
        params: { path: { courseId, slotId } },
        body,
      })
    : await client.POST('/api/v1/courses/{courseId}/timetable-slots', {
        params: { path: { courseId } },
        body,
      });
  if (!result.data) {
    const p = problem(result);
    switch (p.code) {
      case 'SCHEDULE_CONFLICT': {
        const conflicts = (p.details?.conflicts ?? []) as {
          courseCode: string;
          dayOfWeek: number;
          startTime: string;
          endTime: string;
          reason: 'ROOM' | 'INSTRUCTOR';
        }[];
        const list = conflicts
          .map(
            (c) =>
              `${c.courseCode} on ${DAYS[c.dayOfWeek]} ${c.startTime}–${c.endTime} (${c.reason === 'ROOM' ? 'same room' : 'same instructor'})`,
          )
          .join('; ');
        return { error: `This overlaps with ${list}. Choose another time or room.` };
      }
      case 'SLOT_TIMES_INVALID':
        return { fieldErrors: { endTime: 'The end must be after the start.' } };
      case 'SLOT_TOO_SHORT':
        return {
          fieldErrors: {
            endTime: `Too short: each verification window needs a minute, so at least ${String(p.details?.minimumMinutes ?? 4)} minutes.`,
          },
        };
      case 'INSTRUCTOR_NOT_ASSIGNED':
        return { fieldErrors: { instructorUserId: 'Assign this instructor to the course first.' } };
      default:
        return { error: slotId ? 'The slot could not be saved.' : 'The slot could not be added.' };
    }
  }
  revalidatePath(`/courses/${courseId}`);
  revalidatePath('/courses/rooms', 'layout');
  revalidatePath('/devices', 'layout');
  return { ok: true, message: slotId ? 'Slot saved.' : 'Slot added.' };
}

export async function deleteSlot(
  courseId: string,
  slotId: string,
  _state: ActionState,
): Promise<ActionState> {
  const client = await api();
  const result = await client.DELETE('/api/v1/courses/{courseId}/timetable-slots/{slotId}', {
    params: { path: { courseId, slotId } },
  });
  if (!result.response.ok) return { error: 'Could not delete the slot.' };
  revalidatePath(`/courses/${courseId}`);
  return { ok: true };
}

export async function createRoom(_state: ActionState, form: FormData): Promise<ActionState> {
  const name = text(form, 'name');
  const building = text(form, 'building');
  const capacity = int(form, 'capacity');
  if (!name) return { fieldErrors: { name: 'Enter the room name, e.g. B-204.' } };
  if (capacity !== undefined && (Number.isNaN(capacity) || capacity < 1)) {
    return { fieldErrors: { capacity: 'Enter a whole number of seats.' } };
  }
  const client = await api();
  const result = await client.POST('/api/v1/rooms', {
    body: { name, ...(building && { building }), ...(capacity !== undefined && { capacity }) },
  });
  if (!result.data) {
    return problem(result).code === 'ROOM_NAME_TAKEN'
      ? { fieldErrors: { name: 'A room with this name already exists.' } }
      : { error: 'The room could not be created.' };
  }
  revalidatePath('/courses/rooms');
  return { ok: true };
}
