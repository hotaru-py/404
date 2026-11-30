/*
 * The storybook page: a riverbank, the Queen's castle and a green Victorian
 * pillar box, drawn in wobbly ink over a hand tint, on a 2D canvas. No WebGL,
 * no images, no requests: it paints on the first frame and works offline.
 *
 * Ink lines are re-jittered ten times a second ("line boil"), so the still
 * page feels hand-animated. The boil cycles through three pre-drawn frames
 * (drawn once, the later two when the browser is idle), so it costs one
 * image copy per tick instead of re-inking the whole page. Colour sits slightly out of register under the
 * ink, like a hand-tinted print. Everything is drawn in a 960 x 600 design
 * space; the view keeps a 700 x 600 window (castle to pillar box) in frame
 * at any aspect ratio and extends sky, river and grass to fill the rest.
 */
import { clamp01, easeInOutCubic, easeOutBack, hash, lerp, rng } from "./timeline";

type Pt = [number, number];
const W = 960;
const INK = "#2a211c";
const PAPER = "#faf5ea";
const GREEN = "#2f5d43";
const CLACK_MS = 460;
/** The hand-over: the pop is the first POP of DROP_MS (~160 ms), the fall the rest. */
const DROP_MS = 860;
const POP = 0.19;
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
const RED = "#b3322b";
const GOLD = "#c2913a";

/** Where the pillar box and the letter sit in design space. */
export const PILLAR = { cx: 700, top: 140, slotY: 271, endX: 700, endY: 552 };
/** The tip of the castle's tallest pennant: on tall screens the narrator floats above it. */
export const SKYLINE = 10;
const FOCUS = { x0: 100, x1: 800, y0: 0, y1: 600 };
// Portrait: let the castle's outer tower run off the left edge so everything else is bigger.
const FOCUS_TALL = { x0: 200, x1: 800, y0: 0, y1: 600 };

export interface PaperLayout {
  /** Stage size in CSS pixels. */
  width: number;
  height: number;
  /** Design units to CSS pixels. */
  scale: number;
  toPx: (x: number, y: number) => Pt;
}

export interface PaperState {
  /** 0 hidden, POP just shot out of the slot, 1 resting at the foot. */
  env: number;
  /** The letter waits to be clicked (it glints). */
  ready: boolean;
}

interface Tween {
  key: "env";
  from: number;
  to: number;
  dur: number;
  start: number;
}

export class PaperScene {
  readonly state: PaperState = { env: 0, ready: false };
  private ctx: CanvasRenderingContext2D;
  private paper: HTMLCanvasElement | null = null;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private view = { x0: 0, x1: W, y0: 0, y1: 600 };
  private dpr = 1;
  private boil = 1;
  private pi = 0;
  private lastBoil = 0;
  private dirty = true;
  private raf = 0;
  private tweens: Tween[] = [];
  /** The three boil frames of the still page (everything but the letter). */
  private frames: (HTMLCanvasElement | null)[] = [null, null, null];
  private cur = 0;
  private idle = 0;
  /** The extra boil frames wait for the first click or key (or 10 s), keeping the first paint light. */
  private woke = false;
  /** Frames drawn before the engraved face loaded (for POST and the monogram). */
  private stale = false;
  private wakeTimer = 0;
  private clackAt = -1e9;
  private readonly wake = () => {
    if (this.woke) return;
    this.woke = true;
    if (this.stale) {
      this.stale = false;
      this.frames = [null, null, null];
      this.cur = 0;
      this.dirty = true;
    }
    window.removeEventListener("pointerdown", this.wake);
    window.removeEventListener("keydown", this.wake);
    this.scheduleStills();
  };
  private ro: ResizeObserver;
  private readonly fell: string;

  constructor(
    private canvas: HTMLCanvasElement,
    private reduced: boolean,
    private onLayout: (l: PaperLayout) => void,
  ) {
    this.ctx = canvas.getContext("2d")!;
    const fell = getComputedStyle(document.documentElement).getPropertyValue("--font-fell").trim();
    this.fell = `${fell || "Georgia"}, Georgia, serif`;
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(canvas.parentElement ?? canvas);
    this.fit();
    const fontOk = document.fonts?.check?.(`12px ${this.fell}`) ?? true;
    if (!fontOk)
      document.fonts?.ready.then(() => {
        if (!this.woke) return void (this.stale = true);
        this.frames = [null, null, null];
        this.cur = 0;
        this.dirty = true;
      });
    this.raf = requestAnimationFrame(this.frame);
    window.addEventListener("pointerdown", this.wake);
    window.addEventListener("keydown", this.wake);
    this.wakeTimer = window.setTimeout(this.wake, 10000);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.cancelIdle();
    window.clearTimeout(this.wakeTimer);
    window.removeEventListener("pointerdown", this.wake);
    window.removeEventListener("keydown", this.wake);
    this.ro.disconnect();
  }

