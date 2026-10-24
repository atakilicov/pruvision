import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/index.js';
import { AuditModule } from '../audit/index.js';
import { DevicesModule } from '../devices/index.js';
import { IdentityModule } from '../identity/index.js';
import { InstitutionModule } from '../institution/index.js';
import { PolicyModule } from '../policy/index.js';
import { SchedulingModule } from '../scheduling/index.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { DashboardService } from './dashboard/dashboard.service.js';
import { ExportsController } from './exports/exports.controller.js';
import { ExportsRepository } from './exports/exports.repository.js';
import { ExportsService } from './exports/exports.service.js';
import { ReportBuilder } from './reports/report-builder.js';
import { ReportsController } from './reports/reports.controller.js';
import { ReportsService } from './reports/reports.service.js';
import { RetentionJob } from './retention/retention-job.js';
import { RetentionRunsRepository } from './retention/retention-runs.repository.js';
import { RetentionController } from './retention/retention.controller.js';

/** Reports, exports, the W02 dashboard and the retention job (UC-10, UC-17, NFR-E4, NFR-L1). */
@Module({
  imports: [
    SchedulingModule,
    AttendanceModule,
    IdentityModule,
    InstitutionModule,
    PolicyModule,
    DevicesModule,
    AuditModule,
  ],
  controllers: [
    ReportsController,
    ExportsController,
    DashboardController,
    RetentionController,
  ],
  providers: [
    ReportBuilder,
    ReportsService,
    ExportsService,
    ExportsRepository,
    DashboardService,
    RetentionJob,
    RetentionRunsRepository,
  ],
})
export class ReportingModule {}
