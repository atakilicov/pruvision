import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../shared/auth/decorators.js';
import { FirmwareImageQuery } from './dto/firmware.dto.js';
import { FirmwareService } from './firmware.service.js';

/** Device side of OTA: the link from the `ota` message (device-protocol §3.8). */
@ApiTags('Devices')
@Public()
@Controller('firmware')
export class FirmwareDownloadController {
  constructor(private readonly firmware: FirmwareService) {}

  @Get(':releaseId/image')
  @ApiProduces('application/octet-stream')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async image(
    @Param('releaseId', ParseUUIDPipe) releaseId: string,
    @Query() query: FirmwareImageQuery,
  ): Promise<StreamableFile> {
    const { data, release } = await this.firmware.image(releaseId, query.token);
    return new StreamableFile(data, {
      type: 'application/octet-stream',
      disposition: `attachment; filename="pruvision-${release.version}.bin"`,
      length: data.length,
    });
  }
}
