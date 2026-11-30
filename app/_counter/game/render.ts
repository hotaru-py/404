import { affineBlit, ctx2d, H, makeCanvas, makeGfx, W, wrapText, type Gfx, type Palette } from "./pixel";
import { OUTER_WALLS, ROOM, toScreen, type GameState, type Level } from "./room";
import { SPEAKER_NAME, type Line } from "./lines";

/** Where the room's centre sits on the 160×144 screen. */
export const ROOM_CX = 80;
export const ROOM_CY = 56;

const BOX_Y = 113;
const CHARS = 33;
export const TYPE_SPEED = 45; // characters per second

export interface DialogView {
  line: Line | null;
  shown: number;
  more: boolean;
}

export interface FrameView {
  clock: number;
  reduced: boolean;
  /** Seconds since the delivery finished settling, or null. */
  wonFor: number | null;
}

/* Background envelopes drifting upward: it reads as a slow fall. */
const DRIFT = [
  [8, 10, 0], [146, 30, 40], [20, 70, 85], [138, 92, 20], [6, 104, 60], [150, 4, 100],
] as const;

export class Renderer {
  private readonly room = makeCanvas(ROOM, ROOM);
  private readonly stamp = makeCanvas(66, 32);
  private level: Level | null = null;

  constructor(private readonly pal: Palette) {
    this.paintStamp();
  }

  setLevel(level: Level): void {
    this.level = level;
    this.paintRoom(level);
  }

  draw(g: Gfx, s: GameState, d: DialogView, f: FrameView): void {
    if (s.level !== this.level) this.setLevel(s.level);
    const t = f.reduced ? 0 : f.clock;
    this.paintBackdrop(g, t);

    const c = Math.cos(s.theta);
    const sn = Math.sin(s.theta);
    affineBlit(g.ctx, this.room, ROOM_CX, ROOM_CY, c, -sn, sn, c);

    // Labels are drawn upright after the room turns, so the 3×5 letters
    // never get sheared by the rotation.
    for (const cub of s.level.cubbies) {
      const p = toScreen(s, cub.x + cub.w / 2, cub.y + cub.h / 2, ROOM_CX, ROOM_CY);
      const w = g.textWidth(cub.label);
      const x = Math.round(p.x - w / 2);
      const y = Math.round(p.y - 3);
      // HOME wears the warm pink with a red label; the 404 cubbies wear green with dark labels.
      g.rect(x - 1, y - 1, w + 2, 7, cub.kind === "home" ? "light" : "ink");
      g.text(cub.label, x, y, cub.kind === "home" ? "accent" : "light");
    }

    // Alice stays upright in the world, whatever the room is doing.
    const a = toScreen(s, s.alice.x, s.alice.y, ROOM_CX, ROOM_CY);
    const worldVx = c * s.alice.vx - sn * s.alice.vy;
    g.sprite(s.grounded ? "alice" : "aliceFall", a.x - 5, a.y - 8, worldVx < -3);

    if (s.phase === "play" && !s.turnedOnce && Math.floor(f.clock * 1.6) % 2 === 0) {
      g.rect(3, 3, 31, 9, "ink");
      g.text("TURN!", 6, 5, "light");
    }

    if (f.wonFor !== null) this.drawStamp(g, f);
    this.drawDialog(g, d, f.clock);
  }

  private paintBackdrop(g: Gfx, t: number): void {
    g.rect(0, 0, W, H, "bg");
    for (let y = 1; y < BOX_Y; y += 6) {
      for (let x = (y / 6) % 2 < 1 ? 1 : 4; x < W; x += 6) g.px(x, y, "mid");
    }
    for (const [x, y0, phase] of DRIFT) {
      const y = ((((y0 - t * 7 + phase) % 124) + 124) % 124) - 10;
      g.sprite("mini", x, y);
    }
  }

  private paintRoom(level: Level): void {
    const ctx = ctx2d(this.room);
    ctx.clearRect(0, 0, ROOM, ROOM);
    const g = makeGfx(ctx, this.pal);
    g.rect(0, 0, ROOM, ROOM, "light");
    // faint wallpaper stripes so the rotation reads clearly
    for (let x = 7; x < ROOM - 2; x += 8) g.rect(x, 2, 1, ROOM - 4, "bg");
    for (const c of level.cubbies) g.rect(c.x, c.y, c.w, c.h, c.kind === "home" ? "surface" : "decoy");
    for (const r of [...OUTER_WALLS, ...level.planks]) g.rect(r.x, r.y, r.w, r.h, "ink");
  }

  private paintStamp(): void {
    const ctx = ctx2d(this.stamp);
    const g = makeGfx(ctx, this.pal);
    const w = this.stamp.width;
    const h = this.stamp.height;
    g.rect(0, 0, w, h, "light");
    for (let x = 1; x < w; x += 3) {
      ctx.clearRect(x, 0, 1, 1);
      ctx.clearRect(x, h - 1, 1, 1);
    }
    for (let y = 1; y < h; y += 3) {
      ctx.clearRect(0, y, 1, 1);
      ctx.clearRect(w - 1, y, 1, 1);
    }
    g.rect(3, 3, w - 6, 1, "accent");
    g.rect(3, h - 4, w - 6, 1, "accent");
    g.rect(3, 3, 1, h - 6, "accent");
    g.rect(w - 4, 3, 1, h - 6, "accent");
    g.text("DELIVERED", (w - g.textWidth("DELIVERED")) / 2, 7, "accent");
    g.text("HOME", (w - g.textWidth("HOME", 2)) / 2, 15, "ink", 2);
  }

  private drawStamp(g: Gfx, f: FrameView): void {
    const k = f.wonFor ?? 0;
    const scale = f.reduced ? 1 : k < 0.08 ? 3 : k < 0.16 ? 2 : 1;
    const w = this.stamp.width * scale;
    const h = this.stamp.height * scale;
    g.ctx.imageSmoothingEnabled = false;
    g.ctx.drawImage(this.stamp, Math.round(ROOM_CX - w / 2), Math.round(ROOM_CY - h / 2), w, h);
  }

  private drawDialog(g: Gfx, d: DialogView, clock: number): void {
    g.rect(1, BOX_Y, W - 2, 30, "ink");
    g.rect(2, BOX_Y + 1, W - 4, 28, "light");
    if (!d.line) return;
    g.rect(4, BOX_Y + 3, 16, 24, "surface");
    if (d.line.who === "alice") g.sprite("alice", 7, BOX_Y + 8);
    else g.sprite("rabbit", 6, BOX_Y + 6);
    g.text(SPEAKER_NAME[d.line.who], 23, BOX_Y + 3, "accent");
    let left = d.shown;
    wrapText(d.line.text, CHARS)
      .slice(0, 3)
      .forEach((ln, i) => {
        if (left <= 0) return;
        g.text(ln.slice(0, left), 23, BOX_Y + 10 + i * 6, "ink");
        left -= ln.length + 1;
      });
    if (d.more && left > 0 && Math.floor(clock * 2.5) % 2 === 0) {
      g.rect(W - 9, BOX_Y + 24, 5, 1, "ink");
      g.rect(W - 8, BOX_Y + 25, 3, 1, "ink");
      g.px(W - 7, BOX_Y + 26, "ink");
    }
  }
}

export { H, W };
