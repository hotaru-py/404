/*
 * Tiny pixel engine for the GameToy Vivid screen.
 * 160×144 logical pixels, a 3×5 bitmap font, string-grid sprites and a
 * nearest-neighbour affine blit so rotated art stays crisp.
 * All sprites and glyphs are original to this project.
 */

export const W = 160;
export const H = 144;

export type Role =
  | "bg" | "surface" | "ink" | "accent" | "mid" | "light"
  // Alice's own colours, so a palette swap never recolours her dress
  | "hair" | "dress" | "trim" | "skin"
  // fill for the 404 cubbies (the ones named after the URL)
  | "decoy";
export type Palette = Record<Role, string>;

/** Parcel Paper, the brief's palette plus two derived tones for sprites. */
export const PARCEL: Palette = {
  bg: "#fff1cb",
  surface: "#f8c9ba",
  ink: "#592a35",
  accent: "#b87579",
  mid: "#e3a59a",
  light: "#fffaf0",
  hair: "#e9b949",
  dress: "#ffd23f",
  trim: "#3a6fd8",
  skin: "#ffe8d6",
  decoy: "#e3a59a",
};

/** Level 2's Saturday-morning cartoon palette. */
export const CARTOON: Palette = {
  bg: "#9ad1f5",
  surface: "#ffb4c6",
  ink: "#2b2d42",
  accent: "#ef476f",
  mid: "#5fb8e8",
  light: "#fffcf2",
  hair: "#e9a93a",
  dress: "#ffd23f",
  trim: "#3a86ff",
  skin: "#ffe8d6",
  decoy: "#06d6a0",
};

const FONT: Record<string, string> = {
  A: "010101111101101",
  B: "110101110101110",
  C: "011100100100011",
  D: "110101101101110",
  E: "111100110100111",
  F: "111100110100100",
  G: "011100101101011",
  H: "101101111101101",
  I: "111010010010111",
  J: "001001001101010",
  K: "101101110101101",
  L: "100100100100111",
  M: "101111111101101",
  N: "110101101101101",
  O: "010101101101010",
  P: "110101110100100",
  Q: "010101101111011",
  R: "110101110101101",
  S: "011100010001110",
  T: "111010010010010",
  U: "101101101101111",
  V: "101101101101010",
  W: "101101111111101",
  X: "101101010101101",
  Y: "101101010010010",
  Z: "111001010100111",
  "0": "111101101101111",
  "1": "010110010010111",
  "2": "110001010100111",
  "3": "110001010001110",
  "4": "101101111001001",
  "5": "111100110001110",
  "6": "011100111101111",
  "7": "111001010010010",
  "8": "111101111101111",
  "9": "111101111001110",
  "/": "001001010100100",
  ".": "000000000000010",
  ",": "000000000010100",
  "-": "000000111000000",
  "?": "110001010000010",
  "!": "010010010000010",
  ":": "000010000010000",
  " ": "000000000000000",
  "'": "010010000000000",
  "+": "000010111010000",
  _: "000000000000111",
  "&": "010101010101011",
};

/* Sprite grids. Letters map to palette roles (see ROLE_OF); "." is transparent. */
export const SPRITES = {
  // Alice, after Tenniel's drawings (public domain), in his own colouring
  // from The Nursery Alice (1890): yellow dress, blue band and hem, white pinafore.
  alice: [
    "...kkkk...",
    "..khhhhk..",
    ".kbbbbbbk.",
    ".khffffhk.",
    ".khfkfkhk.",
    ".khffffhk.",
    ".khhffhhk.",
    "khhkddkhhk",
    "khkdlldkhk",
    ".kddllddk.",
    ".kdlllldk.",
    "kddllllddk",
    "kbbbbbbbbk",
    "...k..k...",
    "..kk..kk..",
  ],
  aliceFall: [
    "k..kkkk..k",
    "kkkhhhhkkk",
    ".kbbbbbbk.",
    ".khffffhk.",
    ".khfkfkhk.",
    ".khffffhk.",
    ".khhffhhk.",
    "khhkddkhhk",
    "khkdlldkhk",
    ".kddllddk.",
    ".kdlllldk.",
    "kddllllddk",
    "kbbbbbbbbk",
    "..k....k..",
    ".kk....kk.",
  ],
  // The finale's umbrella: scalloped canopy, ribs, and a handle down to Alice's hand.
  umbrella: [
    ".......kkkkkkkk.......",
    ".....kkwwwwwwwwkk.....",
    "...kkwwwkwwwwkwwwkk...",
    "..kwwwwkwwwwwwkwwwwk..",
    ".kwwwwkwwwwwwwwkwwwwk.",
    "kwwwwwkwwwwwwwwkwwwwwk",
    "kkwwkkwwkkwwkkwwkkwwkk",
    "..kk..kk..kk..kk..kk..",
    "..........k...........",
    "..........k...........",
    "..........k...........",
    "..........k...........",
    "..........k...........",
    "..........k...........",
    "..........k...........",
    ".........kk...........",
  ],
  // White Rabbit, the junior rabbit clerk who runs the counter.
  rabbit: [
    "..kk....kk..",
    ".kmk....kmk.",
    ".kmk....kmk.",
    ".kmk....kmk.",
    "..kwwwwwwk..",
    ".kwwwwwwwwk.",
    "kkkkkkkkkkkk",
    ".kllllllllk.",
    ".kllkllkllk.",
    ".kllllllllk.",
    "..kllmmllk..",
    "..kmmmmmmk..",
    ".kmmkmmmmmk.",
    ".kmmkmmwwmk.",
    "..kkkkkkkk..",
    "..kk....kk..",
  ],
  mini: ["kkkkkkk", "kklllkk", "klkwklk", "klllllk", "kkkkkkk"],
  // A jar on the shelf, a nod to the book's falling scene.
  jar: [
    ".kkkkk.",
    "kwwwwwk",
    ".kkkkk.",
    "kmmmmmk",
    "kmllmmk",
    "kmmmmmk",
    ".kkkkk.",
  ],
  seal: [
    "..www..",
    ".wwwww.",
    "wwmwmww",
    "wwwmwww",
    "wwmwmww",
    ".wwwww.",
    "..www..",
  ],
} as const;

