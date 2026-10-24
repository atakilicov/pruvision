import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthUser } from './auth-user.js';
import { INSTITUTION_ROLES, PLATFORM_ROLES } from './decorators.js';
import type { InstitutionRole, PlatformRole } from './roles.js';

/**
 * Global guard for @Roles() and @PlatformRoles(). Ownership rules (e.g. the
 * instructor is assigned to the course) are checked in services, not here.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const institutionRoles = this.reflector.getAllAndOverride<
      InstitutionRole[]
    >(INSTITUTION_ROLES, targets);
    const platformRoles = this.reflector.getAllAndOverride<PlatformRole[]>(
      PLATFORM_ROLES,
      targets,
    );
    if (!institutionRoles && !platformRoles) return true;

    const user = context.switchToHttp().getRequest<{ user?: AuthUser }>().user;
    if (!user) return false;

    if (institutionRoles) {
      if (!user.institutionId) {
        throw new ForbiddenException({
          code: 'TENANT_REQUIRED',
          message: 'This endpoint needs an institution-scoped token',
        });
      }
      if (institutionRoles.some((role) => user.roles.includes(role)))
        return true;
    }
    if (platformRoles?.some((role) => user.platformRoles.includes(role)))
      return true;

    throw new ForbiddenException({
      code: 'INSUFFICIENT_ROLE',
      message: 'Your role does not allow this action',
    });
  }
}
