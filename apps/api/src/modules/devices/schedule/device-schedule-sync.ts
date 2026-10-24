import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Outbox, type DomainEvent } from '../../../shared/outbox/outbox.js';
import { POLICY_CHANGED } from '../../policy/index.js';
import {
  SESSION_CHANGED,
  SESSIONS_GENERATED,
  type SessionChangedEvent,
  type SessionsGeneratedEvent,
} from '../../scheduling/index.js';
import { DevicesRepository } from '../repositories/devices.repository.js';
import { DeviceScheduleService } from './device-schedule.service.js';

/**
 * Keeps the retained `schedule` of every Physical Master current: after any
 * session change in its room, new sessions, or a policy change (window counts).
 */
@Injectable()
export class DeviceScheduleSync implements OnModuleInit {
  private readonly logger = new Logger(DeviceScheduleSync.name);

  constructor(
    private readonly outbox: Outbox,
    private readonly devices: DevicesRepository,
    private readonly schedule: DeviceScheduleService,
  ) {}

  onModuleInit(): void {
    const byRooms = async (
      event: DomainEvent<SessionChangedEvent | SessionsGeneratedEvent>,
    ) => this.publishForRooms(event.institutionId!, event.payload.roomIds);
    this.outbox.subscribe(SESSION_CHANGED, byRooms);
    this.outbox.subscribe(SESSIONS_GENERATED, byRooms);
    this.outbox.subscribe(POLICY_CHANGED, async (event) =>
      this.publishForInstitution(event.institutionId!),
    );
  }

  private async publishForRooms(
    institutionId: string,
    roomIds: string[],
  ): Promise<void> {
    for (const roomId of roomIds) {
      const device = await this.devices.findActiveInRoom(institutionId, roomId);
      if (device) await this.schedule.publish(device.id);
    }
  }

  private async publishForInstitution(institutionId: string): Promise<void> {
    const devices = await this.devices.list(institutionId, {});
    for (const device of devices) {
      if (device.roomId) await this.schedule.publish(device.id);
    }
    this.logger.debug(
      `Republished ${devices.length} schedules after a policy change`,
    );
  }
}
