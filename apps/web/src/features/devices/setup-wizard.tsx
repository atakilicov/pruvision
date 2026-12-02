'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Button,
  ButtonLink,
  Field,
  FormError,
  inputClass,
  linkClass,
  monoClass,
  Note,
  selectClass,
  Steps,
} from '@/components/ui/primitives';
import { useFormAction } from '@/components/ui/use-form-action';
import { registerDevice, type RegisterField, type RegisterState } from './actions';
import styles from './devices.module.css';
import { pairingScreen } from './display/device-screens';
import { DeviceSlot } from './stage/device-slot';
import { pairingCodeProblem, SERIAL_PATTERN, SETUP_STEPS } from './state';

const POWER = 0;
const CODE = 1;
const ROOM = 2;

type Errors = Partial<Record<RegisterField, string>>;

/** What a device waiting for registration shows (screen 04), with the example in the hints. */
const PAIRING = pairingScreen({ code: 'K7Q2-M9XD', serial: 'PM-S3-4B1FC4' });

/**
 * UC-14 onboarding, steps 1–3: power and network, the code on the display,
 * the room. Step 4 (waiting for the device) is the device's setup page.
 * All fields live in one form, so a failed registration keeps every value
 * and jumps back to the step with the problem.
 */
export function SetupWizard({
  rooms,
  initial,
}: {
  rooms: { id: string; name: string }[];
  /** Read from the device over USB: the wizard starts at the room. */
  initial?: { serialNumber: string; pairingCode: string };
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(initial ? ROOM : POWER);
  const [clientErrors, setClientErrors] = useState<Errors>({});
  const { state, pending, onSubmit } = useFormAction<RegisterState>(registerDevice, {});

  // A new answer from the server: show its errors on the step they belong to.
  const [answered, setAnswered] = useState(state);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  if (state !== answered) {
    setAnswered(state);
    setServerErrors(state.fieldErrors ?? {});
    if (state.fieldErrors?.serialNumber || state.fieldErrors?.pairingCode) setStep(CODE);
    else if (state.fieldErrors?.roomId) setStep(ROOM);
  }
  const errors: Errors = { ...serverErrors, ...clientErrors };

  useEffect(() => {
    if (state.deviceId) router.push(`/devices/${state.deviceId}/setup`);
  }, [state.deviceId, router]);

  function checkCode(): boolean {
    const data = new FormData(form.current!);
    const serial = String(data.get('serialNumber') ?? '')
      .trim()
      .toUpperCase();
    const found: Errors = {};
    if (!serial) found.serialNumber = 'Enter the serial number shown under the code.';
    else if (!SERIAL_PATTERN.test(serial))
      found.serialNumber = 'Use the serial number exactly as shown, e.g. PM-S3-4B1FC4.';
    const codeProblem = pairingCodeProblem(String(data.get('pairingCode') ?? ''));
    if (codeProblem) found.pairingCode = codeProblem;
    setClientErrors(found);
    if (Object.keys(found).length > 0) return false;
    setServerErrors(({ roomId }) => ({ roomId }));
    return true;
  }

  function go(to: number) {
    if (to > CODE && step <= CODE && !checkCode()) return;
    setClientErrors({});
    setStep(to);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    if (step < ROOM) {
      // Enter in a field moves on instead of registering early.
      event.preventDefault();
      go(step + 1);
      return;
    }
    const room = new FormData(event.currentTarget).get('roomId');
    if (!room) {
      event.preventDefault();
      setClientErrors({ roomId: 'Choose the room the device is mounted in.' });
      return;
    }
    setClientErrors({});
    setServerErrors({});
    onSubmit(event);
  }

  return (
    <>
      <Steps steps={SETUP_STEPS} current={step} />
      <div className={styles.setup}>
        <DeviceSlot variant="hero" screen={PAIRING} className={styles.setupDevice} />
        <form ref={form} onSubmit={submit} noValidate className={styles.wizard}>
          {state.error && <FormError>{state.error}</FormError>}

          <section hidden={step !== POWER} aria-labelledby="step-power">
            <h2 id="step-power">Power on the device</h2>
            <ol className={styles.instructions}>
              <li>Mount the Physical Master in the classroom and connect it to USB power.</li>
              <li>
                It starts and joins the Wi-Fi network it was prepared with. The display shows <q>Starting…</q>
                , <q>Connecting to Wi-Fi…</q>, <q>Syncing time…</q> and <q>Connecting to server…</q>.
              </li>
              <li>
                Once it reaches PRUVISION, it shows its <q>Pairing code</q>: eight characters in two groups,
                with its serial number below, as on the device here.
              </li>
            </ol>
            <details className={styles.help}>
              <summary>The display shows something else</summary>
              <dl>
                <dt>Stays on “Connecting to Wi-Fi…” or shows “No Wi-Fi”</dt>
                <dd>
                  The device cannot join its network.{' '}
                  <Link className={linkClass} href="/devices/usb">
                    Set up its Wi-Fi over USB
                  </Link>{' '}
                  from this computer; that page also registers it.
                </dd>
                <dt>Stays on “Connecting to server…”</dt>
                <dd>
                  The network does not let the device reach PRUVISION. Check the firewall or try another
                  network.
                </dd>
                <dt>“Already registered: decommission it in the panel”</dt>
                <dd>
                  The device is still registered. Open it in{' '}
                  <Link className={linkClass} href="/devices">
                    Physical Masters
                  </Link>{' '}
                  and decommission it; it then shows a new pairing code.
                </dd>
              </dl>
            </details>
            <div className={styles.wizardActions}>
              <ButtonLink href="/devices">Cancel</ButtonLink>
              <Button type="button" onClick={() => go(CODE)}>
                The display shows a code
              </Button>
            </div>
          </section>

          <section hidden={step !== CODE} aria-labelledby="step-code">
            <h2 id="step-code">Enter what the display shows</h2>
            <p className={styles.lead}>
              The code is valid for 15 minutes; afterwards the device shows a new one. Always use the code on
              the display now.
            </p>
            <Field
              label="Serial number"
              name="serialNumber"
              hint="Below the code, e.g. PM-S3-4B1FC4."
              error={errors.serialNumber}
            >
              <input
                className={`${inputClass} ${monoClass}`}
                name="serialNumber"
                defaultValue={initial?.serialNumber}
                placeholder="PM-S3-4B1FC4"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
              />
            </Field>
            {state.registeredDeviceId && errors.serialNumber && (
              <p className={styles.lead}>
                <Link className={linkClass} href={`/devices/${state.registeredDeviceId}`}>
                  Open the registered device
                </Link>
              </p>
            )}
            <Field
              label="Pairing code"
              name="pairingCode"
              hint="8 characters, with or without the dash: K7Q2-M9XD or K7Q2M9XD."
              error={errors.pairingCode}
            >
              <input
                className={`${inputClass} ${monoClass}`}
                name="pairingCode"
                defaultValue={initial?.pairingCode}
                placeholder="K7Q2-M9XD"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={12}
              />
            </Field>
            <div className={styles.wizardActions}>
              <Button type="button" variant="secondary" onClick={() => go(POWER)}>
                Back
              </Button>
              <Button type="button" onClick={() => go(ROOM)}>
                Continue
              </Button>
            </div>
          </section>

          <section hidden={step !== ROOM} aria-labelledby="step-room">
            <h2 id="step-room">Choose the room</h2>
            <p className={styles.lead}>
              The device broadcasts for the sessions of this room. Rooms that already have a Physical Master
              are not listed.
            </p>
            {rooms.length === 0 ? (
              <Note>
                Every room already has a Physical Master.{' '}
                <Link className={linkClass} href="/courses/rooms">
                  Add a room
                </Link>{' '}
                or decommission a device first.
              </Note>
            ) : (
              <Field label="Room" name="roomId" error={errors.roomId}>
                <select className={selectClass} name="roomId" defaultValue="">
                  <option value="" disabled>
                    Choose a room
                  </option>
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div className={styles.wizardActions}>
              <Button type="button" variant="secondary" onClick={() => go(CODE)}>
                Back
              </Button>
              <Button type="submit" disabled={pending || rooms.length === 0}>
                {pending ? 'Registering…' : 'Register device'}
              </Button>
            </div>
          </section>
        </form>
      </div>
    </>
  );
}
