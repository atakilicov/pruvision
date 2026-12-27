'use client';

import { animate, easeOut, useInView, useMotionValue, useScroll, useTransform } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef } from 'react';
import { BrandLockup } from '@/components/ui/brand';
import { Icon, type IconName } from '@/components/ui/icon';
import { Rise } from './highlights';
import styles from './site.module.css';

const DOCK: IconName[] = ['home', 'people', 'book', 'upload', 'device', 'sliders', 'archive', 'bell'];

/** The panel's dashboard, drawn again with sample data. It stands up as it comes in. */
export function Panel() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'center center'] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [42, 0], { ease: easeOut });
  const scale = useTransform(scrollYProgress, [0, 1], [0.84, 1], { ease: easeOut });
  return (
    <section id="panel" className={styles.panel} aria-labelledby="panel-title">
      <Rise><h2 id="panel-title" className={styles.display}>Every room. One view.</h2></Rise>
      <div ref={ref} className={styles.perspective}>
        <m.div className={styles.window} style={{ rotateX, scale }} role="img" aria-label="Dashboard of the web panel: today's sessions, verified records, records in review and devices online">
          <div className={styles.windowBar}>
            <span className={styles.chip}><BrandLockup height={13} decorative /><i />Demo Üniversitesi</span>
            <span className={styles.chip}><Icon name="search" size={14} />Search</span>
            <span className={styles.chip}><b>AY</b>Ayşe Yılmaz</span>
          </div>
          <p className={styles.greeting}>Good morning, Ayşe</p>
          <p className={styles.today}>Monday, 16 November 2026</p>
          <div className={styles.fleet}>
            <Figure label="Sessions today" value={38} note="6 live now" />
            {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
            <img src="/site/device-angle.webp" alt="" width={900} height={900} loading="lazy" />
            <Figure label="In review" value={7} note="waiting for a decision" />
            <Figure label="Records verified" value={912} note="today" />
            <Figure label="Physical Masters" value={22} of="/24" note="online" />
          </div>
          <div className={styles.dock}>{DOCK.map((name) => <span key={name}><Icon name={name} size={19} /></span>)}</div>
        </m.div>
      </div>
    </section>
  );
}

function Figure({ label, value, of, note }: { label: string; value: number; of?: string; note: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.5 });
  const count = useMotionValue(0);
  const shown = useTransform(count, (c) => `${Math.round(c)}${of ?? ''}`);
  useEffect(() => {
    if (seen) return animate(count, value, { type: 'spring', bounce: 0, duration: 1.4 }).stop;
  }, [seen, count, value]);
  return (
    <div ref={ref} className={styles.figure}>
      <span>{label}</span>
      <m.strong>{shown}</m.strong>
      <span>{note}</span>
    </div>
  );
}
