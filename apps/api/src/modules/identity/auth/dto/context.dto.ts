import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, IsUUID, Length, ValidateIf } from 'class-validator';
import type { ContextChoice } from '../../domain/login-context.js';

const SCOPES = ['INSTITUTION', 'PLATFORM'] as const;

export class ContextChoiceDto {
  @ApiProperty({ enum: SCOPES })
  @IsIn(SCOPES)
  scope: (typeof SCOPES)[number];

  /** Required when scope is INSTITUTION. */
  @ValidateIf((dto: ContextChoiceDto) => dto.scope === 'INSTITUTION')
  @IsUUID()
  institutionId?: string;

  toChoice(): ContextChoice {
    return this.scope === 'PLATFORM'
      ? { scope: 'PLATFORM' }
      : { scope: 'INSTITUTION', institutionId: this.institutionId as string };
  }
}

export class SelectContextDto extends ContextChoiceDto {
  @IsString()
  @Length(20, 2048)
  selectionToken: string;
}

export class SwitchContextDto extends ContextChoiceDto {
  @IsString()
  @Length(20, 200)
  refreshToken: string;
}
