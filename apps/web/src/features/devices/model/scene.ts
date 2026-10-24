import * as THREE from 'three';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

// The 3D Physical Master in plain three.js. The panel's persistent canvas (R3F) and
// the poster script (scripts/render-device-poster.mjs, which runs this file in a
// browser) build the same scene from here, so this module imports only three.

/** physical-master.json, written by scripts/build-device-model.mjs (millimetres). */
export interface DeviceLayout {
  model: string;
  box: { width: number; height: number; depth: number; cornerRadius: number };
  display: {
    /** Centre of the glass surface, seen through the window. */
    center: [number, number, number];
    windowDiameter: number;
    activeDiameter: number;
    glassDiameter: number;
    frontZ: number;
  };
  poster?: DevicePoster;
}

/** The poster (scripts/render-device-poster.mjs); positions are fractions of its size. */
export interface DevicePoster {
  file: string;
  size: number;
  /** A circle of `radius` at (cx, cy), skewed by CSS `matrix(a, b, c, d, 0, 0)` into its ellipse. */
  screen: { cx: number; cy: number; radius: number; matrix: [number, number, number, number] };
  /** The box around the device at rest. */
  device: { x: number; y: number; width: number; height: number };
}

/** At rest the device turns a little to its left, so its side and the light gap's step show. */
export const REST_POSE = { x: 0.06, y: 0.42 };

/** How far the pixels sit below the glass surface. */
export const SCREEN_DEPTH = 0.35;

/** Vertical field of view and the share of the frame the device's 60 mm take. */
const FOV = 20;
const FILL = 0.6;
/** The camera aims a little below the device's centre, leaving room for its shadow. */
const AIM_Y = -5;
/** And looks down this much, so the floor under the device opens up. */
const ELEVATION = THREE.MathUtils.degToRad(9);
/** Gap between the device's lowest edge and the floor its shadow falls on. */
const FLOOR_GAP = 8;

export function configureRenderer(renderer: THREE.WebGLRenderer) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
}

/** A perspective camera that frames the device the same way at every size. */
export function placeCamera(camera: THREE.PerspectiveCamera, layout: DeviceLayout) {
  const span = layout.box.height / FILL;
  const distance = span / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  camera.fov = FOV;
  camera.aspect = 1;
  camera.near = distance / 4;
  camera.far = distance * 4;
  camera.position.set(0, AIM_Y + distance * Math.sin(ELEVATION), distance * Math.cos(ELEVATION));
  camera.lookAt(0, AIM_Y, 0);
  camera.updateProjectionMatrix();
}

/**
 * A soft photo studio as the environment map, made of glowing panels like a
 * softbox setup (no HDR file, nothing fetched): a large key light above and in
 * front, a fill on the right, a rim behind, a warm floor bounce.
 */
export function studioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const studio = new THREE.Scene();
  const disposables: { dispose(): void }[] = [];
  const room = new THREE.Mesh(
    new THREE.SphereGeometry(20, 32, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.44, 0.44, 0.45), side: THREE.BackSide }),
  );
  studio.add(room);
  disposables.push(room.geometry, room.material);

  const panel = (
    position: [number, number, number],
    size: [number, number],
    intensity: number,
    tint: [number, number, number] = [1, 1, 1],
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size[0], size[1]),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(tint[0] * intensity, tint[1] * intensity, tint[2] * intensity),
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    studio.add(mesh);
    disposables.push(mesh.geometry, mesh.material);
  };
  panel([-5, 9, 7], [12, 8], 5.6, [1, 0.98, 0.95]); // key: large softbox above, front left
  panel([11, 2, 6], [5, 10], 2.2); // fill: tall strip on the right
  panel([-2, 6, -11], [14, 3], 3); // rim behind
  panel([0, -10, 2], [24, 24], 0.8, [1, 0.97, 0.93]); // floor bounce

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(studio, 0.035).texture;
  pmrem.dispose();
  for (const d of disposables) d.dispose();
  return texture;
}

export interface DeviceModel {
  /** Turns around the device's centre; the floor shadow stays put. */
  pivot: THREE.Group;
  shadow: ContactShadow;
  root: THREE.Group;
  setScreen(texture: THREE.Texture | null): void;
  dispose(): void;
}

