import type { Metadata } from 'next';
import { Kpi, Kpis, PageHeader } from '@/components/ui/primitives';
import { NeedsAttention } from '@/features/dashboard/needs-attention';
import { loadDashboard } from '@/features/dashboard/queries';
import { formatLongDate, formatNumber, greeting } from '@/lib/format';
import { getCurrentUser } from '@/lib/session/current-user';

export const metadata: Metadata = { title: 'Dashboard' };

/** W02 */
export default async function DashboardPage() {
  const now = new Date();
  const [user, { figures, attention }] = await Promise.all([getCurrentUser(), loadDashboard(now)]);
  const firstName = user.fullName.split(' ')[0];
  const { sessions, records, devices } = figures;
  return (
    <>
      <PageHeader
        title={`${greeting(now)}, ${firstName}`}
        subtitle={`${formatLongDate(now)} · ${user.institution?.name ?? ''}`}
      />
      <Kpis>
        <Kpi
          label="Sessions today"
          value={formatNumber(sessions.today)}
          note={`${formatNumber(sessions.live)} live now`}
        />
        <Kpi label="Records verified" value={formatNumber(records.verifiedToday)} note="today" />
        <Kpi label="In review" value={formatNumber(records.awaitingReview)} note="waiting for a decision" />
        <Kpi
          label="Physical Masters"
          value={`${devices.online} / ${devices.total}`}
          note={devices.total === 0 ? 'none registered yet' : 'online'}
        />
      </Kpis>
      <NeedsAttention items={attention} devicesTotal={devices.total} />
    </>
  );
}
