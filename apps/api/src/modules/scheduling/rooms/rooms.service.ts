import { Injectable } from '@nestjs/common';
import type { Room } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import {
  CursorPage,
  toCursorPage,
} from '../../../shared/pagination/cursor-page.js';
import { isUniqueViolation } from '../../../shared/prisma/prisma-errors.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import {
  RoomData,
  RoomPageFilter,
  RoomsRepository,
} from './rooms.repository.js';

/** Rooms of the caller's institution (UC-12). */
@Injectable()
export class RoomsService {
  constructor(
    private readonly rooms: RoomsRepository,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async list(filter: RoomPageFilter): Promise<CursorPage<Room>> {
    const rows = await this.rooms.findPage(this.tenant.institutionId, filter);
    return toCursorPage(rows, filter.limit);
  }

  async get(id: string): Promise<Room> {
    const room = await this.rooms.findById(this.tenant.institutionId, id);
    if (!room) {
      throw DomainError.notFound('ROOM_NOT_FOUND', 'Room not found', { id });
    }
    return room;
  }

  async create(data: RoomData): Promise<Room> {
    try {
      return await this.rooms.create(this.tenant.institutionId, data);
    } catch (error) {
      throw nameTakenOr(error, data.name);
    }
  }

  async update(id: string, data: Partial<RoomData>): Promise<Room> {
    await this.get(id);
    try {
      return await this.rooms.update(this.tenant.institutionId, id, data);
    } catch (error) {
      throw nameTakenOr(error, data.name);
    }
  }

  async archive(id: string): Promise<void> {
    await this.get(id);
    await this.rooms.archive(this.tenant.institutionId, id, this.clock.now());
  }
}

function nameTakenOr(error: unknown, name: string | undefined): unknown {
  return isUniqueViolation(error)
    ? DomainError.conflict(
        'ROOM_NAME_TAKEN',
        'A room with this name already exists',
        { name },
      )
    : error;
}
