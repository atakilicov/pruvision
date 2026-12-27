import { useTransform, type MotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import type { ReactNode } from 'react';
import { BrandLockup } from '@/components/ui/brand';
import { Icon } from '@/components/ui/icon';
import styles from './site.module.css';

const TICK = 'M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21zm5.2 7.6-6.3 7.5a1.1 1.1 0 0 1-1.650.05l-2.6-2.7a1.1 1.1 0 0 1 1.580-1.520l1.760 1.820 5.520-6.570a1.1 1.1 0 0 1 1.690 1.420z';
const CLOCK = 'M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21zm4.5 12.3H12a1.1 1.1 0 0 1-1.1-1.1V6.4a1.1 1.1 0 0 1 2.2 0v5.2h3.4a1.1 1.1 0 0 1 0 2.2z';
const DOTS = 'M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21zM7 13.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z';

function Glyph({ path, color }: { path: string; color: string }) {
  return (
    <svg className={styles.glyph} viewBox="0 0 24 24" fill={color} aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

/** An iPhone, drawn; its size comes from --phone (width). */
export function Phone({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={[styles.phone, className].filter(Boolean).join(' ')} aria-hidden="true">
      <i /><i /><i /><i />
      <div className={styles.screen}>
        <span className={styles.time}>11:32</span>
        <span className={styles.island} />
        <svg className={styles.bars} viewBox="0 0 78 14" fill="#fff">
          <path d="M0 9h3v4H0zM5 7h3v6H5zM10 4h3v9h-3zM15 1h3v12h-3z" />
          <path d="M33 3.2c2.7 0 5.2 1 7 2.8l1.2-1.2A11.7 11.7 0 0 0 33 1.5a11.7 11.7 0 0 0-8.2 3.3L26 6a10 10 0 0 1 7-2.8zm0 4c1.6 0 3 .6 4.1 1.6l1.2-1.2A7.6 7.6 0 0 0 33 5.5a7.6 7.6 0 0 0-5.3 2.1l1.2 1.2A6 6 0 0 1 33 7.2zm0 3.3-2.2 1L33 13.5l2.2-2z" />
          <rect x="48.5" y="1.5" width="24" height="11" rx="3.5" fill="none" stroke="#fff" strokeOpacity=".4" />
          <rect x="50" y="3" width="21" height="8" rx="2.2" />
        </svg>
        {children}
        <span className={styles.homeBar} />
      </div>
    </div>
  );
}

/** The student's Today screen. `stage`: 0 waiting, 1 a check arrived, 2 attendance recorded. */
export function Today({ stage }: { stage: MotionValue<number> }) {
  const waiting = useTransform(stage, [0.3, 0.6], [1, 0]);
  const recording = useTransform(stage, [0.4, 0.7, 1.3, 1.6], [0, 1, 1, 0]);
  const recorded = useTransform(stage, [1.4, 1.7], [0, 1]);
  return (
    <>
      <div className={styles.appBar}>
        <BrandLockup height={22} decorative />
      </div>
      <p className={styles.appTitle}>Today</p>
      <p className={styles.appDate}>Monday, 16 November</p>
      <div className={styles.appCard}>
        <p className={styles.live}>Now · until 11:50</p>
        <p className={styles.course}>MATH1101</p>
        <p>Calculus I</p>
        <p className={styles.room}>Room B-204</p>
        <div className={styles.status}>
          <m.p style={{ opacity: waiting }}><Glyph path={DOTS} color="#8e8e93" />Waiting for the classroom signal</m.p>
          <m.p style={{ opacity: recording }}><Glyph path={CLOCK} color="#0a84ff" />Recording your attendance</m.p>
          <m.p style={{ opacity: recorded }}><Glyph path={TICK} color="#30d158" />Your attendance is recorded</m.p>
        </div>
      </div>
      <div className={styles.appRows}>
        <div><span>09:00</span><p>COMP1111<small>A-110</small></p><Glyph path={TICK} color="#30d158" /></div>
        <div><span>14:00</span><p>PHYS1101<small>C-301</small></p></div>
        <div><span>16:00</span><p>HIST1101<small>A-204</small></p></div>
      </div>
      <div className={styles.tabs}>
        <span><Icon name="home" />Today</span>
        <span><Icon name="calendar" />Schedule</span>
        <span><Icon name="check" />Attendance</span>
        <span><Icon name="bell" />Alerts</span>
      </div>
    </>
  );
}

/** The instructor's phone standing in for the device. */
export function Broadcaster() {
  return (
    <div className={styles.broadcaster}>
      <p><b>Broadcasting</b>MATH1101 · B-204</p>
      <div className={styles.pulse}><i /><i /><i />
        <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round">
          <circle cx="12" cy="12" r="1.7" fill="#fff" stroke="none" />
          <path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8" />
        </svg>
      </div>
      <strong>Window 3 of 4</strong>
    </div>
  );
}
