import { hostname } from 'node:os';
import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import mqtt, { type MqttClient } from 'mqtt';
import { backendSubscriptions } from './topics.js';

export interface MqttOptions {
  /** e.g. mqtt://mosquitto:1883 (internal listener); empty disables MQTT. */
  url?: string;
  username?: string;
  password?: string;
}

export const MQTT_OPTIONS = Symbol('MQTT_OPTIONS');

const STARTUP_WAIT_MS = 5000;
/** How long a publish waits for the broker before it is left queued in the client. */
const PUBLISH_WAIT_MS = 3000;

export type MessageListener = (topic: string, payload: Buffer) => void;

/**
 * The backend's MQTT client: one connection per process, subscribed to all
 * device-to-backend topics. Reconnects by itself; messages for a moment of
 * disconnection are kept by the broker (QoS 1, persistent session).
 */
@Injectable()
export class MqttConnection
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(MqttConnection.name);
  private client?: MqttClient;
  private listener?: MessageListener;

  constructor(@Inject(MQTT_OPTIONS) private readonly options: MqttOptions) {}

  get enabled(): boolean {
    return Boolean(this.options.url);
  }

  get connected(): boolean {
    return this.client?.connected ?? false;
  }

  /** Set by the message handler before the application starts. */
  onMessage(listener: MessageListener): void {
    this.listener = listener;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.options.url) {
      this.logger.warn('MQTT_URL is not set: device messages are only logged');
      return;
    }
    const url = this.options.url;
    // Not connectAsync: a broker that is not up yet must not stop the API from starting.
    const client = mqtt.connect(url, {
      clientId: `pruvision-api-${hostname()}-${process.pid}`,
      username: this.options.username,
      password: this.options.password,
      clean: false,
      reconnectPeriod: 2000,
      protocolVersion: 4, // MQTT 3.1.1: supported by Mosquitto, esp-mqtt and the test broker
    });
    this.client = client;
    client.on('message', (topic, payload) => this.listener?.(topic, payload));
    client.on('error', (error) =>
      this.logger.error(`MQTT error: ${error.message}`),
    );
    const subscribed = new Promise<void>((resolve) => {
      client.on('connect', () => {
        client
          .subscribeAsync(backendSubscriptions(), { qos: 1 })
          .then(() => this.logger.log(`Connected to ${url}`))
          .catch((error: Error) =>
            this.logger.error(`MQTT subscribe failed: ${error.message}`),
          )
          .finally(resolve);
      });
    });
    // Wait briefly so device messages right after start-up are not missed, then go on.
    const started = await Promise.race([
      subscribed.then(() => true),
      new Promise<false>((resolve) =>
        setTimeout(() => resolve(false), STARTUP_WAIT_MS).unref(),
      ),
    ]);
    if (!started) {
      this.logger.warn(
        `Broker ${url} not reachable yet; retrying in the background`,
      );
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client?.endAsync();
  }

  async publish(
    topic: string,
    payload: string,
    options: { retain?: boolean; qos?: 0 | 1 } = {},
  ): Promise<void> {
    if (!this.client) throw new Error('MQTT is not connected');
    const sent = this.client.publishAsync(topic, payload, {
      qos: options.qos ?? 1,
      retain: options.retain ?? false,
    });
    // While the broker is away mqtt.js keeps the message and delivers it after
    // reconnecting, but resolves only on PUBACK. Waiting for that would hold
    // up the outbox (every later event) and the device's HTTP request.
    let timer: NodeJS.Timeout | undefined;
    const queued = await Promise.race([
      sent.then(() => false),
      new Promise<true>((resolve) => {
        timer = setTimeout(() => resolve(true), PUBLISH_WAIT_MS);
        timer.unref();
      }),
    ]).finally(() => clearTimeout(timer));
    if (queued) {
      sent.catch((error: Error) =>
        this.logger.error(`MQTT publish to ${topic} failed: ${error.message}`),
      );
      this.logger.warn(
        `Broker did not confirm ${topic} yet; it is sent after reconnecting`,
      );
    }
  }
}
