import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { RoomTimetableQuery } from './dto/timetable-slot.dto.js';
import { RoomSlotResponse } from './dto/timetable-slot.response.js';
import { TimetableService } from './timetable.service.js';

@ApiTags('Timetable')
@ApiBearerAuth()
@Controller('rooms/:roomId/timetable')
export class RoomTimetableController {
  constructor(private readonly timetable: TimetableService) {}

  /** W04: the room's weekly timetable across courses. */
  @Get()
  @Roles(InstitutionRole.INSTITUTION_ADMIN)
  async list(
    @Param('roomId', ParseUUIDPipe) roomId: string,
    @Query() query: RoomTimetableQuery,
  ): Promise<RoomSlotResponse[]> {
    return (await this.timetable.roomTimetable(roomId, query.termId)).map(
      RoomSlotResponse.fromRoomSlot,
    );
  }
}
