'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { Icon } from '@/components/ui/icon';
import { dialogActionsClass, dialogClass, dialogIntroClass, toastClass } from '@/components/ui/modal';
import { Button, Field, FieldSet, FormError, inputClass, selectClass } from '@/components/ui/primitives';
import { useFormAction } from '@/components/ui/use-form-action';
import { deleteSlot, saveLectures, type LectureState } from './actions';
import { DAY_NAMES } from './tabs';
import styles from './courses.module.css';

export interface PlannerSlot {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomId: string;
  instructorUserId?: string | null;
  masterType: 'PHYSICAL' | 'MOBILE';
}
export interface PlannerRoom {
  id: string;
  name: string;
  hasDevice: boolean;
}
export interface PlannerPerson {
  id: string;
  name: string;
  assigned: boolean;
}

const LONG_DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const LENGTHS = [
  { minutes: 50, label: '50 min' },
  { minutes: 80, label: '1 h 20' },
  { minutes: 110, label: '1 h 50' },
  { minutes: 170, label: '2 h 50' },
];

function toMinutes(time: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
function toTime(minutes: number): string {
  const m = Math.min(Math.max(minutes, 0), 23 * 60 + 59);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

type Sheet = { slot: PlannerSlot | null; day?: number };

/**
 * W04 / UC-12: the course's week. A day's "+" adds a lecture (on several days
 * at once if wanted), a lecture opens the same sheet to move or delete it.
 */
export function WeekPlanner({
  courseId,
  slots,
  rooms,
  people,
}: {
  courseId: string;
  slots: PlannerSlot[];
  rooms: PlannerRoom[];
  people: PlannerPerson[];
}) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const days = [1, 2, 3, 4, 5, ...[6, 7].filter((d) => slots.some((s) => s.dayOfWeek === d))];

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (sheet && !element.open) element.showModal();
    if (!sheet && element.open) element.close();
  }, [sheet]);

  const open = (next: Sheet) => {
    setNotice(null);
    setSheet(next);
  };
  const done = (message?: string) => {
    setSheet(null);
    if (message) setNotice(message);
  };

  return (
    <>
      {notice && (
        <p className={toastClass} role="status">
          {notice}
        </p>
      )}
      <div className={styles.week} style={{ gridTemplateColumns: `repeat(${days.length}, minmax(116px, 1fr))` }}>
        {days.map((day) => (
          <section key={day} className={styles.day} aria-label={DAY_NAMES[day]}>
            <div className={styles['day-head']}>
              <h3>{DAY_NAMES[day]}</h3>
              <button
                type="button"
                className={styles['day-add']}
                aria-label={`Add a lecture on ${LONG_DAYS[day]}`}
                title={`Add a lecture on ${LONG_DAYS[day]}`}
                onClick={() => open({ slot: null, day })}
              >
                <Icon name="plus" size={14} />
              </button>
            </div>
            {slots
              .filter((s) => s.dayOfWeek === day)
              .sort((a, b) => a.startTime.localeCompare(b.startTime))
              .map((s) => {
                const room = roomById.get(s.roomId)?.name ?? 'Room';
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={styles.slot}
                    data-mode={s.masterType}
                    aria-label={`${LONG_DAYS[day]} ${s.startTime}–${s.endTime}, ${room}. Edit`}
                    onClick={() => open({ slot: s })}
                  >
                    <span className={styles.time}>
                      {s.startTime}–{s.endTime}
                    </span>
                    <b>{room}</b>
                    <span>{s.masterType === 'PHYSICAL' ? 'Physical Master' : 'Instructor’s phone'}</span>
                  </button>
                );
              })}
          </section>
        ))}
      </div>
      {slots.length === 0 && (
        <p className={styles['week-empty']}>
          No lectures yet. Add the weekly lectures once; every session of the term is created from them.
        </p>
      )}
      <Button icon="plus" variant={slots.length === 0 ? 'primary' : 'secondary'} onClick={() => open({ slot: null })}>
        Add lectures
      </Button>

      <dialog
        ref={dialog}
        className={`${dialogClass} ${styles.sheet}`}
        aria-labelledby="lecture-sheet-title"
        onClose={() => setSheet(null)}
      >
        {sheet && (
          <LectureSheet
            key={sheet.slot?.id ?? `new-${sheet.day ?? 0}`}
            courseId={courseId}
            sheet={sheet}
            rooms={rooms}
            people={people}
            previous={slots[slots.length - 1]}
            onDone={done}
          />
        )}
      </dialog>
    </>
  );
}

