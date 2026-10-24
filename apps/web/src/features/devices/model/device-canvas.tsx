'use client';

import { Canvas, useFrame, useLoader, useThree, type RootState } from '@react-three/fiber';
import { Suspense, useEffect, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rubberBand, Spring } from '@/lib/motion/spring';
import { drawFace, faceMoves } from '../display/draw';
import type { DisplayFace } from '../display/faces';
import { loadDisplayAssets } from '../display/assets';
import { DEVICE_LAYOUT } from './layout';
import { buildDevice, placeCamera, REST_POSE, studioEnvironment, type DeviceModel } from './scene';

/** How far the device turns by hand (radians); further pulls meet a rubber band. */
const TURN_LIMIT = { yaw: THREE.MathUtils.degToRad(35), pitch: THREE.MathUtils.degToRad(15) };

/** The pointer's hold on the device, written by the stage, read every frame. */
export interface PoseInput {
  dragging: boolean;
  /** Offsets from the rest pose, radians, before the rubber band. */
  yaw: number;
  pitch: number;
  /** Radians per second when the pointer let go. */
  yawVelocity: number;
  pitchVelocity: number;
}

export interface DeviceCanvasProps {
  face: DisplayFace;
  /** The hero: drifts gently and can be turned by hand. */
  lively: boolean;
  /** Off with prefers-reduced-motion: no drift, no turning, no animated screen. */
  motion: boolean;
  /** Dark appearance: the room light is dimmed, the device stays white. */
  dark: boolean;
  pose: RefObject<PoseInput>;
  onCreated(state: RootState): void;
  /** The model is on screen. */
  onReady(): void;
}

const GL = {
  antialias: true,
  alpha: true,
  powerPreference: 'low-power',
  toneMapping: THREE.NeutralToneMapping,
  outputColorSpace: THREE.SRGBColorSpace,
} as const;

// Sizes come from the layout box: the stage moves and scales this element with a transform in flight.
const RESIZE = { offsetSize: true, scroll: false };

/** The persistent 3D Physical Master. Loaded on demand, only in the browser. */
export default function DeviceCanvas(props: DeviceCanvasProps) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      gl={GL}
      resize={RESIZE}
      onCreated={(state) => {
        state.gl.setClearColor(0x000000, 0);
        props.onCreated(state);
      }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <Suspense fallback={null}>
        <Device {...props} />
      </Suspense>
    </Canvas>
  );
}

function Device({ face, lively, motion, dark, pose, onReady }: DeviceCanvasProps) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const gltf = useLoader(GLTFLoader, DEVICE_LAYOUT.model);
  const [rig] = useState(() => new DeviceRig(buildDevice(gltf.scene, DEVICE_LAYOUT), gl, scene));
  const [fonts, setFonts] = useState(false);

  useEffect(() => {
    rig.attach(camera);
    invalidate();
    return () => rig.dispose();
  }, [rig, camera, invalidate]);

  useEffect(() => {
    let alive = true;
    loadDisplayAssets().then(() => alive && setFonts(true));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    rig.setLight(dark);
    invalidate();
  }, [rig, dark, invalidate]);

  useEffect(() => {
    if (!fonts) return;
    rig.setFace(face, motion);
    invalidate();
  }, [rig, fonts, face, motion, invalidate]);

  useFrame((state, delta) => {
    const moving = rig.frame(state.clock.elapsedTime, delta, pose.current, { lively, motion });
    if (moving) invalidate();
    // After the first frame with the screen on has been drawn.
    if (rig.firstShown()) requestAnimationFrame(() => onReady());
  });

  return <primitive object={rig.root} />;
}

/**
 * The scene's moving parts, kept out of React: three.js objects are changed in
 * place every frame. Turning by hand is 1:1 while held, then a spring carries the
 * release velocity back to rest (Apple's rotation spring: damping 0.8, response 0.4).
 */
