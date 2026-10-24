import { Injectable } from '@nestjs/common';
import type {
  DataImportJob,
  ImportEntityType,
  ImportRow,
  ImportRowStatus,
  ImportSource,
  ImportStatus,
  Prisma,
} from '../../generated/prisma/client.js';
import { Database } from '../../shared/prisma/database.js';

const CHUNK = 500;

/** Every request-side method is scoped by `institutionId`. */
@Injectable()
export class ImportsRepository {
  constructor(private readonly db: Database) {}

  create(data: {
    institutionId: string;
    entityType: ImportEntityType;
    source: ImportSource;
    status: ImportStatus;
    fileName: string | null;
    detectedColumns: string[];
    mapping: Prisma.InputJsonObject;
    totalRows: number;
    createdByUserId: string | null;
    integrationKeyId: string | null;
    autoCommit: boolean;
  }): Promise<DataImportJob> {
    return this.db.client.dataImportJob.create({ data });
  }

  findById(institutionId: string, id: string): Promise<DataImportJob | null> {
    return this.db.client.dataImportJob.findFirst({
      where: { id, institutionId },
    });
  }

  /** Worker side: the job whatever its institution. */
  findAnyById(id: string): Promise<DataImportJob | null> {
    return this.db.client.dataImportJob.findUnique({ where: { id } });
  }

  list(institutionId: string): Promise<DataImportJob[]> {
    return this.db.client.dataImportJob.findMany({
      where: { institutionId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  update(
    id: string,
    data: Prisma.DataImportJobUncheckedUpdateInput,
  ): Promise<DataImportJob> {
    return this.db.client.dataImportJob.update({ where: { id }, data });
  }

  /** Moves the job from one of `from` to `to`; false if it was in another state. */
  async transition(
    id: string,
    from: ImportStatus[],
    to: ImportStatus,
    data: Prisma.DataImportJobUncheckedUpdateInput = {},
  ): Promise<boolean> {
    const { count } = await this.db.client.dataImportJob.updateMany({
      where: { id, status: { in: from } },
      data: { ...data, status: to },
    });
    return count === 1;
  }

  async replaceRows(
    jobId: string,
    rows: Omit<Prisma.ImportRowCreateManyInput, 'jobId'>[],
  ): Promise<void> {
    await this.db.client.importRow.deleteMany({ where: { jobId } });
    for (let i = 0; i < rows.length; i += CHUNK) {
      await this.db.client.importRow.createMany({
        data: rows.slice(i, i + CHUNK).map((r) => ({ ...r, jobId })),
      });
    }
  }

  async deleteRows(jobId: string): Promise<void> {
    await this.db.client.importRow.deleteMany({ where: { jobId } });
  }

  rowsPage(
    jobId: string,
    filter: { statuses?: ImportRowStatus[]; limit: number; cursor?: number },
  ): Promise<ImportRow[]> {
    return this.db.client.importRow.findMany({
      where: {
        jobId,
        ...(filter.statuses && { status: { in: filter.statuses } }),
        ...(filter.cursor !== undefined && {
          rowNumber: { gt: filter.cursor },
        }),
      },
      orderBy: { rowNumber: 'asc' },
      take: filter.limit + 1,
    });
  }

  validRowsAfter(jobId: string, afterRowNumber: number): Promise<ImportRow[]> {
    return this.db.client.importRow.findMany({
      where: { jobId, status: 'VALID', rowNumber: { gt: afterRowNumber } },
      orderBy: { rowNumber: 'asc' },
      take: CHUNK,
    });
  }

  async markRow(
    id: string,
    status: ImportRowStatus,
    errors?: Prisma.InputJsonArray,
  ): Promise<void> {
    await this.db.client.importRow.update({
      where: { id },
      data: { status, ...(errors && { errors }) },
    });
  }

  countRows(jobId: string, status: ImportRowStatus): Promise<number> {
    return this.db.client.importRow.count({ where: { jobId, status } });
  }
}
