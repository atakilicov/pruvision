// Public API of the identity module.
export { IdentityModule } from './identity.module.js';
export { MemberDirectory, type MemberSummary } from './member-directory.js';
export { normaliseEmail } from './domain/email.js';
export {
  MemberImport,
  type ImportedMember,
  type ResolvedMember,
  type UpsertOutcome,
} from './imports/member-import.js';
export {
  IMPORT_SCOPE,
  IntegrationKeysService,
  type IntegrationPrincipal,
} from './integrations/integration-keys.service.js';
export {
  PlatformStaff,
  type PlatformStaffMember,
} from './platform/platform-staff.js';
