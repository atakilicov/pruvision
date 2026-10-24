import { Injectable } from '@nestjs/common';
import type {
  CalendarException,
  Term,
} from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

export interface TermData {
  name: string;
  startsOn: Date;
  endsOn: Date;
}

@Injectable()
export class TermsRepository {
  constructor(private readonly db: Database) {}

  list(institutionId: string): Promise<Term[]> {
    return this.db.client.term.findMany({
      where: { institutionId },
      orderBy: { startsOn: 'desc' },
    });
  }

  findById(institutionId: string, id: string): Promise<Term | null> {
    return this.db.client.term.findFirst({ where: { id, institutionId } });
  }

  create(institutionId: string, data: TermData): Promise<Term> {
    return this.db.client.term.create({ data: { ...data, institutionId } });
  }

  update(institutionId: string, id: string, data: TermData): Promise<Term> {
    return this.db.client.term.update({ where: { id, institutionId }, data });
  }

  listExceptions(
    institutionId: string,
    termId: string,
  ): Promise<CalendarException[]> {
    return this.db.client.calendarException.findMany({
      where: { institutionId, termId },
      orderBy: { date: 'asc' },
    });
  }

  createException(
    institutionId: string,
    termId: string,
    data: { date: Date; reason: string },
  ): Promise<CalendarException> {
    return this.db.client.calendarException.create({
      data: { ...data, institutionId, termId },
    });
  }

  async deleteException(
    institutionId: string,
    termId: string,
    date: Date,
  ): Promise<boolean> {
    const { count } = await this.db.client.calendarException.deleteMany({
      where: { institutionId, termId, date },
    });
    return count === 1;
  }
}
