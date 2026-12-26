import { INestApplication, RequestMethod } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Environment, NodeEnv } from './config/environment.js';
import { createOpenApiDocument } from './openapi.js';

/** HTTP set-up shared by main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Environment, true>>(ConfigService);

  // Behind the reverse proxy on the same machine (and the panel's server-side
  // calls) every request comes from 127.0.0.1; without this the rate limits
  // would count all clients as one. Only a loopback peer is believed.
  (app as NestExpressApplication).set('trust proxy', 'loopback');
  app.use(helmet());
  app.enableCors({
    origin: config
      .get('CORS_ORIGINS', { infer: true })
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    credentials: true,
  });
  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'health/live', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
    ],
  });
  app.enableShutdownHooks();

  if (config.get('NODE_ENV', { infer: true }) !== NodeEnv.Production) {
    SwaggerModule.setup('api/docs', app, createOpenApiDocument(app));
  }
}
