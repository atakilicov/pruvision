import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { EvidenceRepository } from '../repositories/evidence.repository.js';
import { RecordsRepository } from '../repositories/records.repository.js';

export interface RetentionCutoffs {
  /** Evidence of sessions before this instant is deleted. */
  evidenceBefore: Date;
  /** Records of sessions before this instant are anonymised (not later than evidenceBefore). */
  recordsBefore: Date;
}

export interface RetentionOutcome {
  evidenceDeleted: number;
  recordsAnonymised: number;
  /** Records past a cutoff that are kept because their review is open (UC-17 4a). */
  postponed: number;
}

/** UC-17 / NFR-L1: removes personal attendance data past the institution's retention periods. */
@Injectable()
export class AttendanceRetention {
  constructor(
    private readonly records: RecordsRepository,
    private readonly evidence: EvidenceRepository,
  ) {}

  @Transactional()
  async apply(
    institutionId: string,
    cutoffs: RetentionCutoffs,
    now: Date,
  ): Promise<RetentionOutcome> {
    const evidenceDeleted = await this.evidence.deleteBefore(
      institutionId,
      cutoffs.evidenceBefore,
    );
    const recordsAnonymised = await this.records.anonymiseBefore(
      institutionId,
      cutoffs.recordsBefore,
      now,
    );
    const postponed = await this.records.countUnderReviewBefore(
      institutionId,
      cutoffs.evidenceBefore,
    );
    return { evidenceDeleted, recordsAnonymised, postponed };
  }
}
