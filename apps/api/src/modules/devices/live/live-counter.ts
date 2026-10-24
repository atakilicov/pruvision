import { Injectable, OnModuleInit } from '@nestjs/common';
import { Outbox } from '../../../shared/outbox/outbox.js';
import {
  AttendanceStatistics,
  EVIDENCE_ACCEPTED,
  type EvidenceAcceptedEvent,
} from '../../attendance/index.js';
import { SchedulingFacade } from '../../scheduling/index.js';
import { DeviceChannel } from '../device-channel.js';
import { DevicesRepository } from '../repositories/devices.repository.js';

/**
 * The Physical Master shows how many students checked in during the open
 * window ("4/10"). Each accepted evidence sends the current count to the
 * device in the session's room (device-protocol §3.9).
 */
@Injectable()
export class LiveCounter implements OnModuleInit {
  constructor(
    private readonly outbox: Outbox,
    private readonly scheduling: SchedulingFacade,
    private readonly attendance: AttendanceStatistics,
    private readonly devices: DevicesRepository,
    private readonly channel: DeviceChannel,
  ) {}

  onModuleInit(): void {
    this.outbox.subscribe<EvidenceAcceptedEvent>(
      EVIDENCE_ACCEPTED,
      ({ institutionId, payload }) => this.publish(institutionId!, payload),
    );
  }

  async publish(
    institutionId: string,
    event: EvidenceAcceptedEvent,
  ): Promise<void> {
    const session = await this.scheduling.sessionContext(
      institutionId,
      event.sessionId,
    );
    if (!session || session.masterType !== 'PHYSICAL') return;
    const device = await this.devices.findActiveInRoom(
      institutionId,
      session.roomId,
    );
    if (!device) return;
    const [present, enrolled] = await Promise.all([
      this.attendance.studentsInWindow(
        institutionId,
        event.sessionId,
        event.windowIndex,
      ),
      this.scheduling.enrolledStudentIds(event.courseId),
    ]);
    await this.channel.publishLive(device.id, {
      sessionId: event.sessionId,
      windowIndex: event.windowIndex,
      present,
      enrolled: enrolled.length,
    });
  }
}
