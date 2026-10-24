import { Injectable } from '@nestjs/common';
import type { ReviewDecision } from '../../../generated/prisma/client.js';
import { Database } from '../../../shared/prisma/database.js';

@Injectable()
export class ReviewsRepository {
  constructor(private readonly db: Database) {}

  async create(data: {
    institutionId: string;
    recordId: string;
    reviewerUserId: string;
    decision: ReviewDecision;
    reason: string;
  }): Promise<void> {
    await this.db.client.attendanceReview.create({ data });
  }
}
