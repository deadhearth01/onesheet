/** One body, always in motion: reactions push springs instead of starting animations, so they blend and never jump. */

interface Spring {
  value: number;
  speed: number;
  target: number;
  stiffness: number;
  damping: number;
}

const spring = (stiffness: number, damping: number): Spring => ({ value: 0, speed: 0, target: 0, stiffness, damping });

export type Move = "hop" | "wobble" | "tap" | "sway" | "bow";

export class Body {
  /** Sideways lean towards whatever it looks at, from -1 to 1. */
  private lean = spring(70, 13);
  /** Height above its resting place, in percent. */
  private lift = spring(190, 15);
  /** Twist, in degrees. */
  private twist = spring(120, 8);
  /** Squash, as a share of its height. */
  private squash = spring(320, 20);
  private parts = [this.lean, this.lift, this.twist, this.squash];
  private frame = 0;
  private last = 0;

  constructor(private readonly apply: (transform: string) => void) {}

  leanTo(value: number): void {
    this.lean.target = value;
    this.run();
  }

  move(move: Move): void {
    if (move === "tap") this.squash.speed += 0.55;
    if (move === "hop") {
      this.lift.speed -= 150;
      this.squash.speed -= 0.9;
    }
    if (move === "wobble") this.twist.speed += 110;
    if (move === "sway") {
      this.twist.speed += 62;
      this.lift.speed -= 60;
    }
    if (move === "bow") {
      this.lift.speed += 95;
      this.squash.speed += 1.1;
    }
    this.run();
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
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
    for (let i = 0; i < steps; i += 1) for (const part of this.parts) advance(part, elapsed / steps);

    const squash = Math.max(-0.12, Math.min(0.12, this.squash.value));
    this.apply(
      `translate(${(this.lean.value * 5).toFixed(3)}%, ${this.lift.value.toFixed(3)}%) ` +
        `rotate(${(this.lean.value * 4 + this.twist.value).toFixed(3)}deg) ` +
        `scale(${(1 + squash * 0.5).toFixed(4)}, ${(1 - squash).toFixed(4)})`,
    );
    this.frame = this.parts.every(isSettled) ? 0 : requestAnimationFrame(this.step);
  };
}

/** Moves one number smoothly towards wherever it's told to go. */
export class Glide {
  private readonly place = spring(38, 11.5);
  private frame = 0;
  private last = 0;
  private placed = false;

  constructor(private readonly apply: (value: number) => void) {}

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
    const arrived = Math.abs(this.place.speed) < 1 && Math.abs(this.place.target - this.place.value) < 0.3;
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
