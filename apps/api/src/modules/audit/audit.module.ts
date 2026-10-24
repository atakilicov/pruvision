import { Global, Module } from '@nestjs/common';
import { AuditLog } from './audit-log.js';
import { AuditController } from './audit.controller.js';
import { AuditQueries } from './audit-queries.js';
import { AuditRepository } from './audit.repository.js';

/** Append-only audit log; global because every module writes to it. */
@Global()
@Module({
  controllers: [AuditController],
  providers: [AuditLog, AuditQueries, AuditRepository],
  exports: [AuditLog, AuditQueries],
})
export class AuditModule {}
