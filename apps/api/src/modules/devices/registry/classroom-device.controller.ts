import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import {
  ClassroomDeviceService,
  type ClassroomCommand,
} from './classroom-device.service.js';
import { ClassroomDeviceResponse } from './dto/device.response.js';

const COMMANDS: ClassroomCommand[] = ['resync', 'reboot', 'identify'];

/**
 * I10: the Physical Master in a session's room, for the session's instructor.
 * 404 NO_DEVICE_IN_ROOM when the room has none; 409 once the session is over.
 */
@ApiTags('Sessions')
@ApiBearerAuth()
@Roles(InstitutionRole.INSTITUTION_ADMIN, InstitutionRole.INSTRUCTOR)
@Controller('sessions/:id/device')
export class ClassroomDeviceController {
  constructor(private readonly classroom: ClassroomDeviceService) {}

  @Get()
  async get(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ClassroomDeviceResponse> {
    return ClassroomDeviceResponse.from(await this.classroom.get(id));
  }

  /**
   * `resync` sends schedule, configuration and time again; `identify` flashes
   * the display for 30 s; `reboot` restarts it. `identify` and `reboot` need a
   * reporting device (409 DEVICE_NOT_REPORTING).
   */
  @Post('commands/:command')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiParam({ name: 'command', enum: COMMANDS })
  send(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('command') command: string,
  ): Promise<{ commandId: string }> {
    if (!COMMANDS.includes(command as ClassroomCommand)) {
      throw DomainError.notFound('COMMAND_NOT_FOUND', 'Unknown command', {
        command,
      });
    }
    return this.classroom.send(id, command as ClassroomCommand);
  }
}
