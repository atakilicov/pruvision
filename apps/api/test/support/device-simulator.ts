import 'reflect-metadata';
import { webcrypto } from 'node:crypto';
import * as x509 from '@peculiar/x509';
import type {
  DesiredConfig,
  DeviceCommandMessage,
  DeviceSchedule,
  FirmwareOffer,
  LiveCount,
} from '../../src/modules/devices/device-channel.js';
import { DeviceChannel } from '../../src/modules/devices/device-channel.js';

const EC_P256 = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };

/** What a Physical Master does in Provisioning: its own key pair and a CSR. */
export async function deviceKeyAndCsr(): Promise<{
  csrPem: string;
  publicKeyHex: string;
}> {
  const keys = (await webcrypto.subtle.generateKey(EC_P256, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const csr = await x509.Pkcs10CertificateRequestGenerator.create({
    name: 'CN=PRUVISION Physical Master',
    keys,
    signingAlgorithm: EC_P256,
  });
  const spki = Buffer.from(
    await webcrypto.subtle.exportKey('spki', keys.publicKey),
  );
  return { csrPem: csr.toString('pem'), publicKeyHex: spki.toString('hex') };
}

/** Records what the backend sends to devices. */
export class RecordingDeviceChannel extends DeviceChannel {
  readonly schedules: { deviceId: string; schedule: DeviceSchedule }[] = [];
  readonly configs: { deviceId: string; config: DesiredConfig }[] = [];
  readonly commands: { deviceId: string; command: DeviceCommandMessage }[] = [];

  async publishSchedule(
    deviceId: string,
    schedule: DeviceSchedule,
  ): Promise<void> {
    this.schedules.push({ deviceId, schedule });
  }

  async publishDesiredConfig(
    deviceId: string,
    config: DesiredConfig,
  ): Promise<void> {
    this.configs.push({ deviceId, config });
  }

  async sendCommand(
    deviceId: string,
    command: DeviceCommandMessage,
  ): Promise<void> {
    this.commands.push({ deviceId, command });
  }

  readonly forgotten: string[] = [];
  readonly offers: { deviceId: string; offer: FirmwareOffer }[] = [];
  readonly live: { deviceId: string; count: LiveCount }[] = [];

  async publishLive(deviceId: string, count: LiveCount): Promise<void> {
    this.live.push({ deviceId, count });
  }

  async offerFirmware(deviceId: string, offer: FirmwareOffer): Promise<void> {
    this.offers.push({ deviceId, offer });
  }

  async forget(deviceId: string): Promise<void> {
    this.forgotten.push(deviceId);
  }

  lastSchedule(deviceId: string): DeviceSchedule | undefined {
    return this.schedules.filter((s) => s.deviceId === deviceId).at(-1)
      ?.schedule;
  }
}
