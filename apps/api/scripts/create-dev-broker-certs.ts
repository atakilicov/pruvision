// Writes Mosquitto's TLS files for development to infra/mosquitto/certs/, using
// the device CA from .env (DEVICE_CA_*), so devices trust the broker with the
// CA certificate they receive when provisioned. Never use it in production.
// Usage: pnpm tsx scripts/create-dev-broker-certs.ts [extra-hostname ...]
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DeviceCertificateAuthority } from '../src/modules/devices/certificate-authority.js';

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
const hostnames = ['localhost', 'mosquitto', ...process.argv.slice(2)];
const server = await ca.issueServerCertificate('pruvision-broker', hostnames);

const dir = resolve(import.meta.dirname, '../../../infra/mosquitto/certs');
mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, 'device-ca.pem'), ca.certificatePem);
writeFileSync(resolve(dir, 'server.pem'), server.certificatePem);
writeFileSync(resolve(dir, 'server.key'), server.keyPem, { mode: 0o600 });
console.log(
  `Wrote device-ca.pem, server.pem, server.key to ${dir} for ${hostnames.join(', ')}`,
);
