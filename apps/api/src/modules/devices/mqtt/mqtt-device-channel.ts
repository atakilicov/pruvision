import { Injectable } from '@nestjs/common';
import {
  DeviceChannel,
  type DesiredConfig,
  type DeviceCommandMessage,
  type DeviceSchedule,
  type FirmwareOffer,
  type LiveCount,
} from '../device-channel.js';
import { MqttConnection } from './mqtt-connection.js';
import { deviceTopic } from './topics.js';

/**
 * DeviceChannel over MQTT. Schedule and desired config are retained, so a
 * device that (re)connects receives the latest ones at once (UC-15 4a).
 */
@Injectable()
export class MqttDeviceChannel extends DeviceChannel {
  constructor(private readonly mqtt: MqttConnection) {
    super();
  }

  publishSchedule(deviceId: string, schedule: DeviceSchedule): Promise<void> {
    return this.mqtt.publish(
      deviceTopic(deviceId, 'schedule'),
      JSON.stringify(schedule),
      { retain: true },
    );
  }

  publishDesiredConfig(deviceId: string, config: DesiredConfig): Promise<void> {
    return this.mqtt.publish(
      deviceTopic(deviceId, 'config/desired'),
      JSON.stringify(config),
      { retain: true },
    );
  }

  sendCommand(deviceId: string, command: DeviceCommandMessage): Promise<void> {
    return this.mqtt.publish(
      deviceTopic(deviceId, 'cmd'),
      JSON.stringify(command),
    );
  }

  /** QoS 0, not retained: a counter is only worth showing while it is current. */
  publishLive(deviceId: string, count: LiveCount): Promise<void> {
    return this.mqtt.publish(
      deviceTopic(deviceId, 'live'),
      JSON.stringify(count),
      {
        qos: 0,
      },
    );
  }

  /** Not retained: an offer is valid only while its download link is. */
  offerFirmware(deviceId: string, offer: FirmwareOffer): Promise<void> {
    return this.mqtt.publish(
      deviceTopic(deviceId, 'ota'),
      JSON.stringify(offer),
    );
  }

  /** An empty retained message deletes the retained one: no session secrets stay in the broker. */
  async forget(deviceId: string): Promise<void> {
    await this.mqtt.publish(deviceTopic(deviceId, 'schedule'), '', {
      retain: true,
    });
    await this.mqtt.publish(deviceTopic(deviceId, 'config/desired'), '', {
      retain: true,
    });
  }
}
