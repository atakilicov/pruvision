'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import {
  Button,
  ButtonLink,
  Field,
  FormError,
  inputClass,
  linkClass,
  monoClass,
  Note,
  Rows,
  selectClass,
  Status,
} from '@/components/ui/primitives';
import styles from '../devices.module.css';
import { networkScreen, pairingScreen } from '../display/device-screens';
import type { DisplayScreen } from '../display/faces';
import { DeviceSlot } from '../stage/device-slot';
import { USB_ERRORS, wifiProblem, type UsbInfo, type UsbNetwork } from './protocol';
import { UsbDevice, UsbError } from './usb-device';

const OTHER = '\u0000other';
const POLL_MS = 3000;
const RESTART_WAIT_MS = 40_000;

type Phase = 'idle' | 'connecting' | 'ready' | 'saving' | 'restarting';

interface Server {
  apiUrl: string;
  mqttHost: string;
}

const noSubscription = () => () => {};

/** What the display shows, from what the device reports over USB. */
function usbScreen(info: UsbInfo): DisplayScreen {
  if (info.pairingCode) return pairingScreen({ code: info.pairingCode, serial: info.serial });
  if (info.brokerConnected) {
    return {
      face: {
        template: 'symbol',
        ring: { kind: 'full', tone: 'green' },
        disc: { tone: 'green', glyph: { icon: 'check-circle', weight: 'fill', tone: 'white' } },
        title: 'Connected',
        caption: info.serial,
      },
      text: 'Display: connected to the server.',
    };
  }
  return networkScreen({ ...info.wifi, serial: info.serial });
}

function signal(rssi: number): string {
  if (rssi >= -60) return 'strong';
  if (rssi >= -72) return 'good';
  return 'weak';
}

