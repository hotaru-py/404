/*
 * Choreography for the letter. Pure numbers, no DOM, so the same click gives
 * the same motion at 30 fps or 120. Times are seconds after the envelope is
 * clicked; the flap, card and push follow the sequence of the 3D envelope intro
 * in thecurationcompany (same team), redone here in CSS 3D.
 */

export const TIMING = {
  /** A thumb presses the wax seal. */
  press: [0.04, 0.26],
  /** The seal cracks. */
  tear: 0.22,
  /** Target ramp for the flap hinge (a spring follows it, with overshoot). */
  flap: [0.18, 0.8],
  /** The card rises inside the pocket, behind the front panels... */
  cardRise: [0.62, 1.22],
  /** ...and only comes forward once it has cleared them. */
  cardLift: [1.18, 1.46],
  /** The view shifts so the open envelope and card stay framed. */
  reframe: [0.3, 1.3],
  /** The view pushes into the card until its white is the page. */
  push: [1.36, 2.2],
  /** The envelope fades out under the page. */
  fade: [1.82, 2.2],
  total: 2.2,
} as const;

/** Wall-clock ceiling so a stalled tab can never hold the letter shut. */
export const HARD_CAP_MS = 4200;
/** How far the flap opens, in radians (just short of flat). */
export const FLAP_OPEN = 2.95;

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const progress = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
export const easeOutBack = (x: number, s = 1.25) => {
  const c = s + 1;
  return 1 + c * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
};
export const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const easeInOutQuint = (x: number) => (x < 0.5 ? 16 * x ** 5 : 1 - Math.pow(-2 * x + 2, 5) / 2);
export const easeInOutSine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2;
export const easeInCubic = (x: number) => x * x * x;

/**
 * Damped hinge. Integrates a spring toward a moving target in fixed substeps
 * from t = 0, so every frame is reproducible whatever the frame rate.
 */
export function hingeAt(
  t: number,
  target: (t: number) => number,
  stiffness = 170,
  damping = 15,
): { angle: number; velocity: number } {
  const dt = 1 / 240;
  let x = 0;
  let v = 0;
  const steps = Math.max(0, Math.floor(t / dt));
  for (let i = 0; i < steps; i++) {
    const a = stiffness * (target(i * dt) - x) - damping * v;
    v += a * dt;
    x += v * dt;
  }
  return { angle: x, velocity: v };
}

/** Deterministic hash and PRNG, so the paper grain and grass never shuffle. */
export function hash(n: number): number {
  n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  n ^= n >>> 13;
  n = Math.imul(n, 0xc2b2ae35);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
