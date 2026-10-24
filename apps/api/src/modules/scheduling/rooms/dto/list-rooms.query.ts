import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CursorPageQuery } from '../../../../shared/pagination/cursor-page.query.js';

export class ListRoomsQuery extends CursorPageQuery {
  /** Case-insensitive search in the room name. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  q?: string;
}
