// Prints a development device CA as .env lines. Never use it in production.
// Usage: pnpm tsx scripts/create-dev-device-ca.ts >> .env
import { DeviceCertificateAuthority } from '../src/modules/devices/certificate-authority.js';

const { certificatePem, keyPem } = await DeviceCertificateAuthority.generate();
console.log(
  `DEVICE_CA_CERT_PEM_B64=${Buffer.from(certificatePem).toString('base64')}`,
);
console.log(`DEVICE_CA_KEY_PEM_B64=${Buffer.from(keyPem).toString('base64')}`);
