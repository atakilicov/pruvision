import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { SubmitEvidenceDto } from './dto/evidence.dto.js';
import { SubmitEvidenceResponse } from './dto/evidence.response.js';
import { EvidenceService } from './evidence.service.js';

@ApiTags('Evidence')
@ApiBearerAuth()
@Controller('me/evidence')
export class EvidenceController {
  constructor(private readonly evidence: EvidenceService) {}

  /** 1–100 observations, online or from the offline queue (UC-03, UC-04, SCN-03). One result per item. */
  @Post()
  @HttpCode(HttpStatus.OK)
  @Roles(InstitutionRole.STUDENT)
  async submit(
    @Body() dto: SubmitEvidenceDto,
  ): Promise<SubmitEvidenceResponse> {
    return SubmitEvidenceResponse.from(
      await this.evidence.submit(dto.clientSentAt, dto.items),
    );
  }
}
