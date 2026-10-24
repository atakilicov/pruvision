import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import {
  CreateTimetableSlotDto,
  UpdateTimetableSlotDto,
} from './dto/timetable-slot.dto.js';
import {
  SavedSlotResponse,
  TimetableSlotResponse,
} from './dto/timetable-slot.response.js';
import { TimetableService } from './timetable.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR } = InstitutionRole;

@ApiTags('Timetable')
@ApiBearerAuth()
@Controller('courses/:courseId/timetable-slots')
export class TimetableController {
  constructor(private readonly timetable: TimetableService) {}

  @Get()
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async list(
    @Param('courseId', ParseUUIDPipe) courseId: string,
  ): Promise<TimetableSlotResponse[]> {
    return (await this.timetable.list(courseId)).map(
      TimetableSlotResponse.from,
    );
  }

  /** Overlaps with another slot of the term in the same room or for the same instructor → 409 SCHEDULE_CONFLICT. */
  @Post()
  @Roles(INSTITUTION_ADMIN)
  async create(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: CreateTimetableSlotDto,
  ): Promise<SavedSlotResponse> {
    return SavedSlotResponse.fromSaved(
      await this.timetable.create(courseId, dto),
    );
  }

  @Patch(':slotId')
  @Roles(INSTITUTION_ADMIN)
  async update(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('slotId', ParseUUIDPipe) slotId: string,
    @Body() dto: UpdateTimetableSlotDto,
  ): Promise<SavedSlotResponse> {
    return SavedSlotResponse.fromSaved(
      await this.timetable.update(courseId, slotId, dto),
    );
  }

  @Delete(':slotId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(INSTITUTION_ADMIN)
  async delete(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Param('slotId', ParseUUIDPipe) slotId: string,
  ): Promise<void> {
    await this.timetable.delete(courseId, slotId);
  }
}
