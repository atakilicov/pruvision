import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type { IntegrationApiKey } from '../../../generated/prisma/client.js';
import {
  generateSecureToken,
  hashSecureToken,
} from '../../../shared/crypto/secure-token.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import { AuditLog } from '../../audit/index.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { IntegrationKeysRepository } from '../repositories/integration-keys.repository.js';

/** The only scope for now: pushing institutional data (UC-13, NFR-E1). */
export const IMPORT_SCOPE = 'imports';
const KEY_PREFIX = 'pvk_';

export interface IntegrationPrincipal {
  keyId: string;
  institutionId: string;
  scopes: string[];
}

/** API keys for the institution's information systems (External Information System actor). */
@Injectable()
export class IntegrationKeysService {
  constructor(
    private readonly keys: IntegrationKeysRepository,
    private readonly institutions: InstitutionDirectory,
    private readonly audit: AuditLog,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  /** The key is returned once; only its hash is stored. */
  @Transactional()
  async create(
    name: string,
  ): Promise<{ key: string; record: IntegrationApiKey }> {
    const institutionId = this.tenant.institutionId;
    const userId = this.tenant.user.userId;
    const key = KEY_PREFIX + generateSecureToken(32);
    const record = await this.keys.create({
      institutionId,
      name,
      keyPrefix: key.slice(0, KEY_PREFIX.length + 8),
      keyHash: hashSecureToken(key),
      scopes: [IMPORT_SCOPE],
      createdByUserId: userId,
    });
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId },
      action: 'INTEGRATION_KEY_CREATED',
      entityType: 'IntegrationApiKey',
      entityId: record.id,
      data: { name },
    });
    return { key, record };
  }

  list(): Promise<IntegrationApiKey[]> {
    return this.keys.list(this.tenant.institutionId);
  }

  @Transactional()
  async revoke(id: string): Promise<void> {
    const institutionId = this.tenant.institutionId;
    const key = await this.keys.findById(institutionId, id);
    if (!key) {
      throw DomainError.notFound('API_KEY_NOT_FOUND', 'API key not found', {
        id,
      });
    }
    if (key.revokedAt) return;
    await this.keys.revoke(id, this.clock.now());
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId: this.tenant.user.userId },
      action: 'INTEGRATION_KEY_REVOKED',
      entityType: 'IntegrationApiKey',
      entityId: id,
    });
  }

  /** Null for an unknown or revoked key, or a suspended institution. */
  async authenticate(key: string): Promise<IntegrationPrincipal | null> {
    if (!key.startsWith(KEY_PREFIX)) return null;
    const record = await this.keys.findActiveByHash(hashSecureToken(key));
    if (!record) return null;
    const institution = await this.institutions.findById(record.institutionId);
    if (institution?.status !== 'ACTIVE') return null;
    await this.keys.touch(record.id, this.clock.now());
    return {
      keyId: record.id,
      institutionId: record.institutionId,
      scopes: record.scopes,
    };
  }
}
