import {
  backendSubscriptions,
  deviceTopic,
  parseDeviceTopic,
} from './topics.js';

const id = '0193a5f0-1111-7aaa-8bbb-000000000001';

describe('MQTT topics (api-design §8)', () => {
  it('builds per-device topics', () => {
    expect(deviceTopic(id, 'schedule')).toBe(`pv/v1/d/${id}/schedule`);
    expect(backendSubscriptions()).toContain('pv/v1/d/+/cmd/ack');
  });

  it('parses only device-to-backend topics with a device ID', () => {
    expect(parseDeviceTopic(`pv/v1/d/${id}/config/reported`)).toEqual({
      deviceId: id,
      suffix: 'config/reported',
    });
    expect(parseDeviceTopic(`pv/v1/d/${id}/schedule`)).toBeNull();
    expect(parseDeviceTopic('pv/v1/d/not-an-id/status')).toBeNull();
    expect(parseDeviceTopic(`other/${id}/status`)).toBeNull();
  });
});
