import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { ToBoolean } from '../../../shared/http/to-boolean.js';
import { CursorPageQuery } from '../../../shared/pagination/cursor-page.query.js';

export class ListNotificationsQuery extends CursorPageQuery {
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  unreadOnly?: boolean;
}

export class PushTokenDto {
  /** FCM registration token of this app installation. */
  @IsString()
  @Length(20, 4096)
  token: string;

  @ApiProperty({ enum: ['IOS', 'ANDROID'] })
  @IsIn(['IOS', 'ANDROID'])
  platform: 'IOS' | 'ANDROID';
}

export class DeletePushTokenDto {
  @IsString()
  @Length(20, 4096)
  token: string;
}
