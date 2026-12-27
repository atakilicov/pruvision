'use client';

import { useScroll, useSpring, useTransform } from 'motion/react';
import Link from 'next/link';
import { useRef } from 'react';
import { Highlights, Rise } from './highlights';
import { Panel } from './panel';
import styles from './site.module.css';
import { Statement } from './statement';
import { World } from './world';

/** The rest of the page: from the stars back down to the ground. */
export function Descent() {
  const highlights = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closing = useRef<HTMLElement>(null);
  const first = useScroll({ target: highlights, offset: ['start end', 'start start'] }).scrollYProgress;
  const along = useScroll({ target: highlights, offset: ['start start', 'end end'] }).scrollYProgress;
  const walked = useSpring(along, { stiffness: 240, damping: 31, restDelta: 0.0001, skipInitialAnimation: true });
  const second = useScroll({ target: panel, offset: ['start end', 'end end'] }).scrollYProgress;
  const third = useScroll({ target: closing, offset: ['start end', 'end end'] }).scrollYProgress;
  const depth = useTransform(() => first.get() + second.get() + third.get());
  return (
    <div className={styles.descent}>
      <div className={styles.backdrop}>
        <World
          sky={useTransform(depth, [0, 1, 2, 3], [290, 97, 82, 66])}
          ridges={useTransform(depth, [0, 1, 2, 3], [330, 91, 84, 66])}
          mountain={useTransform(depth, [0, 1, 2, 3], [420, 113, 106, 85])}
          dune={useTransform(depth, [1, 2, 3], [180, 150, 92])}
          pan={useTransform(walked, [0, 1], [1, -1])}
        />
      </div>
      <div className={styles.over}>
        <Statement />
        <div ref={highlights}><Highlights walked={walked} /></div>
        <div ref={panel}><Panel /></div>
        <section ref={closing} className={styles.closing}>
          <Rise>
            <h2 className={styles.display}>Just walk in.</h2>
            <Link href="/sign-in" prefetch={false} className={styles.cta}>Open the panel</Link>
          </Rise>
          <footer>
            <p id="note">1. Verified in the background on Android, also with the screen off. iPhone tests are in progress.</p>
            <p>The device is rendered from its CAD model. Screens are redrawn; names, courses, codes and numbers are sample data.</p>
            <a href="https://www.kilicov.dev" className={styles.maker}>
              {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
              <img src="/site/kilicov.webp" width={552} height={157} alt="kilicov.dev" />
              <span>© 2026 kilicov.dev. All rights reserved.</span>
            </a>
          </footer>
        </section>
      </div>
    </div>
  );
}
