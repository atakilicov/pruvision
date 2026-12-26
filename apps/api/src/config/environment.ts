import { plainToInstance, Type } from 'class-transformer';
import {
  IsBase64,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';
import type { ConfigService } from '@nestjs/config';

export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

/** Environment variables of the API process; validated once at start-up. */
export class Environment {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  @IsString()
  DATABASE_URL: string;

  @IsString()
  @MinLength(32)
  JWT_SECRET: string;

  @Type(() => Number)
  @IsInt()
  @Min(60)
  JWT_ACCESS_TTL_SECONDS = 900;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  REFRESH_TTL_MOBILE_DAYS = 30;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  REFRESH_TTL_WEB_HOURS = 12;

  /** Requests per minute and client IP on /auth endpoints. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_RATE_LIMIT_PER_MINUTE = 20;

  /** How often the outbox relay delivers events; 0 disables it (tests). */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  OUTBOX_POLL_MS = 1000;

  /** How often Physical Master sessions are started/ended automatically; 0 disables it (tests). */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  SESSION_CLOCK_MS = 30_000;

  /** How often device presence is checked; 0 disables it (tests). */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  DEVICE_PRESENCE_MS = 60_000;

  /** How often the retention job runs; 0 disables it (tests). */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  RETENTION_MS = 86_400_000;

  /** How often due SIS synchronisations are started (sdd/sis-integration.md §7); 0 disables it (tests). */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  SIS_SYNC_MS = 300_000;

  /** How often changed sessions are pushed to the SIS (§6); 0 disables it (tests). */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  SIS_PUSH_MS = 15_000;

  /** Uploaded imports and finished exports (a volume on the server in Turkey, NFR-L2). */
  @IsString()
  FILES_DIR = 'var/files';

  /** Device CA certificate and PKCS#8 key (PEM, base64-encoded); see scripts/create-dev-device-ca.ts. */
  @IsOptional()
  @IsBase64()
  DEVICE_CA_CERT_PEM_B64?: string;

  @IsOptional()
  @IsBase64()
  DEVICE_CA_KEY_PEM_B64?: string;

  /** Backend connection to the broker's internal listener, e.g. mqtt://localhost:1883; empty disables MQTT. */
  @IsOptional()
  @IsString()
  MQTT_URL?: string;

  @IsOptional()
  @IsString()
  MQTT_USERNAME?: string;

  @IsOptional()
  @IsString()
  MQTT_PASSWORD?: string;

  /**
   * Broker address handed to devices after provisioning. localhost (development)
   * means this machine's current LAN address (DeviceServerAddress).
   */
  @IsString()
  MQTT_PUBLIC_HOST = 'localhost';

  @Type(() => Number)
  @IsInt()
  MQTT_PUBLIC_PORT = 8883;

  /** e.g. smtps://user:pass@smtp.example.edu.tr:465; empty writes e-mails to the log. */
  @IsOptional()
  @IsString()
  SMTP_URL?: string;

  @IsString()
  MAIL_FROM = 'PRUVISION <no-reply@pruvision.local>';

  /** Firebase service account JSON, base64; empty logs push messages instead of sending them. */
  @IsOptional()
  @IsBase64()
  FCM_SERVICE_ACCOUNT_JSON_B64?: string;

  /** Comma-separated list of allowed browser origins. */
  @IsString()
  CORS_ORIGINS = '';

  /** 32 random bytes, base64 (`openssl rand -base64 32`); encrypts session secrets. */
  @IsBase64()
  @Length(44, 44)
  DATA_ENCRYPTION_KEY: string;

  /**
   * Public base URL of this API; firmware download links point here (UC-18).
   * Physical Masters get it with localhost replaced by the LAN address.
   */
  @IsUrl({ require_tld: false })
  API_PUBLIC_URL = 'http://localhost:3000';

  /** Base URL of the web panel; used in invitation and password reset links. */
  @IsUrl({ require_tld: false })
  APP_WEB_URL = 'http://localhost:3001';
}

export type AppConfigService = ConfigService<Environment, true>;

export function validateEnvironment(raw: Record<string, unknown>): Environment {
  const environment = plainToInstance(Environment, raw);
  const errors = validateSync(environment);
  if (errors.length > 0) {
    const messages = errors.flatMap((error) =>
      Object.values(error.constraints ?? {}),
    );
    throw new Error(`Invalid environment:\n  ${messages.join('\n  ')}`);
  }
  return environment;
}
