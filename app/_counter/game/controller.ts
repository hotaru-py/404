/*
 * Runs the sorting-room game on a canvas: fixed-step physics, a dialogue
 * queue, input, and whole-number pixel scaling. Loaded lazily by GameSlot,
 * so other routes never download it.
 */
import { CARTOON, ctx2d, H, makeCanvas, makeGfx, PARCEL, W } from "./pixel";
import { createState, step, stepTurn, type GameEvent, type GameState, type Level } from "./room";
import { introLines, LINES, wrongCubbyLine, type Line } from "./lines";
import { pickLevel } from "./levels";
import { Renderer, TYPE_SPEED } from "./render";

const DT = 1 / 120;
const TAP_MS = 180;
const IDLE_HINT_AFTER = 14; // seconds without turning

export interface ControllerOptions {
  canvas: HTMLCanvasElement;
  /** Element whose box the canvas must fit inside. */
  box: HTMLElement;
  path: string;
  reduced: boolean;
  /** "cartoon" is level 2's palette; "parcel" the original. */
  palette?: "parcel" | "cartoon";
  onLine(line: Line): void;
  onDelivered(): void;
  onReset(): void;
}

export interface Controller {
  /** Start holding a turn (-1 left, 1 right). */
  press(dir: -1 | 1): void;
  /** Stop holding. A short press becomes one 45° step. */
  release(dir: -1 | 1): void;
  /** One 45° step (keyboard activation of a button, reduced motion). */
  step(dir: -1 | 1): void;
  /** Drop every held turn without stepping (focus lost, zoom toggled). */
  cancel(): void;
  setTilt(v: number): void;
  setReduced(v: boolean): void;
  advance(): void;
  /** Same room, back to its starting state. */
  reset(): void;
  /** A different room from the same tier. */
  replay(): void;
  fit(): void;
  destroy(): void;
}

export function createController(o: ControllerOptions): Controller {
  const out = o.canvas.getContext("2d")!;
  const buf = makeCanvas(W, H);
  const pal = o.palette === "cartoon" ? CARTOON : PARCEL;
  const g = makeGfx(ctx2d(buf), pal);
  const renderer = new Renderer(pal);

  let level: Level = pickLevel(o.path);
  let state: GameState = createState(level);
  let reduced = o.reduced;
  let tilt = 0;
  const pressedAt = new Map<number, number>();
  const held = new Set<number>();

  let queue: Line[] = [];
  let current: Line | null = null;
  let lineStart = 0;
  let clock = 0;
  let deliveredAt: number | null = null;
  let idleHinted = false;

  let visible = true;
  let raf = 0;
  let last = 0;
  let acc = 0;

  const readTime = (l: Line) => 1.4 + l.text.length / TYPE_SPEED + l.text.length * 0.02;
  const shown = () => (current ? (reduced ? 999 : Math.floor((clock - lineStart) * TYPE_SPEED)) : 0);

  function nextLine(): void {
    current = queue.shift() ?? null;
    lineStart = clock;
    if (current) o.onLine(current);
  }

  function say(lines: Line[], interrupt = false): void {
    if (interrupt) {
      queue = [...lines];
      nextLine();
    } else {
      queue.push(...lines);
      if (!current) nextLine();
    }
  }

  function handle(e: GameEvent): void {
    switch (e.type) {
      case "first-turn":
        if (queue.length === 0) say([LINES.firstTurn]);
        break;
      case "stuck":
        say([LINES.stuck], true);
        break;
      case "wrong-cubby":
        say([wrongCubbyLine(e.label)], true);
        break;
      case "dizzy":
        say([LINES.dizzy], true);
        break;
      case "won":
        say(LINES.won, true);
        break;
    }
  }

  function render(): void {
    const total = current ? current.text.length : 0;
    renderer.draw(
      g,
      state,
      { line: current, shown: shown(), more: queue.length > 0 && shown() >= total },
      { clock, reduced, wonFor: deliveredAt === null ? null : clock - deliveredAt },
    );
    out.imageSmoothingEnabled = false;
    out.drawImage(buf, 0, 0, o.canvas.width, o.canvas.height);
  }

  function tick(ts: number): void {
    raf = requestAnimationFrame(tick);
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    if (!visible || document.hidden) return;
    clock += dt;
    acc += dt;
    const input = { held: (held.has(1) ? 1 : 0) - (held.has(-1) ? 1 : 0), tilt };
    while (acc >= DT) {
      const wasPlaying = state.phase !== "won";
      for (const e of step(state, input, DT)) handle(e);
      if (wasPlaying && state.phase === "won") {
        deliveredAt = clock;
        o.onDelivered();
      }
      acc -= DT;
    }
    if (current && queue.length > 0 && clock - lineStart > readTime(current)) nextLine();
    if (!idleHinted && !state.turnedOnce && clock > IDLE_HINT_AFTER) {
      idleHinted = true;
      say([LINES.idle]);
    }
    render();
  }

  function fit(): void {
    const dpr = window.devicePixelRatio || 1;
    const bw = o.box.clientWidth;
    const bh = o.box.clientHeight;
    if (!bw || !bh) return;
    const scale = Math.max(1, Math.floor(Math.min((bw * dpr) / W, (bh * dpr) / H)));
    if (o.canvas.width !== W * scale) {
      o.canvas.width = W * scale;
      o.canvas.height = H * scale;
    }
    o.canvas.style.width = `${(W * scale) / dpr}px`;
    o.canvas.style.height = `${(H * scale) / dpr}px`;
    // Centring can land the canvas between device pixels, which makes some
    // sprite pixels a column wider than others. Nudge it onto the grid.
    o.canvas.style.translate = "";
    const r = o.canvas.getBoundingClientRect();
    const nx = Math.round(r.left * dpr) / dpr - r.left;
    const ny = Math.round(r.top * dpr) / dpr - r.top;
    o.canvas.style.translate = `${nx.toFixed(3)}px ${ny.toFixed(3)}px`;
    render();
  }

  function restart(next: Level, line: Line): void {
    level = next;
    state = createState(level);
    deliveredAt = null;
    held.clear();
    say([line], true);
    o.onReset();
  }

  const ro = new ResizeObserver(() => fit());
  ro.observe(o.box);
  const io = new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
  });
  io.observe(o.canvas);
  const dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  dprQuery.addEventListener("change", fit);
  window.addEventListener("resize", fit);

  say(introLines(o.path));
  fit();
  raf = requestAnimationFrame(tick);

  return {
    press(dir) {
      if (reduced) {
        stepTurn(state, dir);
        return;
      }
      pressedAt.set(dir, performance.now());
      held.add(dir);
    },
    release(dir) {
      if (!held.delete(dir)) return;
      if (performance.now() - (pressedAt.get(dir) ?? 0) < TAP_MS) stepTurn(state, dir);
    },
    step(dir) {
      stepTurn(state, dir);
    },
    cancel() {
      held.clear();
    },
    setTilt(v) {
      tilt = Math.max(-1, Math.min(1, v));
    },
    setReduced(v) {
      reduced = v;
      held.clear();
    },
    advance() {
      if (!current) return;
      if (shown() < current.text.length) lineStart = clock - 99;
      else if (queue.length) nextLine();
    },
    reset() {
      restart(level, LINES.reset);
    },
    replay() {
      restart(pickLevel(o.path, level.id), LINES.replay);
    },
    fit,
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      dprQuery.removeEventListener("change", fit);
      window.removeEventListener("resize", fit);
    },
  };
}
