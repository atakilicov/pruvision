/** Events published by the scheduling module through the outbox. */
export const SESSION_STARTED = 'scheduling.SessionStarted';
export const SESSION_ENDED = 'scheduling.SessionEnded';

export interface SessionStartedEvent {
  sessionId: string;
  courseId: string;
  startedAt: string;
}

export interface SessionEndedEvent {
  sessionId: string;
  courseId: string;
  endedAt: string;
}

/** Any session command; Physical Masters in these rooms need a new schedule. */
export const SESSION_CHANGED = 'scheduling.SessionChanged';
export const SESSIONS_GENERATED = 'scheduling.SessionsGenerated';

export interface SessionChangedEvent {
  sessionId: string;
  /** The room before and after the change (one entry if it did not change). */
  roomIds: string[];
}

export interface SessionsGeneratedEvent {
  termId: string;
  roomIds: string[];
}

export const SESSION_CANCELLED = 'scheduling.SessionCancelled';
export const SESSION_MOVED = 'scheduling.SessionMoved';

export interface SessionCancelledEvent {
  sessionId: string;
  courseId: string;
  startsAt: string;
  reason: string;
  /**
   * The lecture was already over: it was never held, and the session is only
   * being closed. Nobody has to be told not to come.
   */
  afterTheFact?: boolean;
}

/** The room of a session that has not started changed (UC-07). */
export interface SessionMovedEvent {
  sessionId: string;
  courseId: string;
  startsAt: string;
  roomId: string;
}
