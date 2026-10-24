import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../../config/environment.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import { AuditLog } from '../../audit/index.js';
import { SchedulingFacade } from '../../scheduling/index.js';
import { DeviceCertificateAuthority } from '../certificate-authority.js';
import { DeviceChannel, desiredConfig } from '../device-channel.js';
import {
  CERTIFICATE_PICKUP_MINUTES,
  ENROLMENT_TTL_MINUTES,
  hashPairingCode,
  normalisePairingCode,
  PAIRING_CODE_PATTERN,
} from '../domain/device.js';
import { DevicesRepository } from '../repositories/devices.repository.js';
import { EnrolmentsRepository } from '../repositories/enrolments.repository.js';
import { DeviceScheduleService } from '../schedule/device-schedule.service.js';

export interface EnrolmentInput {
  serialNumber: string;
  pairingCode: string;
  csrPem: string;
  firmwareVersion: string;
  hwRevision?: string;
}

export type PollResult =
  | { status: 'PENDING'; pollAfterSeconds: number }
  | {
      status: 'CLAIMED';
      deviceId: string;
      certificatePem: string;
      caCertificatePem: string;
      mqtt: { host: string; port: number; topicRoot: string };
    };

const DEFAULT_CONFIG = {
  txPowerDbm: 0,
  advIntervalMs: 250,
  displayMode: 'STANDARD',
} as const;

/**
 * UC-14, SCN-07, api-design §7.5. The device enrols itself with a CSR and a
 * code it shows on its display; an admin who can read the display claims it;
 * the device then picks up its certificate.
 */
