import type { LoginContext } from '../../domain/login-context.js';
import type { TokenPair } from '../../tokens/token.service.js';
import type { LoginResult } from '../auth.service.js';

export class TokenPairResponse {
  tokenType: 'Bearer';
  accessToken: string;
  /** Seconds. */
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;

  static from(pair: TokenPair): TokenPairResponse {
    return { tokenType: 'Bearer', ...pair };
  }
}

export class LoginContextResponse {
  scope: 'INSTITUTION' | 'PLATFORM';
  institutionId: string | null;
  institutionName: string | null;
  roles: ('STUDENT' | 'INSTRUCTOR' | 'INSTITUTION_ADMIN')[];
  platformRoles: ('SYSTEM_ADMIN' | 'SUPERADMIN')[];

  static from(context: LoginContext): LoginContextResponse {
    return context.scope === 'INSTITUTION'
      ? {
          scope: 'INSTITUTION',
          institutionId: context.institutionId,
          institutionName: context.institutionName,
          roles: context.roles,
          platformRoles: [],
        }
      : {
          scope: 'PLATFORM',
          institutionId: null,
          institutionName: null,
          roles: [],
          platformRoles: context.platformRoles,
        };
  }
}

export class LoginResponse {
  /** CONTEXT_SELECTION_REQUIRED: call /auth/select-context with one of `contexts` (UC-01 step 3). */
  status: 'AUTHENTICATED' | 'CONTEXT_SELECTION_REQUIRED';
  tokens?: TokenPairResponse;
  /** Valid for 5 minutes. */
  selectionToken?: string;
  contexts?: LoginContextResponse[];

  static from(result: LoginResult): LoginResponse {
    return result.status === 'AUTHENTICATED'
      ? { status: result.status, tokens: TokenPairResponse.from(result.tokens) }
      : {
          status: result.status,
          selectionToken: result.selectionToken,
          contexts: result.contexts.map(LoginContextResponse.from),
        };
  }
}
