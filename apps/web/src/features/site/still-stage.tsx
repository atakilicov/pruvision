'use client';

import { motionValue } from 'motion/react';
import { CODES } from './code';
import { Phone, Today } from './phone';
import styles from './site.module.css';
import { World } from './world';

const GROUND = { sky: motionValue(66), ridges: motionValue(66), mountain: motionValue(85), dune: motionValue(92) };
const RECORDED = motionValue(2);

/** The same story without moving pictures, for people who ask for reduced motion. */
export function StillStage() {
  return (
    <>
      <section className={`${styles.frame} ${styles.stillHero}`}>
        <World {...GROUND}>
          {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
          <img src="/site/device.webp" width={1800} height={1350} alt="The PRUVISION classroom device: a small white box with a round display" />
        </World>
        <header className={styles.caption}>
          <h1 className={styles.display}><span>Attendance without</span> <span>the roll call.</span></h1>
          <p className={styles.lead}>A small device on the wall. The phone in your pocket.</p>
        </header>
      </section>
      <section id="device" className={styles.still}>
        <h2 className={styles.display}>Simple inside.</h2>
        <p className={styles.lead}>60 × 60 × 24 mm</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
        <img src="/site/device-open.webp" width={1280} height={960} alt="The device taken apart: back cover, board with the Bluetooth chip, round display and front cover" loading="lazy" />
      </section>
      <section id="how" className={styles.still}>
        <h2 className={styles.display}>It sends a code.</h2>
        <p className={styles.lead}>Over Bluetooth. A new one for every check.</p>
        <p className={`${styles.glass} ${styles.code}`}>{CODES[2]}</p>
      </section>
      <section className={styles.still}>
        <h2 className={styles.display}>Your phone hears it.</h2>
        <p className={styles.lead}>No tap. No pairing.<a href="#note" aria-label="Note 1"><sup>1</sup></a> The server checks it.</p>
        <Phone><Today stage={RECORDED} /></Phone>
      </section>
    </>
  );
}
