// `pnpm openapi:export`: writes the OpenAPI document to packages/contracts/openapi.json.
// Runs from the build so the Swagger compiler plugin's DTO metadata is included;
// preview mode builds the module graph without creating providers (no database).
import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { createOpenApiDocument } from './openapi.js';

const app = await NestFactory.create(AppModule, {
  preview: true,
  logger: ['error', 'warn'],
});
app.setGlobalPrefix('api/v1');
const document = createOpenApiDocument(app);
const target = resolve(
  import.meta.dirname,
  '../../../packages/contracts/openapi.json',
);
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`);
console.log(`Wrote ${Object.keys(document.paths).length} paths to ${target}`);
await app.close();