class DeviceRig {
  readonly root: THREE.Object3D;
  private readonly yaw = new Spring(REST_POSE.y, { response: 0.42, damping: 0.8 });
  private readonly pitch = new Spring(REST_POSE.x, { response: 0.42, damping: 0.8 });
  private readonly screen: { texture: THREE.CanvasTexture; context: CanvasRenderingContext2D };
  private environment: THREE.Texture | null = null;
  private face: DisplayFace | null = null;
  private faceMotion = true;
  private held = false;
  private lastPose = '';
  private shown = false;

  constructor(
    private readonly device: DeviceModel,
    private readonly gl: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
  ) {
    this.root = device.root;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 480;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = gl.capabilities.getMaxAnisotropy();
    this.screen = { texture, context: canvas.getContext('2d')! };
  }

  /** True once: the first frame with the screen on. */
  firstShown() {
    if (this.shown || this.face === null) return false;
    this.shown = true;
    return true;
  }

  /** Pairs with dispose (a remount, as in Strict Mode, attaches again). */
  attach(camera: THREE.Camera) {
    if (camera instanceof THREE.PerspectiveCamera) placeCamera(camera, DEVICE_LAYOUT);
    this.environment = studioEnvironment(this.gl);
    this.scene.environment = this.environment;
  }

  /** Dark appearance dims the room's light; the device stays white. */
  setLight(dark: boolean) {
    this.scene.environmentIntensity = dark ? 0.66 : 1;
  }

  setFace(face: DisplayFace, motion: boolean) {
    this.face = face;
    this.faceMotion = motion;
    this.drawScreen(performance.now());
    this.device.setScreen(this.screen.texture);
  }

  /** Advances one frame; true while something still moves. */
  frame(time: number, delta: number, input: PoseInput, { lively, motion }: { lively: boolean; motion: boolean }) {
    const { yaw, pitch } = this;
    if (input.dragging && motion) {
      yaw.value = REST_POSE.y + rubberBand(input.yaw, TURN_LIMIT.yaw);
      pitch.value = REST_POSE.x + rubberBand(input.pitch, TURN_LIMIT.pitch);
      yaw.velocity = pitch.velocity = 0;
    } else {
      if (this.held) {
        yaw.velocity = input.yawVelocity;
        pitch.velocity = input.pitchVelocity;
      }
      yaw.target = REST_POSE.y;
      pitch.target = REST_POSE.x;
      if (motion) {
        yaw.step(delta);
        pitch.step(delta);
      } else {
        yaw.settle();
        pitch.settle();
      }
    }
    this.held = input.dragging && motion;

    // A slow, small drift while the hero rests (cycles of 9 to 11 s).
    const drifting = lively && motion;
    const drift = drifting
      ? {
          yaw: 0.014 * Math.sin((time * 2 * Math.PI) / 9),
          pitch: 0.009 * Math.sin((time * 2 * Math.PI) / 11 + 1),
          y: 0.6 * Math.sin((time * 2 * Math.PI) / 10),
        }
      : { yaw: 0, pitch: 0, y: 0 };
    const pivot = this.device.pivot;
    pivot.rotation.set(pitch.value + drift.pitch, yaw.value + drift.yaw, 0);
    pivot.position.y = drift.y;

    // The floor shadow is redrawn only when the pose changed.
    const pose = `${pivot.rotation.x.toFixed(5)}:${pivot.rotation.y.toFixed(5)}:${drift.y.toFixed(4)}`;
    if (pose !== this.lastPose) {
      this.lastPose = pose;
      pivot.updateMatrixWorld();
      this.device.shadow.update(this.gl, this.scene);
    }
    const animated = this.face !== null && this.faceMotion && faceMoves(this.face);
    if (animated) this.drawScreen(performance.now());

    return !(yaw.isSettled() && pitch.isSettled()) || input.dragging || drifting || animated;
  }

  /** Frees GPU memory; three.js uploads the geometry and textures again if they are drawn later. */
  dispose() {
    if (this.environment) {
      if (this.scene.environment === this.environment) this.scene.environment = null;
      this.environment.dispose();
      this.environment = null;
    }
    this.screen.texture.dispose();
    this.device.dispose();
  }

  private drawScreen(time: number) {
    if (!this.face) return;
    drawFace(this.screen.context, this.face, { time, motion: this.faceMotion, square: true });
    this.screen.texture.needsUpdate = true;
  }
}
