import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { SchedulingModule } from '../scheduling/index.js';
import { AttendanceController } from './attendance.controller.js';
import { EvaluationService } from './evaluation/evaluation.service.js';
import { SessionEventsHandler } from './evaluation/session-events.handler.js';
import { EvidenceController } from './evidence/evidence.controller.js';
import { EvidenceService } from './evidence/evidence.service.js';
import { MyAttendanceController } from './my-attendance.controller.js';
import { RecordsService } from './records/records.service.js';
import { EvidenceRepository } from './repositories/evidence.repository.js';
import { RecordsRepository } from './repositories/records.repository.js';
import { ReviewsRepository } from './repositories/reviews.repository.js';
import { ReviewsService } from './reviews/reviews.service.js';
import { AttendanceRetention } from './statistics/attendance-retention.js';
import { AttendanceStatistics } from './statistics/attendance-statistics.js';

/** Evidence, attendance records, the rule engine and reviews (UC-03–UC-05, UC-09; NFR-M2). */
@Module({
  imports: [SchedulingModule, IdentityModule],
  controllers: [
    EvidenceController,
    AttendanceController,
    MyAttendanceController,
  ],
  providers: [
    EvidenceService,
    EvaluationService,
    SessionEventsHandler,
    ReviewsService,
    RecordsService,
    RecordsRepository,
    EvidenceRepository,
    ReviewsRepository,
    AttendanceStatistics,
    AttendanceRetention,
  ],
  exports: [AttendanceStatistics, AttendanceRetention],
})
export class AttendanceModule {}
