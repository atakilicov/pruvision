/** MQTT topic contract with the Physical Masters (api-design §8, sdd/device-protocol.md). */
export const TOPIC_ROOT = 'pv/v1/d';

/** Published by the backend to the device (the device subscribes). */
export const TO_DEVICE = [
  'schedule',
  'config/desired',
  'cmd',
  'time/res',
  'ota',
  'live',
] as const;
/** Published by the device (the backend subscribes). */
export const FROM_DEVICE = [
  'status',
  'events',
  'config/reported',
  'cmd/ack',
  'time/req',
  'ota/status',
] as const;

export type ToDevice = (typeof TO_DEVICE)[number];
export type FromDevice = (typeof FROM_DEVICE)[number];

export function deviceTopic(
  deviceId: string,
  suffix: ToDevice | FromDevice,
): string {
  return `${TOPIC_ROOT}/${deviceId}/${suffix}`;
}

/** Subscriptions of the backend: every device, every device-to-backend topic. */
export function backendSubscriptions(): string[] {
  return FROM_DEVICE.map((suffix) => `${TOPIC_ROOT}/+/${suffix}`);
}

const DEVICE_ID = /^[0-9a-f-]{36}$/;

/** Splits a device-to-backend topic; null for anything else. */
export function parseDeviceTopic(
  topic: string,
): { deviceId: string; suffix: FromDevice } | null {
  if (!topic.startsWith(`${TOPIC_ROOT}/`)) return null;
  const rest = topic.slice(TOPIC_ROOT.length + 1);
  const slash = rest.indexOf('/');
  if (slash < 0) return null;
  const deviceId = rest.slice(0, slash);
  const suffix = rest.slice(slash + 1);
  if (
    !DEVICE_ID.test(deviceId) ||
    !(FROM_DEVICE as readonly string[]).includes(suffix)
  )
    return null;
  return { deviceId, suffix: suffix as FromDevice };
}