@Injectable()
export class ProvisioningService {
  constructor(
    private readonly enrolments: EnrolmentsRepository,
    private readonly devices: DevicesRepository,
    private readonly authority: DeviceCertificateAuthority,
    private readonly schedule: DeviceScheduleService,
    private readonly channel: DeviceChannel,
    private readonly scheduling: SchedulingFacade,
    private readonly audit: AuditLog,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  /** Called by the device in Provisioning. */
  async enrol(
    input: EnrolmentInput,
  ): Promise<{ expiresAt: Date; pollAfterSeconds: number }> {
    const code = normalisePairingCode(input.pairingCode);
    if (!PAIRING_CODE_PATTERN.test(code)) {
      throw DomainError.invalid(
        'PAIRING_CODE_FORMAT',
        'The pairing code must be 8 base32 characters',
      );
    }
    if (await this.devices.findActiveBySerial(input.serialNumber)) {
      throw DomainError.conflict(
        'DEVICE_ALREADY_REGISTERED',
        'This device is registered; decommission it before registering it again',
      );
    }
    await DeviceCertificateAuthority.assertValidCsr(input.csrPem);
    const expiresAt = new Date(
      this.clock.now().getTime() + ENROLMENT_TTL_MINUTES * 60_000,
    );
    await this.enrolments.create({
      serialNumber: input.serialNumber,
      pairingCodeHash: hashPairingCode(input.serialNumber, code),
      csrPem: input.csrPem,
      firmwareVersion: input.firmwareVersion,
      hwRevision: input.hwRevision ?? null,
      expiresAt,
    });
    return { expiresAt, pollAfterSeconds: 5 };
  }

  /** UC-14 steps 2–3, by an Institution Admin who reads the code on the device. */
  async claim(input: {
    serialNumber: string;
    pairingCode: string;
    roomId: string;
  }): Promise<string> {
    const deviceId = await this.register(input);
    // Retained messages: the device receives them as soon as it connects.
    await this.schedule.publish(deviceId);
    const device = await this.devices.findById(
      this.tenant.institutionId,
      deviceId,
    );
    if (device?.config) {
      await this.channel.publishDesiredConfig(
        deviceId,
        desiredConfig(device.config),
      );
    }
    return deviceId;
  }

  /** Called by the device until the claim has happened. */
  async poll(serialNumber: string, pairingCode: string): Promise<PollResult> {
    const enrolment = await this.enrolments.findLatest(
      serialNumber,
      hashPairingCode(serialNumber, pairingCode),
    );
    const now = this.clock.now();
    const pickupUntil = enrolment?.claimedAt
      ? enrolment.claimedAt.getTime() + CERTIFICATE_PICKUP_MINUTES * 60_000
      : enrolment?.expiresAt.getTime();
    if (!enrolment || !pickupUntil || now.getTime() > pickupUntil) {
      throw DomainError.notFound(
        'ENROLMENT_NOT_FOUND',
        'No pending enrolment; enrol again',
      );
    }
    if (!enrolment.claimedAt || !enrolment.deviceId)
      return { status: 'PENDING', pollAfterSeconds: 5 };

    const certificate = await this.devices.activeCertificate(
      enrolment.deviceId,
    );
    if (!certificate)
      throw DomainError.notFound(
        'ENROLMENT_NOT_FOUND',
        'The device was decommissioned',
      );
    return {
      status: 'CLAIMED',
      deviceId: enrolment.deviceId,
      certificatePem: certificate.pem,
      caCertificatePem: this.authority.certificatePem,
      mqtt: {
        host: this.config.get('MQTT_PUBLIC_HOST', { infer: true }),
        port: this.config.get('MQTT_PUBLIC_PORT', { infer: true }),
        topicRoot: `pv/v1/d/${enrolment.deviceId}`,
      },
    };
  }

  @Transactional()
  private async register(input: {
    serialNumber: string;
    pairingCode: string;
    roomId: string;
  }): Promise<string> {
    const institutionId = this.tenant.institutionId;
    const now = this.clock.now();
    const enrolment = await this.enrolments.findClaimable(
      input.serialNumber,
      hashPairingCode(input.serialNumber, input.pairingCode),
      now,
    );
    if (!enrolment) {
      throw DomainError.invalid(
        'PAIRING_CODE_INVALID',
        'Serial number and pairing code do not match a device waiting for registration (3a)',
      );
    }
    if (await this.devices.findActiveBySerial(input.serialNumber)) {
      throw DomainError.conflict(
        'DEVICE_ALREADY_REGISTERED',
        'This device is already registered',
      );
    }
    await this.assertRoomFree(institutionId, input.roomId);

    const device = await this.devices.create({
      institutionId,
      serialNumber: input.serialNumber,
      roomId: input.roomId,
      firmwareVersion: enrolment.firmwareVersion,
      hwRevision: enrolment.hwRevision,
      registeredAt: now,
    });
    const issued = await this.authority.issue(enrolment.csrPem, device.id, now);
    await this.devices.createCertificate({ deviceId: device.id, ...issued });
    await this.devices.upsertConfig(device.id, {
      ...DEFAULT_CONFIG,
      desiredVersion: 1,
      locale: 'TR',
    });
    if (!(await this.enrolments.markClaimed(enrolment.id, device.id, now))) {
      throw DomainError.conflict(
        'ENROLMENT_ALREADY_CLAIMED',
        'The device was claimed at the same time',
      );
    }
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId: this.tenant.user.userId },
      action: 'DEVICE_REGISTERED',
      entityType: 'PhysicalMaster',
      entityId: device.id,
      data: {
        serialNumber: input.serialNumber,
        roomId: input.roomId,
        certificateSerial: issued.serialHex,
      },
    });
    return device.id;
  }

  async assertRoomFree(
    institutionId: string,
    roomId: string,
    deviceId?: string,
  ): Promise<void> {
    if (
      !(await this.scheduling.roomSummaries(institutionId, [roomId])).has(
        roomId,
      )
    ) {
      throw DomainError.invalid('ROOM_NOT_FOUND', 'The room does not exist', {
        roomId,
      });
    }
    if (await this.devices.findActiveInRoom(institutionId, roomId, deviceId)) {
      throw DomainError.conflict(
        'ROOM_HAS_DEVICE',
        'The room already has a Physical Master',
        { roomId },
      );
    }
  }
}
