import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const PASSWORD = 'Pruvision2026';
export const ADMIN = 'ayse@demo.edu.tr';
export const API = `http://localhost:${process.env.E2E_API_PORT ?? 3100}/api/v1`;

export async function signIn(page: Page, email = ADMIN, password = PASSWORD) {
  await page.goto('/sign-in');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export async function signInAsAdmin(page: Page) {
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** What a Physical Master in Provisioning sends: an EC P-256 CSR made with openssl. */
export function deviceCsr(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pv-device-'));
  const key = join(dir, 'device.key');
  const csr = join(dir, 'device.csr');
  execFileSync('openssl', ['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', key]);
  execFileSync('openssl', [
    'req',
    '-new',
    '-key',
    key,
    '-subj',
    '/CN=PRUVISION Physical Master',
    '-out',
    csr,
  ]);
  return readFileSync(csr, 'utf8');
}

/** Calls the API directly as the seeded Institution Admin, e.g. to prepare data. */
export async function adminApi(request: APIRequestContext) {
  const login = await request.post(`${API}/auth/login`, { data: { email: ADMIN, password: PASSWORD } });
  const { tokens } = await login.json();
  return { Authorization: `Bearer ${tokens.accessToken}` };
}

const DATABASE_URL = (
  process.env.E2E_DATABASE_URL ?? 'postgresql://pruvision@localhost:54329/pruvision_e2e_web'
).replace(/\?.*$/, '');

/** Runs SQL on the e2e database (psql understands no Prisma `?schema=` parameter). */
export function sql(statement: string): string {
  return execFileSync('psql', [DATABASE_URL, '-v', 'ON_ERROR_STOP=1', '-qtAc', statement], {
    encoding: 'utf8',
  }).trim();
}

/** "Now" for rows the API reads; the API's sessions run in UTC (apps/api pg-session.ts), so plain now() matches. */
const API_NOW = 'now()';

/**
 * Stands in for a Physical Master's `status` message (device-protocol §3.4):
 * the e2e API runs without a broker, so the test writes what the telemetry
 * handler would. IDs come from the API, never from user input.
 */
export function reportStatus(
  deviceId: string,
  status: { state: string; configVersion?: number; minutesAgo?: number },
) {
  sql(`UPDATE "PhysicalMaster" SET
      state = '${status.state}',
      "lastSeenAt" = ${API_NOW} - interval '${status.minutesAgo ?? 0} minutes',
      "firmwareVersion" = '1.2.0',
      "timeSource" = '${status.state === 'SAFE_HOLD' ? 'NONE' : 'SNTP'}',
      "scheduleVersion" = extract(epoch from now())::int,
      "reportedConfigVersion" = ${status.configVersion ?? '"reportedConfigVersion"'}
    WHERE id = '${deviceId}'`);
}

/** What the telemetry handler opens when a device reports Safe Hold (SCN-08). */
export function openAlert(deviceId: string, type: 'SAFE_HOLD' | 'DEVICE_OFFLINE') {
  sql(`INSERT INTO "DeviceAlert" (id, "institutionId", "deviceId", type, status, "openedAt")
    SELECT gen_random_uuid(), "institutionId", id, '${type}', 'OPEN', ${API_NOW} FROM "PhysicalMaster"
    WHERE id = '${deviceId}'`);
}

/** A free room and a device in Provisioning that enrolled with `pairingCode`. */
export async function enrolledDevice(request: APIRequestContext, pairingCode = 'K7Q2-M9XD') {
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  const serialNumber = `PM-E2E-${suffix}`;
  const room = await request.post(`${API}/rooms`, {
    headers: await adminApi(request),
    data: { name: `E2E-${suffix}` },
  });
  expect(room.status()).toBe(201);
  const enrolment = await request.post(`${API}/device-provisioning/enrolments`, {
    data: { serialNumber, pairingCode, csrPem: deviceCsr(), firmwareVersion: '1.2.0' },
  });
  expect(enrolment.status()).toBe(202);
  return { serialNumber, pairingCode, room: (await room.json()) as { id: string; name: string } };
}

/** An enrolled device registered in its room through the API, as the wizard would. */
export async function registeredDevice(request: APIRequestContext) {
  const enrolled = await enrolledDevice(request);
  const claim = await request.post(`${API}/devices/claims`, {
    headers: await adminApi(request),
    data: {
      serialNumber: enrolled.serialNumber,
      pairingCode: enrolled.pairingCode,
      roomId: enrolled.room.id,
    },
  });
  expect(claim.status()).toBe(201);
  return { ...enrolled, id: ((await claim.json()) as { id: string }).id };
}
