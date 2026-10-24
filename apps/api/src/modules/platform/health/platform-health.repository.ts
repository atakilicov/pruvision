import { Injectable } from '@nestjs/common';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class PlatformHealthRepository {
  constructor(private readonly db: Database) {}

  /** Round trip to the database. */
  async ping(): Promise<void> {
    await this.db.client.$queryRaw`SELECT 1`;
  }
}
