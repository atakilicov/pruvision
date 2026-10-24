import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { AuthUser } from './auth-user.js';
import type { InstitutionRole, PlatformRole } from './roles.js';

export const IS_PUBLIC = 'auth:isPublic';
export const INSTITUTION_ROLES = 'auth:institutionRoles';
export const PLATFORM_ROLES = 'auth:platformRoles';

/** Route needs no access token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Caller needs a tenant token with at least one of these roles. */
export const Roles = (...roles: InstitutionRole[]) =>
  SetMetadata(INSTITUTION_ROLES, roles);

/** Caller needs a platform token with at least one of these roles. */
export const PlatformRoles = (...roles: PlatformRole[]) =>
  SetMetadata(PLATFORM_ROLES, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser =>
    context.switchToHttp().getRequest<{ user: AuthUser }>().user,
);
