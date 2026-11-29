/*
 * The Tilted Sorting Room: physics. Pure logic, no DOM.
 *
 * The room is a square box in its own local coordinates (0..ROOM). The player
 * turns the box; world gravity always points down the screen, so inside the
 * box gravity's direction is (sin θ, cos θ). All walls are axis-aligned in
 * local space, which keeps collision as simple circle-vs-rect tests.
 * When the box turns, Alice is counter-rotated so she stays still in the
 * world until a wall pushes her.
 */

export const ROOM = 76;
export const HALF = ROOM / 2;
export const RADIUS = 6;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Cubby extends Rect {
  kind: "home" | "decoy";
  label: string;
}

/** A playable room: solid geometry, cubbies and where Alice starts. */
export interface Level {
  id: string;
  tier: number;
  solids: Rect[];
  /** Interior furniture only (no outer walls), for drawing. */
  planks: Rect[];
  cubbies: Cubby[];
  start: { x: number; y: number };
  startTheta: number;
}

const GRAVITY = 70; // px/s²
const MAX_SPEED = 46; // a slow fall, as in the book
const RESTITUTION = 0.12;
const SLIDE_FRICTION = 0.992;
const TURN_SPEED = 2.1; // rad/s at full input
const STEP_SPEED = 4.2; // rad/s for 45° keyboard / reduced-motion steps
const SETTLE_TIME = 1.1; // s
const STUCK_AFTER = 3.5; // s at rest outside a cubby before Alice says so

export const OUTER_WALLS: Rect[] = [
  { x: 0, y: 0, w: ROOM, h: 2 },
  { x: 0, y: ROOM - 2, w: ROOM, h: 2 },
  { x: 0, y: 0, w: 2, h: ROOM },
  { x: ROOM - 2, y: 0, w: 2, h: ROOM },
];

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export type Phase = "play" | "settling" | "won";

export type GameEvent =
  | { type: "won" }
  | { type: "wrong-cubby"; label: string }
  | { type: "stuck" }
  | { type: "dizzy" }
  | { type: "first-turn" };

export interface GameState {
  level: Level;
  theta: number;
  omega: number;
  stepTarget: number | null;
  alice: Body;
  grounded: boolean;
  phase: Phase;
  settleFrom: number;
  settleTo: number;
  settleT: number;
  time: number;
  spun: number;
  turnedOnce: boolean;
  dizzyShown: boolean;
  lastCubby: Cubby | null;
  stillFor: number;
  lastStuckHint: number;
}

export interface TurnInput {
  /** Held direction from keys or buttons: -1 anticlockwise, 1 clockwise. */
  held: number;
  /** Analog steering from device tilt, -1..1. */
  tilt: number;
}

export function createState(level: Level): GameState {
  return {
    level,
    theta: level.startTheta,
    omega: 0,
    stepTarget: null,
    alice: { x: level.start.x, y: level.start.y, vx: 0, vy: 0 },
    grounded: false,
    phase: "play",
    settleFrom: 0,
    settleTo: 0,
    settleT: 0,
    time: 0,
    spun: 0,
    turnedOnce: false,
    dizzyShown: false,
    lastCubby: null,
    stillFor: 0,
    lastStuckHint: -99,
  };
}

/** Queue a 45° turn (keyboard taps and reduced motion use this). */
export function stepTurn(s: GameState, dir: -1 | 1): void {
  if (s.phase !== "play") return;
  const base = s.stepTarget ?? s.theta;
  const snapped = Math.round(base / (Math.PI / 4)) * (Math.PI / 4);
  s.stepTarget = snapped + dir * (Math.PI / 4);
}

function rotateAbout(b: Body, a: number): void {
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const dx = b.x - HALF;
  const dy = b.y - HALF;
  b.x = HALF + c * dx - sn * dy;
  b.y = HALF + sn * dx + c * dy;
  const vx = b.vx;
  b.vx = c * vx - sn * b.vy;
  b.vy = sn * vx + c * b.vy;
}

function collide(b: Body, rect: Rect): boolean {
  const cx = Math.max(rect.x, Math.min(b.x, rect.x + rect.w));
  const cy = Math.max(rect.y, Math.min(b.y, rect.y + rect.h));
  const dx = b.x - cx;
  const dy = b.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= RADIUS * RADIUS) return false;
  let nx: number;
  let ny: number;
  let pen: number;
  if (d2 === 0) {
    // centre inside the rect: push out along the shallowest side
    const left = b.x - rect.x, right = rect.x + rect.w - b.x;
    const top = b.y - rect.y, bottom = rect.y + rect.h - b.y;
    const m = Math.min(left, right, top, bottom);
    nx = m === left ? -1 : m === right ? 1 : 0;
    ny = m === top ? -1 : m === bottom ? 1 : 0;
    pen = m + RADIUS;
  } else {
    const d = Math.sqrt(d2);
    nx = dx / d;
    ny = dy / d;
    pen = RADIUS - d;
  }
  b.x += nx * pen;
  b.y += ny * pen;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + RESTITUTION) * vn * nx;
    b.vy -= (1 + RESTITUTION) * vn * ny;
  }
  const tx = -ny, ty = nx;
  const vt = (b.vx * tx + b.vy * ty) * (1 - SLIDE_FRICTION);
  b.vx -= vt * tx;
  b.vy -= vt * ty;
  return true;
}

