// Writes Mosquitto's TLS files for development to infra/mosquitto/certs/, using
// the device CA from .env (DEVICE_CA_*), so devices trust the broker with the
// CA certificate they receive when provisioned. Never use it in production.
// Usage: pnpm tsx scripts/create-dev-broker-certs.ts [--if-needed] [extra-hostname ...]
// The certificate always names this machine's LAN address, the one devices get
// (DeviceServerAddress). --if-needed (`make up`) keeps a certificate that
// already names it and otherwise adds it to the addresses it had, so a laptop
// moving between networks is trusted on each of them.
import 'dotenv/config';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DeviceCertificateAuthority } from '../src/modules/devices/certificate-authority.js';
import { lanAddress } from '../src/modules/devices/provisioning/server-address.js';

const args = process.argv.slice(2);
const ifNeeded = args.includes('--if-needed');
const extra = args.filter((a) => a !== '--if-needed');
const dir = resolve(import.meta.dirname, '../../../infra/mosquitto/certs');
const lan = lanAddress();

// Addresses in the current certificate: "DNS:localhost, IP Address:192.168.0.176".
const previous = existsSync(resolve(dir, 'server.pem'))
  ? (new X509Certificate(
      readFileSync(resolve(dir, 'server.pem')),
    ).subjectAltName
      ?.split(', ')
      .map((name) => name.replace(/^(DNS|IP Address):/, '')) ?? [])
  : [];
if (
  ifNeeded &&
  (lan === null || previous.includes(lan)) &&
  previous.length > 0
) {
  process.exit(0);
}

const certificate = process.env.DEVICE_CA_CERT_PEM_B64;
const key = process.env.DEVICE_CA_KEY_PEM_B64;
if (!certificate || !key) {
  console.error(
    'DEVICE_CA_CERT_PEM_B64 / DEVICE_CA_KEY_PEM_B64 missing: run scripts/create-dev-device-ca.ts first',
  );
  process.exit(1);
}
const ca = await DeviceCertificateAuthority.fromPem(
  Buffer.from(certificate, 'base64').toString('utf8'),
  Buffer.from(key, 'base64').toString('utf8'),
);
const hostnames = [
  ...new Set([
    'localhost',
    'mosquitto',
    ...(ifNeeded ? previous : []),
    ...(lan ? [lan] : []),
    ...extra,
  ]),
];
const server = await ca.issueServerCertificate('pruvision-broker', hostnames);

mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, 'device-ca.pem'), ca.certificatePem);
writeFileSync(resolve(dir, 'server.pem'), server.certificatePem);
writeFileSync(resolve(dir, 'server.key'), server.keyPem, { mode: 0o600 });
console.log(
  `Wrote device-ca.pem, server.pem, server.key to ${dir} for ${hostnames.join(', ')}`,
);
