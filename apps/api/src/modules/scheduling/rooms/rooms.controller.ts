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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { mapPage } from '../../../shared/pagination/cursor-page.js';
import { CreateRoomDto } from './dto/create-room.dto.js';
import { ListRoomsQuery } from './dto/list-rooms.query.js';
import { RoomPageResponse, RoomResponse } from './dto/room.response.js';
import { UpdateRoomDto } from './dto/update-room.dto.js';
import { RoomsService } from './rooms.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR } = InstitutionRole;

@ApiTags('Rooms')
@ApiBearerAuth()
@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async list(@Query() query: ListRoomsQuery): Promise<RoomPageResponse> {
    return mapPage(await this.rooms.list(query), RoomResponse.from);
  }

  @Get(':id')
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<RoomResponse> {
    return RoomResponse.from(await this.rooms.get(id));
  }

  @Post()
  @Roles(INSTITUTION_ADMIN)
  async create(@Body() dto: CreateRoomDto): Promise<RoomResponse> {
    return RoomResponse.from(await this.rooms.create(dto));
  }

  @Patch(':id')
  @Roles(INSTITUTION_ADMIN)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoomDto,
  ): Promise<RoomResponse> {
    return RoomResponse.from(await this.rooms.update(id, dto));
  }

  /** Archives the room; past sessions keep their reference. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(INSTITUTION_ADMIN)
  async archive(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.rooms.archive(id);
  }
}
