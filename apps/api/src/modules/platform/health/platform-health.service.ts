import { Injectable } from '@nestjs/common';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { Clock } from '../../../shared/time/clock.js';
import { DeviceFirmware, MqttConnection } from '../../devices/index.js';
import { InstitutionAdministration } from '../../institution/index.js';
import { PlatformHealthRepository } from './platform-health.repository.js';

export type ComponentStatus = 'OK' | 'DOWN' | 'DISABLED';

export interface PlatformHealth {
  status: 'OK' | 'DEGRADED';
  checkedAt: Date;
  uptimeSeconds: number;
  database: { status: ComponentStatus; latencyMs: number | null };
  mqtt: { status: ComponentStatus };
  /** Background work waiting in the outbox; `failed` events were given up on. */
  outbox: {
    pending: number;
    retrying: number;
    failed: number;
    oldestPendingAt: Date | null;
  };
  institutions: { total: number; active: number };
  devices: { total: number; online: number };
}

/** UC-18 step 2 (P01): service health without any attendance content (AD-09). */
@Injectable()
export class PlatformHealthService {
  constructor(
    private readonly health: PlatformHealthRepository,
    private readonly mqtt: MqttConnection,
    private readonly outbox: Outbox,
    private readonly institutions: InstitutionAdministration,
    private readonly devices: DeviceFirmware,
    private readonly clock: Clock,
  ) {}

  async check(): Promise<PlatformHealth> {
    const started = performance.now();
    let database: PlatformHealth['database'];
    try {
      await this.health.ping();
      database = {
        status: 'OK',
        latencyMs: Math.round(performance.now() - started),
      };
    } catch {
      database = { status: 'DOWN', latencyMs: null };
    }
    const mqtt: ComponentStatus = !this.mqtt.enabled
      ? 'DISABLED'
      : this.mqtt.connected
        ? 'OK'
        : 'DOWN';
    const [outbox, institutions, fleet] =
      database.status === 'OK'
        ? await Promise.all([
            this.outbox.backlog(),
            this.institutions.list(),
            this.devices.fleet(),
          ])
        : [
            { pending: 0, retrying: 0, failed: 0, oldestPendingAt: null },
            [],
            [],
          ];
    return {
      status:
        database.status === 'OK' && mqtt !== 'DOWN' && outbox.failed === 0
          ? 'OK'
          : 'DEGRADED',
      checkedAt: this.clock.now(),
      uptimeSeconds: Math.round(process.uptime()),
      database,
      mqtt: { status: mqtt },
      outbox,
      institutions: {
        total: institutions.length,
        active: institutions.filter((i) => i.status === 'ACTIVE').length,
      },
      devices: {
        total: fleet.length,
        online: fleet.filter((d) => d.online).length,
      },
    };
  }
}
