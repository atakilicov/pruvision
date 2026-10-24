import type { EnrollmentView } from '../enrollments.service.js';

export class EnrollmentResponse {
  studentUserId: string;
  fullName: string;
  memberNumber: string | null;
  status: 'ENROLLED' | 'WITHDRAWN';
  enrolledAt: Date;
  withdrawnAt: Date | null;

  static from({ enrollment, student }: EnrollmentView): EnrollmentResponse {
    return {
      studentUserId: enrollment.studentUserId,
      fullName: student?.fullName ?? '',
      memberNumber: student?.memberNumber ?? null,
      status: enrollment.status,
      enrolledAt: enrollment.enrolledAt,
      withdrawnAt: enrollment.withdrawnAt,
    };
  }
}

export class EnrollmentPageResponse {
  items: EnrollmentResponse[];
  nextCursor: string | null;
}
