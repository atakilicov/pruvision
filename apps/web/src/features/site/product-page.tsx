'use client';

import { domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import { Descent } from './descent';
import { Nav } from './nav';
import styles from './site.module.css';
import { Stage } from './stage';
import { StillStage } from './still-stage';
import { useMedia } from './use-media';

export function ProductPage() {
  const still = useMedia('(prefers-reduced-motion: reduce)');
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div id="top" className={styles.site}>
          <Nav />
          <main>
            {still ? <StillStage /> : <Stage />}
            <Descent />
          </main>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
