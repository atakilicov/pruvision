import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

// Panel e2e: the real API against its own seeded database, and the built panel.
// Prepare once: createdb pruvision_e2e_web, then `prisma migrate deploy` and
// `prisma db seed` in apps/api with E2E_DATABASE_URL; build both apps.
// Other ports with E2E_API_PORT / E2E_WEB_PORT when these are taken.
const API_PORT = Number(process.env.E2E_API_PORT ?? 3100);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3101);
const databaseUrl =
  process.env.E2E_DATABASE_URL ?? 'postgresql://pruvision@localhost:54329/pruvision_e2e_web?schema=public';

// A throw-away device CA for registration tests.
const apiDir = resolve(__dirname, '../api');
const caEnv = Object.fromEntries(
  execFileSync('npx', ['tsx', 'scripts/create-dev-device-ca.ts'], { cwd: apiDir, encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: 'chrome',
    viewport: { width: 1280, height: 800 },
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node dist/main.js',
      cwd: apiDir,
      port: API_PORT,
      reuseExistingServer: false,
      env: {
        ...caEnv,
        DATABASE_URL: databaseUrl,
        PORT: String(API_PORT),
        NODE_ENV: 'test',
        AUTH_RATE_LIMIT_PER_MINUTE: '1000',
        // The relay runs: imports and exports are produced in the background.
        OUTBOX_POLL_MS: '200',
        SESSION_CLOCK_MS: '0',
        DEVICE_PRESENCE_MS: '0',
        // No broker: apps/api/.env points at the dev broker, where the e2e API would
        // answer real devices. Device status is simulated in the database (e2e/support.ts).
        MQTT_URL: '',
        RETENTION_MS: '0',
        // The SIS page is driven by hand in e2e/sis.spec.ts; no daily run, no background pushes.
        SIS_SYNC_MS: '0',
        SIS_PUSH_MS: '0',
        // Kept between runs, like the database that refers to the files.
        FILES_DIR: resolve(apiDir, 'var/e2e-files'),
      },
    },
    {
      command: `pnpm next start --port ${WEB_PORT}`,
      port: WEB_PORT,
      reuseExistingServer: false,
      env: { API_BASE_URL: `http://localhost:${API_PORT}` },
    },
  ],
});
