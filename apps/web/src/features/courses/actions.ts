'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { listDevices } from '@/features/devices/queries';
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
    // Only `dryRun=true` is sent: a query string "false" is easy to read as true on the other side.
    params: { path: { termId }, query: dryRun ? { dryRun: true } : {} },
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
  // A preview creates nothing, so its count is what is left of the plan.
  const missing = Math.max(r.planned - r.skippedPast - r.alreadyExisting, 0);
  return {
    ok: true,
    message: dryRun
      ? `${missing} sessions would be created (${parts.join(', ')}).`
      : `${r.created} sessions created (${parts.join(', ')}).`,
  };
}

/**
 * UC-12 step 2, with the first weekly lectures (step 3) if they were given:
 * the same time and room on the chosen days, taught by the first instructor.
 */
export async function createCourse(_state: ActionState, form: FormData): Promise<ActionState> {
  const fieldErrors = required(form, {
    termId: 'Choose the term.',
    code: 'Enter the course code, e.g. COMP4902.',
    title: 'Enter the course title.',
  })!;
  const department = text(form, 'department');
  const instructorUserIds = form.getAll('instructors').map(String);
  const lectureDays = [...new Set(form.getAll('lectureDays').map(Number))].filter((d) => d >= 1 && d <= 7).sort();
  const lectureStart = text(form, 'lectureStart');
  const lectureLength = Number(text(form, 'lectureLength') || 50);
  const lectureRoom = text(form, 'lectureRoom');
  if (lectureDays.length > 0) {
    if (!TIME.test(lectureStart)) fieldErrors.lectureStart = 'Enter when the lectures start, e.g. 09:00.';
    if (!lectureRoom) fieldErrors.lectureRoom = 'Choose the room for the lectures.';
    if (instructorUserIds.length === 0) fieldErrors.instructors = 'Choose who teaches the lectures.';
    const [h, m] = lectureStart.split(':').map(Number);
    if (TIME.test(lectureStart) && h * 60 + m + lectureLength >= 24 * 60)
      fieldErrors.lectureStart = 'The lectures must end before midnight.';
  }
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };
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
  const courseId = result.data.id;
  let unsaved = '';
  if (lectureDays.length > 0) {
    const hasDevice = (await listDevices()).some((d) => d.roomId === lectureRoom);
    const [h, m] = lectureStart.split(':').map(Number);
    const end = h * 60 + m + lectureLength;
    const endTime = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
    const failed: string[] = [];
    for (const dayOfWeek of lectureDays) {
      const failure = await putSlot(courseId, null, {
        dayOfWeek,
        startTime: lectureStart,
        endTime,
        roomId: lectureRoom,
        instructorUserId: instructorUserIds[0],
        masterType: hasDevice ? 'PHYSICAL' : 'MOBILE',
      });
      if (failure) failed.push(`${DAYS[dayOfWeek]}: ${failure.message}`);
    }
    if (failed.length > 0) unsaved = `?unsaved=${encodeURIComponent(failed.join('\n'))}`;
  }
  revalidatePath('/courses');
  if (lectureDays.length > 0) revalidateTimetable(courseId);
  // Next step: the rest of its weekly lectures, on the course page.
  redirect(`/courses/${courseId}${unsaved}`);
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
    const p = problem(result);
    if (p.code !== 'NOT_AN_INSTRUCTOR') return { error: 'The instructors could not be saved.' };
    const names = await namesOf(courseId, rejectedUserIds(p));
    return {
      fieldErrors: {
        instructors: names.length
          ? `${names.join(', ')} can no longer teach (deactivated, or no longer an instructor). Untick them, or reactivate them in Users & roles.`
          : 'Only instructors who are not deactivated can be assigned.',
      },
    };
  }
  revalidatePath(`/courses/${courseId}`);
  return { ok: true, message: 'Instructors saved.' };
}

/** The people a NOT_AN_INSTRUCTOR answer names. */
function rejectedUserIds(p: Problem): string[] {
  const ids = p.details?.userIds;
  return Array.isArray(ids) ? ids.map(String) : [];
}

/** Names of those among `userIds` who are on the course now. */
async function namesOf(courseId: string, userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const client = await api();
  const course = await client.GET('/api/v1/courses/{id}', { params: { path: { id: courseId } } });
  return (course.data?.instructors ?? []).filter((i) => userIds.includes(i.userId)).map((i) => i.fullName);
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
      ? { fieldErrors: { students: 'Only students who are not deactivated can be enrolled.' } }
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

type SlotBody = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomId: string;
  instructorUserId: string;
  masterType: 'PHYSICAL' | 'MOBILE';
};

type SlotFailure = { field?: 'endTime' | 'instructorUserId'; message: string };