  /** Ease `env` to a value; the letter's flutter runs linear so the sway reads. */
  tweenEnv(to: number, dur: number, delay = 0): void {
    if (this.reduced) {
      this.state.env = to;
      this.dirty = true;
      return;
    }
    this.tweens.push({ key: "env", from: this.state.env, to, dur, start: performance.now() + delay });
  }

  /** Start the line boil now (the opening wash wants the ink alive, not frozen). */
  wakeNow(): void {
    this.wake();
  }

  /** The slot flap clacks twice, as if pushed from inside. */
  clack(): void {
    if (this.reduced) return;
    this.clackAt = performance.now();
    this.dirty = true;
  }

  setReady(ready: boolean): void {
    this.state.ready = ready;
    this.dirty = true;
  }

  reset(): void {
    this.tweens = [];
    this.state.env = 0;
    this.state.ready = false;
    this.dirty = true;
  }

  private fit(): void {
    const host = this.canvas.parentElement ?? this.canvas;
    const cw = Math.max(1, host.clientWidth);
    const ch = Math.max(1, host.clientHeight);
    // Up to 2x density, but no more than ~4.5 megapixels per frame buffer.
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    this.dpr = Math.min(coarse ? 1.5 : 2, window.devicePixelRatio || 1, Math.sqrt(4.5e6 / (cw * ch)));
    this.canvas.width = Math.round(cw * this.dpr);
    this.canvas.height = Math.round(ch * this.dpr);
    const F = ch > cw ? FOCUS_TALL : FOCUS;
    const fw = F.x1 - F.x0;
    const fh = F.y1 - F.y0;
    this.scale = Math.min(cw / fw, ch / fh);
    this.ox = cw / 2 - ((F.x0 + F.x1) / 2) * this.scale;
    this.oy = ch / 2 - ((F.y0 + F.y1) / 2) * this.scale;
    this.view = {
      x0: -this.ox / this.scale,
      x1: (cw - this.ox) / this.scale,
      y0: -this.oy / this.scale,
      y1: (ch - this.oy) / this.scale,
    };
    this.paper = this.makePaper();
    this.cancelIdle();
    this.frames = [null, null, null];
    this.cur = 0;
    this.dirty = true;
    const s = this.scale;
    const ox = this.ox;
    const oy = this.oy;
    this.onLayout({ width: cw, height: ch, scale: s, toPx: (x, y) => [ox + x * s, oy + y * s] });
  }

