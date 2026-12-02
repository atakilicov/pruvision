import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';
import type { Environment } from '../../../config/environment.js';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '']);

// Virtual interfaces a Physical Master cannot reach: Docker, VPN tunnels, VMs, AirDrop.
const VIRTUAL =
  /^(lo|bridge|docker|br-|veth|utun|tun|tap|vmnet|vboxnet|llw|awdl|anpi|ap\d)/;

/**
 * This machine's IPv4 address on the local network, or null. Wired and Wi-Fi
 * interfaces come first (en0, en1, eth0, wlan0), so a development laptop
 * hands out the address its Wi-Fi has right now.
 */
export function lanAddress(
  interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(),
): string | null {
  const candidates = Object.entries(interfaces)
    .filter(([name]) => !VIRTUAL.test(name))
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
  for (const [, addresses] of candidates) {
    const ipv4 = addresses?.find((a) => a.family === 'IPv4' && !a.internal);
    if (ipv4) return ipv4.address;
  }
  return null;
}

function rank(name: string): number {
  return /^(en|eth|wlan|wl)\d/.test(name) ? 0 : 1;
}

/**
 * Where a Physical Master reaches this server: the API for provisioning and
 * the broker for MQTT. Configured public addresses win; a loopback or empty
 * one (development) becomes the LAN address, read on every call so it follows
 * the laptop to another network without a restart.
 */
@Injectable()
export class DeviceServerAddress {
  constructor(private readonly config: ConfigService<Environment, true>) {}

  apiUrl(): string {
    const url = new URL(this.config.get('API_PUBLIC_URL', { infer: true }));
    if (LOOPBACK.has(url.hostname.replace(/^\[|\]$/g, ''))) {
      url.hostname = lanAddress() ?? url.hostname;
    }
    return url.origin;
  }

  mqttHost(): string {
    const host = this.config.get('MQTT_PUBLIC_HOST', { infer: true }) ?? '';
    return LOOPBACK.has(host) ? (lanAddress() ?? 'localhost') : host;
  }

  mqttPort(): number {
    return this.config.get('MQTT_PUBLIC_PORT', { infer: true });
  }
}
