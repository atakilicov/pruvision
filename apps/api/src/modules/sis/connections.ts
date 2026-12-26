import { Injectable } from '@nestjs/common';
import type { SisConnection } from '../../generated/prisma/client.js';
import { SecretBox } from '../../shared/crypto/secret-box.js';
import { DomainError } from '../../shared/errors/domain-error.js';
import { Clock } from '../../shared/time/clock.js';
import {
  SisClient,
  SisError,
  type SisCredentials,
} from './client/sis-client.js';
import { SisRepository } from './repositories/sis.repository.js';

/** Errors after which nothing is sent until the admin changes or tests the connection (§3). */
const BLOCKING_ERRORS = new Set(['API_KEY_INVALID', 'SCOPE_MISSING']);

export function isBlocked(connection: SisConnection): boolean {
  return (
    connection.lastError !== null && BLOCKING_ERRORS.has(connection.lastError)
  );
}

/** Calls to the SIS on behalf of a stored connection; remembers how the last call went. */
@Injectable()
export class Connections {
  constructor(
    private readonly repository: SisRepository,
    private readonly client: SisClient,
    private readonly secretBox: SecretBox,
    private readonly clock: Clock,
  ) {}

  credentials(connection: SisConnection): SisCredentials {
    return {
      baseUrl: connection.baseUrl,
      apiKey: this.secretBox.open(connection.apiKey).toString('utf8'),
    };
  }

  /** Runs `call` and stores its outcome on the connection. Errors pass through. */
  async call<T>(
    connection: SisConnection,
    call: (client: SisClient, credentials: SisCredentials) => Promise<T>,
  ): Promise<T> {
    try {
      const result = await call(this.client, this.credentials(connection));
      if (connection.lastError !== null) {
        await this.repository.noteCheck(
          connection.institutionId,
          this.clock.now(),
          null,
        );
      }
      return result;
    } catch (error) {
      if (error instanceof SisError) {
        await this.repository.noteCheck(
          connection.institutionId,
          this.clock.now(),
          error.code,
        );
      }
      throw error;
    }
  }
}

export function notConfigured(): DomainError {
  return DomainError.conflict(
    'SIS_NOT_CONFIGURED',
    'No SIS connection has been set up',
  );
}
