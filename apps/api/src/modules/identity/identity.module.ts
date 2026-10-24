import { Module } from '@nestjs/common';
import { InstitutionModule } from '../institution/index.js';
import { AccessResolver } from './auth/access-resolver.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { PasswordResetService } from './auth/password-reset.service.js';
import { SessionIssuer } from './auth/session-issuer.js';
import { MemberImport } from './imports/member-import.js';
import { PlatformStaff } from './platform/platform-staff.js';
import { IntegrationKeysController } from './integrations/integration-keys.controller.js';
import { IntegrationKeysService } from './integrations/integration-keys.service.js';
import { InvitationsService } from './invitations/invitations.service.js';
import { MeController } from './me/me.controller.js';
import { MeService } from './me/me.service.js';
import { MemberDirectory } from './member-directory.js';
import { PasswordHasher } from './password-hasher.js';
import { AccountsRepository } from './repositories/accounts.repository.js';
import { IntegrationKeysRepository } from './repositories/integration-keys.repository.js';
import { DeviceBindingsRepository } from './repositories/device-bindings.repository.js';
import { MembershipsRepository } from './repositories/memberships.repository.js';
import { OneTimeTokensRepository } from './repositories/one-time-tokens.repository.js';
import { RefreshTokensRepository } from './repositories/refresh-tokens.repository.js';
import { TokenService } from './tokens/token.service.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';

/** Accounts, memberships, roles, tokens and phone binding (UC-01, UC-11, NFR-S2). */
@Module({
  imports: [InstitutionModule],
  controllers: [
    AuthController,
    UsersController,
    MeController,
    IntegrationKeysController,
  ],
  providers: [
    AuthService,
    AccessResolver,
    SessionIssuer,
    TokenService,
    PasswordResetService,
    InvitationsService,
    UsersService,
    MeService,
    MemberDirectory,
    MemberImport,
    PlatformStaff,
    IntegrationKeysService,
    IntegrationKeysRepository,
    PasswordHasher,
    AccountsRepository,
    MembershipsRepository,
    RefreshTokensRepository,
    DeviceBindingsRepository,
    OneTimeTokensRepository,
  ],
  exports: [
    MemberDirectory,
    MemberImport,
    IntegrationKeysService,
    PlatformStaff,
  ],
})
export class IdentityModule {}
