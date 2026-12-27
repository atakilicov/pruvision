'use client';

import { useMotionValue, useTransform, type MotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import type { ReactNode } from 'react';
import styles from './site.module.css';

/**
 * The night landscape: one photo cut into sky, ridges, mountain and dune
 * (scripts/film/cut_landscape.py). Every layer hangs from a line in the picture,
 * and that line is placed at a height of the screen (0 top, 100 bottom).
 * Lines are in picture widths; --world is the width of the picture on screen.
 */
const LINE = { sky: 0.7, ridges: 0.7, mountain: 0.916, dune: 1.194 };

export interface Landscape {
  /** Height of the horizon in the sky, and how far the sky above it is hidden (1: the photo's sky starts at the top). */
  sky: MotionValue<number>;
  ridges: MotionValue<number>;
  mountain: MotionValue<number>;
  dune: MotionValue<number>;
  /** The camera looking along the mountains: -1 to 1, near layers move further. */
  pan?: MotionValue<number>;
}

const hang = (line: number) => (at: number) => `calc(${at.toFixed(3)}lvh - var(--world) * ${line})`;

const slide = (far: number) => (at: number) => `${(at * far).toFixed(3)}vw`;

export function World({ sky, ridges, mountain, dune, pan, children }: Landscape & { children?: ReactNode }) {
  const ahead = useMotionValue(0);
  const look = pan ?? ahead;
  const skyX = useTransform(look, slide(3));
  const ridgesX = useTransform(look, slide(6));
  const mountainX = useTransform(look, slide(9));
  const duneX = useTransform(look, slide(12));
  const skyY = useTransform(sky, hang(LINE.sky));
  const ridgesY = useTransform(ridges, hang(LINE.ridges));
  const mountainY = useTransform(mountain, hang(LINE.mountain));
  const duneY = useTransform(dune, hang(LINE.dune));
  return (
    <>
      <m.div className={styles.sky} style={{ x: skyX, y: skyY }} aria-hidden="true" />
      <m.div className={styles.ridges} style={{ x: ridgesX, y: ridgesY }} aria-hidden="true" />
      {children}
      <m.div className={styles.mountain} style={{ x: mountainX, y: mountainY }} aria-hidden="true" />
      <m.div className={styles.dune} style={{ x: duneX, y: duneY }} aria-hidden="true" />
    </>
  );
}
