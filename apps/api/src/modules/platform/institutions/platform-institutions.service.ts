import { Injectable } from '@nestjs/common';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import type { AuditActor } from '../../audit/index.js';
import { DeviceFirmware } from '../../devices/index.js';
import { MemberDirectory, MemberImport } from '../../identity/index.js';
import {
  InstitutionAdministration,
  type InstitutionRecord,
} from '../../institution/index.js';
import { slugify } from '../domain/platform-rules.js';

export interface InstitutionOverview extends InstitutionRecord {
  /** Members who are not deactivated. */
  members: number;
  devices: number;
  /** Active Institution Admins, by name. */
  admins: string[];
}

export interface FirstAdmin {
  email: string;
  fullName: string;
}

/** UC-19 steps 1–3: the Superadmin's institution list and tenant lifecycle. */
@Injectable()
export class PlatformInstitutionsService {
  constructor(
    private readonly administration: InstitutionAdministration,
    private readonly members: MemberDirectory,
    private readonly memberImport: MemberImport,
    private readonly devices: DeviceFirmware,
    private readonly tenant: TenantContext,
  ) {}

  async list(): Promise<InstitutionOverview[]> {
    const [institutions, memberCounts, fleet] = await Promise.all([
      this.administration.list(),
      this.members.countsByInstitution(),
      this.devices.fleet(),
    ]);
    return Promise.all(
      institutions.map((i) => this.overview(i, memberCounts, fleet)),
    );
  }

  async get(id: string): Promise<InstitutionOverview> {
    const [institution, memberCounts, fleet] = await Promise.all([
      this.administration.get(id),
      this.members.countsByInstitution(),
      this.devices.fleet({ institutionId: id }),
    ]);
    return this.overview(institution, memberCounts, fleet);
  }

  /** Step 3: an isolated tenant, and the invitation of its first admin. */
  async create(input: {
    name: string;
    slug?: string;
    defaultLocale?: 'TR' | 'EN';
    timeZone?: string;
    firstAdmin: FirstAdmin;
  }): Promise<InstitutionOverview> {
    const institution = await this.administration.create(this.actor(), {
      name: input.name,
      slug: input.slug ?? slugify(input.name),
      defaultLocale: input.defaultLocale ?? 'TR',
      timeZone: input.timeZone ?? 'Europe/Istanbul',
    });
    await this.appointAdmin(institution.id, input.firstAdmin);
    return this.get(institution.id);
  }

  async rename(id: string, name: string): Promise<InstitutionOverview> {
    await this.administration.rename(this.actor(), id, name);
    return this.get(id);
  }

  /** 2a: access is blocked, data is kept. */
  async setStatus(
    id: string,
    status: 'ACTIVE' | 'SUSPENDED',
  ): Promise<InstitutionOverview> {
    await this.administration.setStatus(this.actor(), id, status);
    return this.get(id);
  }

  /** Invites (or promotes) an Institution Admin, e.g. when the first one left. */
  async appointAdmin(id: string, admin: FirstAdmin): Promise<void> {
    await this.administration.get(id);
    await this.memberImport.upsert(id, this.actor(), {
      ...admin,
      roles: ['INSTITUTION_ADMIN'],
    });
  }

  private actor(): AuditActor {
    return { type: 'USER', userId: this.tenant.user.userId };
  }

  private async overview(
    institution: InstitutionRecord,
    memberCounts: Map<string, number>,
    fleet: { institutionId: string }[],
  ): Promise<InstitutionOverview> {
    const admins = await this.members.activeAdmins(institution.id);
    return {
      ...institution,
      members: memberCounts.get(institution.id) ?? 0,
      devices: fleet.filter((d) => d.institutionId === institution.id).length,
      admins: admins.map((a) => a.fullName),
    };
  }
}