function LectureSheet({
  courseId,
  sheet,
  rooms,
  people,
  previous,
  onDone,
}: {
  courseId: string;
  sheet: Sheet;
  rooms: PlannerRoom[];
  people: PlannerPerson[];
  /** A new lecture starts from the last one's room, time and instructor. */
  previous?: PlannerSlot;
  onDone: (message?: string) => void;
}) {
  const slot = sheet.slot;
  const base = slot ?? previous;
  const assigned = people.filter((p) => p.assigned);
  const [days, setDays] = useState<number[]>(slot ? [slot.dayOfWeek] : sheet.day ? [sheet.day] : []);
  const [start, setStart] = useState(base?.startTime ?? '09:00');
  const [end, setEnd] = useState(base?.endTime ?? '09:50');
  const [roomId, setRoomId] = useState(base?.roomId ?? '');
  const [mode, setMode] = useState<'PHYSICAL' | 'MOBILE'>(slot?.masterType ?? 'PHYSICAL');
  const [instructor, setInstructor] = useState(
    base?.instructorUserId ?? (assigned.length >= 1 ? assigned[0].id : ''),
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const { state, pending, onSubmit } = useFormAction(
    saveLectures.bind(null, courseId, slot?.id ?? null),
    {} as LectureState,
  );

  useEffect(() => {
    if (state.ok) onDone(state.message);
  }, [state, onDone]);
  // Some days were added before another one failed: untick them, so that saving again
  // does not add them twice (or stop at an overlap with the lecture just added).
  const [answered, setAnswered] = useState(state);
  if (state !== answered) {
    setAnswered(state);
    const saved = state.savedDays ?? [];
    if (saved.length > 0) setDays((current) => current.filter((d) => !saved.includes(d)));
  }

  const room = rooms.find((r) => r.id === roomId);
  const effectiveMode = room && !room.hasDevice ? 'MOBILE' : mode;
  const startMin = toMinutes(start);
  const endMin = toMinutes(end);
  const length = startMin !== null && endMin !== null ? endMin - startMin : null;
  const person = people.find((p) => p.id === instructor);
  const sorted = [...people].sort((a, b) => Number(b.assigned) - Number(a.assigned));

  const changeStart = (value: string) => {
    const next = toMinutes(value);
    if (next !== null && length !== null && length > 0) setEnd(toTime(next + length));
    setStart(value);
  };
  const toggleDay = (day: number) => {
    if (slot) setDays([day]);
    else setDays((current) => (current.includes(day) ? current.filter((d) => d !== day) : [...current, day]));
  };
  const remove = () => {
    if (!slot) return;
    startDelete(async () => {
      const result = await deleteSlot(courseId, slot.id, {});
      if (result.ok) onDone('Lecture deleted.');
      else setDeleteError(result.error ?? 'Could not delete the lecture.');
    });
  };

  return (
    <>
      <h2 id="lecture-sheet-title">{slot ? 'Edit lecture' : 'Add lectures'}</h2>
      <p className={dialogIntroClass}>
        {slot
          ? 'Upcoming sessions move with it and the room’s device gets the new schedule. A lecture running now moves to the new room; the new time starts with the next lecture.'
          : 'Pick every day it meets; each day becomes a weekly lecture with its sessions for the rest of the term.'}
      </p>
      <form onSubmit={onSubmit} noValidate>
        {state.error && <FormError>{state.error}</FormError>}
        <FieldSet legend={slot ? 'Day' : 'Days'} error={state.fieldErrors?.days}>
          <div className={styles.chips}>
            {[1, 2, 3, 4, 5, 6, 7].map((day) => (
              <label key={day} className={styles.chip}>
                <input
                  type={slot ? 'radio' : 'checkbox'}
                  name="days"
                  value={day}
                  checked={days.includes(day)}
                  onChange={() => toggleDay(day)}
                  aria-label={LONG_DAYS[day]}
                />
                <span aria-hidden="true">{DAY_NAMES[day]}</span>
              </label>
            ))}
          </div>
        </FieldSet>
        <div className={styles.times}>
          <Field label="Starts" name="startTime" error={state.fieldErrors?.startTime}>
            <input
              className={inputClass}
              type="time"
              name="startTime"
              value={start}
              onChange={(e) => changeStart(e.target.value)}
            />
          </Field>
          <Field label="Ends" name="endTime" error={state.fieldErrors?.endTime}>
            <input
              className={inputClass}
              type="time"
              name="endTime"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </Field>
        </div>
        <div className={styles.lengths} role="group" aria-label="Length">
          {LENGTHS.map((l) => (
            <button
              key={l.minutes}
              type="button"
              className={styles.length}
              aria-pressed={length === l.minutes}
              onClick={() => startMin !== null && setEnd(toTime(startMin + l.minutes))}
            >
              {l.label}
            </button>
          ))}
        </div>
        <Field
          label="Room"
          name="roomId"
          error={state.fieldErrors?.roomId}
          hint={rooms.length === 0 ? 'No rooms yet. Add them under Rooms.' : undefined}
        >
          <select className={selectClass} name="roomId" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            <option value="" disabled>
              Choose…
            </option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.hasDevice ? ' · Physical Master' : ''}
              </option>
            ))}
          </select>
        </Field>
        {room?.hasDevice ? (
          <FieldSet legend="Attendance">
            <div className={styles.chips}>
              {(
                [
                  ['PHYSICAL', 'Room’s Physical Master'],
                  ['MOBILE', 'Instructor’s phone'],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className={`${styles.chip} ${styles['chip-wide']}`}>
                  <input
                    type="radio"
                    name="masterType"
                    value={value}
                    checked={mode === value}
                    onChange={() => setMode(value)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </FieldSet>
        ) : (
          <>
            <input type="hidden" name="masterType" value={effectiveMode} />
            {room && (
              <p className={styles['sheet-note']}>
                This room has no Physical Master, so the instructor’s phone broadcasts attendance.
              </p>
            )}
          </>
        )}
        <Field
          label="Instructor"
          name="instructorUserId"
          error={state.fieldErrors?.instructorUserId}
          hint={
            people.length === 0
              ? 'No active instructors yet. Invite them in Users & roles.'
              : person && !person.assigned
                ? 'Saving also assigns them to this course.'
                : undefined
          }
        >
          <select
            className={selectClass}
            name="instructorUserId"
            value={instructor}
            onChange={(e) => setInstructor(e.target.value)}
          >
            <option value="" disabled>
              Choose…
            </option>
            {sorted.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.assigned ? '' : ' (not on this course yet)'}
              </option>
            ))}
          </select>
        </Field>

        {confirmDelete ? (
          <div className={styles['sheet-confirm']} role="group" aria-label="Delete this lecture">
            <p>Delete this lecture? Its upcoming sessions are removed; past ones keep their attendance.</p>
            {deleteError && <FormError>{deleteError}</FormError>}
            <div className={dialogActionsClass}>
              <Button type="button" variant="secondary" onClick={() => setConfirmDelete(false)}>
                Keep
              </Button>
              <Button type="button" variant="destructive" disabled={deleting} onClick={remove}>
                {deleting ? 'Deleting…' : 'Delete lecture'}
              </Button>
            </div>
          </div>
        ) : (
          <div className={`${dialogActionsClass} ${styles['sheet-actions']}`}>
            {slot && (
              <Button
                type="button"
                variant="destructive"
                className={styles['sheet-delete']}
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={() => onDone()}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending
                ? 'Saving…'
                : slot
                  ? 'Save lecture'
                  : days.length > 1
                    ? `Add ${days.length} lectures`
                    : 'Add lecture'}
            </Button>
          </div>
        )}
      </form>
    </>
  );
}
