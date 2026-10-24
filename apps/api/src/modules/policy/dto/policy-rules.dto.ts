import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/** Course policy (UC-08). Range and limit rules are checked by the domain. */
export class PolicyRulesDto {
  /** Number of verification windows per session. */
  @IsInt()
  windowCount: number;

  /** Windows with valid evidence needed for VERIFIED. */
  @IsInt()
  requiredCount: number;

  /** Minutes before and after a window in which evidence is still accepted. */
  @IsInt()
  toleranceMinutes: number;

  /** Whether QR/NFC additional evidence may be enabled for sessions (UC-04). */
  @IsBoolean()
  additionalEvidenceAllowed: boolean;
}

export class InstructorLimitsDto {
  @IsInt()
  windowCountMin: number;

  @IsInt()
  windowCountMax: number;

  @IsInt()
  toleranceMinutesMax: number;
}

/** Institution default policy (UC-16). */
export class InstitutionPolicyDto extends PolicyRulesDto {
  /** Between 0 and 1; reports highlight students below it. */
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(1)
  minAttendanceRatio: number;

  @ValidateNested()
  @Type(() => InstructorLimitsDto)
  limits: InstructorLimitsDto;
}
