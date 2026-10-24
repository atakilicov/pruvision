import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../config/environment.js';
import { IdentityModule } from '../identity/index.js';
import { InstitutionModule } from '../institution/index.js';
import { SchedulingModule } from '../scheduling/index.js';
import { NotificationDispatcher } from './notification-dispatcher.js';
import { NotificationEvents } from './notification-events.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsRepository } from './notifications.repository.js';
import { NotificationsService } from './notifications.service.js';
import { FcmPushSender, type ServiceAccount } from './push/fcm-push-sender.js';
import { LogPushSender, PushSender } from './push/push-sender.js';

/** In-app notifications and push (S07; UC-03, UC-07, UC-09, UC-15). */
@Module({
  imports: [SchedulingModule, IdentityModule, InstitutionModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationDispatcher,
    NotificationEvents,
    NotificationsRepository,
    {
      provide: PushSender,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => {
        const account = config.get('FCM_SERVICE_ACCOUNT_JSON_B64', {
          infer: true,
        });
        return account
          ? new FcmPushSender(
              JSON.parse(
                Buffer.from(account, 'base64').toString('utf8'),
              ) as ServiceAccount,
            )
          : new LogPushSender();
      },
    },
  ],
})
export class NotificationsModule {}
