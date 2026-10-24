import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { SchedulingModule } from '../scheduling/index.js';
import { ImportWorker } from './import-worker.js';
import { ImportsController } from './imports.controller.js';
import { ImportsRepository } from './imports.repository.js';
import { ImportsService } from './imports.service.js';
import { IntegrationImportsController } from './integration-imports.controller.js';
import { IntegrationKeyGuard } from './integration-key.guard.js';
import { RowResolver } from './validation/row-resolver.js';

/** Institutional data import from files and integrations (UC-13, SCN-06, NFR-E1). */
@Module({
  imports: [IdentityModule, SchedulingModule],
  controllers: [ImportsController, IntegrationImportsController],
  providers: [
    ImportsService,
    ImportWorker,
    ImportsRepository,
    RowResolver,
    IntegrationKeyGuard,
  ],
})
export class ImportModule {}
