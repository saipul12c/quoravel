/**
 * @quoravel/animation
 *
 * Framework-agnostic animation helpers: easing curves, interpolation,
 * keyframe sampling, a spring solver and CSS keyframe generation.
 */

export type EasingFunction = (progress: number) => number;

export type EasingName =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'easeInCubic'
  | 'easeOutCubic'
  | 'easeInOutCubic';

export const easings: Record<EasingName, EasingFunction> = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => t * (2 - t),
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  easeInCubic: (t) => t ** 3,
  easeOutCubic: (t) => 1 - (1 - t) ** 3,
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
};

export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}

export function inverseLerp(from: number, to: number, value: number): number {
  return from === to ? 0 : clamp((value - from) / (to - from));
}

export interface Keyframe {
  /** Normalized position between 0 and 1. */
  offset: number;
  value: number;
  easing?: EasingFunction;
}

export function sampleKeyframes(keyframes: readonly Keyframe[], progress: number): number {
  const first = keyframes[0];
  const last = keyframes[keyframes.length - 1];
  if (!first || !last) return 0;
  const position = clamp(progress);
  if (position <= first.offset) return first.value;
  if (position >= last.offset) return last.value;
  for (let index = 1; index < keyframes.length; index += 1) {
    const previous = keyframes[index - 1];
    const next = keyframes[index];
    if (!previous || !next || position > next.offset) continue;
    const span = next.offset - previous.offset;
    const local = span === 0 ? 0 : (position - previous.offset) / span;
    return lerp(previous.value, next.value, (next.easing ?? easings.linear)(local));
  }
  return last.value;
}

export interface SpringOptions {
  stiffness?: number;
  damping?: number;
  mass?: number;
  initialVelocity?: number;
}

export interface SpringState {
  value: number;
  velocity: number;
  settled: boolean;
}

export class Spring {
  private value: number;
  private velocity: number;
  private readonly target: number;
  private readonly stiffness: number;
  private readonly damping: number;
  private readonly mass: number;

  constructor(from: number, target: number, options: SpringOptions = {}) {
    this.value = from;
    this.target = target;
    this.velocity = options.initialVelocity ?? 0;
    this.stiffness = options.stiffness ?? 170;
    this.damping = options.damping ?? 26;
    this.mass = options.mass ?? 1;
  }

  /** Advances the simulation by `deltaSeconds` and returns the new state. */
  step(deltaSeconds: number): SpringState {
    const delta = clamp(deltaSeconds, 0, 1 / 30);
    const acceleration =
      (-this.stiffness * (this.value - this.target) - this.damping * this.velocity) / this.mass;
    this.velocity += acceleration * delta;
    this.value += this.velocity * delta;
    const settled = Math.abs(this.velocity) < 0.01 && Math.abs(this.value - this.target) < 0.01;
    if (settled) {
      this.value = this.target;
      this.velocity = 0;
    }
    return { value: this.value, velocity: this.velocity, settled };
  }
}

export interface CssKeyframe {
  /** Normalized position between 0 and 1. */
  offset: number;
  declarations: Record<string, string | number>;
}

export function cssKeyframes(name: string, frames: readonly CssKeyframe[]): string {
  const blocks = [...frames]
    .sort((a, b) => a.offset - b.offset)
    .map((frame) => {
      const declarations = Object.entries(frame.declarations)
        .map(([property, value]) => `  ${property}: ${value};`)
        .join('\n');
      return `  ${Math.round(clamp(frame.offset) * 100)}% {\n${declarations}\n  }`;
    });
  return `@keyframes ${name} {\n${blocks.join('\n')}\n}`;
}
