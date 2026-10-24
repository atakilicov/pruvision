'use client';

import type { RootState } from '@react-three/fiber';
import dynamic from 'next/dynamic';
import {
  Component,
  use,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { DisplayScreen } from '../display/faces';
import { RoundDisplay } from '../display/round-display';
import type { PoseInput } from '../model/device-canvas';
import { DEVICE_POSTER } from '../model/layout';
import { Slots, StageContext, VARIANTS, type SlotEntry, type Stage } from './slots';
import { StageMotion, type Box } from './stage-motion';
import styles from './stage.module.css';

// One 3D Physical Master for the whole shell. Pages and the shell mark places for
// it with <DeviceSlot>; the stage, a single element outside the page, rests on the
// most important visible slot and flies between slots when they change. The 3D
// canvas never remounts on navigation or router.refresh(); until it is ready, or
// without WebGL, a poster rendered from the same scene stands in, with the live
// display drawn over its screen.

const DeviceCanvas = dynamic(() => import('../model/device-canvas'), { ssr: false });

export function StageProvider({
  screen,
  link,
  children,
}: {
  screen: DisplayScreen;
  link: Stage['link'];
  children: ReactNode;
}) {
  const [slots] = useState(() => new Slots());
  const stage = useMemo(() => ({ slots, screen, link }), [slots, screen, link]);
  return (
    <StageContext value={stage}>
      {children}
      <DeviceStage />
    </StageContext>
  );
}

const noop = () => () => {};

/** WebGL 2, which three.js needs, is available (the test context is released at once). */
function supportsWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

function useMedia(query: string) {
  return useSyncExternalStore(
    (change) => {
      const list = matchMedia(query);
      list.addEventListener('change', change);
      return () => list.removeEventListener('change', change);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}

/** The stage's box for a slot, or null while the slot is gone or hidden (its box is empty). */
function measure(entry: SlotEntry): Box | null {
  if (!entry.element.isConnected) return null;
  const r = entry.element.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  if (VARIANTS[entry.variant].fit === 'frame') {
    const size = Math.min(r.width, r.height);
    return { x: r.left + (r.width - size) / 2, y: r.top + (r.height - size) / 2, size };
  }
  // The device's own box on the frame fills the slot.
  const d = DEVICE_POSTER.device;
  const size = Math.min(r.width / d.width, r.height / d.height);
  return {
    x: r.left + r.width / 2 - (d.x + d.width / 2) * size,
    y: r.top + r.height / 2 - (d.y + d.height / 2) * size,
    size,
  };
}

/** Turning by hand: a drag across the slot's width turns the device about 95°. */
const TURN_PER_WIDTH = { yaw: 1.65, pitch: 1.1 };

function DeviceStage() {
  const stage = use(StageContext)!;
  const version = useSyncExternalStore(stage.slots.subscribe, stage.slots.snapshot, () => 0);
  const motion = !useMedia('(prefers-reduced-motion: reduce)');
  const dark = useMedia('(prefers-color-scheme: dark)');
  const portal = useSyncExternalStore(
    noop,
    () => document.body,
    () => null,
  );
  const [active, setActive] = useState<SlotEntry | null>(null);
  const [onScreen, setOnScreen] = useState(true);
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const root = useRef<RootState | null>(null);
  const engine = useRef<StageMotion | null>(null);
  const pose = useRef<PoseInput>({ dragging: false, yaw: 0, pitch: 0, yawVelocity: 0, pitchVelocity: 0 });

  // The canvas renders at the stage's size. Changing it here and drawing at once,
  // in the same frame, keeps the picture from flashing empty at a resize.
  useLayoutEffect(() => {
    if (!host.current) return;
    engine.current = new StageMotion(host.current, (size) => {
      const state = root.current;
      if (!state) return;
      state.setSize(size, size);
      state.advance(performance.now());
    });
    return () => engine.current?.stop();
  }, [portal]);

  // The most important visible slot: on slot changes and when the window size changes.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = stage.slots.active();
        setActive((current) =>
          current?.element === next?.element && current?.screen === next?.screen ? current : next,
        );
      });
    };
    update();
    addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('resize', update);
    };
  }, [stage.slots, version]);

  // Fly to the active slot (a short fade instead with reduced motion), then keep to it.
  const element = active?.element;
  const variant = active?.variant;
  useLayoutEffect(() => {
    const run = engine.current;
    const box = host.current;
    if (!run || !box || !element || !variant) return;
    const target = { element, variant };
    const anchor = VARIANTS[variant].anchor;
    if (!run.placed) {
      run.moveTo(() => measure(target), anchor, 'jump');
      box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
    } else if (motion) {
      run.moveTo(() => measure(target), anchor, 'fly');
    } else {
      const fade = box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' });
      fade.finished.then(() => {
        run.moveTo(() => measure(target), anchor, 'jump');
        box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
        fade.cancel();
      });
    }
    const follow = () => run.follow();
    const resized = new ResizeObserver(follow);
    resized.observe(element);
    const timer = setInterval(follow, 300);
    return () => {
      resized.disconnect();
      clearInterval(timer);
    };
  }, [element, variant, motion, portal]);

  // The 3D scene loads after the page has painted and settled, and only where WebGL 2 is.
  useEffect(() => {
    const start = () => (supportsWebGL() ? setLoad(true) : setFailed(true));
    if ('requestIdleCallback' in window) {
      const id = requestIdleCallback(start, { timeout: 1500 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(start, 300);
    return () => clearTimeout(id);
  }, []);

  // The drift stops while the hero is scrolled out of view.
  useEffect(() => {
    if (!element) return;
    const watcher = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [element]);

  const lively = Boolean(variant && VARIANTS[variant].lively);
  useTurning(element, lively && motion, pose, root);

  if (!portal) return null;
  const screen = active?.screen ?? stage.screen;
  const poster = DEVICE_POSTER.screen;
  return createPortal(
    <div
      ref={host}
      className={styles.stage}
      data-ready={ready || undefined}
      data-hidden={!active || undefined}
      aria-hidden="true"
    >
      <div className={styles.poster}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a static, pre-sized render */}
        <img src={DEVICE_POSTER.file} alt="" draggable={false} />
        {!ready && (
          <div
            className={styles.posterScreen}
            style={{
              left: `${poster.cx * 100}%`,
              top: `${poster.cy * 100}%`,
              width: `${poster.radius * 200}%`,
              height: `${poster.radius * 200}%`,
              transform: `translate(-50%, -50%) matrix(${poster.matrix.join(', ')}, 0, 0)`,
            }}
          >
            <RoundDisplay face={screen.face} />
          </div>
        )}
      </div>
      {load && !failed && (
        <CanvasBoundary onError={() => setFailed(true)}>
          <div className={styles.canvas}>
            <DeviceCanvas
              face={screen.face}
              lively={lively && onScreen}
              motion={motion}
              dark={dark}
              pose={pose}
              onCreated={(state) => {
                root.current = state;
                state.gl.domElement.addEventListener('webglcontextlost', () => {
                  setReady(false);
                  setFailed(true);
                });
              }}
              onReady={() => setReady(true)}
            />
          </div>
        </CanvasBoundary>
      )}
    </div>,
    portal,
  );
}

/** Pointer drags on the hero slot turn the device; the canvas springs it back. */
function useTurning(
  element: HTMLElement | undefined,
  enabled: boolean,
  pose: RefObject<PoseInput>,
  root: RefObject<RootState | null>,
) {
  useEffect(() => {
    if (!element || !enabled) return;
    const input = pose.current;
    let start: { x: number; y: number; id: number } | null = null;
    let samples: { t: number; x: number; y: number }[] = [];
    const invalidate = () => root.current?.invalidate();

    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      // No text selection or image drag from a mouse drag.
      if (event.pointerType === 'mouse') event.preventDefault();
      element.setPointerCapture(event.pointerId);
      start = { x: event.clientX, y: event.clientY, id: event.pointerId };
      samples = [{ t: event.timeStamp, x: event.clientX, y: event.clientY }];
      Object.assign(input, { dragging: true, yaw: 0, pitch: 0 });
      invalidate();
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const width = element.clientWidth || 1;
      input.yaw = ((event.clientX - start.x) / width) * TURN_PER_WIDTH.yaw;
      input.pitch = ((event.clientY - start.y) / width) * TURN_PER_WIDTH.pitch;
      samples.push({ t: event.timeStamp, x: event.clientX, y: event.clientY });
      if (samples.length > 6) samples.shift();
      invalidate();
    };
    const up = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      // Velocity over the last few moves, handed to the spring that turns it back.
      const first = samples[0];
      const last = samples.at(-1)!;
      const seconds = Math.max(0.016, (last.t - first.t) / 1000);
      const width = element.clientWidth || 1;
      const recent = event.timeStamp - last.t < 80;
      Object.assign(input, {
        dragging: false,
        yawVelocity: recent ? (((last.x - first.x) / seconds) / width) * TURN_PER_WIDTH.yaw : 0,
        pitchVelocity: recent ? (((last.y - first.y) / seconds) / width) * TURN_PER_WIDTH.pitch : 0,
      });
      start = null;
      invalidate();
    };

    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    return () => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
      input.dragging = false;
    };
  }, [element, enabled, pose, root]);
}

/** Without WebGL, or when the scene fails to load, the poster stays. */
class CanvasBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