/** Creates or moves one weekly slot; `null` when it was saved. */
async function putSlot(courseId: string, slotId: string | null, body: SlotBody): Promise<SlotFailure | null> {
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
  if (result.data) return null;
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
      return { message: `This overlaps with ${list}. Choose another time or room.` };
    }
    case 'SLOT_TIMES_INVALID':
      return { field: 'endTime', message: 'The end must be after the start.' };
    case 'SLOT_TOO_SHORT':
      return {
        field: 'endTime',
        message: `Too short: each verification window needs a minute, so at least ${String(p.details?.minimumMinutes ?? 4)} minutes.`,
      };
    case 'INSTRUCTOR_NOT_ASSIGNED':
      return { field: 'instructorUserId', message: 'Assign this instructor to the course first.' };
    default:
      return { message: slotId ? 'The lecture could not be saved.' : 'The lecture could not be added.' };
  }
}

/** Puts the instructor on the course if they are not on it yet, so a lecture can name them. */
async function ensureInstructor(courseId: string, userId: string): Promise<string | null> {
  const client = await api();
  const course = await client.GET('/api/v1/courses/{id}', { params: { path: { id: courseId } } });
  if (!course.data) return 'The course could not be read.';
  const assigned = course.data.instructors.map((i) => i.userId);
  if (assigned.includes(userId)) return null;
  const result = await client.PUT('/api/v1/courses/{id}/instructors', {
    params: { path: { id: courseId } },
    body: { userIds: [...assigned, userId] },
  });
  if (result.data) return null;
  // The whole list is checked again, so the answer may be about someone already on the course.
  const rejected = rejectedUserIds(problem(result));
  const others = course.data.instructors.filter((i) => rejected.includes(i.userId)).map((i) => i.fullName);
  if (others.length > 0 && !rejected.includes(userId)) {
    return `${others.join(', ')} is on this course but can no longer teach. Remove them under Instructors first, then add this lecture.`;
  }
  return 'This person cannot teach the course (they are deactivated or not an instructor).';
}

function revalidateTimetable(courseId: string) {
  revalidatePath(`/courses/${courseId}`);
  revalidatePath('/courses/rooms', 'layout');
  revalidatePath('/devices', 'layout');
}

/** `savedDays`: the days that were added before another day failed, so the form can untick them. */
export type LectureState = ActionState & { savedDays?: number[] };

/**
 * UC-12 steps 2–3: the same lecture on one or more days (one weekly slot per
 * day), or one slot moved when `slotId` is given. 3a: overlaps are explained,
 * not saved. The slot's upcoming sessions follow it at once.
 */
export async function saveLectures(
  courseId: string,
  slotId: string | null,
  _state: LectureState,
  form: FormData,
): Promise<LectureState> {
  const days = [...new Set(form.getAll('days').map(Number))].filter((d) => d >= 1 && d <= 7).sort();
  const startTime = text(form, 'startTime');
  const endTime = text(form, 'endTime');
  const fieldErrors = required(form, {
    roomId: 'Choose the room.',
    instructorUserId: 'Choose who teaches it.',
  })!;
  if (days.length === 0) fieldErrors.days = 'Choose at least one day.';
  if (slotId && days.length > 1) fieldErrors.days = 'A lecture is on one day; add the others as new lectures.';
  if (!TIME.test(startTime)) fieldErrors.startTime = 'Enter the start, e.g. 09:00.';
  if (!TIME.test(endTime)) fieldErrors.endTime = 'Enter the end, e.g. 09:50.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const instructorUserId = text(form, 'instructorUserId');
  const assignError = await ensureInstructor(courseId, instructorUserId);
  if (assignError) return { fieldErrors: { instructorUserId: assignError } };

  const base = {
    startTime,
    endTime,
    roomId: text(form, 'roomId'),
    instructorUserId,
    masterType: text(form, 'masterType') === 'MOBILE' ? ('MOBILE' as const) : ('PHYSICAL' as const),
  };
  const saved: number[] = [];
  for (const dayOfWeek of days) {
    const failure = await putSlot(courseId, slotId, { ...base, dayOfWeek });
    if (!failure) {
      saved.push(dayOfWeek);
      continue;
    }
    if (saved.length > 0) revalidateTimetable(courseId);
    const done = saved.length ? `${saved.map((d) => DAYS[d]).join(', ')}: added. ` : '';
    const on = days.length > 1 ? `${DAYS[dayOfWeek]}: ` : '';
    // Times are the same on every day, so a time problem is shown at the field.
    if (failure.field && saved.length === 0) return { fieldErrors: { [failure.field]: failure.message } };
    return { error: `${done}${on}${failure.message}`, savedDays: saved };
  }
  revalidateTimetable(courseId);
  return {
    ok: true,
    message: slotId ? 'Lecture saved.' : days.length > 1 ? `${days.length} lectures added.` : 'Lecture added.',
  };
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
