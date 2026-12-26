import { randomUUID } from 'node:crypto';
import { ClsPluginTransactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ClsModule } from 'nestjs-cls';
import { Environment, validateEnvironment } from './config/environment.js';
import { HealthModule } from './health/health.module.js';
import { AttendanceModule } from './modules/attendance/index.js';
import { AuditModule } from './modules/audit/index.js';
import { DevicesModule } from './modules/devices/index.js';
import { IdentityModule } from './modules/identity/index.js';
import { InstitutionModule } from './modules/institution/index.js';
import { NotificationsModule } from './modules/notifications/index.js';
import { ReportingModule } from './modules/reporting/index.js';
import { ImportModule } from './modules/import/index.js';
import { PlatformModule } from './modules/platform/index.js';
import { SisModule } from './modules/sis/index.js';
import { PolicyModule } from './modules/policy/index.js';
import { SchedulingModule } from './modules/scheduling/index.js';
import { JwtAuthGuard } from './shared/auth/jwt-auth.guard.js';
import { RolesGuard } from './shared/auth/roles.guard.js';
import { ProblemDetailsFilter } from './shared/http/problem-details.filter.js';
import {
  authTracker,
  clientTracker,
  isAuthRateLimited,
} from './shared/http/rate-limit.js';
import { createValidationPipe } from './shared/http/validation.js';
import { OutboxModule } from './shared/outbox/outbox.module.js';
import { PrismaModule } from './shared/prisma/prisma.module.js';
import { PrismaService } from './shared/prisma/prisma.service.js';
import { SharedModule } from './shared/shared.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (req: Request) =>
          req.header('x-request-id') ?? randomUUID(),
        setup: (cls, _req: Request, res: Response) => {
          res.setHeader('X-Trace-Id', cls.getId());
        },
      },
      plugins: [
        new ClsPluginTransactional({
          imports: [PrismaModule],
          adapter: new TransactionalAdapterPrisma({
            prismaInjectionToken: PrismaService,
            sqlFlavor: 'postgresql',
          }),
        }),
      ],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => [
        { name: 'default', ttl: 60_000, limit: 300, getTracker: clientTracker },
        {
          name: 'auth',
          ttl: 60_000,
          limit: config.get('AUTH_RATE_LIMIT_PER_MINUTE', { infer: true }),
          skipIf: (context) => !isAuthRateLimited(context),
          getTracker: authTracker,
        },
      ],
    }),
    PrismaModule,
    SharedModule,
    OutboxModule,
    HealthModule,
    AuditModule,
    InstitutionModule,
    IdentityModule,
    PolicyModule,
    SchedulingModule,
    AttendanceModule,
    DevicesModule,
    NotificationsModule,
    ReportingModule,
    ImportModule,
    PlatformModule,
    SisModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
    { provide: APP_PIPE, useFactory: createValidationPipe },
    // Order matters: rate limit, then authentication, then roles.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