function formatCode(code: string) {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/**
 * Setup over USB (device-protocol.md §1.1): the admin plugs the Physical Master
 * into this computer, picks it in the browser, chooses a Wi-Fi network and saves.
 * The device stores the network and this server's address, restarts and joins.
 */
export function UsbSetup({
  server,
  devices,
}: {
  server: Server;
  /** Registered devices of the institution, to link a registered one to its page. */
  devices: { id: string; serialNumber: string }[];
}) {
  const supported = useSyncExternalStore(noSubscription, UsbDevice.supported, () => true);
  const device = useRef<UsbDevice | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [info, setInfo] = useState<UsbInfo | null>(null);
  const [networks, setNetworks] = useState<UsbNetwork[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ ssid?: string; password?: string; server?: string }>({});
  const [choice, setChoice] = useState('');
  const [joining, setJoining] = useState<string | null>(null);
  const restartedAt = useRef(0);

  const phaseNow = useRef<Phase>('idle');
  useEffect(() => {
    phaseNow.current = phase;
  }, [phase]);

  useEffect(() => () => void device.current?.close(), []);

  const giveUp = useCallback(() => {
    setPhase('idle');
    setError('The device did not come back. Check the USB cable and connect again.');
  }, []);

  const adopt = useCallback((next: UsbDevice) => {
    device.current = next;
    next.onLost = () => {
      device.current = null;
      // A restart may take the port away for a moment; the poll below takes it again.
      if (phaseNow.current === 'saving' || phaseNow.current === 'restarting') {
        setPhase('restarting');
      } else {
        setPhase('idle');
        setError('The device was disconnected. Plug it in and connect again.');
      }
    };
  }, []);

  // While connected, the device's state is read again every few seconds.
  useEffect(() => {
    if (phase !== 'ready' && phase !== 'restarting') return;
    const timer = setInterval(async () => {
      const late = Date.now() - restartedAt.current > RESTART_WAIT_MS;
      if (!device.current) {
        const again = await UsbDevice.reopen();
        if (again) adopt(again);
        else if (late) giveUp();
        return;
      }
      try {
        setInfo(await device.current.info(1));
        if (phase === 'restarting') setPhase('ready');
      } catch {
        if (phase === 'restarting' && late) giveUp();
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [phase, adopt, giveUp]);

  async function connect() {
    setError(null);
    setPhase('connecting');
    try {
      const chosen = await UsbDevice.choose();
      adopt(chosen);
      const first = await chosen.info();
      setInfo(first);
      setChoice(first.wifi.ssid ?? '');
      setPhase('ready');
      void scan(chosen);
    } catch (e) {
      await device.current?.close();
      device.current = null;
      setPhase('idle');
      // NotFoundError: the admin closed the chooser without picking a port.
      if (e instanceof DOMException && e.name === 'NotFoundError') return;
      setError(
        e instanceof UsbError && e.code === 'TIMEOUT'
          ? 'The device does not answer. Its firmware may be too old for setup over USB, or another program (a serial monitor) is using the port.'
          : 'The device could not be opened. Close other programs that use it and try again.',
      );
    }
  }

  async function scan(target = device.current) {
    if (!target) return;
    setScanning(true);
    setError(null);
    try {
      // Connecting restarts the device, and its radio starts a moment after it answers.
      for (let attempt = 1; ; attempt++) {
        try {
          setNetworks(await target.scan());
          break;
        } catch (e) {
          if (!(e instanceof UsbError && e.code === 'SCAN_FAILED') || attempt >= 4) throw e;
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
      }
    } catch (e) {
      setError(USB_ERRORS[e instanceof UsbError ? e.code : ''] ?? USB_ERRORS.SCAN_FAILED);
    } finally {
      setScanning(false);
    }
  }

  /** A usable http(s) address without trailing slashes (the device appends paths), or null. */
  function serverAddress(input: string): string | null {
    const value = input.trim().replace(/\/+$/, '');
    try {
      const url = new URL(value);
      if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname || url.search || url.hash) return null;
      return value;
    } catch {
      return null;
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!device.current || !info) return;
    const data = new FormData(event.currentTarget);
    // A scanned name is used as it is: spaces at its ends belong to it.
    const ssid = choice === OTHER ? String(data.get('otherSsid') ?? '').trim() : choice;
    const password = String(data.get('password') ?? '');
    const apiUrl = serverAddress(String(data.get('apiUrl') ?? ''));
    const mqttHost = String(data.get('mqttHost') ?? '').trim();
    const sameNetwork = ssid === info.wifi.ssid;
    const secure = networks?.find((n) => n.ssid === ssid)?.secure ?? true;

    const found: typeof fieldErrors = {};
    if (!ssid) found.ssid = 'Choose a network or enter its name.';
    if (password && (password.length < 8 || password.length > 63))
      found.password = 'A Wi-Fi password has 8 to 63 characters.';
    else if (!password && !sameNetwork && secure && choice !== OTHER)
      found.password = 'Enter the password of this network.';
    if (!apiUrl || !/^[^\s:/@]+$/.test(mqttHost))
      found.server = 'Enter the server and broker addresses, e.g. http://192.168.1.20:3000 and 192.168.1.20.';
    setFieldErrors(found);
    if (Object.keys(found).length > 0) return;

    setError(null);
    setPhase('saving');
    try {
      await device.current.save({
        ssid,
        // Empty on the same network keeps the stored password.
        password: password || (sameNetwork ? undefined : ''),
        apiUrl: apiUrl!,
        mqttHost,
      });
      restartedAt.current = Date.now();
      setJoining(ssid);
      setNetworks(null);
      setPhase('restarting');
    } catch (e) {
      setPhase('ready');
      const code = e instanceof UsbError ? e.code : '';
      if (code === 'PASSWORD_INVALID') setFieldErrors({ password: USB_ERRORS[code] });
      else if (code === 'SSID_INVALID') setFieldErrors({ ssid: USB_ERRORS[code] });
      else if (code === 'API_URL_INVALID' || code === 'MQTT_HOST_INVALID')
        setFieldErrors({ server: USB_ERRORS[code] });
      else if (code === 'TIMEOUT')
        // The answer may have been lost while the device saved and restarted.
        setError('The device did not answer. It may be restarting with the new settings: reconnect to check.');
      else setError(USB_ERRORS[code] ?? 'The device did not take the settings. Try again.');
    }
  }

  if (!supported) {
    return (
      <Note>
        Setting up over USB needs Chrome or Edge on a computer: other browsers cannot talk to a USB device.
      </Note>
    );
  }

  if (!info || phase === 'idle' || phase === 'connecting') {
    return (
      <div className={styles.setup}>
        <DeviceSlot variant="hero" className={styles.setupDevice} />
        <section className={styles.wizard} aria-labelledby="usb-connect">
          {error && <FormError>{error}</FormError>}
          <h2 id="usb-connect">Connect the device</h2>
          <ol className={styles.instructions}>
            <li>Plug the Physical Master into this computer with a USB-C cable.</li>
            <li>
              Choose Connect, then pick <q>USB JTAG/serial debug unit</q> in the list the browser shows.
            </li>
            <li>The device restarts when it is connected, so do this outside a verification window.</li>
          </ol>
          <div className={styles.wizardActions}>
            <ButtonLink href="/devices">Cancel</ButtonLink>
            <Button type="button" onClick={connect} disabled={phase === 'connecting'}>
              {phase === 'connecting' ? 'Connecting…' : 'Connect'}
            </Button>
          </div>
        </section>
      </div>
    );
  }

  const registered = info.deviceId ? devices.find((d) => d.serialNumber === info.serial) : undefined;
  const problem = wifiProblem(info);
  const busy = phase === 'saving' || phase === 'restarting';
  const otherServer = info.server.apiUrl !== server.apiUrl;
  const visible = networks ?? [];
  const current = info.wifi.ssid;
  const listed =
    current && !visible.some((n) => n.ssid === current) ? [{ ssid: current }, ...visible] : visible;

  return (
    <div className={styles.setup}>
      <DeviceSlot variant="hero" screen={usbScreen(info)} className={styles.setupDevice} />
      <div className={styles.usbColumn}>
        <section className={styles.wizard} aria-labelledby="usb-device">
          <h2 id="usb-device" className={monoClass}>
            {info.serial}
          </h2>
          <Rows
            items={[
              [
                'Wi-Fi',
                info.wifi.connected ? (
                  <Status tone="green">
                    {current} · {info.wifi.ip}
                  </Status>
                ) : phase === 'restarting' ? (
                  <Status tone="gray">Restarting…</Status>
                ) : problem ? (
                  <Status tone="orange">{problem.status}</Status>
                ) : (
                  <Status tone="gray">Joining “{current}”…</Status>
                ),
              ],
              ['Server', info.server.apiUrl ?? '—'],
              [
                'Registration',
                registered ? (
                  <Link className={linkClass} href={`/devices/${registered.id}`}>
                    Registered: open its page
                  </Link>
                ) : info.deviceId ? (
                  'Registered with another institution'
                ) : info.pairingCode ? (
                  <span className={monoClass}>Pairing code {formatCode(info.pairingCode)}</span>
                ) : (
                  'Not registered yet'
                ),
              ],
              ['Firmware', `${info.firmware} (${info.hwRevision})`],
            ]}
          />
          {problem?.hint && phase !== 'restarting' && <p className={styles.lead}>{problem.hint}</p>}
          {info.pairingCode && !info.deviceId && (
            <div className={styles.wizardActions}>
              <ButtonLink
                variant="primary"
                href={`/devices/new?serial=${encodeURIComponent(info.serial)}&code=${info.pairingCode}`}
              >
                Register this device
              </ButtonLink>
            </div>
          )}
        </section>

        <form className={styles.wizard} onSubmit={save} noValidate aria-labelledby="usb-wifi">
          {error && <FormError>{error}</FormError>}
          <h2 id="usb-wifi">Wi-Fi network</h2>
          {phase === 'restarting' ? (
            <Note tone="blue">
              The device restarts and joins “{joining}”. This page follows it; it takes about half a minute.
            </Note>
          ) : (
            <>
              <p className={styles.lead}>
                The device needs a 2.4 GHz network with a password (WPA2 or WPA3 Personal); networks with a
                sign-in page or a user name are not supported. This computer must be on the same network.
              </p>
              <Field label="Network" name="ssid" error={fieldErrors.ssid}>
                <select
                  className={selectClass}
                  name="ssid"
                  value={choice}
                  onChange={(e) => setChoice(e.target.value)}
                  disabled={busy}
                >
                  <option value="" disabled>
                    {scanning ? 'Looking for networks…' : 'Choose a network'}
                  </option>
                  {listed.map((n) => (
                    <option key={n.ssid} value={n.ssid}>
                      {n.ssid}
                      {'rssi' in n ? ` · ${signal(n.rssi)}${n.secure ? '' : ', open'}` : ' · current'}
                    </option>
                  ))}
                  <option value={OTHER}>Other network…</option>
                </select>
              </Field>
              {choice === OTHER && (
                <Field
                  label="Network name"
                  name="otherSsid"
                  hint="Exactly as it is written, including capitals."
                >
                  <input
                    className={inputClass}
                    name="otherSsid"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={32}
                  />
                </Field>
              )}
              <Field
                label="Password"
                name="password"
                error={fieldErrors.password}
                hint={choice === current ? 'Leave it empty to keep the password the device has.' : undefined}
              >
                <input
                  className={inputClass}
                  name="password"
                  type="password"
                  autoComplete="off"
                  maxLength={63}
                  disabled={busy}
                />
              </Field>
              <details className={styles.help} open={otherServer || Boolean(fieldErrors.server)}>
                <summary>Server</summary>
                <p className={styles.lead}>
                  This PRUVISION server as the device reaches it on the network.
                  {otherServer && info.server.apiUrl && <> The device still uses {info.server.apiUrl}.</>}
                </p>
                <Field label="Server address" name="apiUrl" error={fieldErrors.server}>
                  <input
                    className={`${inputClass} ${monoClass}`}
                    name="apiUrl"
                    defaultValue={server.apiUrl}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </Field>
                <Field label="Broker address" name="mqttHost">
                  <input
                    className={`${inputClass} ${monoClass}`}
                    name="mqttHost"
                    defaultValue={server.mqttHost}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </Field>
              </details>
              {info.windowOpen && (
                <Note>A verification window is being broadcast. Save when it has ended.</Note>
              )}
              <div className={styles.wizardActions}>
                <Button type="button" variant="secondary" onClick={() => scan()} disabled={busy || scanning}>
                  {scanning ? 'Scanning…' : 'Scan again'}
                </Button>
                <Button type="submit" disabled={busy || scanning || info.windowOpen}>
                  {phase === 'saving' ? 'Saving…' : 'Save and restart'}
                </Button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
