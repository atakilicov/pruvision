import type { Metadata } from 'next';
import { HeroStage } from '@/components/shell/hero-stage';
import { Bar, Card, Grid, Kpi, Muted, Rows, Table } from '@/components/ui/primitives';
import { fleetScreen } from '@/features/devices/display/faces';
import { DEVICE_STATES } from '@/features/devices/state';
import { overview } from '@/features/platform/queries';
import { formatNumber, formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'Platform overview' };

const COMPONENT = { OK: 'Operational', DOWN: 'Down', DISABLED: 'Not configured' } as const;

/** P01 / UC-18 steps 1–2: the whole fleet's device amid service health, without any attendance content. */
export default async function PlatformOverviewPage() {
  const { health, fleet } = await overview();
  const now = new Date();
  const states = Object.entries(fleet.totals.byState).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <HeroStage
        title="Platform overview"
        subtitle="All institutions · no personal data"
        screen={fleetScreen({
          total: fleet.totals.total,
          online: fleet.totals.online,
          safeHold: fleet.totals.byState.SAFE_HOLD ?? 0,
          institutions: fleet.institutions.length,
        })}
        left={
          <>
            <Kpi
              label="API"
              value={health.status === 'OK' ? 'Operational' : 'Degraded'}
              note={`up ${Math.round(health.uptimeSeconds / 3600)} h`}
            />
            <Kpi
              label="MQTT broker"
              value={COMPONENT[health.mqtt.status]}
              note={`${formatNumber(health.devices.online)} devices online`}
            />
          </>
        }
        right={
          <>
            <Kpi
              label="Database"
              value={COMPONENT[health.database.status]}
              note={
                health.database.latencyMs === null ? 'no answer' : `${health.database.latencyMs} ms round trip`
              }
            />
            <Kpi
              label="Institutions"
              value={formatNumber(health.institutions.total)}
              note={`${health.institutions.active} active`}
            />
          </>
        }
      />
      <Grid>
        <Card title="Device fleet by state">
          {states.length === 0 ? (
            <Muted>No devices registered yet.</Muted>
          ) : (
            states.map(([state, count]) => (
              <Bar
                key={state}
                label={DEVICE_STATES[state]?.label ?? state}
                value={count / fleet.totals.total}
                text={formatNumber(count)}
                tone={
                  state === 'SAFE_HOLD' || state === 'OFFLINE_OPERATION'
                    ? 'orange'
                    : state === 'READY'
                      ? 'green'
                      : undefined
                }
              />
            ))
          )}
        </Card>
        <Card title="Background work">
          <Rows
            items={[
              ['Waiting', formatNumber(health.outbox.pending)],
              ['Being retried', formatNumber(health.outbox.retrying)],
              ['Given up after 10 attempts', formatNumber(health.outbox.failed)],
              [
                'Oldest waiting',
                health.outbox.oldestPendingAt ? formatSince(health.outbox.oldestPendingAt, now) : '—',
              ],
            ]}
          />
        </Card>
      </Grid>
      {fleet.institutions.length > 0 && (
        <Card title="Devices per institution">
          <Table head={['Institution', 'Devices', 'Online', 'Firmware']}>
            {fleet.institutions.map((i) => (
              <tr key={i.institutionId}>
                <td>{i.institutionName}</td>
                <td>{i.total}</td>
                <td>{i.online}</td>
                <td>
                  {Object.entries(i.byFirmware)
                    .map(([v, n]) => `${v} × ${n}`)
                    .join(', ')}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </>
  );
}
