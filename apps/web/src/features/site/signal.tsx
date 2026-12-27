'use client';

import { useAnimationFrame, type MotionValue } from 'motion/react';
import { useEffect, useRef } from 'react';
import styles from './site.module.css';

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';

/**
 * Three sheets of light run outwards from the sender, a little out of step, on a surface that
 * breathes. Where their crests meet the wave is bright. The noise at the end hides banding.
 */
const FRAGMENT = `
precision highp float;
uniform vec2 size, source;
uniform float time, power;

vec3 sheet(float d, float a, float n, vec3 tint) {
  d *= 1. + .050 * sin(2. * a + .50 * time + 2.1 * n) + .026 * sin(3. * a - .70 * time + 1.3 * n);
  float s = fract(.40 * time - 3.4 * pow(d, .8) - .045 * n);        // how far behind a crest
  float crest = smoothstep(0., .15, s) * smoothstep(.54, .15, s);
  crest *= crest;
  return tint * crest;
}

void main() {
  float unit = max(size.x, .9 * size.y);
  vec2 v = (vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) - source) / unit;
  float d = length(v), a = atan(v.y, v.x);
  float far = .60 * length(size) / unit;
  vec3 light = sheet(d, a, 0., vec3(.04, .40, 1.)) * .60
             + sheet(d, a, 1., vec3(.27, .62, 1.)) * .46
             + sheet(d, a, 2., vec3(.66, .87, 1.)) * .36;
  float reach = far * power;                                        // the first wave opens the way
  light *= pow(max(0., 1. - d / far), 1.5) * smoothstep(reach + .02, reach - .22, d) * min(.86, 2. * power);
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  light += noise / 255. * step(.004, light.b);
  gl_FragColor = vec4(light, max(light.r, max(light.g, light.b)));
}`;

function program(gl: WebGLRenderingContext) {
  const made = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) return null;
  gl.useProgram(made);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(made, 'p');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(made, name);
  return { gl, size: at('size'), source: at('source'), time: at('time'), power: at('power') };
}

/**
 * The Bluetooth signal as soft waves in the night. `x` and `y` place the sender
 * (vw from the middle, lvh from the top). Without WebGL the scene is simply calm.
 */
export function Signal({ x, y, strength }: { x: MotionValue<number>; y: MotionValue<number>; strength: MotionValue<number> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const waves = useRef<ReturnType<typeof program>>(null);
  const calm = useRef(true);

  useEffect(() => {
    const canvas = ref.current!;
    const start = () => {
      const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
      waves.current = gl && !gl.isContextLost() ? program(gl) : null;
    };
    const stop = (event: Event) => {
      event.preventDefault();
      waves.current = null;
    };
    const resize = () => {
      // The waves are soft: one pixel per CSS pixel is enough on every screen.
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
      calm.current = false;
    };
    start();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    canvas.addEventListener('webglcontextlost', stop);
    canvas.addEventListener('webglcontextrestored', start);
    return () => {
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', stop);
      canvas.removeEventListener('webglcontextrestored', start);
    };
  }, []);

  useAnimationFrame((time) => {
    const power = strength.get();
    if (!waves.current || (power <= 0 && calm.current)) return;
    const { gl, ...at } = waves.current;
    const { width, height } = gl.canvas;
    calm.current = power <= 0;
    ref.current!.style.visibility = calm.current ? 'hidden' : 'visible';   // an empty canvas still costs a full screen
    gl.viewport(0, 0, width, height);
    gl.uniform2f(at.size, width, height);
    gl.uniform2f(at.source, width * (0.5 + x.get() / 100), (height * y.get()) / 100);
    gl.uniform1f(at.time, (time / 1000) % 3600);
    gl.uniform1f(at.power, power);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });

  return <canvas ref={ref} className={styles.signal} aria-hidden="true" />;
}
