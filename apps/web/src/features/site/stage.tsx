'use client';

import { easeInOut, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import { useRef, type ReactNode } from 'react';
import { Icon } from '@/components/ui/icon';
import { CODES, resolveCode } from './code';
import { Film, LAST_FRAME } from './film';
import { Phone, Today } from './phone';
import { Signal } from './signal';
import styles from './site.module.css';
import { useMedia } from './use-media';
import { World } from './world';

/**
 * The first part of the page is one shot. The device rises over the mountains, turns and comes
 * apart among the stars, then speaks to a phone. All of it hangs on `t`: how far the page has
 * been scrolled, in hundredths of the screen height.
 */
const LENGTH = 1075;

function useTrack(t: MotionValue<number>, at: number[], values: number[]) {
  return useTransform(t, at, values, { ease: easeInOut });
}

export function Stage() {
  const track = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  const scrolled = useTransform(scrollYProgress, (p) => p * LENGTH);
  const t = useSpring(scrolled, { stiffness: 240, damping: 31, restDelta: 0.01, skipInitialAnimation: true });
  const portrait = useMedia('(max-aspect-ratio: 9/10)');
  return (
    <section ref={track} className={styles.shot} style={{ height: `${LENGTH + 100}lvh` }} aria-label="PRUVISION">
      <span id="device" className={styles.anchor} style={{ top: '175lvh' }} />
      <span id="how" className={styles.anchor} style={{ top: '672lvh' }} />
      <div className={styles.frame}>
        <Scene key={portrait ? 'portrait' : 'landscape'} t={t} portrait={portrait} />
      </div>
    </section>
  );
}

function Scene({ t, portrait }: { t: MotionValue<number>; portrait: boolean }) {
  // The camera leaves the ground.
  const land = {
    sky: useTrack(t, [0, 120, 600], [66, 112, 290]),
    ridges: useTrack(t, [0, 120], [66, 128]),
    mountain: useTrack(t, [0, 105], [85, 175]),
    dune: useTrack(t, [0, 90], [92, 200]),
  };

  // The device: the film (it turns, comes apart slowly, stays open, closes), then to the side to speak.
  const frame = useTransform(t, [105, 190, 355, 450, 578], [0, 17, 38, 48, LAST_FRAME]);
  const side = portrait ? -25 : -21;
  const deviceX = useTrack(t, [585, 640, 815, 875], [0, side, side, -75]);
  const deviceY = useTrack(t, [0, 110, 585, 640], [portrait ? 63 : 69.5, 61, 61, portrait ? 55 : 62]);
  const deviceScale = useTrack(t, [0, 110, 215, 345, 450, 530, 585, 640], portrait ? [0.9, 1, 1, 0.79, 0.79, 1, 1, 0.46] : [0.68, 0.9, 0.9, 1, 1, 0.9, 0.9, 0.56]);
  const deviceAt = usePlace(deviceX, deviceY);

  // The signal: soft waves across the night.
  const signal = useTransform(t, [612, 668, 805, 850], [0, 1, 1, 0]);

  // The phone comes in, steps aside for the server and ends in the middle.
  const phoneX = useTrack(t, [705, 770, 820, 880, 940, 995], portrait ? [80, 24, 24, 0, 0, 0] : [70, 21, 21, -17, -17, 0]);
  const phoneY = useTrack(t, [705, 820, 880, 940, 995], portrait ? [60, 60, 78, 78, 66] : [66, 66, 66, 66, 65.5]);
  const phoneScale = useTrack(t, [705, 820, 880, 940, 995], portrait ? [0.62, 0.62, 1, 1, 1.04] : [1, 1, 1, 1, 0.98]);
  const phoneAt = usePlace(phoneX, phoneY);
  const phoneStage = useTransform(t, [782, 800, 1000, 1014], [0, 1, 1, 2]);

  // The code under the device: a new one for every check, then it travels to the phone.
  const code = useTransform(t, (at) => {
    const check = Math.min(CODES.length - 1, Math.max(0, Math.floor((at - 632) / 26)));
    return resolveCode(CODES[check], Math.min(1, Math.max(0, (at - 632 - check * 26) / 13)));
  });
  const codeX = useTrack(t, [585, 640, 740, 792], portrait ? [0, 0, 0, 24] : [0, side, side, 21]);
  const codeY = useTrack(t, [640, 740, 792], portrait ? [74, 74, 60] : [86, 86, 66]);
  const codeAt = usePlace(codeX, codeY);
  const codeShown = useTransform(t, [622, 640, 772, 794], [0, 1, 1, 0]);
  const codeScale = useTransform(t, [622, 640, 750, 794], [0.9, 1, 1, 0.5]);

  // The server computes the same code.
  const checkX = useTrack(t, [825, 880, 935, 985], portrait ? [100, 0, 0, 100] : [75, 17, 17, 75]);
  const checkAt = usePlace(checkX, useTransform(t, (): number => (portrait ? 45 : 63)));
  const expected = useTransform(t, (at) => resolveCode(CODES[2], Math.min(1, Math.max(0, (at - 865) / 40))));
  const match = useTransform(t, [905, 917], [0, 1]);
  const matchScale = useTransform(match, [0, 1], [0.6, 1]);

  return (
    <>
      <World {...land}>
        <Signal x={deviceX} y={deviceY} strength={signal} />
        <m.div className={styles.device} style={{ transform: deviceAt }}>
          <m.div style={{ scale: deviceScale }}>
            <div className={styles.moonrise}>
              <Film frame={frame} />
              <Labels t={t} />
            </div>
          </m.div>
        </m.div>
      </World>

      <m.div className={styles.placed} style={{ transform: phoneAt }}>
        <m.div style={{ scale: phoneScale }}>
          <Phone><Today stage={phoneStage} /></Phone>
        </m.div>
      </m.div>
      <m.div className={styles.placed} style={{ transform: codeAt, opacity: codeShown }} aria-hidden="true">
        <m.p className={`${styles.glass} ${styles.code}`} style={{ scale: codeScale }}>{code}</m.p>
      </m.div>
      <m.div className={styles.placed} style={{ transform: checkAt }} aria-hidden="true">
        <div className={`${styles.glass} ${styles.compare}`}>
          <p><span>Phone heard</span><b>{CODES[2]}</b></p>
          <p><span>Server expects</span><m.b>{expected}</m.b></p>
          <m.em style={{ opacity: match, scale: matchScale }}><Icon name="check" size={22} />Match</m.em>
        </div>
      </m.div>

      <Hero t={t} />
      <Caption t={t} from={122} to={226} title="Small on the wall." sub="60 × 60 × 24 mm" />
      <Caption t={t} from={245} to={490} title="Simple inside." />
      <Caption t={t} from={628} to={720} title="It sends a code." sub="Over Bluetooth. A new one for every check." />
      <Caption t={t} from={735} to={830} title="Your phone hears it." sub={<>No tap. No pairing.<a href="#note" aria-label="Note 1"><sup>1</sup></a></>} />
      <Caption t={t} from={850} to={945} title="The server checks it." sub="Right code. Right time." />
      <Caption t={t} from={968} title={<Tick t={t} from={980} />} sub="Here, without saying it." />
    </>
  );
}

/** Centre of an element: x in vw from the middle, y in lvh from the top. */
function usePlace(x: MotionValue<number>, y: MotionValue<number>) {
  return useTransform(() => `translate(calc(-50% + ${x.get().toFixed(3)}vw), calc(-50% + ${y.get().toFixed(3)}lvh))`);
}

function Hero({ t }: { t: MotionValue<number> }) {
  const opacity = useTransform(t, [12, 62], [1, 0]);
  const y = useTransform(t, [0, 70], ['0lvh', '-16lvh']);
  const visibility = useTransform(opacity, (o) => (o > 0 ? 'visible' : 'hidden'));
  return (
    <m.header className={styles.caption} style={{ opacity, y, visibility }}>
      <h1 className={styles.display}><span>Attendance without</span> <span>the roll call.</span></h1>
      <p className={styles.lead}>A small device on the wall. The phone in your pocket.</p>
    </m.header>
  );
}

function Caption({ t, from, to = 1e4, title, sub }: { t: MotionValue<number>; from: number; to?: number; title: ReactNode; sub?: ReactNode }) {
  const opacity = useTransform(t, [from, from + 22, to - 22, to], [0, 1, 1, 0]);
  const y = useTransform(t, [from, from + 26, to - 26, to], ['6lvh', '0lvh', '0lvh', '-6lvh']);
  const subOpacity = useTransform(t, [from + 12, from + 32], [0, 1]);
  const visibility = useTransform(opacity, (o) => (o > 0 ? 'visible' : 'hidden'));
  return (
    <m.div className={styles.caption} style={{ opacity, y, visibility }}>
      <h2 className={styles.display}>{title}</h2>
      {sub && <m.p className={styles.lead} style={{ opacity: subOpacity }}>{sub}</m.p>}
    </m.div>
  );
}

/** The answer to the roll call, drawn in one stroke. */
function Tick({ t, from }: { t: MotionValue<number>; from: number }) {
  const ring = useTransform(t, [from, from + 24], [0, 1]);
  const mark = useTransform(t, [from + 18, from + 34], [0, 1]);
  const markOpacity = useTransform(t, [from + 17, from + 19], [0, 1]);
  return (
    <svg className={styles.tick} viewBox="0 0 120 120" role="img" aria-label="Here">
      <m.path d="M60 5a55 55 0 1 1 0 110a55 55 0 1 1 0-110" style={{ pathLength: ring }} />
      <m.path d="M36 62l17 17 31-36" style={{ pathLength: mark, opacity: markOpacity }} />
    </svg>
  );
}

/** What is inside, while the device is open (positions in the film's frames 38 to 48). */
function Labels({ t }: { t: MotionValue<number> }) {
  const opacity = useTransform(t, [348, 368, 436, 452], [0, 1, 1, 0]);
  return (
    <m.ul className={styles.labels} style={{ opacity }}>
      <li>Four screws</li>
      <li>Bluetooth and USB-C</li>
      <li>Round display</li>
    </m.ul>
  );
}
