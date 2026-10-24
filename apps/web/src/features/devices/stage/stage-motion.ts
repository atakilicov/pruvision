import { Spring } from '@/lib/motion/spring';

/** A square in viewport coordinates (CSS pixels). */
export interface Box {
  x: number;
  y: number;
  size: number;
}

/** `flow`: the slot scrolls with the page; `fixed`: it floats with the viewport (the ornaments). */
export type Anchor = 'flow' | 'fixed';

/**
 * Moves the stage element between slots. At rest it is laid out exactly on its
 * slot, at the slot's size, so the 3D canvas renders at full sharpness. In flight
 * it is a fixed element moved and scaled by a transform only (FLIP), at the larger
 * of the two sizes, so it never renders blurred and never resizes mid-flight:
 * `resize` grows the canvas before a flight to a bigger slot and shrinks it after
 * one to a smaller slot, in the same frame as the jump.
 *
 * Position and size are three critically damped springs (Apple's reposition
 * spring); a new target mid-flight keeps the current position and velocity.
 */
export class StageMotion {
  private readonly x = new Spring(0, { response: 0.5 });
  private readonly y = new Spring(0, { response: 0.5 });
  private readonly size = new Spring(0, { response: 0.5 });
  private frame = 0;
  private last = 0;
  private flying = false;
  private layoutSize = 0;
  /** `measure` gives null while the slot cannot be measured (removed from the page, hidden). */
  private target: { measure: () => Box | null; anchor: Anchor } | null = null;
  private lastTarget: Box | null = null;
  /** Where the stage rests, in its anchor's coordinates, to notice a slot that moved. */
  private resting: { box: Box; anchor: Anchor } | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly resize: (size: number) => void,
  ) {}

  get placed() {
    return this.resting !== null || this.flying;
  }

  moveTo(measure: () => Box | null, anchor: Anchor, how: 'fly' | 'jump') {
    const to = measure();
    if (!to) return;
    this.target = { measure, anchor };
    this.lastTarget = to;
    if (how === 'jump' || !this.placed) {
      this.stop();
      this.rest(to, anchor);
      return;
    }
    if (!this.flying) {
      const from = this.host.getBoundingClientRect();
      this.x.value = from.left;
      this.y.value = from.top;
      this.size.value = from.width;
      this.x.velocity = this.y.velocity = this.size.velocity = 0;
    }
    const needed = Math.ceil(Math.max(this.size.value, to.size));
    if (needed > this.layoutSize) this.setLayoutSize(needed);
    this.flying = true;
    this.resting = null;
    this.apply();
    cancelAnimationFrame(this.frame);
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  /** At rest: follows the slot if it moved or changed size (layout, window resize). */
  follow() {
    if (this.flying || !this.target || !this.resting) return;
    const box = this.target.measure();
    if (!box) return;
    const [dx, dy] = this.target.anchor === 'flow' ? [scrollX, scrollY] : [0, 0];
    const was = this.resting.box;
    if (Math.abs(box.x + dx - was.x) > 0.5 || Math.abs(box.y + dy - was.y) > 0.5 || Math.abs(box.size - was.size) > 0.5)
      this.rest(box, this.target.anchor);
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.flying = false;
  }

  private readonly tick = (now: number) => {
    if (!this.target) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    // The slot is followed while it moves (scrolling, layout); while it cannot be
    // measured, the stage keeps heading for where it last was.
    const to = this.target.measure() ?? this.lastTarget!;
    this.lastTarget = to;
    this.x.target = to.x;
    this.y.target = to.y;
    this.size.target = to.size;
    this.x.step(dt);
    this.y.step(dt);
    this.size.step(dt);
    if (this.x.isSettled(0.3) && this.y.isSettled(0.3) && this.size.isSettled(0.3)) {
      this.flying = false;
      this.rest(to, this.target.anchor);
      return;
    }
    this.apply();
    this.frame = requestAnimationFrame(this.tick);
  };

  private apply() {
    const style = this.host.style;
    style.position = 'fixed';
    style.left = style.top = '0px';
    style.transform = `translate(${this.x.value}px, ${this.y.value}px) scale(${this.size.value / this.layoutSize})`;
    this.host.dataset.anchor = 'flight';
  }

  private rest(box: Box, anchor: Anchor) {
    const [dx, dy] = anchor === 'flow' ? [scrollX, scrollY] : [0, 0];
    const style = this.host.style;
    style.position = anchor === 'flow' ? 'absolute' : 'fixed';
    style.left = `${box.x + dx}px`;
    style.top = `${box.y + dy}px`;
    style.transform = '';
    this.host.dataset.anchor = anchor;
    const size = Math.max(1, Math.round(box.size));
    if (size !== this.layoutSize) this.setLayoutSize(size);
    this.resting = { box: { x: box.x + dx, y: box.y + dy, size: box.size }, anchor };
  }

  private setLayoutSize(size: number) {
    this.layoutSize = size;
    this.host.style.width = this.host.style.height = `${size}px`;
    this.resize(size);
  }
}
