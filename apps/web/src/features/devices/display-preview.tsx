import styles from './devices.module.css';

/** What the Physical Master's display shows in each state (device-protocol §4, Fig. 12). */
const SCREENS: Record<string, { state: string; big: string; small: string }> = {
  SAFE_HOLD: { state: 'Safe Hold', big: 'Attendance unavailable', small: 'Please inform the instructor' },
  BROADCASTING: {
    state: 'Broadcasting',
    big: 'Attendance in progress',
    small: 'Keep the PRUVISION app open',
  },
  READY: { state: 'Ready', big: 'No session now', small: 'Waiting for the next session' },
  OFFLINE_OPERATION: {
    state: 'Offline',
    big: 'Working from schedule',
    small: 'Attendance continues offline',
  },
  CONFIG_SYNC: { state: 'Syncing', big: 'Updating schedule', small: 'One moment' },
  CONNECTING: { state: 'Connecting', big: 'Connecting…', small: 'Checking the network' },
  PROVISIONING: {
    state: 'Setup',
    big: 'Waiting for registration',
    small: 'Enter the pairing code in the panel',
  },
};

export function DisplayPreview({ room, state, serial }: { room: string; state: string; serial: string }) {
  const screen = SCREENS[state] ?? { state, big: state, small: '' };
  return (
    <figure className={styles.eink} aria-label={`Display: ${screen.big}`}>
      <div className={styles.einkRow}>
        <b>{room}</b>
        <span>{screen.state}</span>
      </div>
      <div className={styles.einkBig}>{screen.big}</div>
      <div className={styles.einkSmall}>
        {screen.small}
        {screen.small && ' · '}
        {serial}
      </div>
    </figure>
  );
}

/** The Provisioning screen the admin copies the code from (onboarding step 1–2). */
export function PairingPreview({
  serial = 'PM-S3-4B1FC4',
  code = 'K7Q2-M9XD',
}: {
  serial?: string;
  code?: string;
}) {
  return (
    <figure className={styles.eink} aria-label={`Display: pairing code ${code}`}>
      <div className={styles.einkRow}>
        <b>Pair this device</b>
        <span>Setup</span>
      </div>
      <div className={`${styles.einkBig} ${styles.einkCode}`}>{code}</div>
      <div className={styles.einkSmall}>Enter the code in the web panel · {serial}</div>
    </figure>
  );
}
