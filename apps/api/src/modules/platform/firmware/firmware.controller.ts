import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { PlatformRoles } from '../../../shared/auth/decorators.js';
import { PlatformRole } from '../../../shared/auth/roles.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { StartRolloutDto, UploadFirmwareDto } from './dto/firmware.dto.js';
import {
  FirmwareReleaseResponse,
  FirmwareRolloutResponse,
} from './dto/firmware.response.js';
import { FirmwareService } from './firmware.service.js';

/** ESP32-C3 OTA partitions hold about 1.9 MB; leave room for growth. */
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

@ApiTags('Platform')
@ApiBearerAuth()
@PlatformRoles(PlatformRole.SYSTEM_ADMIN)
@Controller('platform')
export class FirmwareController {
  constructor(private readonly firmware: FirmwareService) {}

  /** UC-18 step 3 (P03): upload a signed image; the SHA-256 is checked. */
  @Post('firmware-releases')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['version', 'sha256', 'signature', 'image'],
      properties: {
        version: { type: 'string', example: '1.2.0' },
        sha256: { type: 'string' },
        signature: { type: 'string', description: 'Base64' },
        notes: { type: 'string' },
        image: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('image', { limits: { fileSize: MAX_IMAGE_BYTES } }),
  )
  async upload(
    @Body() dto: UploadFirmwareDto,
    @UploadedFile() image?: { buffer: Buffer },
  ): Promise<FirmwareReleaseResponse> {
    if (!image) {
      throw DomainError.invalid(
        'IMAGE_REQUIRED',
        'Attach the image as "image"',
      );
    }
    const release = await this.firmware.upload({ ...dto, image: image.buffer });
    return FirmwareReleaseResponse.from({ ...release, rollouts: [] });
  }

  @Get('firmware-releases')
  async releases(): Promise<FirmwareReleaseResponse[]> {
    return (await this.firmware.releases()).map(FirmwareReleaseResponse.from);
  }

  /** Step 3: the pilot group gets the update offer over MQTT. */
  @Post('firmware-rollouts')
  async start(@Body() dto: StartRolloutDto): Promise<FirmwareRolloutResponse> {
    return FirmwareRolloutResponse.from(
      await this.firmware.startRollout(dto.releaseId, dto.deviceIds),
    );
  }

  /** Step 4 / 4a: result per device. */
  @Get('firmware-rollouts/:id')
  async rollout(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<FirmwareRolloutResponse> {
    return FirmwareRolloutResponse.from(await this.firmware.rollout(id));
  }
}