function cubbyAt(level: Level, b: Body): Cubby | null {
  for (const c of level.cubbies) {
    if (b.x > c.x && b.x < c.x + c.w && b.y > c.y && b.y < c.y + c.h) return c;
  }
  return null;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Advance one fixed physics step. Returns events that happened this step. */
export function step(s: GameState, input: TurnInput, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  s.time += dt;
  const prev = s.theta;

  if (s.phase === "settling") {
    s.settleT = Math.min(1, s.settleT + dt / SETTLE_TIME);
    s.theta = s.settleFrom + (s.settleTo - s.settleFrom) * easeInOut(s.settleT);
    // Alice rides along inside the cubby while the room rights itself.
    if (s.settleT >= 1) s.phase = "won";
    return events;
  }
  if (s.phase === "won") return events;

  if (s.stepTarget !== null) {
    const diff = s.stepTarget - s.theta;
    const move = Math.sign(diff) * Math.min(Math.abs(diff), STEP_SPEED * dt);
    s.theta += move;
    s.omega = move / dt;
    if (Math.abs(diff) < 1e-4) {
      s.theta = s.stepTarget;
      s.stepTarget = null;
      s.omega = 0;
    }
  } else {
    const want = Math.max(-1, Math.min(1, input.held + input.tilt)) * TURN_SPEED;
    s.omega += (want - s.omega) * Math.min(1, dt * 9);
    if (Math.abs(s.omega) < 1e-3) s.omega = 0;
    s.theta += s.omega * dt;
  }

  const dTheta = s.theta - prev;
  if (dTheta !== 0) {
    rotateAbout(s.alice, -dTheta);
    s.spun += Math.abs(dTheta);
    if (!s.turnedOnce && s.spun > 0.25) {
      s.turnedOnce = true;
      events.push({ type: "first-turn" });
    }
    if (!s.dizzyShown && s.spun > Math.PI * 6) {
      s.dizzyShown = true;
      events.push({ type: "dizzy" });
    }
  }

  const b = s.alice;
  b.vx += Math.sin(s.theta) * GRAVITY * dt;
  b.vy += Math.cos(s.theta) * GRAVITY * dt;
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > MAX_SPEED) {
    b.vx *= MAX_SPEED / sp;
    b.vy *= MAX_SPEED / sp;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;

  let touched = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const r of s.level.solids) if (collide(b, r)) touched = true;
  }
  s.grounded = touched;

  const cubby = cubbyAt(s.level, b);
  if (cubby !== s.lastCubby) {
    s.lastCubby = cubby;
    if (cubby?.kind === "home") {
      s.phase = "settling";
      s.settleFrom = s.theta;
      s.settleTo = Math.round(s.theta / (Math.PI * 2)) * Math.PI * 2;
      s.settleT = 0;
      b.vx = 0;
      b.vy = 0;
      events.push({ type: "won" });
      return events;
    }
    if (cubby) events.push({ type: "wrong-cubby", label: cubby.label });
  }

  const resting = touched && Math.hypot(b.vx, b.vy) < 2 && dTheta === 0 && !cubby;
  s.stillFor = resting ? s.stillFor + dt : 0;
  if (s.turnedOnce && s.stillFor > STUCK_AFTER && s.time - s.lastStuckHint > 10) {
    s.lastStuckHint = s.time;
    events.push({ type: "stuck" });
  }
  return events;
}

/** A local-space point's position on screen, given the room's drawn centre. */
export function toScreen(s: GameState, x: number, y: number, cx: number, cy: number): { x: number; y: number } {
  const c = Math.cos(s.theta);
  const sn = Math.sin(s.theta);
  const dx = x - HALF;
  const dy = y - HALF;
  return { x: cx + c * dx - sn * dy, y: cy + sn * dx + c * dy };
}

/**
 * Fewest 45° turns that deliver Alice, found by breadth-first search over
 * (room angle, where she comes to rest). Uses the real physics, so a level
 * that passes is winnable with the keyboard and with reduced motion.
 * Returns null if no solution within `maxMoves`.
 */
export function solve(level: Level, maxMoves = 14): number | null {
  const DT = 1 / 120;
  const idle = { held: 0, tilt: 0 };
  const clone = (s: GameState): GameState => ({ ...s, alice: { ...s.alice } });
  const settle = (s: GameState): boolean => {
    let calm = 0;
    for (let t = 0; t < 6; t += DT) {
      step(s, idle, DT);
      if (s.phase !== "play") return true;
      calm = s.stepTarget === null && Math.hypot(s.alice.vx, s.alice.vy) < 0.8 ? calm + DT : 0;
      if (calm > 0.3) break;
    }
    return false;
  };
  const key = (s: GameState) => {
    const k = ((Math.round(s.theta / (Math.PI / 4)) % 8) + 8) % 8;
    return `${k}:${Math.round(s.alice.x / 2)}:${Math.round(s.alice.y / 2)}`;
  };

  const start = createState(level);
  if (settle(start)) return 0;
  const seen = new Set([key(start)]);
  let frontier = [start];
  for (let moves = 1; moves <= maxMoves; moves++) {
    const next: GameState[] = [];
    for (const s of frontier) {
      for (const dir of [-1, 1] as const) {
        const n = clone(s);
        stepTurn(n, dir);
        if (settle(n)) return moves;
        const k = key(n);
        if (!seen.has(k)) {
          seen.add(k);
          next.push(n);
        }
      }
    }
    if (!next.length) return null;
    frontier = next;
  }
  return null;
}
