import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { DomainError } from '../../shared/errors/domain-error.js';
import {
  IMPORT_SCOPE,
  IntegrationKeysService,
  type IntegrationPrincipal,
} from '../identity/index.js';

type IntegrationRequest = {
  headers: Record<string, string | string[] | undefined>;
  integration?: IntegrationPrincipal;
};

/** External Information System access with an `X-Api-Key` header (UC-13, NFR-E1). */
@Injectable()
export class IntegrationKeyGuard implements CanActivate {
  constructor(private readonly keys: IntegrationKeysService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<IntegrationRequest>();
    const header = request.headers['x-api-key'];
    const principal =
      typeof header === 'string' ? await this.keys.authenticate(header) : null;
    if (!principal) {
      throw DomainError.unauthenticated(
        'API_KEY_INVALID',
        'A valid X-Api-Key header is required',
      );
    }
    if (!principal.scopes.includes(IMPORT_SCOPE)) {
      throw DomainError.forbidden(
        'API_KEY_SCOPE',
        'The key may not import data',
      );
    }
    request.integration = principal;
    return true;
  }
}

export const Integration = createParamDecorator(
  (_data: unknown, context: ExecutionContext): IntegrationPrincipal =>
    context.switchToHttp().getRequest<IntegrationRequest>().integration!,
);
