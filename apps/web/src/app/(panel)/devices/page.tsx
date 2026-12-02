import type { Metadata } from 'next';
import { AutoRefresh } from '@/components/ui/auto-refresh';
import {
  Actions,
  ButtonLink,
  Card,
  EmptyState,
  LinkRow,
  Muted,
  PageHeader,
  Status,
  Table,
} from '@/components/ui/primitives';
import styles from '@/features/devices/devices.module.css';
import { deviceScreen } from '@/features/devices/display/device-screens';
import { RoundDisplay } from '@/features/devices/display/round-display';
import { listDevices, sessionsTodayByRoom } from '@/features/devices/queries';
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

/** W07 / UC-14, UC-15: each device with its display as the panel reckons it. */
export default async function DevicesPage() {
  const now = new Date();
  const [devices, sessions] = await Promise.all([listDevices(), sessionsTodayByRoom(now)]);

  return (
    <>
      <AutoRefresh seconds={15} />
      <PageHeader
        title="Physical Masters"
        subtitle={devices.length === 1 ? '1 device' : `${devices.length} devices`}
        actions={
          <Actions>
            <ButtonLink href="/devices/usb">Set up over USB</ButtonLink>
            <ButtonLink href="/devices/new" icon="plus" variant="primary">
              Register device
            </ButtonLink>
          </Actions>
        }
      />
      {devices.length === 0 ? (
        <Card>
          <EmptyState title="No Physical Masters yet">
            Mount a device in a classroom and power it on, then choose Register device: a short guide walks
            you through pairing it with a room.
          </EmptyState>
        </Card>
      ) : (
        <Card>
          <Table head={['Device', 'Room', 'State', 'Last contact', 'Firmware', '']}>
            {devices.map((device) => {
              const state = deviceState(device.state);
              const screen = deviceScreen({
                device,
                now,
                sessions: device.roomId ? sessions.get(device.roomId) : [],
              });
              return (
                <LinkRow
                  key={device.id}
                  href={`/devices/${device.id}`}
                  title={
                    <span className={styles.deviceCell}>
                      <RoundDisplay face={screen.face} className={styles.thumb} />
                      <span>{device.serialNumber}</span>
                    </span>
                  }
                >
                  <td>{device.roomName ?? <Muted>—</Muted>}</td>
                  <td>
                    <DeviceStatus state={state} online={device.online} seen={device.lastSeenAt !== null} />
                    <span className="visually-hidden"> {screen.text}</span>
                  </td>
                  <td>{formatSince(device.lastSeenAt, now)}</td>
                  <td>{device.firmwareVersion ?? <Muted>—</Muted>}</td>
                </LinkRow>
              );
            })}
          </Table>
        </Card>
      )}
    </>
  );
}
