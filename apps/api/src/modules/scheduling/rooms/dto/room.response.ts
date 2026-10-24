import type { Room } from '../../../../generated/prisma/client.js';

export class RoomResponse {
  id: string;
  name: string;
  building: string | null;
  capacity: number | null;
  createdAt: Date;
  updatedAt: Date;

  static from(room: Room): RoomResponse {
    return {
      id: room.id,
      name: room.name,
      building: room.building,
      capacity: room.capacity,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    };
  }
}

export class RoomPageResponse {
  items: RoomResponse[];
  nextCursor: string | null;
}
