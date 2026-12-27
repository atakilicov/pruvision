'use client';

import { useMotionValue, useTransform, type MotionValue } from 'motion/react';
import * as m from 'motion/react-m';
import { createContext, use, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from '@/components/ui/icon';
import { CODES, resolveCode } from './code';
import { Broadcaster, Phone } from './phone';
import styles from './site.module.css';
import { useMedia } from './use-media';

const SPRING = { type: 'spring', bounce: 0, duration: 0.9 } as const;

/** Where the walk is: the track's offset and the width of the screen, in pixels. */
const Walk = createContext<{ x: MotionValue<number>; view: MotionValue<number> } | null>(null);
/** The part's own story, 0 to 1 while it comes towards the middle. */
const Story = createContext<MotionValue<number> | null>(null);

/**
 * The page keeps scrolling down, the classroom goes by from right to left. `walked` is 0 to 1
 * over the section. With reduced motion it is a plain list to swipe.
 */
export function Highlights({ walked }: { walked: MotionValue<number> }) {
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const frame = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const [distance, setDistance] = useState(0);
  const far = useMotionValue(0);
  const view = useMotionValue(1);
  const x = useTransform(() => -walked.get() * far.get());

  useEffect(() => {
    if (still) return;
    const measure = () => {
      const width = frame.current!.clientWidth;
      const next = Math.max(0, track.current!.offsetWidth - width);
      view.set(width);
      far.set(next);
      setDistance(next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(track.current!);
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, [still, far, view]);

  // A link straight to something further down was followed before the walk had its length.
  const measured = distance > 0;
  useEffect(() => {
    const target = measured && location.hash ? document.getElementById(location.hash.slice(1)) : null;
    if (target && frame.current && frame.current.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) target.scrollIntoView({ behavior: 'instant' });
  }, [measured]);

  const parts = (
    <>
      <li className={styles.opening}><Rise><h2 id="highlights" className={styles.display}>Made for real classrooms.</h2></Rise></li>
      <Part className={styles.tall}><Card title={<>No GPS.<br />No face scan.</>} text="The signal is a code, never a name."><Digits /></Card></Part>
      <Part className={styles.desk} drift={-5}><Desk /></Part>
      <Part className={styles.tall} drift={3}><Card title="Offline? It sends later." text="Checks wait on the phone until it is back online."><Offline /></Card></Part>
      <Part className={styles.stand} drift={-4}><StandIn /></Part>
      <li className={styles.pair}>
        <Part as="div" drift={2}><Card wide title={<>Wi-Fi drops?<br />It keeps going.</>} text="It already knows the day’s classes."><KeepsGoing /></Card></Part>
        <Part as="div" drift={4}><Card wide title="Room changed?" text="The class moves. The checks follow."><Moves /></Card></Part>
      </li>
      <Part className={styles.tall} drift={2}><Card title="No Bluetooth? Scan." text="The instructor can show a code instead."><Scan /></Card></Part>
      <Part className={styles.last}><Card title="Never an automatic absence." text="Too few checks? The instructor decides."><Review /></Card></Part>
    </>
  );
  if (still) return <section className={styles.highlights} aria-labelledby="highlights"><ul className={`${styles.track} ${styles.rail}`} tabIndex={0} aria-label="Highlights">{parts}</ul></section>;
  return (
    <section className={styles.highlights} style={{ height: `calc(100lvh + ${distance}px)` }} aria-labelledby="highlights">
      <div ref={frame} className={styles.walk}>
        <Walk value={{ x, view }}>
          <m.ul ref={track} className={styles.track} style={{ x }}>{parts}</m.ul>
        </Walk>
      </div>
    </section>
  );
}

/** Comes up once, when it is reached. */
export function Rise({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <m.div className={className} initial={{ opacity: 0, y: 48 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.4 }} transition={SPRING}>
      {children}
    </m.div>
  );
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** `entered`: how much of the part has come in. `story`: from there to the middle. `side`: 1 right, 0 middle, -1 left. */
function usePass(ref: RefObject<HTMLElement | null>) {
  const walk = use(Walk);
  const left = useMotionValue(0);
  const width = useMotionValue(1);
  useEffect(() => {
    const part = ref.current!;
    const measure = () => {
      left.set(part.offsetLeft);
      width.set(part.offsetWidth);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(part);
    observer.observe(part.offsetParent!);
    return () => observer.disconnect();
  }, [ref, left, width]);
  const shown = () => (walk ? walk.view.get() - left.get() - walk.x.get() : 1e4);
  return {
    entered: useTransform(() => clamp(shown() / Math.min(width.get(), walk?.view.get() ?? 1e4))),
    story: useTransform(() => clamp((shown() - 0.6 * width.get()) / (0.42 * (walk?.view.get() ?? 1)))),
    side: useTransform(() => (walk ? 1 - (2 * shown() - width.get()) / walk.view.get() : 0)),
  };
}

/** One stop. It turns to the reader as it comes in; `drift` (vw) lets it run ahead of or behind the others. */
function Part({ as = 'li', className, drift = 0, children }: { as?: 'li' | 'div'; className?: string; drift?: number; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const { entered, story, side } = usePass(ref);
  const rotateY = useTransform(entered, [0.1, 1], [-16, 0]);
  const scale = useTransform(entered, [0.1, 1], [0.92, 1]);
  const opacity = useTransform(entered, [0.05, 0.55], [0, 1]);
  const x = useTransform(side, (s) => `${(s * drift).toFixed(3)}vw`);
  const Tag = as;
  return (
    <Tag ref={ref as RefObject<HTMLLIElement & HTMLDivElement>} className={className}>
      <m.div className={styles.turn} style={{ x, rotateY, scale, opacity, transformPerspective: 1400 }}><Story value={story}>{children}</Story></m.div>
    </Tag>
  );
}

function Card({ title, text, wide, children }: { title: ReactNode; text: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={[styles.glass, styles.card, wide && styles.wide].filter(Boolean).join(' ')}>
      <div>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
      <div className={styles.cardArt}>{children}</div>
    </div>
  );
}

/** The code itself, large, one group to a line. */
function Digits() {
  const story = use(Story)!;
  return <div className={styles.signature} aria-hidden="true">{[0, 1, 2, 3].map((row) => <Row key={row} story={story} row={row} />)}</div>;
}

function Row({ story, row }: { story: MotionValue<number>; row: number }) {
  return <m.span>{useTransform(story, (s) => resolveCode(CODES[2], s).split(' ')[row])}</m.span>;
}

function Desk() {
  const lift = useTransform(use(Story)!, [0, 1], ['5%', '0%']);
  return (
    <>
      <h3 className={styles.title}>Wall or desk.</h3>
      { }
      <m.img src="/site/desk.webp" width={1100} height={1379} alt="The device on its desk stand" loading="lazy" style={{ y: lift }} />
    </>
  );
}

function StandIn() {
  return (
    <>
      <div className={styles.halo}><i /><i /><i /><Phone className={styles.cardPhone}><Broadcaster /></Phone></div>
      <div>
        <h3 className={styles.title}>No device?<br />Use a phone.</h3>
        <p className={styles.lead}>The instructor’s phone sends the signal instead.</p>
      </div>
    </>
  );
}

function Offline() {
  const story = use(Story)!;
  return <div className={styles.offline} aria-hidden="true">{[0, 1, 2].map((i) => <Waiting key={i} story={story} i={i} />)}</div>;
}

function Waiting({ story, i }: { story: MotionValue<number>; i: number }) {
  const at = 0.4 + i * 0.17;
  const waiting = useTransform(story, [at, at + 0.1], [1, 0]);
  const sent = useTransform(story, [at + 0.06, at + 0.18], [0, 1]);
  const y = useTransform(story, [at, at + 0.18], [0, -8]);
  return (
    <m.p className={styles.glass} style={{ y }}>
      <span>Check {i + 1}</span>
      <m.em style={{ opacity: waiting }}>On phone</m.em>
      <m.em style={{ opacity: sent }}><Icon name="check" size={18} />Sent</m.em>
    </m.p>
  );
}

/** The device goes on sending while the network sign goes out. */
function KeepsGoing() {
  const story = use(Story)!;
  const network = useTransform(story, [0.35, 0.6], [1, 0.22]);
  const cut = useTransform(story, [0.45, 0.7], [0, 1]);
  const cutShown = useTransform(story, [0.44, 0.47], [0, 1]);
  return (
    <>
      <div className={`${styles.halo} ${styles.going}`} aria-hidden="true">
        <i /><i /><i />
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
      <img src="/site/device-angle.webp" width={900} height={900} alt="" loading="lazy" />
      </div>
      <svg className={styles.network} viewBox="0 0 24 24" aria-hidden="true">
        <m.path d="M2.5 9.2a13.5 13.5 0 0 1 19 0M5.7 12.6a9 9 0 0 1 12.6 0M8.9 16a4.5 4.5 0 0 1 6.2 0M12 19.3h.01" style={{ opacity: network }} />
        <m.path d="M4 3.5l16 17.5" style={{ pathLength: cut, opacity: cutShown }} />
      </svg>
    </>
  );
}

function Moves() {
  const y = useTransform(use(Story)!, [0.4, 0.75], ['0%', '-50%']);
  return <div className={styles.moved} aria-hidden="true"><m.div style={{ y }}><b>B-204</b><b>C-301</b></m.div></div>;
}

function Scan() {
  const story = use(Story)!;
  const line = useTransform(story, [0.1, 0.72], ['0%', '100%']);
  const lineShown = useTransform(story, [0.05, 0.12, 0.7, 0.78], [0, 1, 1, 0]);
  const read = useTransform(story, [0.74, 0.88], [0, 1]);
  const size = useTransform(read, [0, 1], [0.7, 1]);
  const code = useTransform(read, [0, 1], [1, 0.25]);
  return (
    <div className={styles.scan} aria-hidden="true">
      { }
      <m.img src="/site/qr.svg" width={290} height={290} alt="" style={{ opacity: code }} />
      <m.span style={{ top: line, opacity: lineShown }} />
      <m.b style={{ opacity: read, scale: size }}><svg viewBox="0 0 24 24"><path d="M5.5 12.8l4.2 4.2 8.8-10" /></svg></m.b>
    </div>
  );
}

function Review() {
  const story = use(Story)!;
  const press = useTransform(story, [0.45, 0.58, 0.68], [1, 0.94, 1]);
  const before = useTransform(story, [0.64, 0.74], [1, 0]);
  const after = useTransform(story, [0.72, 0.84], [0, 1]);
  return (
    <div className={`${styles.glass} ${styles.review}`} aria-hidden="true">
      <p><b>EŞ</b><span>Elif Şahin<small>MATH1101</small></span><m.em style={{ opacity: before }}>In review</m.em><m.em style={{ opacity: after }}><Icon name="check" size={18} />Approved</m.em></p>
      <div><span>Reject</span><m.span style={{ scale: press }}>Approve</m.span></div>
    </div>
  );
}
