import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { Outbox } from '../../../shared/outbox/outbox.js';
import { Clock } from '../../../shared/time/clock.js';
import { OTA_STATUS_REPORTED, type OtaStatusReportedEvent } from '../events.js';
import { DevicesRepository } from '../repositories/devices.repository.js';
import { DeviceTelemetryService } from '../telemetry/device-telemetry.service.js';
import { MqttConnection } from './mqtt-connection.js';
import { deviceTopic, parseDeviceTopic } from './topics.js';

const MAX_PAYLOAD_BYTES = 16 * 1024;

/**
 * Routes device messages (api-design §8). The device ID in the topic is
 * enforced by the broker ACL (certificate CN), so it is trusted; the payload
 * is not: it is size-limited and parsed defensively.
 */
@Injectable()
export class DeviceMessageHandler implements OnModuleInit {
  private readonly logger = new Logger(DeviceMessageHandler.name);

  constructor(
    private readonly mqtt: MqttConnection,
    private readonly telemetry: DeviceTelemetryService,
    private readonly devices: DevicesRepository,
    private readonly outbox: Outbox,
    private readonly cls: ClsService,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.mqtt.onMessage((topic, payload) => void this.handle(topic, payload));
  }

  async handle(topic: string, payload: Buffer): Promise<void> {
    const route = parseDeviceTopic(topic);
    if (!route) return;
    // The device's Last Will clears its retained status with an empty message.
    if (payload.length === 0) return;
    const body = parse(payload);
    if (!body) {
      this.logger.warn(
        `Ignoring malformed ${route.suffix} from ${route.deviceId}`,
      );
      return;
    }
    try {
      await this.cls.run(() =>
        this.dispatch(route.deviceId, route.suffix, body),
      );
    } catch (error) {
      this.logger.error(
        `Handling ${route.suffix} from ${route.deviceId} failed`,
        error,
      );
    }
  }

  private async dispatch(
    deviceId: string,
    suffix: string,
    body: Record<string, unknown>,
  ): Promise<void> {
    switch (suffix) {
      case 'status':
        // Last Will: the broker publishes {"state":"OFFLINE"}; presence monitoring raises the alert.
        if (body.state === 'OFFLINE') return;
        return this.telemetry.handleStatus(deviceId, body);
      case 'config/reported':
        return this.telemetry.handleStatus(deviceId, {
          configVersion: body.configVersion as number,
        });
      case 'cmd/ack':
        return this.telemetry.handleCommandAck(deviceId, body);
      case 'time/req':
        return this.answerTime(deviceId, body);
      case 'ota/status':
        return this.reportOta(deviceId, body);
      case 'events':
        this.logger.log(`Event from ${deviceId}: ${String(body.type)}`);
        return;
    }
  }

  /** Cross-check for SNTP: the device compares serverTs with its own clock. */
  private async answerTime(
    deviceId: string,
    body: Record<string, unknown>,
  ): Promise<void> {
    if (!(await this.devices.findActive(deviceId))) return;
    await this.mqtt.publish(
      deviceTopic(deviceId, 'time/res'),
      JSON.stringify({
        seq: body.seq ?? null,
        deviceTs: body.deviceTs ?? null,
        serverTs: this.clock.now().getTime(),
      }),
      { qos: 0 },
    );
  }

  private async reportOta(
    deviceId: string,
    body: Record<string, unknown>,
  ): Promise<void> {
    const device = await this.devices.findActive(deviceId);
    if (
      !device ||
      typeof body.rolloutId !== 'string' ||
      typeof body.phase !== 'string'
    )
      return;
    const result = ['SUCCEEDED', 'ROLLED_BACK', 'FAILED'].includes(
      String(body.result),
    )
      ? (body.result as OtaStatusReportedEvent['result'])
      : undefined;
    await this.telemetry.handleOtaResult(deviceId, result);
    await this.outbox.publish<OtaStatusReportedEvent>(
      OTA_STATUS_REPORTED,
      {
        deviceId,
        rolloutId: body.rolloutId,
        phase: body.phase,
        result,
        ...(typeof body.error === 'string' && {
          error: body.error.slice(0, 500),
        }),
      },
      device.institutionId,
    );
  }
}

function parse(payload: Buffer): Record<string, unknown> | null {
  if (payload.length > MAX_PAYLOAD_BYTES) return null;
  try {
    const value: unknown = JSON.parse(payload.toString('utf8'));
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