export type SpriteName = keyof typeof SPRITES;

const ROLE_OF: Record<string, Role> = {
  k: "ink",
  l: "light",
  m: "mid",
  w: "accent",
  s: "surface",
  p: "bg",
  h: "hair",
  d: "dress",
  b: "trim",
  f: "skin",
};

export interface Gfx {
  ctx: CanvasRenderingContext2D;
  pal: Palette;
  rect(x: number, y: number, w: number, h: number, role: Role): void;
  px(x: number, y: number, role: Role): void;
  sprite(name: SpriteName, x: number, y: number, flip?: boolean): void;
  text(s: string, x: number, y: number, role: Role, scale?: number): void;
  textWidth(s: string, scale?: number): number;
}

export function makeGfx(ctx: CanvasRenderingContext2D, pal: Palette): Gfx {
  const rect: Gfx["rect"] = (x, y, w, h, role) => {
    ctx.fillStyle = pal[role];
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };
  return {
    ctx,
    pal,
    rect,
    px: (x, y, role) => rect(x, y, 1, 1, role),
    sprite(name, x, y, flip = false) {
      const rows = SPRITES[name];
      const ox = Math.round(x);
      const oy = Math.round(y);
      for (let j = 0; j < rows.length; j++) {
        const row = rows[j];
        for (let i = 0; i < row.length; i++) {
          const c = row[flip ? row.length - 1 - i : i];
          if (c === ".") continue;
          ctx.fillStyle = pal[ROLE_OF[c]];
          ctx.fillRect(ox + i, oy + j, 1, 1);
        }
      }
    },
    text(s, x, y, role, scale = 1) {
      const str = s.toUpperCase();
      const ox = Math.round(x);
      const oy = Math.round(y);
      ctx.fillStyle = pal[role];
      for (let n = 0; n < str.length; n++) {
        const g = FONT[str[n]] ?? FONT["?"];
        for (let b = 0; b < 15; b++) {
          if (g[b] !== "1") continue;
          ctx.fillRect(
            ox + (n * 4 + (b % 3)) * scale,
            oy + Math.floor(b / 3) * scale,
            scale,
            scale,
          );
        }
      }
    },
    textWidth: (s, scale = 1) => (s.length * 4 - 1) * scale,
  };
}

/** Wrap text for the 3×5 font into lines of at most `max` characters. */
export function wrapText(s: string, max: number): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const w = word.length > max ? word.slice(0, max - 1) + "-" : word;
    if (!line) line = w;
    else if (line.length + 1 + w.length <= max) line += " " + w;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** 2D context for off-screen buffers that we read back every frame.
 *  Must be the first getContext call on the canvas for the hint to apply. */
export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  return c.getContext("2d", { willReadFrequently: true })!;
}

/**
 * Nearest-neighbour affine blit. The forward matrix [a b; c d] maps the
 * source (about its centre) onto the destination around (cx, cy). Sampling
 * per destination pixel keeps every pixel square, with no smoothing.
 */
export function affineBlit(
  dst: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  cx: number,
  cy: number,
  a: number,
  b: number,
  c: number,
  d: number,
): void {
  const det = a * d - b * c;
  if (Math.abs(det) < 0.02) return;
  const sw = src.width;
  const sh = src.height;
  const hw = sw / 2;
  const hh = sh / 2;
  const s = ctx2d(src).getImageData(0, 0, sw, sh).data;
  const img = dst.getImageData(0, 0, W, H);
  const dd = img.data;
  const ia = d / det,
    ib = -b / det,
    ic = -c / det,
    id = a / det;
  const xs = [-hw, hw, hw, -hw].map(
    (u, i) => a * u + b * [-hh, -hh, hh, hh][i],
  );
  const ys = [-hw, hw, hw, -hw].map(
    (u, i) => c * u + d * [-hh, -hh, hh, hh][i],
  );
  const x0 = Math.max(0, Math.floor(cx + Math.min(...xs)));
  const x1 = Math.min(W - 1, Math.ceil(cx + Math.max(...xs)));
  const y0 = Math.max(0, Math.floor(cy + Math.min(...ys)));
  const y1 = Math.min(H - 1, Math.ceil(cy + Math.max(...ys)));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const X = x + 0.5 - cx;
      const Y = y + 0.5 - cy;
      const u = Math.floor(ia * X + ib * Y + hw);
      const v = Math.floor(ic * X + id * Y + hh);
      if (u < 0 || v < 0 || u >= sw || v >= sh) continue;
      const si = (v * sw + u) * 4;
      if (s[si + 3] < 128) continue;
      const di = (y * W + x) * 4;
      dd[di] = s[si];
      dd[di + 1] = s[si + 1];
      dd[di + 2] = s[si + 2];
      dd[di + 3] = 255;
    }
  }
  dst.putImageData(img, 0, 0);
}
