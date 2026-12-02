import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionButton } from '@/components/ui/action-button';
import { AutoRefresh } from '@/components/ui/auto-refresh';
import {
  Actions,
  BackLink,
  Badge,
  Button,
  Card,
  Grid,
  linkClass,
  monoClass,
  Muted,
  Note,
  PageHeader,
  Rows,
  Status,
  Table,
} from '@/components/ui/primitives';
import {
  acknowledgeAlert,
  decommission,
  identify,
  moveDevice,
  reboot,
  resync,
  stopIdentify,
  updateConfig,
} from '@/features/devices/device-actions';
import { ConfigForm, DecommissionDialog, RoomForm } from '@/features/devices/device-forms';
import styles from '@/features/devices/devices.module.css';
import { deviceDisplay, freeRooms, getDevice, listCommands } from '@/features/devices/queries';
import { DeviceSlot } from '@/features/devices/stage/device-slot';
import {
  ALERTS,
  COMMANDS,
  commandStatus,
  deviceState,
  isIdentifying,
  TIME_SOURCES,
} from '@/features/devices/state';
import { formatDateTime, formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'Physical Master' };

const IDENTIFY_HINT = 'The display flashes white for 30 seconds and the LED blinks.';

const DAY_MS = 86_400_000;

/**
 * W08 / UC-15: the device itself as the page's hero, its display as the panel
 * reckons it, then live state, alerts, configuration, room, commands and certificate.
 */
