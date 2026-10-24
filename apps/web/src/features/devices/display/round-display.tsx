'use client';

import { useEffect, useRef } from 'react';
import { drawFace, faceMoves } from './draw';
import type { DisplayFace } from './faces';
import { loadDisplayAssets } from './assets';

/**
 * A Physical Master's round display in 2D, drawn by the same code as the 3D
 * model's screen. Decorative: whoever shows it also puts its content in the page
 * as text. Sized by CSS (className); the bitmap follows the size and pixel ratio.
 */
export function RoundDisplay({ face, className }: { face: DisplayFace; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Server components send a new object on every refresh; redraw only for new content.
  const key = JSON.stringify(face);

  useEffect(() => {
    const element = canvas.current!;
    const context = element.getContext('2d')!;
    const shown = JSON.parse(key) as DisplayFace;
    const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let alive = true;
    let frame = 0;
    const draw = (time: number) => {
      const size = Math.max(1, Math.round(element.clientWidth * devicePixelRatio));
      if (element.width !== size) element.width = element.height = size;
      drawFace(context, shown, { time, motion });
      if (alive && motion && faceMoves(shown)) frame = requestAnimationFrame(draw);
    };
    const resized = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    });
    loadDisplayAssets().then(() => {
      if (!alive) return;
      draw(performance.now());
      resized.observe(element);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      resized.disconnect();
    };
  }, [key]);

  return <canvas ref={canvas} className={className} aria-hidden="true" />;
}
