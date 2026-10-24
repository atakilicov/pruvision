import type { InstitutionOverview } from '../platform-institutions.service.js';

export class PlatformInstitutionResponse {
  id: string;
  name: string;
  slug: string;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: Date;
  members: number;
  devices: number;
  /** Names of the active Institution Admins. */
  admins: string[];

  static from(o: InstitutionOverview): PlatformInstitutionResponse {
    return {
      id: o.id,
      name: o.name,
      slug: o.slug,
      status: o.status,
      createdAt: o.createdAt,
      members: o.members,
      devices: o.devices,
      admins: o.admins,
    };
  }
}
