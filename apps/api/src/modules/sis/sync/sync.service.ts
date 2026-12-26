import { Injectable } from '@nestjs/common';
import type { SisSyncRun } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { SisRepository } from '../repositories/sis.repository.js';
import { SyncRunner } from './sync-runner.js';

/** "Sync now", confirmation and run history for the admin (api-design §6.10). */
@Injectable()
export class SyncService {
  constructor(
    private readonly runner: SyncRunner,
    private readonly repository: SisRepository,
    private readonly tenant: TenantContext,
  ) {}

  start(): Promise<SisSyncRun> {
    return this.runner.start(
      this.tenant.institutionId,
      'MANUAL',
      this.tenant.user.userId,
    );
  }

  confirm(runId: string): Promise<SisSyncRun> {
    return this.runner.start(
      this.tenant.institutionId,
      'MANUAL',
      this.tenant.user.userId,
      runId,
    );
  }

  list(): Promise<SisSyncRun[]> {
    return this.repository.listRuns(this.tenant.institutionId, 30);
  }

  async get(id: string): Promise<SisSyncRun> {
    const run = await this.repository.findRun(this.tenant.institutionId, id);
    if (!run) {
      throw DomainError.notFound('SIS_RUN_NOT_FOUND', 'Run not found', { id });
    }
    return run;
  }
}
