import type { Metadata } from 'next';
import { AutoRefresh } from '@/components/ui/auto-refresh';
import {
  ButtonLink,
  EmptyState,
  LinkRow,
  Muted,
  PageHeader,
  Status,
  Table,
} from '@/components/ui/primitives';
import { listDevices } from '@/features/devices/queries';
import { deviceState } from '@/features/devices/state';
import { formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'Physical Masters' };

/** The reported state while the device reports; otherwise why it is silent. */
function DeviceStatus({
  state,
  online,
  seen,
}: {
  state: ReturnType<typeof deviceState>;
  online: boolean;
  seen: boolean;
}) {
  if (online || state.tone === 'red') return <Status tone={state.tone}>{state.label}</Status>;
  return <Status tone="gray">{seen ? 'Not reporting' : 'Waiting for first contact'}</Status>;
}

/** W07 / UC-14, UC-15 */
export default async function DevicesPage() {
  const devices = await listDevices();
  const now = new Date();

  return (
    <>
      <AutoRefresh seconds={15} />
      <PageHeader
        title="Physical Masters"
        subtitle={devices.length === 1 ? '1 device' : `${devices.length} devices`}
        actions={
          <ButtonLink href="/devices/new" icon="plus" variant="primary">
            Register device
          </ButtonLink>
        }
      />
      {devices.length === 0 ? (
        <EmptyState title="No Physical Masters yet">
          Mount a device in a classroom and power it on, then choose Register device: a short guide walks you
          through pairing it with a room.
        </EmptyState>
      ) : (
        <Table head={['Device', 'Room', 'State', 'Last contact', 'Firmware', '']}>
          {devices.map((device) => {
            const state = deviceState(device.state);
            return (
              <LinkRow key={device.id} href={`/devices/${device.id}`} title={device.serialNumber}>
                <td>{device.roomName ?? <Muted>—</Muted>}</td>
                <td>
                  <DeviceStatus state={state} online={device.online} seen={device.lastSeenAt !== null} />
                </td>
                <td>{formatSince(device.lastSeenAt, now)}</td>
                <td>{device.firmwareVersion ?? <Muted>—</Muted>}</td>
              </LinkRow>
            );
          })}
        </Table>
      )}
    </>
  );
}
