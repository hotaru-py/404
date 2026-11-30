import { ALICE_FEET, ALICE_H, ALICE_W, paintAlice } from "./chute-paper";

/*
 * Alice as Eat Me leaves her: the painted paper cut-out, printed in ink.
 * Same look as Eat Me's CSS filter, baked once into offscreen canvases.
 */

const FILTER = "grayscale(1) contrast(1.35) sepia(0.15)";

function engrave(src: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = ALICE_W;
  out.height = ALICE_H;
  const g = out.getContext("2d")!;
  if (typeof g.filter === "string") {
    g.filter = FILTER;
    if (g.filter === FILTER) {
      g.drawImage(src, 0, 0);
      g.filter = "none";
      return out;
    }
  }
  // No canvas filters (older Safari): do the same by hand, pixel by pixel.
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, ALICE_W, ALICE_H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    const c = Math.max(0, Math.min(255, (l - 128) * 1.35 + 128));
    // sepia(0.15), applied to a grey
    d[i] = Math.min(255, c * (0.85 + 0.15 * 1.351));
    d[i + 1] = Math.min(255, c * (0.85 + 0.15 * 1.203));
    d[i + 2] = Math.min(255, c * (0.85 + 0.15 * 0.937));
  }
  g.putImageData(img, 0, 0);
  return out;
}

export interface AliceArt {
  stand: HTMLCanvasElement;
  air: HTMLCanvasElement;
}

export function paintInkAlice(): AliceArt {
  return { stand: engrave(paintAlice(0, false)), air: engrave(paintAlice(0.5, false)) };
}

/** World units per cut-out pixel: about a teapot and a cup tall. */
export const ALICE_K = 0.37;
/** Her drawn height above her soles, in world units (top of the head). */
export const ALICE_TALL = ALICE_FEET * ALICE_K * 0.95;

/**
 * Draw her with her soles at (x, y). `sx`/`sy` squash about the feet,
 * `turn` tips her over (radians) about her middle.
 */
export function drawInkAlice(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, sx = 1, sy = 1, turn = 0) {
  ctx.save();
  ctx.translate(x, y);
  if (turn) {
    ctx.translate(0, -ALICE_TALL / 2);
    ctx.rotate(turn);
    ctx.translate(0, ALICE_TALL / 2);
  }
  ctx.scale(sx * ALICE_K, sy * ALICE_K);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, -ALICE_W / 2, -ALICE_FEET);
  ctx.restore();
}
