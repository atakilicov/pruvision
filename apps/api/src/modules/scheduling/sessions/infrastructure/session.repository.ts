import type {
  AttendanceSession,
  MasterType,
} from '../domain/attendance-session.js';

export interface NewScheduledSession {
  institutionId: string;
  courseId: string;
  roomId: string;
  slotId: string;
  instructorUserId: string;
  startsAt: Date;
  endsAt: Date;
  masterType: MasterType;
  /** Already encrypted (`SecretBox.seal`). */
  identifierSecret: Uint8Array<ArrayBuffer>;
}

/** Port for loading and saving the session aggregate. */
export abstract class SessionRepository {
  abstract findById(
    institutionId: string,
    id: string,
  ): Promise<AttendanceSession | null>;

  /**
   * Saves the aggregate if nobody changed it since it was loaded. Returns false
   * on a concurrent change. Call inside a transaction.
   */
  abstract save(session: AttendanceSession): Promise<boolean>;

  /** Start times of existing sessions per slot, as `slotId|ISO`. */
  abstract existingSlotStarts(slotIds: string[]): Promise<Set<string>>;

  abstract createScheduled(sessions: NewScheduledSession[]): Promise<number>;

  /** Deletes the slot's sessions that are still SCHEDULED and end after `after` (not started yet). */
  abstract deleteUpcoming(slotId: string, after: Date): Promise<number>;
}
