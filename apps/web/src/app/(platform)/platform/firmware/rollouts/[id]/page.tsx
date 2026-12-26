import type { Metadata } from 'next';
import { AutoRefresh } from '@/components/ui/auto-refresh';
import { BackLink, Kpi, Kpis, Muted, PageHeader, Status, Table } from '@/components/ui/primitives';
import { getRollout } from '@/features/platform/queries';
import { formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'Roll-out' };

const STATUS = {
  PENDING: { label: 'Offered', tone: 'gray' },
  DOWNLOADING: { label: 'Installing', tone: 'blue' },
  SUCCEEDED: { label: 'Updated', tone: 'green' },
  ROLLED_BACK: { label: 'Rolled back', tone: 'orange' },
  FAILED: { label: 'Failed', tone: 'red' },
} as const;

/** UC-18 step 4 / 4a: the result per device. */
export default async function RolloutPage({ params }: PageProps<'/platform/firmware/rollouts/[id]'>) {
  const { id } = await params;
  const { rollout, devices } = await getRollout(id);
  const byId = new Map(devices.map((d) => [d.id, d]));
  const now = new Date();
  const open = rollout.progress.pending + rollout.progress.downloading > 0;
  return (
    <>
      {open && <AutoRefresh seconds={10} />}
      <BackLink href="/platform/firmware">Firmware & fleet</BackLink>
      <PageHeader
        title={`Roll-out of ${rollout.version}`}
        subtitle={`Started ${formatSince(rollout.createdAt, now)}`}
      />
      <Kpis>
        <Kpi label="Devices" value={rollout.progress.total} />
        <Kpi label="Updated" value={rollout.progress.succeeded} />
        <Kpi label="In progress" value={rollout.progress.pending + rollout.progress.downloading} />
        <Kpi label="Rolled back or failed" value={rollout.progress.failed} />
      </Kpis>
      <Table head={['Device', 'Institution', 'Result', 'Detail', 'Updated']}>
        {rollout.targets.map((t) => {
          const device = byId.get(t.deviceId);
          return (
            <tr key={t.deviceId}>
              <td>{device?.serialNumber ?? <Muted>decommissioned</Muted>}</td>
              <td>{device?.institutionName ?? <Muted>—</Muted>}</td>
              <td>
                <Status tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Status>
              </td>
              <td>{t.error ?? <Muted>—</Muted>}</td>
              <td>
                <Muted>{formatSince(t.updatedAt, now)}</Muted>
              </td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
