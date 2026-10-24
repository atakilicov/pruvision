import { Injectable } from '@nestjs/common';
import type { AuditEntry } from '../../generated/prisma/client.js';
import {
  CursorPage,
  toCursorPage,
} from '../../shared/pagination/cursor-page.js';
import { AuditRepository, type AuditFilter } from './audit.repository.js';

/** Read side of the audit log (NFR-S5): tenant entries, or platform entries with `null`. */
@Injectable()
export class AuditQueries {
  constructor(private readonly audit: AuditRepository) {}

  async page(
    institutionId: string | null,
    filter: AuditFilter,
  ): Promise<CursorPage<AuditEntry>> {
    return toCursorPage(
      await this.audit.findPage(institutionId, filter),
      filter.limit,
    );
  }
}
