import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/index.js';
import { IdentityModule } from '../identity/index.js';
import { InstitutionModule } from '../institution/index.js';
import { SchedulingModule } from '../scheduling/index.js';
import { SisClient } from './client/sis-client.js';
import { ConnectionService } from './connection.service.js';
import { Connections } from './connections.js';
import { PushDispatcher } from './push/push-dispatcher.js';
import { PushEventsHandler } from './push/push-events.handler.js';
import { PushesService } from './push/pushes.service.js';
import { PushRepository } from './repositories/push.repository.js';
import { SisRepository } from './repositories/sis.repository.js';
import { SectionsService } from './sections.service.js';
import { SisController } from './sis.controller.js';
import { CourseWriter } from './sync/course-writer.js';
import { SisSync } from './sync/sis-sync.js';
import { SyncRunner } from './sync/sync-runner.js';
import { SyncService } from './sync/sync.service.js';

/**
 * Connection to a student information system (first: EduMetrics): catalogue
 * synchronisation, section links and the attendance push (sdd/sis-integration.md).
 */
@Module({
  imports: [
    IdentityModule,
    InstitutionModule,
    SchedulingModule,
    AttendanceModule,
  ],
  controllers: [SisController],
  providers: [
    SisClient,
    Connections,
    ConnectionService,
    SisRepository,
    PushRepository,
    SisSync,
    CourseWriter,
    SyncRunner,
    SyncService,
    SectionsService,
    PushEventsHandler,
    PushDispatcher,
    PushesService,
  ],
})
export class SisModule {}
