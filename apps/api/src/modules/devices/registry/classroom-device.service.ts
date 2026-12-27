import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import { Clock } from '../../../shared/time/clock.js';
import {
  SchedulingFacade,
  type SessionContext,
} from '../../scheduling/index.js';
import { DevicesRepository } from '../repositories/devices.repository.js';
import { DevicesService, type DeviceView } from './devices.service.js';

export type ClassroomCommand = 'resync' | 'reboot' | 'identify';

/** An instructor may prepare the room's device this long before the lecture. */
const COMMANDS_BEFORE_START_MS = 30 * 60_000;

/**
 * I10: the instructor of a session reaches the Physical Master in its room
 * without admin rights: see whether it works, make it flash to find it, send
 * the schedule again or restart it. Only while the session is not over, and
 * only for a course the caller manages; everything else stays with the admin
 * (UC-15).
 */
@Injectable()
export class ClassroomDeviceService {
  constructor(
    private readonly devices: DevicesRepository,
    private readonly registry: DevicesService,
    private readonly scheduling: SchedulingFacade,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async get(sessionId: string): Promise<DeviceView> {
    return this.registry.get((await this.deviceFor(sessionId)).deviceId);
  }

  async send(
    sessionId: string,
    command: ClassroomCommand,
  ): Promise<{ commandId: string }> {
    const { deviceId, session } = await this.deviceFor(sessionId);
    // The device serves other courses too: an instructor acts on it only
    // around their own lecture, not days ahead in someone else's.
    const now = this.clock.now().getTime();
    const running = session.state === 'ACTIVE' || session.state === 'PAUSED';
    const near =
      now >= session.startsAt.getTime() - COMMANDS_BEFORE_START_MS &&
      now <= session.endsAt.getTime();
    if (!running && !near) {
      throw DomainError.conflict(
        'SESSION_NOT_NEAR',
        'The device can be controlled from 30 minutes before the lecture until its end',
        { startsAt: session.startsAt.toISOString() },
      );
    }
    switch (command) {
      case 'resync':
        return this.registry.resync(deviceId);
      case 'reboot':
        return this.registry.reboot(deviceId);
      case 'identify':
        return this.registry.identify(deviceId);
    }
  }

  private async deviceFor(
    sessionId: string,
  ): Promise<{ deviceId: string; session: SessionContext }> {
    const institutionId = this.tenant.institutionId;
    const session = await this.scheduling.sessionContext(
      institutionId,
      sessionId,
    );
    if (!session) {
      throw DomainError.notFound('SESSION_NOT_FOUND', 'Session not found', {
        sessionId,
      });
    }
    await this.scheduling.assertCanManageCourse(session.courseId);
    if (session.state === 'ENDED' || session.state === 'CANCELLED') {
      throw DomainError.conflict(
        'SESSION_INVALID_STATE',
        'The session is over; ask an administrator about the device',
        { state: session.state },
      );
    }
    const device = await this.devices.findActiveInRoom(
      institutionId,
      session.roomId,
    );
    if (!device) {
      throw DomainError.notFound(
        'NO_DEVICE_IN_ROOM',
        'This room has no Physical Master',
        { roomId: session.roomId },
      );
    }
    return { deviceId: device.id, session };
  }
}
