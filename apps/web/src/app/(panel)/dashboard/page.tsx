import type { Metadata } from 'next';
import { Kpi } from '@/components/ui/primitives';
import styles from '@/features/dashboard/dashboard.module.css';
import { NeedsAttention } from '@/features/dashboard/needs-attention';
import { loadDashboard } from '@/features/dashboard/queries';
import { fleetScreen } from '@/features/devices/display/faces';
import { DeviceSlot } from '@/features/devices/stage/device-slot';
import { formatLongDate, formatNumber, greeting } from '@/lib/format';
import { getCurrentUser } from '@/lib/session/current-user';

export const metadata: Metadata = { title: 'Dashboard' };

/** W02: the fleet's device in the middle, today's figures floating around it. */
export default async function DashboardPage() {
  const now = new Date();
  const [user, { figures, attention }] = await Promise.all([getCurrentUser(), loadDashboard(now)]);
  const firstName = user.fullName.split(' ')[0];
  const { sessions, records, devices } = figures;
  return (
    <>
      <header className={styles.greeting}>
        <h1>
          {greeting(now)}, {firstName}
        </h1>
        <p>
          {formatLongDate(now)} · {user.institution?.name}
        </p>
      </header>
      <div className={styles.stage}>
        <div className={styles.side}>
          <Kpi
            label="Sessions today"
            value={formatNumber(sessions.today)}
            note={`${formatNumber(sessions.live)} live now`}
          />
          <Kpi label="Records verified" value={formatNumber(records.verifiedToday)} note="today" />
        </div>
        <DeviceSlot
          variant="hero"
          screen={fleetScreen({ ...devices, live: sessions.live })}
          className={styles.device}
        />
        <div className={styles.side}>
          <Kpi label="In review" value={formatNumber(records.awaitingReview)} note="waiting for a decision" />
          <Kpi
            label="Physical Masters"
            value={`${devices.online} / ${devices.total}`}
            note={devices.total === 0 ? 'none registered yet' : 'online'}
          />
        </div>
      </div>
      <NeedsAttention items={attention} devicesTotal={devices.total} />
    </>
  );
}
