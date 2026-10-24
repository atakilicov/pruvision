import 'reflect-metadata';
import { createHash, webcrypto } from 'node:crypto';
import { isIP } from 'node:net';
import * as x509 from '@peculiar/x509';
import { DomainError } from '../../shared/errors/domain-error.js';

x509.cryptoProvider.set(webcrypto as unknown as Crypto);

const EC_P256 = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };
/** Device certificates are renewed with the firmware; one year is enough for the pilot. */
const CERTIFICATE_DAYS = 365;

export interface IssuedCertificate {
  pem: string;
  serialHex: string;
  fingerprintSha256: string;
  notBefore: Date;
  notAfter: Date;
}

/**
 * Signs device certificates for MQTT mutual TLS (AD-06, NFR-S3). The device
 * keeps its private key; it sends only a CSR. The certificate's CN is the
 * device ID, which the broker uses as the username for the topic ACL.
 */
export class DeviceCertificateAuthority {
  private constructor(
    private readonly caCertificate: x509.X509Certificate | null,
    private readonly caKey: CryptoKey | null,
  ) {}

  static unconfigured(): DeviceCertificateAuthority {
    return new DeviceCertificateAuthority(null, null);
  }

  static async fromPem(
    certificatePem: string,
    pkcs8KeyPem: string,
  ): Promise<DeviceCertificateAuthority> {
    const der = Buffer.from(
      pkcs8KeyPem.replace(/-----[^-]+-----|\s/g, ''),
      'base64',
    );
    const key = await webcrypto.subtle.importKey('pkcs8', der, EC_P256, false, [
      'sign',
    ]);
    return new DeviceCertificateAuthority(
      new x509.X509Certificate(certificatePem),
      key as CryptoKey,
    );
  }

  /** A throw-away CA for development and tests. */
  static async generate(name = 'CN=PRUVISION Development Device CA'): Promise<{
    authority: DeviceCertificateAuthority;
    certificatePem: string;
    keyPem: string;
  }> {
    const keys = (await webcrypto.subtle.generateKey(EC_P256, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const certificate = await x509.X509CertificateGenerator.createSelfSigned({
      name,
      keys,
      signingAlgorithm: EC_P256,
      notAfter: new Date(Date.now() + 10 * 365 * 86_400_000),
      extensions: [
        new x509.BasicConstraintsExtension(true, 0, true),
        new x509.KeyUsagesExtension(
          x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign,
          true,
        ),
      ],
    });
    const keyPem = toPkcs8Pem(
      await webcrypto.subtle.exportKey('pkcs8', keys.privateKey),
    );
    return {
      authority: new DeviceCertificateAuthority(certificate, keys.privateKey),
      certificatePem: certificate.toString('pem'),
      keyPem,
    };
  }

  get certificatePem(): string {
    return this.configured().certificate.toString('pem');
  }

  /** Throws CSR_INVALID unless the CSR parses, is self-signed correctly and uses an EC P-256 key. */
  static async assertValidCsr(csrPem: string): Promise<void> {
    let csr: x509.Pkcs10CertificateRequest;
    try {
      csr = new x509.Pkcs10CertificateRequest(csrPem);
    } catch {
      throw csrInvalid();
    }
    const algorithm = csr.publicKey.algorithm as EcKeyAlgorithm;
    if (
      algorithm.name !== 'ECDSA' ||
      algorithm.namedCurve !== 'P-256' ||
      !(await csr.verify())
    ) {
      throw csrInvalid();
    }
  }

  async issue(
    csrPem: string,
    deviceId: string,
    now: Date,
  ): Promise<IssuedCertificate> {
    const { certificate: ca, key } = this.configured();
    await DeviceCertificateAuthority.assertValidCsr(csrPem);
    const csr = new x509.Pkcs10CertificateRequest(csrPem);
    const notAfter = new Date(now.getTime() + CERTIFICATE_DAYS * 86_400_000);
    const certificate = await x509.X509CertificateGenerator.create({
      subject: `CN=${deviceId}`,
      issuer: ca.subject,
      publicKey: csr.publicKey,
      signingKey: key,
      signingAlgorithm: EC_P256,
      notBefore: now,
      notAfter,
      extensions: [
        new x509.BasicConstraintsExtension(false, undefined, true),
        new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
        new x509.ExtendedKeyUsageExtension(
          [x509.ExtendedKeyUsage.clientAuth],
          false,
        ),
      ],
    });
    return {
      pem: certificate.toString('pem'),
      serialHex: certificate.serialNumber,
      fingerprintSha256: createHash('sha256')
        .update(Buffer.from(certificate.rawData))
        .digest('hex'),
      notBefore: now,
      notAfter,
    };
  }

  /**
   * The broker's TLS certificate, signed by the same CA that devices trust (dev tooling).
   * IP addresses become IP SANs: TLS clients such as mbedTLS match an IP host only against those.
   */
  async issueServerCertificate(
    commonName: string,
    hostnames: string[],
    now = new Date(),
  ): Promise<{ certificatePem: string; keyPem: string }> {
    const { certificate: ca, key } = this.configured();
    const keys = (await webcrypto.subtle.generateKey(EC_P256, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const certificate = await x509.X509CertificateGenerator.create({
      subject: `CN=${commonName}`,
      issuer: ca.subject,
      publicKey: keys.publicKey,
      signingKey: key,
      signingAlgorithm: EC_P256,
      notBefore: now,
      notAfter: new Date(now.getTime() + CERTIFICATE_DAYS * 86_400_000),
      extensions: [
        new x509.BasicConstraintsExtension(false, undefined, true),
        new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
        new x509.ExtendedKeyUsageExtension(
          [x509.ExtendedKeyUsage.serverAuth],
          false,
        ),
        new x509.SubjectAlternativeNameExtension(
          hostnames.map((value) => ({
            type: isIP(value) ? ('ip' as const) : ('dns' as const),
            value,
          })),
        ),
      ],
    });
    return {
      certificatePem: certificate.toString('pem'),
      keyPem: toPkcs8Pem(
        await webcrypto.subtle.exportKey('pkcs8', keys.privateKey),
      ),
    };
  }

  private configured(): { certificate: x509.X509Certificate; key: CryptoKey } {
    if (!this.caCertificate || !this.caKey) {
      throw DomainError.unavailable(
        'DEVICE_CA_NOT_CONFIGURED',
        'Device registration is not available: the device CA is not configured',
      );
    }
    return { certificate: this.caCertificate, key: this.caKey };
  }
}

function toPkcs8Pem(der: ArrayBuffer): string {
  const base64 = Buffer.from(der)
    .toString('base64')
    .match(/.{1,64}/g)!
    .join('\n');
  return `-----BEGIN PRIVATE KEY-----\n${base64}\n-----END PRIVATE KEY-----\n`;
}

function csrInvalid(): DomainError {
  return DomainError.invalid(
    'CSR_INVALID',
    'The certificate request is not a valid EC P-256 CSR',
  );
}
