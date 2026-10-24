import { Transactional } from '@nestjs-cls/transactional';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import type { Environment } from '../../../config/environment.js';
import type { FirmwareRelease } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { FileStorage } from '../../../shared/storage/file-storage.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { AuditLog } from '../../audit/index.js';
import {
  DeviceFirmware,
  OTA_STATUS_REPORTED,
  type OtaStatusReportedEvent,
} from '../../devices/index.js';
import { nextRolloutStatus } from '../domain/platform-rules.js';
import { PlatformSettingsService } from '../settings/platform-settings.service.js';
import { FirmwareRepository } from './firmware.repository.js';

/** Claims of a firmware download link; never accepted as an access token. */
interface FirmwareLinkClaims {
  typ: 'firmware';
  rid: string;
  did: string;
}

export type ReleaseWithRollouts = Awaited<
  ReturnType<FirmwareRepository['releases']>
>[number];
export type RolloutWithTargets = NonNullable<
  Awaited<ReturnType<FirmwareRepository['findRollout']>>
>;

/**
 * UC-18 steps 3–4: signed firmware releases and pilot roll-outs. Devices
 * verify the signature with their pinned key and boot the new image in an
 * A/B scheme; a failed boot rolls back (4a, NFR-R5).
 */
@Injectable()
export class FirmwareService implements OnModuleInit {
  constructor(
    private readonly firmware: FirmwareRepository,
    private readonly devices: DeviceFirmware,
    private readonly settings: PlatformSettingsService,
    private readonly storage: FileStorage,
    private readonly jwt: JwtService,
    private readonly audit: AuditLog,
    private readonly outbox: Outbox,
    private readonly tenant: TenantContext,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  onModuleInit(): void {
    this.outbox.subscribe<OtaStatusReportedEvent>(
      OTA_STATUS_REPORTED,
      ({ payload }) => this.recordReport(payload),
    );
  }

  /** The SHA-256 given by the uploader must match the image. */
  async upload(input: {
    version: string;
    sha256: string;
    signature: string;
    notes?: string;
    image: Buffer;
  }): Promise<FirmwareRelease> {
    const sha256 = input.sha256.toLowerCase();
    if (createHash('sha256').update(input.image).digest('hex') !== sha256) {
      throw DomainError.invalid(
        'FIRMWARE_HASH_MISMATCH',
        'The SHA-256 does not match the uploaded image',
      );
    }
    if (await this.firmware.findReleaseByVersion(input.version)) {
      throw versionExists(input.version);
    }
    const storageKey = `firmware/${input.version}.bin`;
    await this.storage.put(storageKey, input.image);
    return this.saveRelease({ ...input, sha256, storageKey });
  }

  releases(): Promise<ReleaseWithRollouts[]> {
    return this.firmware.releases();
  }

  /** Step 3: offers the release to a pilot group of devices in service. */
  async startRollout(
    releaseId: string,
    deviceIds: string[],
  ): Promise<RolloutWithTargets> {
    const release = await this.firmware.findRelease(releaseId);
    if (!release) {
      throw DomainError.notFound('RELEASE_NOT_FOUND', 'Release not found', {
        releaseId,
      });
    }
    const wanted = [...new Set(deviceIds)];
    const found = await this.devices.inService(wanted);
    const missing = wanted.filter((id) => !found.some((d) => d.id === id));
    if (missing.length > 0) {
      throw DomainError.invalid(
        'DEVICES_NOT_FOUND',
        'Some devices are unknown or decommissioned',
        { deviceIds: missing },
      );
    }
    const rollout = await this.saveRollout(release, wanted);
    const { firmwareLinkMinutes } = await this.settings.current();
    const base = this.config.get('API_PUBLIC_URL', { infer: true });
    for (const deviceId of wanted) {
      const token = await this.jwt.signAsync(
        {
          typ: 'firmware',
          rid: release.id,
          did: deviceId,
        } satisfies FirmwareLinkClaims,
        { expiresIn: firmwareLinkMinutes * 60 },
      );
      await this.devices.offer(deviceId, {
        rolloutId: rollout.id,
        version: release.version,
        url: `${base}/api/v1/firmware/${release.id}/image?token=${token}`,
        sha256: release.sha256,
        signature: release.signature,
      });
    }
    return rollout;
  }

  async rollout(id: string): Promise<RolloutWithTargets> {
    const rollout = await this.firmware.findRollout(id);
    if (!rollout) {
      throw DomainError.notFound('ROLLOUT_NOT_FOUND', 'Roll-out not found', {
        id,
      });
    }
    return rollout;
  }

  /** Download for a device; the link carries a short-lived signed token. */
  async image(
    releaseId: string,
    token: string,
  ): Promise<{ data: Buffer; release: FirmwareRelease }> {
    let claims: FirmwareLinkClaims;
    try {
      claims = await this.jwt.verifyAsync<FirmwareLinkClaims>(token);
    } catch {
      throw linkInvalid();
    }
    if (claims.typ !== 'firmware' || claims.rid !== releaseId) {
      throw linkInvalid();
    }
    const release = await this.firmware.findRelease(releaseId);
    if (!release) throw linkInvalid();
    return { data: await this.storage.get(release.storageKey), release };
  }

  /** `ota/status` from a device (step 4, 4a). Unknown roll-outs are ignored. */
  async recordReport(report: OtaStatusReportedEvent): Promise<void> {
    const target = await this.firmware.findTarget(
      report.rolloutId,
      report.deviceId,
    );
    if (!target) return;
    const status = nextRolloutStatus(target.status, report);
    if (status === target.status) return;
    await this.firmware.updateTarget(report.rolloutId, report.deviceId, {
      status,
      error: status === 'SUCCEEDED' ? null : (report.error ?? null),
    });
  }

  @Transactional()
  private async saveRelease(input: {
    version: string;
    sha256: string;
    signature: string;
    notes?: string;
    storageKey: string;
  }): Promise<FirmwareRelease> {
    const userId = this.tenant.user.userId;
    const release = await this.firmware.createRelease({
      version: input.version,
      sha256: input.sha256,
      signature: input.signature,
      storageKey: input.storageKey,
      notes: input.notes ?? null,
      uploadedByUserId: userId,
    });
    await this.audit.record({
      institutionId: null,
      actor: { type: 'USER', userId },
      action: 'FIRMWARE_RELEASE_UPLOADED',
      entityType: 'FirmwareRelease',
      entityId: release.id,
      data: { version: release.version, sha256: release.sha256 },
    });
    return release;
  }

  @Transactional()
  private async saveRollout(
    release: FirmwareRelease,
    deviceIds: string[],
  ): Promise<RolloutWithTargets> {
    const userId = this.tenant.user.userId;
    const rollout = await this.firmware.createRollout({
      releaseId: release.id,
      createdByUserId: userId,
      deviceIds,
    });
    await this.audit.record({
      institutionId: null,
      actor: { type: 'USER', userId },
      action: 'FIRMWARE_ROLLOUT_STARTED',
      entityType: 'FirmwareRollout',
      entityId: rollout.id,
      data: { version: release.version, devices: deviceIds.length },
    });
    return rollout;
  }
}

function versionExists(version: string): DomainError {
  return DomainError.conflict(
    'FIRMWARE_VERSION_EXISTS',
    'A release with this version already exists',
    { version },
  );
}

function linkInvalid(): DomainError {
  return DomainError.unauthenticated(
    'FIRMWARE_LINK_INVALID',
    'The download link is invalid or has expired',
  );
}