  private makePaper(): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext("2d")!;
    const r = rng(7);
    g.fillStyle = "#f7efdc";
    g.fillRect(0, 0, c.width, c.height);
    const specks = Math.min(6000, (c.width * c.height) / 900);
    for (let i = 0; i < specks; i++) {
      g.fillStyle = `rgba(90,60,30,${0.02 + r() * 0.04})`;
      g.fillRect(r() * c.width, r() * c.height, 1 + r() * 1.5, 1 + r() * 1.5);
    }
    for (let i = 0; i < 10; i++) {
      const x = r() * c.width;
      const y = r() * c.height;
      const rad = (12 + r() * 46) * this.scale * this.dpr;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, "rgba(150,95,40,0.10)");
      gr.addColorStop(1, "rgba(150,95,40,0)");
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    const v = g.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.35, c.width / 2, c.height / 2, Math.max(c.width, c.height) * 0.7);
    v.addColorStop(0, "rgba(120,80,40,0)");
    v.addColorStop(1, "rgba(120,80,40,0.22)");
    g.fillStyle = v;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    if (document.hidden) return;
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      if (now < tw.start) continue;
      const p = clamp01((now - tw.start) / tw.dur);
      this.state[tw.key] = lerp(tw.from, tw.to, tw.to === 1 ? p : easeInOutCubic(p));
      this.dirty = true;
      if (p >= 1) this.tweens.splice(i, 1);
    }
    if (!this.reduced && now - this.lastBoil > 110) {
      const next = (this.cur + 1) % 3;
      if (this.frames[next]) {
        this.cur = next;
        this.dirty = true;
      }
      this.lastBoil = now;
    }
    if (now - this.clackAt < CLACK_MS) this.dirty = true;
    if (this.dirty) {
      this.dirty = false;
      this.draw(now);
    }
  };

  /* ---------------- drawing kit ---------------- */

  private J(): number {
    this.pi++;
    return this.reduced ? 0 : (hash(this.boil * 7919 + this.pi) - 0.5) * 1.8;
  }
  private wob(pts: Pt[], closed: boolean): Pt[] {
    const out: Pt[] = [];
    const n = pts.length;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % n];
      const k = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 14));
      for (let j = 0; j < k; j++) {
        const t = j / k;
        out.push([x0 + (x1 - x0) * t + this.J(), y0 + (y1 - y0) * t + this.J()]);
      }
    }
    if (!closed) {
      const [x, y] = pts[n - 1];
      out.push([x + this.J(), y + this.J()]);
    }
    return out;
  }
  private trace(pts: Pt[], closed: boolean): void {
    const c = this.ctx;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (closed) c.closePath();
  }
  private ink(pts: Pt[], closed = false, w = 1.6, color = INK): void {
    const c = this.ctx;
    this.trace(this.wob(pts, closed), closed);
    c.strokeStyle = color;
    c.lineWidth = w;
    c.lineJoin = "round";
    c.lineCap = "round";
    c.stroke();
  }
  /** Many short open strokes in one path: one stroke call instead of hundreds. */
  private inkMany(lines: Pt[][], w: number): void {
    const c = this.ctx;
    c.beginPath();
    for (const pts of lines) {
      const p = this.wob(pts, false);
      p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    }
    c.strokeStyle = INK;
    c.lineWidth = w;
    c.lineJoin = "round";
    c.lineCap = "round";
    c.stroke();
  }
  private solid(pts: Pt[], color: string): void {
    this.trace(pts, true);
    this.ctx.fillStyle = color;
    this.ctx.fill();
  }
  private tint(pts: Pt[], color: string, alpha = 0.75): void {
    const c = this.ctx;
    c.save();
    c.globalAlpha = alpha;
    c.globalCompositeOperation = "multiply";
    c.translate(2.2, 1.6);
    this.trace(pts, true);
    c.fillStyle = color;
    c.fill();
    c.restore();
  }
  private hatch(pts: Pt[], gap = 5, angle = -0.85, w = 0.75, alpha = 0.85, cross = false): void {
    const c = this.ctx;
    c.save();
    this.trace(pts, true);
    c.clip();
    c.globalAlpha = alpha;
    c.strokeStyle = INK;
    c.lineWidth = w;
    c.lineCap = "round";
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const R = Math.hypot(x1 - x0, y1 - y0) / 2 + 4;
    const one = (a: number) => {
      const dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
      c.beginPath();
      for (let s = -R; s <= R; s += gap) {
        const px = cx + nx * s, py = cy + ny * s;
        c.moveTo(px - dx * R + this.J() * 0.4, py - dy * R + this.J() * 0.4);
        c.lineTo(px + dx * R + this.J() * 0.4, py + dy * R + this.J() * 0.4);
      }
      c.stroke();
    };
    one(angle);
    if (cross) one(angle + 1.25);
    c.restore();
  }

  /* ---------------- the page ---------------- */

  private draw(now: number): void {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    let still = this.frames[this.cur];
    if (!still) {
      still = this.frames[this.cur] = this.renderStill(this.cur);
      this.scheduleStills();
    }
    c.drawImage(still, 0, 0);
    const k = this.scale * this.dpr;
    c.setTransform(k, 0, 0, k, this.ox * this.dpr, this.oy * this.dpr);
    this.pi = 0;
    this.boil = this.cur + 1;
    this.flap(now);
    this.letter(now);
  }

  /** One boil frame of the still page. Frame i also advances the soldiers and pennants a step. */
  private renderStill(i: number): HTMLCanvasElement {
    const out = document.createElement("canvas");
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const main = this.ctx;
    this.ctx = out.getContext("2d")!;
    this.boil = i + 1;
    this.pi = 0;
    if (this.paper) this.ctx.drawImage(this.paper, 0, 0);
    const k = this.scale * this.dpr;
    this.ctx.setTransform(k, 0, 0, k, this.ox * this.dpr, this.oy * this.dpr);
    this.rays();
    this.cloud(150, 110, 0.9);
    this.cloud(560, 64, 0.7);
    this.cloud(880, 140, 0.6);
    this.hills();
    this.castle(i * 0.7);
    this.river();
    this.road(i);
    this.ground();
    this.reeds();
    this.pillarBox();
    this.ctx = main;
    return out;
  }

  /** Draw the remaining boil frames one at a time while the browser is idle. */
  private scheduleStills(): void {
    if (this.reduced || this.idle || !this.woke) return;
    const missing = this.frames.findIndex((f) => !f);
    if (missing < 0) return;
    const run = () => {
      this.idle = 0;
      if (!this.frames[missing]) this.frames[missing] = this.renderStill(missing);
      this.scheduleStills();
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    this.idle = w.requestIdleCallback ? w.requestIdleCallback(run, { timeout: 2000 }) : window.setTimeout(run, 300);
  }
  private cancelIdle(): void {
    if (!this.idle) return;
    const w = window as Window & { cancelIdleCallback?: (id: number) => void };
    if (w.cancelIdleCallback) w.cancelIdleCallback(this.idle);
    else window.clearTimeout(this.idle);
    this.idle = 0;
  }

  private rays(): void {
    const c = this.ctx;
    const { x0, y0 } = this.view;
    c.save();
    c.globalCompositeOperation = "multiply";
    const sx = Math.min(-30, x0), sy = Math.min(-40, y0);
    for (let i = 0; i < 5; i++) {
      const a0 = 0.32 + i * 0.12;
      const a1 = a0 + 0.045 + (i % 2) * 0.03;
      const L = 1100;
      const g = c.createLinearGradient(sx, sy, sx + Math.cos(a0) * L, sy + Math.sin(a0) * L);
      g.addColorStop(0, "rgba(214,170,80,0.30)");
      g.addColorStop(1, "rgba(214,170,80,0)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(sx + Math.cos(a0) * L, sy + Math.sin(a0) * L);
      c.lineTo(sx + Math.cos(a1) * L, sy + Math.sin(a1) * L);
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  private cloud(x: number, y: number, s: number): void {
    const pts: Pt[] = [[x - 78 * s, y + 8 * s]];
    for (const [bx, by, r] of [[-60, 0, 22], [-32, -16, 26], [0, -24, 30], [34, -14, 24], [60, 0, 18]]) {
      pts.push(...arcPts(x + bx * s, y + by * s, r * s, Math.PI * 1.05, Math.PI * 1.95, 6));
    }
    pts.push([x + 78 * s, y + 8 * s]);
    this.solid(pts, "rgba(250,244,230,0.9)");
    this.ink(pts, false, 1.2);
    this.ink([[x - 78 * s, y + 8 * s], [x + 78 * s, y + 8 * s]], false, 0.8);
    this.hatch([[x - 70 * s, y + 8 * s], [x + 70 * s, y + 8 * s], [x + 50 * s, y - 4 * s], [x - 50 * s, y - 4 * s]], 4, -0.2, 0.6, 0.5);
  }

  private hills(): void {
    const { x0, x1 } = this.view;
    const top: Pt[] = [[Math.min(0, x0) - 10, 312], [0, 318], [90, 300], [170, 306], [520, 296], [640, 284], [760, 298], [880, 290], [960, 300], [Math.max(960, x1) + 10, 306]];
    const poly: Pt[] = [...top, [top[top.length - 1][0], 360], [top[0][0], 360]];
    this.tint(poly, "#9bb48a", 0.35);
    this.ink(top, false, 1.1);
    this.hatch([[520, 300], [640, 288], [760, 302], [760, 330], [520, 330]], 6, -0.5, 0.6, 0.45);
  }

  private pennant(x: number, y: number, t: number): void {
    this.ink([[x, y], [x, y - 12]], false, 1);
    const wv = this.reduced ? 0 : Math.sin(t * 3 + x) * 3;
    const f: Pt[] = [[x, y - 12], [x + 14 + wv, y - 9 + wv * 0.3], [x, y - 6]];
    this.tint(f, RED, 0.9);
    this.ink(f, true, 0.9);
  }

  private tower(cx: number, top: number, bottom: number, w: number, roofH: number, t: number, win = true): void {
    const body = rect(cx - w / 2, top, cx + w / 2, bottom);
    this.solid(body, PAPER);
    this.tint(body, "#e8dcc6", 0.5);
    this.hatch([[cx + w * 0.18, top], [cx + w / 2, top], [cx + w / 2, bottom], [cx + w * 0.18, bottom]], 3.2, -1.2, 0.6, 0.7);
    this.ink(body, true, 1.3);
    const roof: Pt[] = [[cx - w / 2 - 3, top], [cx, top - roofH], [cx + w / 2 + 3, top]];
    this.solid(roof, PAPER);
    this.tint(roof, RED, 0.85);
    this.hatch([[cx, top - roofH], [cx + w / 2 + 3, top], [cx + 2, top]], 2.8, -1.4, 0.6, 0.7);
    this.ink(roof, true, 1.3);
    this.ink([[cx - w / 2 - 3, top + 3], [cx + w / 2 + 3, top + 3]], false, 0.8);
    if (win) for (let y = top + 12; y < bottom - 10; y += 22) this.solid(archPts(cx - 1, y, 5, 9), INK);
    this.pennant(cx, top - roofH, t);
  }

  /** The Queen's castle: our own, after the massing of a crowded storybook castle. */
  private castle(t: number): void {
    const far: Pt[] = [[490, 345], [505, 320], [540, 318], [560, 345]];
    this.tint(far, "#8c7a68", 0.5);
    this.hatch(far, 3.4, -0.7, 0.6, 0.8, true);
    this.ink(far, true, 1.1);
    this.tower(524, 214, 322, 16, 46, t);
    const br = rect(452, 268, 518, 282);
    this.solid(br, PAPER);
    this.ink(br, true, 1);
    for (let x = 462; x < 512; x += 16) this.solid(archPts(x + 4, 272, 8, 10), INK);

    const rock: Pt[] = [[118, 352], [150, 320], [192, 302], [240, 298], [300, 304], [362, 298], [420, 302], [470, 314], [502, 334], [520, 352]];
    this.tint(rock, "#8c7a68", 0.55);
    this.hatch(rock, 3.2, -0.7, 0.6, 0.85, true);
    this.ink(rock, true, 1.4);
    this.ink([[180, 330], [210, 318], [236, 328]], false, 0.8);
    this.ink([[380, 322], [410, 314], [440, 326]], false, 0.8);

    const wall = rect(166, 262, 454, 306);
    this.solid(wall, PAPER);
    this.tint(wall, "#e8dcc6", 0.5);
    this.ink(wall, true, 1.3);
    for (let x = 168; x < 452; x += 12) {
      const cr = rect(x, 255, x + 6, 262);
      this.solid(cr, PAPER);
      this.ink(cr, true, 0.9);
    }
    this.hatch(rect(166, 292, 454, 306), 3.5, -0.8, 0.5, 0.5);
    this.solid(archPts(206, 274, 22, 32), INK);
    this.solid(archPts(300, 268, 28, 38), INK);

    this.tower(170, 210, 306, 30, 54, t);
    this.tower(230, 186, 262, 22, 46, t);

    const keep = rect(248, 150, 336, 262);
    this.solid(keep, PAPER);
    this.tint(keep, "#e8dcc6", 0.5);
    this.hatch([[306, 150], [336, 150], [336, 262], [306, 262]], 3.2, -1.2, 0.6, 0.7);
    this.ink(keep, true, 1.4);
    for (let x = 258; x < 330; x += 16) for (let y = 166; y < 250; y += 26) this.solid(archPts(x + 3, y, 5, 10), INK);
    this.tower(262, 112, 150, 14, 40, t, false);
    this.tower(322, 104, 150, 14, 46, t, false);
    this.tower(292, 88, 150, 22, 66, t, false);
    this.tower(352, 170, 262, 20, 50, t);

    const outer = arcPts(400, 262, 44, Math.PI, Math.PI * 2, 18);
    const inner = arcPts(400, 262, 30, Math.PI * 2, Math.PI, 14);
    const ring: Pt[] = [[356, 306], ...outer, [444, 306], [430, 306], ...inner, [370, 306]];
    this.solid(ring, PAPER);
    this.tint(ring, "#e8dcc6", 0.5);
    const hole: Pt[] = [...arcPts(400, 262, 30, Math.PI, Math.PI * 2, 14), [430, 306], [370, 306]];
    this.tint(hole, "#3b2d25", 0.55);
    this.hatch(hole, 2.6, -0.9, 0.6, 0.9, true);
    this.ink(ring, true, 1.4);
    this.ink(arcPts(400, 262, 37, Math.PI * 1.05, Math.PI * 1.95, 12), false, 0.7);

    this.tower(454, 196, 306, 28, 58, t);
  }

  private roadPts(): Pt[] {
    const y1 = Math.max(600, this.view.y1);
    return [[300, 306], [292, 330], [306, 352], [302, 378], [262, 420], [200, 480], [140, 540], [96, 600], [96 - (y1 - 600) * 0.7, y1]];
  }

  private road(frame: number): void {
    const pts = this.roadPts();
    const L: Pt[] = [];
    const R: Pt[] = [];
    for (let i = 0; i <= 30; i++) {
      const u = i / 30;
      const [x, y] = along(pts, u);
      const w = 3 + u * 34;
      L.push([x - w, y]);
      R.push([x + w, y]);
    }
    this.tint([...L, ...R.slice().reverse()], "#d9c39b", 0.45);
    this.ink(L, false, 1);
    this.ink(R, false, 1);
    // a red line of card soldiers marching down from the gate
    // three frames per soldier spacing, so cycling the frames reads as marching
    const phase = this.reduced ? 0 : (frame * 0.04) / 3;
    for (let u = 0.04 + phase; u < 0.9; u += 0.04) {
      const [x, y] = along(pts, u);
      const s = 0.6 + u * 2.6;
      for (const off of [-0.45, 0.45]) {
        const px = x + off * (3 + u * 34) * 0.6;
        const card = rect(px - 1.6 * s, y - 5 * s, px + 1.6 * s, y);
        this.tint(card, RED, 0.95);
        this.ink(card, true, 0.6);
      }
    }
  }

  private river(): void {
    const { x0, x1 } = this.view;
    const a = Math.floor(Math.min(0, x0) / 120) * 120 - 120;
    const b = Math.ceil(Math.max(960, x1) / 120) * 120 + 120;
    const top: Pt[] = [];
    const bot: Pt[] = [];
    for (let x = a; x <= b; x += 120) {
      const i = Math.round(x / 120);
      top.push([x, 370 + (i % 2 ? -4 : 2)]);
      bot.unshift([x, 402 + (i % 2 ? -4 : 2)]);
    }
    this.tint([...top, ...bot], "#7fa6c9", 0.6);
    this.ink(top, false, 1.1);
    this.ink(bot, false, 1.1);
    const ripples: Pt[][] = [];
    for (let i = 0; i < 40; i++) {
      const x = a + ((i * 97) % (b - a));
      const y = 376 + ((i * 37) % 22);
      ripples.push([[x, y], [x + 14, y - 1], [x + 26, y]]);
    }
    this.inkMany(ripples, 0.7);
    const br: Pt[] = [[262, 404], [262, 380], [342, 376], [342, 400]];
    this.solid(br, PAPER);
    this.tint(br, "#d9c39b", 0.5);
    this.ink(br, true, 1.2);
    this.solid(archPts(302, 386, 30, 18), "rgba(42,33,28,0.85)");
  }

  private ground(): void {
    const { x0, x1, y1 } = this.view;
    const gx0 = Math.min(0, x0) - 10;
    const gx1 = Math.max(960, x1) + 10;
    const gy1 = Math.max(600, y1) + 10;
    this.tint([[gx0, 402], [gx1, 402], [gx1, gy1], [gx0, gy1]], "#a9c08a", 0.32);
    const r = rng(42);
    const span = gx1 - gx0;
    const deep = gy1 - 412;
    const tufts = Math.round((120 * (span * deep)) / (960 * 188));
    const blades: Pt[][] = [];
    for (let i = 0; i < tufts; i++) {
      const x = gx0 + r() * span;
      const y = 412 + r() * deep;
      const h = 5 + Math.min(200, y - 400) * 0.05;
      blades.push([[x, y], [x - 2, y - h]], [[x + 3, y], [x + 4, y - h * 0.8]]);
    }
    this.inkMany(blades, 0.8);
    // flowers: one tinted path per colour, then one ink path for every outline
    const flowers = Math.round(tufts / 4.6);
    const yellow: Pt[][] = [];
    const red: Pt[][] = [];
    for (let i = 0; i < flowers; i++) {
      const x = gx0 + r() * span;
      const y = 430 + r() * (deep - 20);
      const s = 2 + Math.min(200, y - 400) * 0.012;
      (i % 3 === 0 ? yellow : red).push(arcPts(x, y, s, 0, Math.PI * 2, 6));
    }
    const c = this.ctx;
    for (const [set, col] of [[yellow, "#e1b43c"], [red, "#c4473b"]] as const) {
      c.save();
      c.globalAlpha = 0.9;
      c.globalCompositeOperation = "multiply";
      c.translate(2.2, 1.6);
      c.beginPath();
      for (const f of set) f.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.fillStyle = col;
      c.fill();
      c.restore();
    }
    this.inkMany([...yellow, ...red], 0.6);
    this.hatch([[540, 560], [900, 560], [960, 600], [480, 600]], 4, -0.4, 0.6, 0.4);
  }

  private reeds(): void {
    for (const [x, h] of [[566, 70], [578, 92], [590, 64], [822, 84], [836, 60], [846, 96]]) {
      this.ink([[x, 570], [x + 3, 570 - h]], false, 1.1);
      const head = rect(x + 1, 570 - h - 2, x + 6, 570 - h + 14);
      this.tint(head, "#7a5434", 0.9);
      this.ink(head, true, 0.8);
    }
  }

  /** A green hexagonal pillar box, after Penfold's 1866 design. */
  private pillarBox(): void {
    const c = this.ctx;
    const cx = PILLAR.cx;
    const L = cx - 58, FL = cx - 32, FR = cx + 32, R = cx + 58;
    const base = rect(L - 10, 540, R + 10, 576);
    this.solid(base, PAPER);
    this.tint(base, "#1d2a22", 0.9);
    this.hatch(rect(FR + 4, 540, R + 10, 576), 2.6, -1.2, 0.6, 0.8);
    this.ink(base, true, 1.4);
    this.ink([[FL - 4, 540], [FL - 4, 576]], false, 0.8);
    this.ink([[FR + 4, 540], [FR + 4, 576]], false, 0.8);
    const step = rect(L - 5, 528, R + 5, 540);
    this.solid(step, PAPER);
    this.tint(step, "#1d2a22", 0.8);
    this.ink(step, true, 1.2);

    const left: Pt[] = [[L, 230], [FL, 230], [FL, 528], [L, 528]];
    const front = rect(FL, 230, FR, 528);
    const right: Pt[] = [[FR, 230], [R, 230], [R, 528], [FR, 528]];
    for (const f of [left, front, right]) {
      this.solid(f, PAPER);
      this.tint(f, GREEN, 0.92);
    }
    this.hatch(left, 6, -1.3, 0.5, 0.35);
    this.hatch(rect(FR - 10, 230, FR, 528), 3.2, -1.3, 0.5, 0.45);
    this.hatch(right, 2.6, -1.25, 0.6, 0.85, true);
    this.ink(left, true, 1.4);
    this.ink(front, true, 1.4);
    this.ink(right, true, 1.4);
    this.ink([[L, 292], [R, 292]], false, 1.1);
    this.ink([[L, 286], [R, 286]], false, 0.7);
    this.ink([[L, 510], [R, 510]], false, 0.9);
    this.ink(rect(FL + 6, 300, FR - 6, 500), true, 0.8);
    this.solid(rect(cx - 20, PILLAR.slotY - 3, cx + 20, PILLAR.slotY + 4), INK);
    this.ink([[cx - 24, PILLAR.slotY - 6], [cx + 24, PILLAR.slotY - 6]], false, 1.2);

    c.save();
    c.fillStyle = "#e9dcc0";
    c.font = `9px ${this.fell}`;
    c.textAlign = "center";
    c.translate((L + FL) / 2, 268);
    c.scale(0.62, 1);
    c.fillText("POST", 0, 0);
    c.restore();

    // the gold crown over the slot: the house mark, also on the seal and the letter
    const crown: Pt[] = [[cx - 13, 256], [cx - 15, 242], [cx - 7, 249], [cx, 238], [cx + 7, 249], [cx + 15, 242], [cx + 13, 256]];
    this.solid(crown, PAPER);
    this.tint(crown, GOLD, 1);
    this.ink(crown, true, 0.9);
    for (const x of [cx - 15, cx, cx + 15]) {
      const b = arcPts(x, x === cx ? 236 : 240, 2, 0, Math.PI * 2, 6);
      this.solid(b, PAPER);
      this.tint(b, GOLD, 1);
      this.ink(b, true, 0.6);
    }
    const plate = rect(cx - 15, 304, cx + 15, 344);
    this.solid(plate, "#fbf7ee");
    this.ink(plate, true, 0.9);
    for (let y = 312; y < 340; y += 5) this.ink([[cx - 10, y], [cx + (y % 10 ? 6 : 10), y]], false, 0.5);

    // the Queen of Hearts' monogram, in place of a royal cipher
    c.save();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `44px ${this.fell}`;
    c.lineWidth = 2.2;
    c.strokeStyle = INK;
    c.strokeText("♥", cx, 410);
    c.fillStyle = GOLD;
    c.fillText("♥", cx, 410);
    c.font = `italic 17px ${this.fell}`;
    c.lineWidth = 2;
    c.strokeText("Q", cx, 407);
    c.fillStyle = PAPER;
    c.fillText("Q", cx, 407);
    c.restore();

    const rim = rect(L - 12, 216, R + 12, 230);
    this.solid(rim, PAPER);
    this.tint(rim, GREEN, 0.95);
    this.hatch(rect(FR + 6, 216, R + 12, 230), 2.6, -1.2, 0.6, 0.8);
    this.ink(rim, true, 1.3);
    for (let x = L - 8; x <= R + 8; x += 7) {
      const b = arcPts(x, 233, 2.4, 0, Math.PI * 2, 6);
      this.tint(b, GREEN, 1);
      this.ink(b, true, 0.6);
    }
    const roof: Pt[] = [[L - 12, 216], [L - 2, 200], [FL, 186], [cx, 180], [FR, 186], [R + 2, 200], [R + 12, 216]];
    this.solid(roof, PAPER);
    this.tint(roof, GREEN, 0.95);
    this.hatch([[cx + 6, 180], [FR, 186], [R + 2, 200], [R + 12, 216], [cx + 6, 216]], 2.6, -1.1, 0.6, 0.7);
    this.ink(roof, true, 1.4);
    for (const x of [FL, cx, FR]) this.ink([[x, 214], [x + (x - cx) * 0.12, 196], [cx + (x - cx) * 0.3, 184]], false, 0.8);
    for (let x = L - 6; x <= R + 6; x += 12) this.ink(arcPts(x + 6, 216, 6, Math.PI, Math.PI * 2, 6), false, 0.8);
    this.ink([[cx, 180], [cx, 168]], false, 2.4);
    const acorn = arcPts(cx, 158, 8, 0, Math.PI * 2, 14).map(([x, y]): Pt => [x, 158 + (y - 158) * 1.35]);
    this.solid(acorn, PAPER);
    this.tint(acorn, GREEN, 0.95);
    this.hatch(acorn, 2.4, -1.1, 0.5, 0.6);
    this.ink(acorn, true, 1.2);
    this.solid(arcPts(cx, 145, 2.4, 0, Math.PI * 2, 6), INK);
  }

  /** The slot flap kicks up twice (quick rise with a little overshoot, softer fall). */
  private flap(now: number): void {
    const t = now - this.clackAt;
    if (t < 0 || t >= CLACK_MS) return;
    let lift = 0;
    for (const [at, amp] of [[0, 1], [210, 0.7]] as const) {
      const u = (t - at) / 170;
      if (u <= 0 || u >= 1) continue;
      const up = u < 0.35 ? easeOutBack(u / 0.35, 2.2) : 1 - easeInOutCubic((u - 0.35) / 0.65);
      lift = Math.max(lift, up * amp);
    }
    if (lift <= 0.01) return;
    const c = this.ctx;
    const cx = PILLAR.cx;
    const y = PILLAR.slotY - 6;
    // the slot gapes darker behind the lifted flap
    this.solid(rect(cx - 21, y + 2, cx + 21, PILLAR.slotY + 5 + lift * 2), INK);
    // the flap's underside, foreshortened as it swings up from the lip
    const h = 9 * lift;
    const plate: Pt[] = [[cx - 24, y], [cx + 24, y], [cx + 23, y - h], [cx - 23, y - h]];
    this.solid(plate, "#7d241f");
    this.ink(plate, true, 1.1);
    // two comic ticks either side
    c.save();
    c.globalAlpha = Math.min(1, lift * 1.4);
    for (const sx of [-1, 1]) {
      this.ink([[cx + sx * 30, y - 2], [cx + sx * (36 + 4 * lift), y - 7 - 3 * lift]], false, 1.1);
      this.ink([[cx + sx * 31, y + 4], [cx + sx * (39 + 4 * lift), y + 3]], false, 1.1);
    }
    c.restore();
  }

  /** Where the letter is drawn at `env` (design units): position, rotation, scale. */
  private letterPose(e: number): { x: number; y: number; a: number; s: number } {
    const cx = PILLAR.cx;
    const outY = PILLAR.slotY + 26;
    if (e <= POP) {
      // cash from a machine: it shoots out of the slot in one quick burst
      const k = easeOutCubic(e / POP);
      return { x: cx + 6 * k, y: lerp(PILLAR.slotY - 16, outY, k), a: -0.22 * k, s: 0.6 };
    }
    const k = (e - POP) / (1 - POP);
    const LAND = 0.8;
    let y: number, f: number;
    if (k < LAND) {
      // then it just drops: gravity, accelerating all the way down
      f = (k / LAND) ** 2;
      y = lerp(outY, PILLAR.endY, f);
    } else {
      // one small settle bounce on the grass
      f = 1;
      y = PILLAR.endY - Math.sin(((k - LAND) / (1 - LAND)) * Math.PI) * 7;
    }
    return { x: lerp(cx + 6, PILLAR.endX, f), y, a: lerp(-0.22, -0.12, f) + Math.sin(f * Math.PI) * 0.08, s: lerp(0.6, 1, f) };
  }

  /** The visitor picks the letter up: it leaves the grass this frame. Returns where it was, in CSS px. */
  take(): { x: number; y: number; w: number; deg: number } | null {
    const e = clamp01(this.state.env);
    const had = e > 0;
    const p = this.letterPose(had ? e : 1);
    this.reset();
    if (!had) return null;
    return { x: this.ox + p.x * this.scale, y: this.oy + p.y * this.scale, w: 60 * p.s * this.scale, deg: (p.a * 180) / Math.PI };
  }

  /** Hand the letter over (pop then fall), unless it is already on its way or down. */
  drop(delay = 0): void {
    if (this.state.env > 0 || this.tweens.length) return;
    this.tweenEnv(1, DROP_MS, delay);
  }

  /** The letter pops out of the slot, then falls to the foot. */
  private letter(now: number): void {
    const st = this.state;
    if (st.env <= 0) return;
    const c = this.ctx;
    const e = clamp01(st.env);
    const { x, y, a, s } = this.letterPose(e);
    if (e <= POP) {
      // hide what is still inside the box: only below the slot shows
      c.save();
      c.beginPath();
      c.rect(PILLAR.cx - 200, PILLAR.slotY + 1, 400, 1000);
      c.clip();
    }
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.scale(s, s);
    const env = rect(-30, -19, 30, 19);
    this.solid(env, "#fbf5e6");
    this.tint(env, "#efe0c2", 0.5);
    this.ink(env, true, 1.3);
    this.ink([[-30, -19], [0, 2], [30, -19]], false, 1);
    this.solid(arcPts(0, 2, 5.5, 0, Math.PI * 2, 10), "#a3271f");
    c.restore();
    if (e <= POP) c.restore();
    if (st.ready && !this.reduced) {
      const tw = (now / 300) | 0;
      for (const [dx, dy, ph] of [[-44, -20, 0], [40, -26, 1], [44, 18, 2], [-40, 24, 3]]) {
        if ((tw + ph) % 4 === 0) continue;
        const sx = x + dx, sy = y + dy, r = 5;
        this.ink([[sx - r, sy], [sx + r, sy]], false, 1.1);
        this.ink([[sx, sy - r], [sx, sy + r]], false, 1.1);
      }
    }
  }
}

/* ---------------- geometry ---------------- */

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function arcPts(cx: number, cy: number, r: number, a0: number, a1: number, n = 14): Pt[] {
  const o: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return o;
}
function archPts(cx: number, top: number, w: number, h: number): Pt[] {
  const r = w / 2;
  return [[cx - r, top + h], [cx - r, top + r], ...arcPts(cx, top + r, r, Math.PI, Math.PI * 2, 12).slice(1, -1), [cx + r, top + r], [cx + r, top + h]];
}
function along(pts: Pt[], u: number): Pt {
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    lens.push(l);
    total += l;
  }
  let d = u * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i]) {
      const k = d / lens[i];
      return [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)];
    }
    d -= lens[i];
  }
  return pts[pts.length - 1];
}