/** The enclosure from the GLB, plus the display built from the layout: backing, screen, glass. */
export function buildDevice(gltfScene: THREE.Object3D, layout: DeviceLayout): DeviceModel {
  const disposables: { dispose(): void }[] = [];
  const plastic = new THREE.MeshStandardMaterial({
    // Matte white ASA/PETG; the baked occlusion in the vertex colours darkens the inside.
    color: new THREE.Color('#f4f3f0'),
    roughness: 0.62,
    metalness: 0,
    vertexColors: true,
  });
  disposables.push(plastic);
  const covers = gltfScene.clone(true);
  covers.traverse((object) => {
    if (object instanceof THREE.Mesh) object.material = plastic;
  });

  const { center, windowDiameter, activeDiameter } = layout.display;
  const [cx, cy, cz] = center;
  const disc = (diameter: number, material: THREE.Material, z: number) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(diameter / 2, 128), material);
    mesh.position.set(cx, cy, z);
    disposables.push(mesh.geometry, material);
    return mesh;
  };
  // Black around the active area, then the pixels just under the glass surface.
  const backing = disc(windowDiameter + 0.6, new THREE.MeshBasicMaterial({ color: 0x050505 }), cz - 0.45);
  const screenMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  const screen = disc(activeDiameter, screenMaterial, cz - SCREEN_DEPTH);
  // The cover glass adds only its reflection of the studio on top of the screen.
  const glass = disc(
    windowDiameter + 0.6,
    new THREE.MeshPhysicalMaterial({
      color: 0x000000,
      roughness: 0.05,
      metalness: 0,
      envMapIntensity: 1.4,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    cz + 0.02,
  );

  const device = new THREE.Group();
  device.add(covers, backing, screen, glass);
  const pivot = new THREE.Group();
  pivot.add(device);
  pivot.rotation.set(REST_POSE.x, REST_POSE.y, 0);

  const shadow = new ContactShadow({ width: 120, depth: 80, far: 48 });
  shadow.position.y = -layout.box.height / 2 - FLOOR_GAP;
  const root = new THREE.Group();
  root.add(pivot, shadow);

  return {
    pivot,
    shadow,
    root,
    setScreen(texture) {
      screenMaterial.map = texture;
      screenMaterial.color.set(texture ? 0xffffff : 0x000000);
      screenMaterial.needsUpdate = true;
    },
    dispose() {
      shadow.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}

/** Writes how high each surface is above the floor, as darkness: low = dark. */
function heightMaterial(far: number) {
  return new THREE.ShaderMaterial({
    uniforms: { floor: { value: 0 }, far: { value: far } },
    vertexShader: /* glsl */ `
      varying float vHeight;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vHeight = world.y;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform float floor;
      uniform float far;
      varying float vHeight;
      void main() {
        float d = clamp((vHeight - floor) / far, 0.0, 1.0);
        gl_FragColor = vec4(0.0, 0.0, 0.0, pow(1.0 - d, 2.4));
      }`,
    side: THREE.DoubleSide,
  });
}

/**
 * A soft shadow on the floor under the device (after drei's ContactShadows): the
 * scene is rendered from below into a small target, blurred twice and shown on
 * a transparent plane. `update` runs before each frame that shows a new pose.
 */
export class ContactShadow extends THREE.Group {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly blurTarget: THREE.WebGLRenderTarget;
  private readonly camera: THREE.OrthographicCamera;
  private readonly depth: THREE.ShaderMaterial;
  /** A full-target quad for the blur passes. */
  private readonly blurCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly blurPlane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly horizontal = new THREE.ShaderMaterial(HorizontalBlurShader);
  private readonly vertical = new THREE.ShaderMaterial(VerticalBlurShader);
  private readonly plane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly resolution: number;

  constructor({
    width,
    depth,
    far,
    resolution = 256,
    opacity = 0.62,
  }: {
    width: number;
    depth: number;
    far: number;
    resolution?: number;
    opacity?: number;
  }) {
    super();
    this.resolution = resolution;
    this.target = new THREE.WebGLRenderTarget(resolution, resolution);
    this.blurTarget = new THREE.WebGLRenderTarget(resolution, resolution);
    this.target.texture.generateMipmaps = this.blurTarget.texture.generateMipmaps = false;
    this.depth = heightMaterial(far);
    this.horizontal.depthTest = this.vertical.depthTest = false;

    // Looks straight up from the floor.
    this.camera = new THREE.OrthographicCamera(-width / 2, width / 2, depth / 2, -depth / 2, 0, far);
    this.camera.rotation.x = Math.PI / 2;
    this.add(this.camera);

    this.plane = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshBasicMaterial({
        map: this.target.texture,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    );
    // Lies on the floor; the texture was rendered from below, so it is mirrored back.
    this.plane.rotation.x = -Math.PI / 2;
    this.plane.scale.y = -1;
    this.plane.renderOrder = -1;
    this.add(this.plane);
  }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const background = scene.background;
    const override = scene.overrideMaterial;
    const target = renderer.getRenderTarget();
    this.depth.uniforms.floor.value = this.getWorldPosition(new THREE.Vector3()).y;
    this.plane.visible = false;
    scene.background = null;
    scene.overrideMaterial = this.depth;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, this.camera);
    scene.overrideMaterial = override;
    scene.background = background;
    this.blur(renderer, 3.2);
    this.blur(renderer, 1.3);
    renderer.setRenderTarget(target);
    this.plane.visible = true;
  }

  private blur(renderer: THREE.WebGLRenderer, amount: number) {
    this.blurPlane.material = this.horizontal;
    this.horizontal.uniforms.tDiffuse.value = this.target.texture;
    this.horizontal.uniforms.h.value = amount / this.resolution;
    renderer.setRenderTarget(this.blurTarget);
    renderer.render(this.blurPlane, this.blurCamera);
    this.blurPlane.material = this.vertical;
    this.vertical.uniforms.tDiffuse.value = this.blurTarget.texture;
    this.vertical.uniforms.v.value = amount / this.resolution;
    renderer.setRenderTarget(this.target);
    renderer.render(this.blurPlane, this.blurCamera);
  }

  dispose() {
    this.target.dispose();
    this.blurTarget.dispose();
    this.depth.dispose();
    this.horizontal.dispose();
    this.vertical.dispose();
    this.blurPlane.geometry.dispose();
    this.plane.geometry.dispose();
    this.plane.material.dispose();
  }
}
