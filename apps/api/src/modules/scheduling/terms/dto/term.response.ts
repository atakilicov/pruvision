import type {
  CalendarException,
  Term,
} from '../../../../generated/prisma/client.js';
import { formatDateOnly } from '../../../../shared/time/date-only.js';

export class TermResponse {
  id: string;
  name: string;
  /** YYYY-MM-DD */
  startsOn: string;
  /** YYYY-MM-DD */
  endsOn: string;
  createdAt: Date;
  updatedAt: Date;

  static from(term: Term): TermResponse {
    return {
      id: term.id,
      name: term.name,
      startsOn: formatDateOnly(term.startsOn),
      endsOn: formatDateOnly(term.endsOn),
      createdAt: term.createdAt,
      updatedAt: term.updatedAt,
    };
  }
}

export class CalendarExceptionResponse {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  reason: string;

  static from(exception: CalendarException): CalendarExceptionResponse {
    return {
      id: exception.id,
      date: formatDateOnly(exception.date),
      reason: exception.reason,
    };
  }
}
