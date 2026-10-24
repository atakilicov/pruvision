import { Injectable } from '@nestjs/common';
import { Database } from '../../../../shared/prisma/database.js';
import { AttendanceSession } from '../domain/attendance-session.js';
import {
  SESSION_AGGREGATE,
  toSessionColumns,
  toSessionProps,
} from './session.mapper.js';
import {
  NewScheduledSession,
  SessionRepository,
} from './session.repository.js';

@Injectable()
export class SessionPrismaRepository extends SessionRepository {
  constructor(private readonly db: Database) {
    super();
  }

  async findById(
    institutionId: string,
    id: string,
  ): Promise<AttendanceSession | null> {
    const row = await this.db.client.attendanceSession.findFirst({
      where: { id, institutionId },
      ...SESSION_AGGREGATE,
    });
    return row && AttendanceSession.restore(toSessionProps(row));
  }

  async save(session: AttendanceSession): Promise<boolean> {
    const props = session.toProps();
    const { count } = await this.db.client.attendanceSession.updateMany({
      where: {
        id: props.id,
        institutionId: props.institutionId,
        version: props.version,
      },
      data: { ...toSessionColumns(props), version: { increment: 1 } },
    });
    if (count === 0) return false;

    // Windows keep their IDs (evidence refers to them); upsert by index.
    for (const w of props.windows) {
      await this.db.client.verificationWindow.upsert({
        where: { sessionId_index: { sessionId: props.id, index: w.index } },
        create: {
          sessionId: props.id,
          index: w.index,
          startsAt: w.startsAt,
          endsAt: w.endsAt,
        },
        update: { startsAt: w.startsAt, endsAt: w.endsAt },
      });
    }
    await this.db.client.verificationWindow.deleteMany({
      where: {
        sessionId: props.id,
        index: { notIn: props.windows.map((w) => w.index) },
      },
    });
    await this.db.client.sessionPause.deleteMany({
      where: { sessionId: props.id },
    });
    await this.db.client.sessionPause.createMany({
      data: props.pauses.map((p) => ({ sessionId: props.id, ...p })),
    });
    return true;
  }

  async existingSlotStarts(slotIds: string[]): Promise<Set<string>> {
    const rows = await this.db.client.attendanceSession.findMany({
      where: { slotId: { in: slotIds } },
      select: { slotId: true, startsAt: true },
    });
    return new Set(rows.map((r) => `${r.slotId}|${r.startsAt.toISOString()}`));
  }

  async createScheduled(sessions: NewScheduledSession[]): Promise<number> {
    const { count } = await this.db.client.attendanceSession.createMany({
      data: sessions,
      skipDuplicates: true,
    });
    return count;
  }

  async deleteUpcoming(slotId: string, after: Date): Promise<number> {
    // A SCHEDULED session has no windows, pauses or records yet.
    const { count } = await this.db.client.attendanceSession.deleteMany({
      where: { slotId, state: 'SCHEDULED', endsAt: { gt: after } },
    });
    return count;
  }
}
