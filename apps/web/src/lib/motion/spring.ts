/**
 * A spring in Apple's terms: `response` is roughly how long it takes to get there
 * (seconds), `damping` 1 settles without overshoot, below 1 bounces a little.
 * It starts from wherever the value is and keeps its velocity when the target
 * changes, so motion can be interrupted and redirected at any moment.
 */
export class Spring {
  value: number;
  target: number;
  velocity = 0;
  private readonly stiffness: number;
  private readonly friction: number;

  constructor(value: number, { response = 0.4, damping = 1 }: { response?: number; damping?: number } = {}) {
    this.value = value;
    this.target = value;
    this.stiffness = (2 * Math.PI / response) ** 2;
    this.friction = (4 * Math.PI * damping) / response;
  }

  /** Advances by `dt` seconds (sub-stepped, so long frames stay stable). */
  step(dt: number) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = Math.min(dt, 0.1) / steps;
    for (let i = 0; i < steps; i++) {
      const force = -this.stiffness * (this.value - this.target) - this.friction * this.velocity;
      this.velocity += force * h;
      this.value += this.velocity * h;
    }
  }

  /** Jumps to the target and stops. */
  settle() {
    this.value = this.target;
    this.velocity = 0;
  }

  isSettled(precision = 0.001) {
    return Math.abs(this.value - this.target) < precision && Math.abs(this.velocity) < precision * 10;
  }
}

/**
 * Resistance past a limit (UIScrollView's rubber band): the further out, the less the
 * value follows, and it never gets more than `give` past the limit.
 */
export function rubberBand(value: number, limit: number, give = limit / 4, constant = 0.55) {
  const over = Math.abs(value) - limit;
  if (over <= 0) return value;
  return Math.sign(value) * (limit + (over * give * constant) / (give + constant * over));
}
