import 'server-only';
import type { Schema } from '@pruvision/contracts';
import { cache } from 'react';
import type { IconName } from '@/components/ui/icon';
import { api, unwrap } from '@/lib/api/client';

export interface Attention {
  key: string;
  tone: 'red' | 'orange' | 'blue';
  icon: IconName;
  title: string;
  text: string;
  href: string;
}

export interface Dashboard {
  figures: Schema<'InstitutionDashboardResponse'>;
  attention: Attention[];
}

const WEEK_MS = 7 * 86_400_000;

/** Today's figures, read once per request: the shell's device shows the fleet from them too. */
export const dashboardFigures = cache(async () => {
  const client = await api();
  return unwrap(await client.GET('/api/v1/dashboard/institution'));
});

/** W02: today's figures and what the Institution Admin should look at first. */
export async function loadDashboard(now = new Date()): Promise<Dashboard> {
  const client = await api();
  const [figures, devices, imports] = await Promise.all([
    dashboardFigures(),
    client.GET('/api/v1/devices').then(unwrap),
    client.GET('/api/v1/imports').then(unwrap),
  ]);
  const recentImports = imports.filter(
    (job) =>
      job.status === 'COMMITTED' &&
      job.skippedRows > 0 &&
      job.committedAt !== null &&
      now.getTime() - Date.parse(job.committedAt) < WEEK_MS,
  );
  return {
    figures,
    attention: [...devices.flatMap(deviceAttention), ...recentImports.map(importAttention)],
  };
}

function deviceAttention(device: Schema<'DeviceResponse'>): Attention[] {
  const where = device.roomName ?? device.serialNumber;
  const href = `/devices/${device.id}`;
  return device.openAlerts.map((alert) => {
    switch (alert.type) {
      case 'SAFE_HOLD':
        return {
          key: alert.id,
          tone: 'red',
          icon: 'warning',
          title: `${where} is in Safe Hold`,
          text: 'The device has no reliable time and stopped broadcasting. Instructors can switch to Mobile Master.',
          href,
        };
      case 'OTA_FAILED':
        return {
          key: alert.id,
          tone: 'orange',
          icon: 'cpu',
          title: `A firmware update failed on ${device.serialNumber}`,
          text: 'The device went back to its previous firmware and keeps working. The platform team has been told.',
          href,
        };
      default:
        return {
          key: alert.id,
          tone: 'orange',
          icon: 'device',
          title: `${device.serialNumber} in ${device.roomName ?? 'no room'} is not reporting`,
          text: 'Check its power and the campus network. It keeps broadcasting from its schedule while offline.',
          href,
        };
    }
  });
}

function importAttention(job: Schema<'ImportJobResponse'>): Attention {
  return {
    key: job.id,
    tone: 'orange',
    icon: 'upload',
    title: `${job.fileName ?? 'An import'} was imported with ${job.skippedRows} skipped ${job.skippedRows === 1 ? 'row' : 'rows'}`,
    text: 'Download the skipped rows to correct them in the student information system.',
    href: `/imports/${job.id}`,
  };
}
