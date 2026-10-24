import type { IntegrationApiKey } from '../../../../generated/prisma/client.js';

export class ApiKeyResponse {
  id: string;
  name: string;
  /** First characters of the key, to recognise it. */
  keyPrefix: string;
  scopes: string[];
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;

  static from(key: IntegrationApiKey): ApiKeyResponse {
    return {
      id: key.id,
      name: key.name,
      keyPrefix: key.keyPrefix,
      scopes: key.scopes,
      createdAt: key.createdAt,
      lastUsedAt: key.lastUsedAt,
      revokedAt: key.revokedAt,
    };
  }
}

export class CreatedApiKeyResponse extends ApiKeyResponse {
  /** Shown only now; send it as the X-Api-Key header. */
  key: string;
}