export default async function DevicePage({ params }: PageProps<'/devices/[id]'>) {
  const { id } = await params;
  const device = await getDevice(id);
  const now = new Date();
  const [rooms, commands] = await Promise.all([freeRooms(device.roomId), listCommands(id)]);
  const display = await deviceDisplay(device, commands, now);
  const state = deviceState(device.state);
  const config = device.config;
  const configApplied = config !== null && config.reportedVersion === config.desiredVersion;
  const certificateDays = device.certificate
    ? Math.floor((Date.parse(device.certificate.notAfter) - now.getTime()) / DAY_MS)
    : null;
  const silent = !device.online;
  const identifying = device.online && isIdentifying(commands, now);

  return (
    <>
      <AutoRefresh seconds={5} />
      <BackLink href="/devices">Physical Masters</BackLink>
      <PageHeader
        title={`${device.serialNumber}${device.roomName ? ` · Room ${device.roomName}` : ''}`}
        subtitle={
          device.online
            ? `${state.label} · last contact ${formatSince(device.lastSeenAt, now)}`
            : device.lastSeenAt
              ? `Not reporting · last contact ${formatSince(device.lastSeenAt, now)}`
              : 'Waiting for first contact'
        }
        actions={
          <Actions>
            <ActionButton action={resync.bind(null, id)} label="Request re-sync" pendingLabel="Requesting…" />
            {identifying ? (
              <ActionButton
                action={stopIdentify.bind(null, id)}
                label="Stop flashing"
                variant="primary"
                pendingLabel="Stopping…"
              />
            ) : device.online ? (
              <ActionButton
                action={identify.bind(null, id)}
                label="Find device"
                pendingLabel="Sending…"
                title={IDENTIFY_HINT}
              />
            ) : (
              <Button variant="secondary" disabled title="Available while the device reports">
                Find device
              </Button>
            )}
            {device.online ? (
              <ActionButton
                action={reboot.bind(null, id)}
                label="Restart"
                pendingLabel="Requesting…"
                confirm={{
                  title: `Restart ${device.serialNumber}?`,
                  intro:
                    device.state === 'BROADCASTING'
                      ? 'A verification window is open in this room. The broadcast stops for about 30 seconds while the device restarts; evidence already recorded is kept.'
                      : 'The device restarts and reconnects in about 30 seconds. It loads its schedule and configuration again.',
                  confirmLabel: 'Restart',
                }}
              />
            ) : (
              <Button variant="secondary" disabled title="Available while the device reports">
                Restart
              </Button>
            )}
          </Actions>
        }
      />

      {device.state === 'SAFE_HOLD' && device.online && (
        <Note>
          Safe Hold: the device has no reliable time or configuration and broadcasts nothing. Request a
          re-sync; if it stays in Safe Hold, check its network. Instructors can use Mobile Master meanwhile.
        </Note>
      )}
      {silent && device.lastSeenAt && (
        <Note>
          The device has not reported since {formatDateTime(device.lastSeenAt)}. Check its power and Wi-Fi; if
          its network changed,{' '}
          <Link className={linkClass} href="/devices/usb">
            set it up over USB
          </Link>
          . While offline it follows the schedule it already has; changes below reach it when it reconnects.
        </Note>
      )}
      {silent && !device.lastSeenAt && (
        <Note tone="blue">
          The device has not connected yet. After registration it collects its certificate and connects within
          a minute; its display then shows the room.
        </Note>
      )}

      <div className={styles.hero}>
        <div className={styles.heroDevice}>
          <DeviceSlot variant="hero" screen={display} className={styles.heroSlot} />
          <p className={styles.heroNote}>
            <Muted>
              The display as the panel reckons it from the reported state and the room’s schedule; the device
              does not send its screen.
            </Muted>
          </p>
          <p className={styles.heroNote}>
            <Muted>
              Not sure which device this is? <b>Find device</b> makes its display flash white for 30 seconds
              and its LED blink.
            </Muted>
          </p>
        </div>
        <Card title="Status">
          <Rows
            items={[
              [
                'State',
                <Status key="s" tone={device.online || state.tone === 'red' ? state.tone : 'gray'}>
                  {state.label}
                </Status>,
              ],
              [
                'Connection',
                device.online ? (
                  <Status key="c" tone="green">
                    Online
                  </Status>
                ) : (
                  <Status key="c" tone="gray">
                    Offline
                  </Status>
                ),
              ],
              ['Last contact', device.lastSeenAt ? formatSince(device.lastSeenAt, now) : 'never'],
              [
                'Time source',
                device.timeSource ? (
                  (TIME_SOURCES[device.timeSource] ?? device.timeSource)
                ) : (
                  <Muted key="t">—</Muted>
                ),
              ],
              [
                'Firmware',
                device.firmwareVersion ? (
                  `${device.firmwareVersion}${device.hwRevision ? ` · hardware ${device.hwRevision}` : ''}`
                ) : (
                  <Muted key="f">—</Muted>
                ),
              ],
              [
                'Schedule',
                device.scheduleVersion ? (
                  `Received ${formatDateTime(new Date(device.scheduleVersion * 1000))}`
                ) : (
                  <Muted key="v">Not received yet</Muted>
                ),
              ],
              ['Room', device.roomName ?? <Muted key="r">—</Muted>],
              ['Registered', formatDateTime(device.registeredAt)],
            ]}
          />
          {state.description && (
            <p className={styles.explain}>
              <Muted>{state.description}</Muted>
            </p>
          )}
        </Card>
      </div>

      <Grid>
        <Card title="Open alerts">
          {device.openAlerts.length === 0 ? (
            <Muted>No open alerts. Alerts close by themselves when the device recovers.</Muted>
          ) : (
            <ul className={styles.alerts}>
              {device.openAlerts.map((alert) => (
                <li key={alert.id}>
                  <span>
                    <Status tone={alert.type === 'SAFE_HOLD' ? 'red' : 'orange'}>{ALERTS[alert.type]}</Status>
                    <br />
                    <Muted>
                      since {formatSince(alert.openedAt, now)}
                      {alert.status === 'ACKNOWLEDGED' && ' · acknowledged'}
                    </Muted>
                  </span>
                  {alert.status === 'OPEN' && (
                    <ActionButton action={acknowledgeAlert.bind(null, id, alert.id)} label="Acknowledge" />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Configuration">
          {config ? (
            <>
              <Rows
                items={[
                  [
                    'Version',
                    <span key="v" className={styles.versions}>
                      {configApplied ? (
                        <Badge tone="green">Applied</Badge>
                      ) : (
                        <Badge tone="orange">Pending</Badge>
                      )}
                      <span>
                        wanted {config.desiredVersion} · device{' '}
                        {config.reportedVersion === null
                          ? 'has not reported'
                          : `runs ${config.reportedVersion}`}
                      </span>
                    </span>,
                  ],
                ]}
              />
              {!configApplied && (
                <p className={styles.explain}>
                  <Muted>
                    {device.online
                      ? 'The device applies the change within seconds and reports the version back.'
                      : 'The change waits at the broker and is applied when the device reconnects.'}
                  </Muted>
                </p>
              )}
              <ConfigForm config={config} action={updateConfig.bind(null, id)} />
            </>
          ) : (
            <Muted>The device has no configuration yet.</Muted>
          )}
        </Card>
        <Card title="Room">
          <p className={styles.explain}>
            <Muted>
              Moving the device gives it the new room’s schedule. Rooms that already have a Physical Master
              are not listed.
            </Muted>
          </p>
          <RoomForm roomId={device.roomId} rooms={rooms} action={moveDevice.bind(null, id)} />
        </Card>
        <Card title="Certificate">
          {device.certificate ? (
            <Rows
              items={[
                [
                  'Serial',
                  <span key="s" className={`${monoClass} ${styles.serial}`}>
                    {device.certificate.serialHex}
                  </span>,
                ],
                ['Valid until', formatDateTime(device.certificate.notAfter)],
                [
                  'Renewal',
                  certificateDays !== null && certificateDays < 30 ? (
                    <Badge key="r" tone="orange">
                      {certificateDays < 0 ? 'Expired' : `${certificateDays} days left`}
                    </Badge>
                  ) : (
                    `${certificateDays} days left`
                  ),
                ],
              ]}
            />
          ) : (
            <Muted>No valid certificate. Decommission the device and set it up again.</Muted>
          )}
        </Card>
        <Card title="Recent commands" wide>
          {commands.length === 0 ? (
            <Muted>
              No commands yet. Re-sync, find-device and restart requests appear here with the device’s answer.
            </Muted>
          ) : (
            <Table head={['Command', 'Requested', 'Answer']}>
              {commands.map((command) => {
                const status = commandStatus(command, now);
                return (
                  <tr key={command.id}>
                    <td>{COMMANDS[command.type] ?? command.type}</td>
                    <td>{formatDateTime(command.createdAt)}</td>
                    <td>
                      <Status tone={status.tone}>{status.label}</Status>
                      {command.ackedAt && <Muted> · {formatSince(command.ackedAt, now)}</Muted>}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>
        <Card title="Decommission" wide>
          <p className={styles.explain}>
            <Muted>
              Take the device out of service: it stops receiving schedules, its certificate is revoked and its
              room becomes free. Its attendance evidence stays. It can be set up again later with a new
              pairing code.
            </Muted>
          </p>
          <DecommissionDialog
            serialNumber={device.serialNumber}
            roomName={device.roomName}
            action={decommission.bind(null, id, device.serialNumber)}
          />
        </Card>
      </Grid>
    </>
  );
}
