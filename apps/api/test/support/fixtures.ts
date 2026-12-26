import { randomUUID } from 'node:crypto';
import type {
  InstitutionRole,
  PlatformRole,
} from '../../src/generated/prisma/client.js';
import { PasswordHasher } from '../../src/modules/identity/password-hasher.js';
import type { PrismaService } from '../../src/shared/prisma/prisma.service.js';

export const PASSWORD = 'Correct-Horse-42';
let passwordHash: Promise<string> | undefined;

/** Creates isolated test data; every name is unique per call. */
export class Fixtures {
  readonly institutionIds: string[] = [];
  readonly emails: string[] = [];

  constructor(private readonly prisma: PrismaService) {}

  async institution(
    name = 'Test University',
    status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE',
  ) {
    const institution = await this.prisma.institution.create({
      data: { name, slug: `test-${randomUUID()}`, status },
    });
    this.institutionIds.push(institution.id);
    return institution;
  }

  async user(options: {
    memberships?: {
      institutionId: string;
      roles: InstitutionRole[];
      status?: 'ACTIVE' | 'INACTIVE' | 'INVITED';
    }[];
    platformRoles?: PlatformRole[];
    fullName?: string;
  }) {
    passwordHash ??= new PasswordHasher().hash(PASSWORD);
    const email = `user-${randomUUID()}@test.local`;
    this.emails.push(email);
    const user = await this.prisma.userAccount.create({
      data: {
        email,
        fullName: options.fullName ?? 'Test User',
        passwordHash: await passwordHash,
        memberships: {
          create: (options.memberships ?? []).map((m) => ({
            institutionId: m.institutionId,
            roles: m.roles,
            status: m.status ?? 'ACTIVE',
          })),
        },
        platformRoles: {
          create: (options.platformRoles ?? []).map((role) => ({ role })),
        },
      },
    });
    return { id: user.id, email };
  }

  /** Remembers accounts created by the API (e.g. invitations) for cleanup. */
  track(email: string): void {
    this.emails.push(email);
  }

  async cleanUp(): Promise<void> {
    const users = await this.prisma.userAccount.findMany({
      where: { email: { in: this.emails } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    const inInstitutions = { institutionId: { in: this.institutionIds } };
    const devices = { device: inInstitutions };
    await this.prisma.$transaction([
      this.prisma.sisPush.deleteMany({ where: inInstitutions }),
      this.prisma.sisSyncRun.deleteMany({ where: inInstitutions }),
      this.prisma.sisEnrolment.deleteMany({ where: inInstitutions }),
      this.prisma.sisTermLink.deleteMany({ where: inInstitutions }),
      this.prisma.sisConnection.deleteMany({ where: inInstitutions }),
      this.prisma.importRow.deleteMany({ where: { job: inInstitutions } }),
      this.prisma.dataImportJob.deleteMany({ where: inInstitutions }),
      this.prisma.integrationApiKey.deleteMany({ where: inInstitutions }),
      this.prisma.reportExport.deleteMany({ where: inInstitutions }),
      this.prisma.retentionRun.deleteMany({ where: inInstitutions }),
      this.prisma.notification.deleteMany({ where: inInstitutions }),
      this.prisma.pushToken.deleteMany({ where: { userId: { in: userIds } } }),
      this.prisma.deviceAlert.deleteMany({ where: inInstitutions }),
      this.prisma.deviceCommand.deleteMany({ where: devices }),
      this.prisma.deviceConfig.deleteMany({ where: devices }),
      this.prisma.deviceCertificate.deleteMany({ where: devices }),
      this.prisma.physicalMaster.deleteMany({ where: inInstitutions }),
      this.prisma.attendanceEvidence.deleteMany({ where: inInstitutions }),
      this.prisma.attendanceReview.deleteMany({ where: inInstitutions }),
      this.prisma.attendanceRecord.deleteMany({ where: inInstitutions }),
      this.prisma.outboxEvent.deleteMany({ where: inInstitutions }),
      this.prisma.attendanceSession.deleteMany({ where: inInstitutions }),
      this.prisma.timetableSlot.deleteMany({ where: inInstitutions }),
      this.prisma.enrollment.deleteMany({ where: inInstitutions }),
      this.prisma.course.deleteMany({ where: inInstitutions }),
      this.prisma.term.deleteMany({ where: inInstitutions }),
      this.prisma.room.deleteMany({ where: inInstitutions }),
      this.prisma.policyVersion.deleteMany({ where: inInstitutions }),
      this.prisma.auditEntry.deleteMany({
        where: { institutionId: { in: this.institutionIds } },
      }),
      this.prisma.auditEntry.deleteMany({
        where: { actorId: { in: userIds } },
      }),
      this.prisma.refreshToken.deleteMany({
        where: { userId: { in: userIds } },
      }),
      this.prisma.studentDeviceBinding.deleteMany({
        where: { userId: { in: userIds } },
      }),
      this.prisma.passwordReset.deleteMany({
        where: { userId: { in: userIds } },
      }),
      this.prisma.invitation.deleteMany({
        where: { institutionId: { in: this.institutionIds } },
      }),
      this.prisma.invitation.deleteMany({
        where: { email: { in: this.emails } },
      }),
      this.prisma.membership.deleteMany({ where: { userId: { in: userIds } } }),
      this.prisma.platformRoleAssignment.deleteMany({
        where: { userId: { in: userIds } },
      }),
      this.prisma.userAccount.deleteMany({ where: { id: { in: userIds } } }),
      this.prisma.institutionSettings.deleteMany({ where: inInstitutions }),
      this.prisma.institution.deleteMany({
        where: { id: { in: this.institutionIds } },
      }),
    ]);
  }
}
