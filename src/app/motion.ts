import type { Move } from "./aside";

/** One body, always in motion: reactions push springs instead of starting animations, so they blend and never jump. */

interface Spring {
  value: number;
  speed: number;
  target: number;
  stiffness: number;
  damping: number;
}

/** Percent of body height per second, squared. */
const GRAVITY = 950;

const spring = (stiffness: number, damping: number): Spring => ({ value: 0, speed: 0, target: 0, stiffness, damping });

export class Body {
  /** Sideways lean towards whatever it looks at, from -1 to 1. */
  private lean = spring(70, 13);
  /** Sideways offset while someone holds it, in percent. */
  private shift = spring(90, 11);
  /** Twist, in degrees. */
  private twist = spring(120, 8);
  /** Squash, as a share of its height. */
  private squash = spring(320, 20);
  private parts = [this.lean, this.shift, this.twist, this.squash];
  /** Height, in percent of the body. 0 is the ground and up is negative. Gravity pulls it back, not a spring. */
  private height = 0;
  private fall = 0;
  private held = false;
  private frame = 0;
  private last = 0;

  constructor(private readonly apply: (transform: string) => void) {}

  leanTo(value: number): void {
    this.lean.target = value;
    this.run();
  }

  move(move: Move): void {
    if (move === "tap") this.squash.speed += 0.55;
    if (move === "hop" && this.height > -1) {
      this.fall = -150;
      this.squash.speed -= 0.9;
    }
    if (move === "wobble") this.twist.speed += 110;
    if (move === "sway") {
      this.twist.speed += 62;
      if (this.height > -1) this.fall = -70;
    }
    if (move === "bow") {
      this.squash.speed += 2.2;
    }
    this.run();
  }

  /** Lifted by hand. Distances are in percent of the body. */
  hold(x: number, y: number): void {
    this.twist.speed += (x - this.shift.target) * 3;
    this.held = true;
    this.shift.target = x;
    this.height = Math.min(0, y);
    this.fall = 0;
    this.run();
  }

  drop(): void {
    this.held = false;
    this.shift.target = 0;
    this.run();
  }

  /** The page moved under it: stretch one way, tip the other. */
  drag(speed: number): void {
    const pull = Math.max(-6, Math.min(6, speed));
    this.squash.speed += pull * 0.09;
    this.twist.speed -= pull * 2.5;
    this.run();
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private obeyGravity(dt: number): void {
    if (this.held || (this.height === 0 && this.fall === 0)) return;
    this.fall += GRAVITY * dt;
    this.height += this.fall * dt;
    if (this.height < 0) return;
    // Landing: the harder the fall, the bigger the squash and the bounce.
    this.height = 0;
    this.squash.speed += Math.min(3.2, this.fall * 0.011);
    this.fall = this.fall > 60 ? -this.fall * 0.3 : 0;
  }

  private run(): void {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }

  private step = (now: number): void => {
    // Small equal steps keep springs steady when a frame arrives late.
    const elapsed = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const steps = Math.max(1, Math.ceil(elapsed * 240));
    for (let i = 0; i < steps; i += 1) {
      for (const part of this.parts) advance(part, elapsed / steps);
      this.obeyGravity(elapsed / steps);
    }

    const squash = Math.max(-0.12, Math.min(0.12, this.squash.value));
    this.apply(
      `translate(${(this.lean.value * 5 + this.shift.value).toFixed(3)}%, ${this.height.toFixed(3)}%) ` +
        `rotate(${(this.lean.value * 4 + this.twist.value).toFixed(3)}deg) ` +
        `scale(${(1 + squash * 0.5).toFixed(4)}, ${(1 - squash).toFixed(4)})`,
    );
    const resting = this.parts.every(isSettled) && this.height === 0 && !this.held;
    this.frame = resting ? 0 : requestAnimationFrame(this.step);
  };
}

/** Moves one number smoothly towards wherever it's told to go. */
export class Glide {
  private readonly place = spring(44, 11.5);
  private frame = 0;
  private last = 0;
  private placed = false;

  constructor(
    private readonly apply: (value: number) => void,
    /** How close counts as arrived. Small for scales, larger for pixels. */
    private readonly precision = 0.3,
  ) {}

  jump(value: number): void {
    this.stop();
    this.placed = true;
    Object.assign(this.place, { value, target: value, speed: 0 });
    this.apply(value);
  }

  to(target: number): void {
    this.place.target = target;
    if (!this.placed) {
      this.placed = true;
      this.place.value = target;
      this.apply(target);
    }
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private step = (now: number): void => {
    const elapsed = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const steps = Math.max(1, Math.ceil(elapsed * 240));
    for (let i = 0; i < steps; i += 1) advance(this.place, elapsed / steps);
    this.apply(this.place.value);
    const arrived = Math.abs(this.place.speed) < this.precision * 3 && Math.abs(this.place.target - this.place.value) < this.precision;
    this.frame = arrived ? 0 : requestAnimationFrame(this.step);
  };
}

function advance(part: Spring, dt: number): void {
  part.speed += (part.stiffness * (part.target - part.value) - part.damping * part.speed) * dt;
  part.value += part.speed * dt;
}

function isSettled({ value, speed, target }: Spring): boolean {
  return Math.abs(speed) < 0.002 && Math.abs(target - value) < 0.0005;
}
