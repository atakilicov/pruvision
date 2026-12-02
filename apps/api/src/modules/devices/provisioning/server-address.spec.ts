import type { ConfigService } from '@nestjs/config';
import type { NetworkInterfaceInfo } from 'node:os';
import type { Environment } from '../../../config/environment.js';
import { DeviceServerAddress, lanAddress } from './server-address.js';

function ipv4(address: string, internal = false): NetworkInterfaceInfo {
  return {
    address,
    internal,
    family: 'IPv4',
    netmask: '255.255.255.0',
    mac: '00:00:00:00:00:00',
    cidr: `${address}/24`,
  };
}

describe('Server address for Physical Masters', () => {
  it('takes the Wi-Fi or wired address, not Docker, VPN or loopback', () => {
    expect(
      lanAddress({
        lo0: [ipv4('127.0.0.1', true)],
        bridge100: [ipv4('192.168.64.1')],
        utun4: [ipv4('100.64.0.2')],
        en0: [ipv4('10.2.118.142')],
      }),
    ).toBe('10.2.118.142');
    expect(lanAddress({ lo0: [ipv4('127.0.0.1', true)] })).toBeNull();
  });

  it('replaces only loopback addresses', () => {
    const address = (values: Partial<Environment>) =>
      new DeviceServerAddress({
        get: (key: keyof Environment) => values[key],
      } as unknown as ConfigService<Environment, true>);

    const production = address({
      API_PUBLIC_URL: 'https://api.pruvision.edu.tr',
      MQTT_PUBLIC_HOST: 'mqtt.pruvision.edu.tr',
      MQTT_PUBLIC_PORT: 8883,
    });
    expect(production.apiUrl()).toBe('https://api.pruvision.edu.tr');
    expect(production.mqttHost()).toBe('mqtt.pruvision.edu.tr');

    const development = address({
      API_PUBLIC_URL: 'http://localhost:3000',
      MQTT_PUBLIC_HOST: 'localhost',
    });
    const lan = lanAddress();
    expect(development.apiUrl()).toBe(`http://${lan ?? 'localhost'}:3000`);
    expect(development.mqttHost()).toBe(lan ?? 'localhost');
  });
});
