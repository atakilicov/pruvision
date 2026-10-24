export class DatabaseHealthResponse {
  status: 'OK' | 'DOWN' | 'DISABLED';
  latencyMs: number | null;
}

export class MqttHealthResponse {
  /** DISABLED when no broker is configured (MQTT_URL empty). */
  status: 'OK' | 'DOWN' | 'DISABLED';
}

export class OutboxHealthResponse {
  pending: number;
  retrying: number;
  /** Events given up on after 10 attempts. */
  failed: number;
  oldestPendingAt: Date | null;
}

export class CountHealthResponse {
  total: number;
  active: number;
}

export class DeviceHealthResponse {
  total: number;
  online: number;
}

export class PlatformHealthResponse {
  status: 'OK' | 'DEGRADED';
  checkedAt: Date;
  uptimeSeconds: number;
  database: DatabaseHealthResponse;
  mqtt: MqttHealthResponse;
  outbox: OutboxHealthResponse;
  institutions: CountHealthResponse;
  devices: DeviceHealthResponse;
}
