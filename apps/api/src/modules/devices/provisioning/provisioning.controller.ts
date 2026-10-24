import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../../shared/auth/decorators.js';
import { AuthRateLimit } from '../../../shared/http/rate-limit.js';
import { EnrolDeviceDto, PollEnrolmentDto } from './dto/provisioning.dto.js';
import {
  EnrolmentResponse,
  PollResultResponse,
} from './dto/provisioning.response.js';
import { ProvisioningService } from './provisioning.service.js';

/** Called by Physical Masters in Provisioning (api-design §7.5); no user token. */
@ApiTags('Device provisioning')
@Public()
@AuthRateLimit()
@Controller('device-provisioning/enrolments')
export class ProvisioningController {
  constructor(private readonly provisioning: ProvisioningService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  enrol(@Body() dto: EnrolDeviceDto): Promise<EnrolmentResponse> {
    return this.provisioning.enrol(dto);
  }

  /** 202 while waiting for the admin, 200 with the certificate after the claim. */
  @Post(':serialNumber/poll')
  async poll(
    @Param('serialNumber') serialNumber: string,
    @Body() dto: PollEnrolmentDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PollResultResponse> {
    const result = await this.provisioning.poll(serialNumber, dto.pairingCode);
    response.status(
      result.status === 'PENDING' ? HttpStatus.ACCEPTED : HttpStatus.OK,
    );
    return result;
  }
}
