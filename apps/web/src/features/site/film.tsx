'use client';

import { useMotionValue, useTransform, type MotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useState } from 'react';
import { Reel } from './reel';
import styles from './site.module.css';

/** The film (scripts/film/render_film.py) in frames: 0 is front on, the device is open around 40. */
export const LAST_FRAME = 72;

/**
 * The device turning and coming apart, scrubbed by `frame`. The closed device is a sharper
 * still, shown at both ends and until the film has arrived. A browser that cannot play the
 * film fades to a still of the open device and back.
 */
export function Film({ frame }: { frame: MotionValue<number> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const playing = useMotionValue(0);
  const [stills, setStills] = useState(false);

  useEffect(() => {
    const small = matchMedia('(max-width: 734px)').matches;
    const giveUp = () => {
      playing.set(0);
      setStills(true);
    };
    let reel: Reel;
    try {
      reel = new Reel(canvas.current!, `/site/film-${small ? 'small' : 'large'}.bin`, () => playing.set(1), giveUp);
    } catch {
      queueMicrotask(giveUp);
      return;
    }
    const seek = (at: number) => reel.seek(at / LAST_FRAME);
    seek(frame.get());
    const off = frame.on('change', seek);
    return () => {
      off();
      reel.close();
    };
  }, [frame, playing]);

  const moving = useTransform(() => (frame.get() < 0.25 || frame.get() > LAST_FRAME - 0.25 ? 0 : playing.get()));
  const open = useTransform(frame, [26, 32, 52, 58], [0, 1, 1, 0]);
  const closed = useTransform(() => (stills ? 1 - open.get() : 1 - moving.get()));
  return (
    <>
      <m.canvas ref={canvas} className={styles.filmFrame} style={{ opacity: moving }} aria-hidden="true" />
      {stills && <m.img className={styles.filmFrame} src="/site/device-open.webp" width={1280} height={960} alt="" style={{ opacity: open }} />}
      <m.img className={styles.filmFrame} src="/site/device.webp" width={1800} height={1350} alt="The PRUVISION classroom device: a small white box with a round display" fetchPriority="high" style={{ opacity: closed }} />
    </>
  );
}
