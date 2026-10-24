import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export class CreateRoomDto {
  /** Unique within the institution, e.g. "B-204". */
  @IsString()
  @Length(1, 64)
  name: string;

  @IsOptional()
  @IsString()
  @Length(1, 64)
  building?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2000)
  capacity?: number;
}
