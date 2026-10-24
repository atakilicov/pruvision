import { Injectable } from '@nestjs/common';
import { Clock } from '../../../shared/time/clock.js';
import { SchedulingFacade } from '../../scheduling/index.js';
import { DeviceChannel, type DeviceSchedule } from '../device-channel.js';
import { DevicesRepository } from '../repositories/devices.repository.js';

/** How far ahead a Physical Master knows its sessions, for Offline Operation (NFR-R4). */
export const SCHEDULE_HORIZON_DAYS = 7;

/** Builds and sends the `schedule` message of api-design §8. */
@Injectable()
export class DeviceScheduleService {
  constructor(
    private readonly devices: DevicesRepository,
    private readonly scheduling: SchedulingFacade,
    private readonly channel: DeviceChannel,
    private readonly clock: Clock,
  ) {}

  async build(deviceId: string): Promise<DeviceSchedule> {
    const device = await this.devices.findActive(deviceId);
    const now = this.clock.now();
    const validUntil = new Date(
      now.getTime() + SCHEDULE_HORIZON_DAYS * 86_400_000,
    );
    const entries = device?.roomId
      ? await this.scheduling.roomSchedule(
          device.institutionId,
          device.roomId,
          now,
          validUntil,
        )
      : [];
    const room = device?.roomId
      ? (
          await this.scheduling.roomSummaries(device.institutionId, [
            device.roomId,
          ])
        ).get(device.roomId)
      : undefined;
    return {
      scheduleVersion: Math.floor(now.getTime() / 1000),
      validUntil: validUntil.toISOString(),
      roomName: room?.name ?? null,
      sessions: entries.map((e) => ({
        sessionId: e.sessionId,
        courseCode: e.courseCode,
        courseTitle: e.courseTitle,
        instructorName: e.instructorName,
        startsAt: e.startsAt.toISOString(),
        endsAt: e.endsAt.toISOString(),
        toleranceMinutes: e.toleranceMinutes,
        qrEnabled: e.additionalEvidenceEnabled,
        enrolled: e.enrolled,
        identifierSecret: e.secret.toString('base64'),
        windows: e.windows.map((w) => ({
          index: w.index,
          startsAt: w.startsAt.toISOString(),
          endsAt: w.endsAt.toISOString(),
        })),
      })),
    };
  }

  async publish(deviceId: string): Promise<void> {
    await this.channel.publishSchedule(deviceId, await this.build(deviceId));
  }
}
