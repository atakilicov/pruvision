import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { Environment } from '../config/environment.js';
import { SecretBox } from './crypto/secret-box.js';
import { LogMailer, Mailer } from './mail/mailer.js';
import { SmtpMailer } from './mail/smtp-mailer.js';
import { FileStorage, LocalFileStorage } from './storage/file-storage.js';
import { TenantContext } from './tenancy/tenant-context.js';
import { Clock, SystemClock } from './time/clock.js';

/** Infrastructure every module may use: tenant context, clock, JWT, mail, encryption, file storage. */
@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: {
          algorithm: 'HS256',
          expiresIn: config.get('JWT_ACCESS_TTL_SECONDS', { infer: true }),
        },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  providers: [
    TenantContext,
    { provide: Clock, useClass: SystemClock },
    {
      provide: Mailer,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => {
        const url = config.get('SMTP_URL', { infer: true });
        return url
          ? new SmtpMailer(url, config.get('MAIL_FROM', { infer: true }))
          : new LogMailer();
      },
    },
    {
      provide: FileStorage,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) =>
        new LocalFileStorage(config.get('FILES_DIR', { infer: true })),
    },
    {
      provide: SecretBox,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) =>
        new SecretBox(
          Buffer.from(
            config.get('DATA_ENCRYPTION_KEY', { infer: true }),
            'base64',
          ),
        ),
    },
  ],
  exports: [JwtModule, TenantContext, Clock, Mailer, SecretBox, FileStorage],
})
export class SharedModule {}
