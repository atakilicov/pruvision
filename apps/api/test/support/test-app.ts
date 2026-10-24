import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import type { AccessTokenClaims } from '../../src/shared/auth/auth-user.js';
import { Mailer } from '../../src/shared/mail/mailer.js';
import { Clock } from '../../src/shared/time/clock.js';
import { PrismaService } from '../../src/shared/prisma/prisma.service.js';
import { Mailbox } from './mailbox.js';

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  mailbox: Mailbox;
  /** Signs an access token directly, bypassing login. */
  token: (claims: Omit<AccessTokenClaims, 'typ'>) => Promise<string>;
}

/** Boots the full application against the database in DATABASE_URL. */
export async function createTestApp(
  options: {
    clock?: Clock;
    /** Replaces providers, e.g. the device CA or the device channel. */
    overrides?: { provide: unknown; useValue: unknown }[];
  } = {},
): Promise<TestApp> {
  const mailbox = new Mailbox();
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Mailer)
    .useValue(mailbox);
  if (options.clock)
    builder = builder.overrideProvider(Clock).useValue(options.clock);
  for (const { provide, useValue } of options.overrides ?? []) {
    builder = builder.overrideProvider(provide).useValue(useValue);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  // Listening up front lets supertest reuse one server for all requests.
  await app.listen(0);
  const jwt = app.get(JwtService);
  return {
    app,
    prisma: app.get(PrismaService),
    mailbox,
    token: (claims) => jwt.signAsync({ typ: 'access', ...claims }),
  };
}
