import { IsString, Length } from 'class-validator';

export class CreateApiKeyDto {
  /** e.g. "OBS nightly sync" */
  @IsString()
  @Length(1, 80)
  name: string;
}
