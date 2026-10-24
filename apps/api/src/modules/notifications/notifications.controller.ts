import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../shared/auth/decorators.js';
import { InstitutionRole } from '../../shared/auth/roles.js';
import { mapPage } from '../../shared/pagination/cursor-page.js';
import {
  DeletePushTokenDto,
  ListNotificationsQuery,
  PushTokenDto,
} from './dto/notification.dto.js';
import {
  NotificationPageResponse,
  NotificationResponse,
  UnreadCountResponse,
} from './dto/notification.response.js';
import { NotificationsService } from './notifications.service.js';

const { INSTITUTION_ADMIN, INSTRUCTOR, STUDENT } = InstitutionRole;

@ApiTags('Notifications')
@ApiBearerAuth()
@Roles(INSTITUTION_ADMIN, INSTRUCTOR, STUDENT)
@Controller('me')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** Newest first (S07). */
  @Get('notifications')
  async list(
    @Query() query: ListNotificationsQuery,
  ): Promise<NotificationPageResponse> {
    return mapPage(
      await this.notifications.list(query),
      NotificationResponse.from,
    );
  }

  @Get('notifications/unread-count')
  async unreadCount(): Promise<UnreadCountResponse> {
    return { unread: await this.notifications.unreadCount() };
  }

  @Post('notifications/:id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async markRead(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.notifications.markRead(id);
  }

  @Post('notifications/read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async markAllRead(): Promise<void> {
    await this.notifications.markAllRead();
  }

  /** Registers this app installation for push (content-free, NFR-L2). */
  @Put('push-token')
  @HttpCode(HttpStatus.NO_CONTENT)
  async savePushToken(@Body() dto: PushTokenDto): Promise<void> {
    await this.notifications.savePushToken(dto.token, dto.platform);
  }

  /** Call on sign-out so the phone stops receiving this user's push messages. */
  @Delete('push-token')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deletePushToken(@Body() dto: DeletePushTokenDto): Promise<void> {
    await this.notifications.deletePushToken(dto.token);
  }
}
