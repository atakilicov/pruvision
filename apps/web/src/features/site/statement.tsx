'use client';

import { useScroll, useTransform, type MotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import { useRef } from 'react';
import styles from './site.module.css';

const LINES = ['A signature shows one moment.', 'PRUVISION checks all through class.'].map((line) => line.split(' '));
const COUNT = LINES.flat().length;

/** Two sentences, lit word by word. */
export function Statement() {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.82', 'end 0.42'] });
  return (
    <section className={styles.statement}>
      <p ref={ref} className={styles.display}>
        {LINES.map((words, line) => (
          <span key={line}>
            {words.map((word, i) => <Word key={i} progress={scrollYProgress} at={(i + (line && LINES[0].length)) / COUNT}>{word}</Word>)}
          </span>
        ))}
      </p>
    </section>
  );
}

function Word({ progress, at, children }: { progress: MotionValue<number>; at: number; children: string }) {
  const opacity = useTransform(progress, [at, at + 1 / COUNT], [0.16, 1]);
  return <><m.span style={{ opacity }}>{children}</m.span> </>;
}
