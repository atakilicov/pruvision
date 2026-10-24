import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type { RefreshToken } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { Clock } from '../../../shared/time/clock.js';
import { AuditLog } from '../../audit/index.js';
import { decideBinding } from '../domain/device-binding.js';
import type { LoginContext } from '../domain/login-context.js';
import { DeviceBindingsRepository } from '../repositories/device-bindings.repository.js';
import { RefreshTokensRepository } from '../repositories/refresh-tokens.repository.js';
import {
  TokenService,
  type ClientInfo,
  type TokenPair,
} from '../tokens/token.service.js';

export interface OpenSessionInput {
  userId: string;
  context: LoginContext;
  client: ClientInfo;
  rebindDevice: boolean;
}

/**
 * Turns an authenticated user and a chosen context into tokens. Phone
 * binding, token rows and audit entries are written in one transaction.
 */
@Injectable()
export class SessionIssuer {
  constructor(
    private readonly tokens: TokenService,
    private readonly refreshTokens: RefreshTokensRepository,
    private readonly bindings: DeviceBindingsRepository,
    private readonly audit: AuditLog,
    private readonly clock: Clock,
  ) {}

  @Transactional()
  async open(input: OpenSessionInput): Promise<TokenPair> {
    const deviceBindingId = await this.resolveBinding(input);
    const { tokens } = await this.tokens.issue({
      userId: input.userId,
      context: input.context,
      client: input.client,
      deviceBindingId,
    });
    return tokens;
  }

  /**
   * Replaces a refresh token with a new one of the same family. Returns null
   * when a parallel request already used the token (reuse).
   */
  @Transactional()
  async rotate(
    current: RefreshToken,
    context: LoginContext,
    client: ClientInfo,
  ): Promise<TokenPair | null> {
    if (
      !(await this.refreshTokens.revokeIfActive(current.id, this.clock.now()))
    ) {
      return null;
    }
    const issued = await this.tokens.issue({
      userId: current.userId,
      context,
      client,
      deviceBindingId: current.deviceBindingId,
      familyId: current.familyId,
    });
    await this.refreshTokens.linkReplacement(current.id, issued.refreshTokenId);
    return issued.tokens;
  }

  /** Ends the current token family and opens a session in another context. */
  @Transactional()
  async switchTo(
    current: RefreshToken,
    input: OpenSessionInput,
  ): Promise<TokenPair> {
    await this.refreshTokens.revokeWhere(
      { familyId: current.familyId },
      this.clock.now(),
    );
    return this.open(input);
  }

  /** NFR-S2: students on the mobile app are bound to one phone. */
  private async resolveBinding(
    input: OpenSessionInput,
  ): Promise<string | null> {
    const { context, client } = input;
    if (
      context.scope !== 'INSTITUTION' ||
      !context.roles.includes('STUDENT') ||
      !client.installationId ||
      !client.platform
    ) {
      return null;
    }

    const current = await this.bindings.findActive(input.userId);
    const decision = decideBinding(
      current,
      client.installationId,
      input.rebindDevice,
    );
    if (decision.action === 'KEEP') return decision.bindingId;
    if (decision.action === 'CONFLICT') {
      throw DomainError.conflict(
        'DEVICE_BINDING_CONFLICT',
        'This account is bound to another phone; sign in again with rebindDevice to move it here',
        { boundPlatform: current?.platform, boundAt: current?.boundAt },
      );
    }

    const now = this.clock.now();
    if (decision.action === 'REBIND') {
      await this.bindings.revoke(decision.previousBindingId, now);
      await this.refreshTokens.revokeWhere(
        { deviceBindingId: decision.previousBindingId },
        now,
      );
    }
    const binding = await this.bindings.create({
      userId: input.userId,
      installationId: client.installationId,
      platform: client.platform,
      model: client.deviceModel,
    });
    await this.audit.record({
      institutionId: context.institutionId,
      actor: { type: 'USER', userId: input.userId },
      action: decision.action === 'REBIND' ? 'DEVICE_REBOUND' : 'DEVICE_BOUND',
      entityType: 'StudentDeviceBinding',
      entityId: binding.id,
      data: { platform: binding.platform, model: binding.model },
    });
    return binding.id;
  }
}
