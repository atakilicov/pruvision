import { IsIn, IsOptional, IsUUID } from 'class-validator';

export const SIS_PUSH_STATUSES = ['PENDING', 'DELIVERED', 'FAILED'] as const;

export class ListSisPushesQuery {
  @IsOptional()
  @IsIn(SIS_PUSH_STATUSES)
  status?: (typeof SIS_PUSH_STATUSES)[number];
}

export class ListSisSectionsQuery {
  /** A PRUVISION term; only its sections are listed. */
  @IsOptional()
  @IsUUID()
  termId?: string;
}
