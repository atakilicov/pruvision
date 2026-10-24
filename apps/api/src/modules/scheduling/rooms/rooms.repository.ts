import { Injectable } from '@nestjs/common';
import type { Room } from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

export interface RoomData {
  name: string;
  building?: string;
  capacity?: number;
}

export interface RoomPageFilter {
  limit: number;
  cursor?: string;
  q?: string;
}

/** Every query is scoped by `institutionId`; archived rooms are invisible. */
@Injectable()
export class RoomsRepository {
  constructor(private readonly db: Database) {}

  /** Returns up to `limit + 1` rows so the caller can detect a next page. */
  findPage(institutionId: string, filter: RoomPageFilter): Promise<Room[]> {
    return this.db.client.room.findMany({
      where: {
        institutionId,
        archivedAt: null,
        ...(filter.cursor && { id: { gt: filter.cursor } }),
        ...(filter.q && { name: { contains: filter.q, mode: 'insensitive' } }),
      },
      orderBy: { id: 'asc' },
      take: filter.limit + 1,
    });
  }

  findById(institutionId: string, id: string): Promise<Room | null> {
    return this.db.client.room.findFirst({
      where: { id, institutionId, archivedAt: null },
    });
  }

  findByIds(institutionId: string, ids: string[]): Promise<Room[]> {
    return this.db.client.room.findMany({
      where: { institutionId, id: { in: ids } },
    });
  }

  /** Imports match rooms by name, ignoring case. */
  findByName(institutionId: string, name: string): Promise<Room | null> {
    return this.db.client.room.findFirst({
      where: {
        institutionId,
        archivedAt: null,
        name: { equals: name, mode: 'insensitive' },
      },
    });
  }

  create(institutionId: string, data: RoomData): Promise<Room> {
    return this.db.client.room.create({ data: { ...data, institutionId } });
  }

  update(
    institutionId: string,
    id: string,
    data: Partial<RoomData>,
  ): Promise<Room> {
    return this.db.client.room.update({ where: { id, institutionId }, data });
  }

  async archive(institutionId: string, id: string, at: Date): Promise<void> {
    await this.db.client.room.update({
      where: { id, institutionId },
      data: { archivedAt: at },
    });
  }
}
