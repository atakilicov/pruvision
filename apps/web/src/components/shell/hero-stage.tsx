import type { ReactNode } from 'react';
import type { DisplayScreen } from '@/features/devices/display/faces';
import { DeviceSlot } from '@/features/devices/stage/device-slot';
import styles from './hero-stage.module.css';

/**
 * A home page's composition (W02, P01): a centred large title, the device big in
 * the middle with figures floating on both sides; one column of two on narrow screens.
 */
export function HeroStage({
  title,
  subtitle,
  screen,
  left,
  right,
}: {
  title: ReactNode;
  subtitle: ReactNode;
  /** What the device's display shows here (the fleet). */
  screen: DisplayScreen;
  left: ReactNode;
  right: ReactNode;
}) {
  return (
    <>
      <header className={styles.greeting}>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </header>
      <div className={styles.stage}>
        <div className={styles.side}>{left}</div>
        <DeviceSlot variant="hero" screen={screen} className={styles.device} />
        <div className={styles.side}>{right}</div>
      </div>
    </>
  );
}
