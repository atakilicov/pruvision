import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type {
  DeviceCommand,
  MasterState,
} from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import { AuditLog } from '../../audit/index.js';
import { InstitutionDirectory } from '../../institution/index.js';
import { SchedulingFacade } from '../../scheduling/index.js';
import {
  DesiredConfig,
  DeviceChannel,
  desiredConfig,
} from '../device-channel.js';
import { isOverdue } from '../domain/device.js';
import { ProvisioningService } from '../provisioning/provisioning.service.js';
import { AlertsRepository } from '../repositories/alerts.repository.js';
import {
  DevicesRepository,
  type DeviceWithDetails,
} from '../repositories/devices.repository.js';
import { DeviceScheduleService } from '../schedule/device-schedule.service.js';

/** How many commands the device detail shows. */
const RECENT_COMMANDS = 20;

export interface DeviceView {
  device: DeviceWithDetails;
  roomName: string | null;
  online: boolean;
}

/** UC-14, UC-15: the institution's Physical Masters. */
@Injectable()
export class DevicesService {
  constructor(
    private readonly devices: DevicesRepository,
    private readonly alerts: AlertsRepository,
    private readonly provisioning: ProvisioningService,
    private readonly schedule: DeviceScheduleService,
    private readonly channel: DeviceChannel,
    private readonly scheduling: SchedulingFacade,
    private readonly institutions: InstitutionDirectory,
    private readonly audit: AuditLog,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async list(filter: {
    state?: MasterState;
    roomId?: string;
  }): Promise<DeviceView[]> {
    return this.views(
      await this.devices.list(this.tenant.institutionId, filter),
    );
  }

  async get(id: string): Promise<DeviceView> {
    return (await this.views([await this.require(id)]))[0];
  }

  /** UC-15 step 3; an offline device applies it when it reconnects (4a, retained message). */
  async updateConfig(
    id: string,
    change: Partial<Omit<DesiredConfig, 'configVersion'>>,
  ): Promise<DeviceView> {
    const desired = await this.saveConfig(id, change);
    await this.channel.publishDesiredConfig(id, desired);
    return this.get(id);
  }

  async moveToRoom(id: string, roomId: string): Promise<DeviceView> {
    await this.require(id);
    await this.provisioning.assertRoomFree(
      this.tenant.institutionId,
      roomId,
      id,
    );
    await this.devices.update(id, { roomId });
    await this.record('DEVICE_MOVED', id, { roomId });
    await this.schedule.publish(id);
    return this.get(id);
  }

  /** UC-15 step 3: ask the device to fetch schedule, configuration and time again. */
  async resync(id: string): Promise<{ commandId: string }> {
    await this.require(id);
    const command = await this.devices.createCommand({
      deviceId: id,
      type: 'RESYNC',
      status: 'SENT',
      sentAt: this.clock.now(),
    });
    await this.schedule.publish(id);
    await this.channel.sendCommand(id, { cmdId: command.id, type: 'RESYNC' });
    return { commandId: command.id };
  }

  /**
   * UC-15: restart a device that reports but misbehaves. Refused while it is
   * silent: the broker would keep the command and restart the device whenever
   * it reconnects, possibly in the middle of a lecture.
   */
  async reboot(id: string): Promise<{ commandId: string }> {
    return this.sendLive(id, 'REBOOT', 'DEVICE_REBOOT_REQUESTED');
  }

  /**
   * UC-14, UC-15: the device flashes its display and blinks its LED for 30 s so
   * the admin can tell which one it is. Harmless, but refused while the device
   * is silent like a restart, so stale requests do not pile up at the broker.
   */
  async identify(id: string): Promise<{ commandId: string }> {
    return this.sendLive(id, 'IDENTIFY', 'DEVICE_IDENTIFY_REQUESTED');
  }

  /** Ends the flashing of `identify` before its 30 s are over. */
  async stopIdentify(id: string): Promise<{ commandId: string }> {
    return this.sendLive(id, 'IDENTIFY_STOP', 'DEVICE_IDENTIFY_STOPPED');
  }

  /** UC-15: what was asked of the device and whether it answered (`cmd/ack`). */
  async commands(id: string): Promise<DeviceCommand[]> {
    await this.require(id);
    return this.devices.recentCommands(id, RECENT_COMMANDS);
  }

  /** A command only a reporting device may receive: recorded, audited, then sent. */
  private async sendLive(
    id: string,
    type: 'REBOOT' | 'IDENTIFY' | 'IDENTIFY_STOP',
    action: string,
  ): Promise<{ commandId: string }> {
    const commandId = await this.createLive(id, type, action);
    await this.channel.sendCommand(id, { cmdId: commandId, type });
    return { commandId };
  }

  @Transactional()
  private async createLive(
    id: string,
    type: 'REBOOT' | 'IDENTIFY' | 'IDENTIFY_STOP',
    action: string,
  ): Promise<string> {
    const { online } = await this.get(id);
    if (!online) {
      throw DomainError.conflict(
        'DEVICE_NOT_REPORTING',
        'The device is not reporting; the command would wait until it reconnects',
        { id, type },
      );
    }
    const command = await this.devices.createCommand({
      deviceId: id,
      type,
      status: 'SENT',
      sentAt: this.clock.now(),
    });
    await this.record(action, id, { commandId: command.id });
    return command.id;
  }

  /**
   * Revokes the certificate and clears what the broker keeps for the device.
   * Its messages are ignored from now on (see sdd/device-protocol.md).
   */
  async decommission(id: string): Promise<void> {
    await this.markDecommissioned(id);
    await this.channel.forget(id);
  }

  @Transactional()
  private async markDecommissioned(id: string): Promise<void> {
    await this.require(id);
    const now = this.clock.now();
    await this.devices.update(id, {
      state: 'DECOMMISSIONED',
      decommissionedAt: now,
      roomId: null,
    });
    await this.devices.revokeCertificates(id, now);
    await this.alerts.close(
      id,
      ['DEVICE_OFFLINE', 'SAFE_HOLD', 'OTA_FAILED'],
      now,
    );
    await this.record('DEVICE_DECOMMISSIONED', id);
  }

  @Transactional()
  private async saveConfig(
    id: string,
    change: Partial<Omit<DesiredConfig, 'configVersion'>>,
  ): Promise<DesiredConfig> {
    const device = await this.require(id);
    const current = device.config;
    if (!current) throw new Error(`Device ${id} has no configuration`);
    const saved = await this.devices.upsertConfig(id, {
      txPowerDbm: change.txPowerDbm ?? current.txPowerDbm,
      advIntervalMs: change.advIntervalMs ?? current.advIntervalMs,
      displayMode: change.displayMode ?? current.displayMode,
      locale: change.locale ?? current.locale,
      desiredVersion: current.desiredVersion + 1,
    });
    await this.record('DEVICE_CONFIGURED', id, {
      ...change,
      configVersion: saved.desiredVersion,
    });
    return desiredConfig(saved);
  }

  private async require(id: string): Promise<DeviceWithDetails> {
    const device = await this.devices.findById(this.tenant.institutionId, id);
    if (!device || device.state === 'DECOMMISSIONED') {
      throw DomainError.notFound('DEVICE_NOT_FOUND', 'Device not found', {
        id,
      });
    }
    return device;
  }

  private async views(devices: DeviceWithDetails[]): Promise<DeviceView[]> {
    const institutionId = this.tenant.institutionId;
    const [rooms, institution] = await Promise.all([
      this.scheduling.roomSummaries(
        institutionId,
        devices.flatMap((d) => (d.roomId ? [d.roomId] : [])),
      ),
      this.institutions.findById(institutionId),
    ]);
    const limit = institution?.deviceOfflineAlertMinutes ?? 15;
    const now = this.clock.now();
    return devices.map((device) => ({
      device,
      roomName: (device.roomId && rooms.get(device.roomId)?.name) || null,
      online:
        device.lastSeenAt !== null && !isOverdue(device.lastSeenAt, now, limit),
    }));
  }

  private record(
    action: string,
    deviceId: string,
    data?: Record<string, unknown>,
  ) {
    return this.audit.record({
      institutionId: this.tenant.institutionId,
      actor: { type: 'USER', userId: this.tenant.user.userId },
      action,
      entityType: 'PhysicalMaster',
      entityId: deviceId,
      data,
    });
  }
}
