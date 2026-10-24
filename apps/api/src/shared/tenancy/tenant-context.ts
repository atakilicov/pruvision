import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { AUTH_USER_KEY, AuthUser } from '../auth/auth-user.js';
import { DomainError } from '../errors/domain-error.js';

/**
 * The institution of the current request, taken from the access token and
 * never from the URL (AD-08). Repositories receive it as an explicit argument.
 */
@Injectable()
export class TenantContext {
  constructor(private readonly cls: ClsService) {}

  get user(): AuthUser {
    const user = this.cls.get<AuthUser | undefined>(AUTH_USER_KEY);
    if (!user) {
      throw DomainError.forbidden('UNAUTHENTICATED', 'No authenticated user');
    }
    return user;
  }

  get institutionId(): string {
    const { institutionId } = this.user;
    if (!institutionId) {
      throw DomainError.forbidden(
        'TENANT_REQUIRED',
        'This action needs an institution-scoped token',
      );
    }
    return institutionId;
  }
}
