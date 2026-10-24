import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ActionButton } from '@/components/ui/action-button';
import { AutoRefresh } from '@/components/ui/auto-refresh';
import { BackLink, ButtonLink, Note, PageHeader, Steps } from '@/components/ui/primitives';
import { identify, stopIdentify } from '@/features/devices/device-actions';
import styles from '@/features/devices/devices.module.css';
import { deviceDisplay, getDevice, listCommands } from '@/features/devices/queries';
import { DeviceSlot } from '@/features/devices/stage/device-slot';
import { deviceState, IN_SERVICE, isIdentifying, SETUP_STEPS } from '@/features/devices/state';
import { formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'Set up a Physical Master' };

/** Without first contact for this long, the page explains what to check. */
const SLOW_MS = 3 * 60_000;

type Mark = 'done' | 'current' | 'waiting' | 'failed';

function Item({ mark, title, children }: { mark: Mark; title: string; children?: ReactNode }) {
  return (
    <li data-state={mark}>
      <span className={styles.mark} data-state={mark} aria-hidden="true">
        {mark === 'done' ? '✓' : mark === 'failed' ? '!' : ''}
      </span>
      <span>
        <b>{title}</b>
        {children && <small>{children}</small>}
        <span className="visually-hidden">
          {mark === 'done'
            ? 'Done'
            : mark === 'current'
              ? 'In progress'
              : mark === 'failed'
                ? 'Problem'
                : 'Waiting'}
        </span>
      </span>
    </li>
  );
}

/** Onboarding step 4 (UC-14, SCN-07): waits until the new device reports Ready. */
export default async function DeviceSetupPage({ params }: PageProps<'/devices/[id]/setup'>) {
  const { id } = await params;
  const [device, commands] = await Promise.all([getDevice(id), listCommands(id)]);
  const now = new Date();
  const flashing = device.online && isIdentifying(commands, now);
  // The device on the left follows its first start: connecting, loading its schedule, ready.
  const display = await deviceDisplay(device, commands, now);
  const contacted = device.lastSeenAt !== null;
  const inService = device.online && IN_SERVICE.includes(device.state);
  const safeHold = device.state === 'SAFE_HOLD';
  const synced =
    inService || device.scheduleVersion !== null || (device.config?.reportedVersion ?? null) !== null;
  const slow = !contacted && now.getTime() - Date.parse(device.registeredAt) > SLOW_MS;
  const room = device.roomName ? `room ${device.roomName}` : 'its room';

  return (
    <>
      {!inService && <AutoRefresh seconds={3} />}
      <BackLink href="/devices">Physical Masters</BackLink>
      <PageHeader title="Set up a Physical Master" subtitle={`${device.serialNumber} · ${room}`} />
      <Steps steps={SETUP_STEPS} current={inService ? SETUP_STEPS.length : 3} />
      <div className={styles.setup}>
        <DeviceSlot variant="hero" screen={display} className={styles.setupDevice} />
        <div className={styles.wizard}>
          <h2>{inService ? 'The device is ready' : 'Waiting for the device'}</h2>
          {inService ? (
            <p className={styles.success} role="status">
              {device.serialNumber} is {deviceState(device.state).label.toLowerCase()} in {room}. Its display
              now shows the room and the next session.
            </p>
          ) : (
            <p className={styles.lead} role="status">
              Keep this page open. The device collects its certificate, connects and loads its schedule; this
              usually takes under a minute.
            </p>
          )}
          <ol className={styles.progress} aria-label="First start">
            <Item mark="done" title="Registered">
              {device.serialNumber} belongs to {room}.
            </Item>
            <Item mark={contacted ? 'done' : 'current'} title="First contact">
              {contacted
                ? `Last contact ${formatSince(device.lastSeenAt, now)}.`
                : 'The device collects its certificate and connects to the server.'}
            </Item>
            <Item
              mark={synced ? 'done' : contacted ? 'current' : 'waiting'}
              title="Schedule and configuration"
            >
              The device receives the room’s sessions for the next 7 days and its settings.
            </Item>
            <Item
              mark={inService ? 'done' : safeHold ? 'failed' : synced ? 'current' : 'waiting'}
              title="Ready"
            >
              {safeHold
                ? 'The device is in Safe Hold: it has no reliable time yet.'
                : 'The device has reliable time and waits for the next session.'}
            </Item>
          </ol>
          {slow && (
            <Note>
              No contact since registration ({formatSince(device.registeredAt, now)}). Check the display: if
              it still shows the pairing code, wait a few seconds; if it shows “Connecting to server…”, the
              network may block the device’s connection (MQTT over TLS, port 8883). Restarting the device
              (unplug and plug in) is safe.
            </Note>
          )}
          {safeHold && (
            <Note>
              The device could not get reliable time. Check that the network allows time synchronisation (NTP,
              UDP port 123). It leaves Safe Hold by itself once the time is set.
            </Note>
          )}
          {inService && (
            <div className={styles.identify}>
              <p className={styles.lead}>
                Flash the display to check it’s the right one: it turns white for 30 seconds and the LED
                blinks.
              </p>
              {flashing ? (
                <ActionButton
                  action={stopIdentify.bind(null, id)}
                  label="Stop flashing"
                  pendingLabel="Stopping…"
                />
              ) : (
                <ActionButton
                  action={identify.bind(null, id)}
                  label="Flash the display"
                  pendingLabel="Sending…"
                />
              )}
            </div>
          )}
          <div className={styles.wizardActions}>
            {inService && <ButtonLink href="/devices/new">Set up another device</ButtonLink>}
            <ButtonLink href={`/devices/${id}`} variant={inService ? 'primary' : 'secondary'}>
              {inService ? 'Open device' : 'Open device page'}
            </ButtonLink>
          </div>
        </div>
      </div>
    </>
  );
}
