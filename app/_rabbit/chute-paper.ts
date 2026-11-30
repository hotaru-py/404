/*
 * Paper theatre for level 1: every prop in the well is a flat cut-out painted
 * on a canvas in ink and hand-tint, with a thin white paper border, the way
 * the storybook opening is drawn. Seeded, so the well looks the same each visit.
 */
import * as THREE from "three";

export const INK = "#2a211c";
const BORDER = "#fffaf0";
const YELLOW = "#ffd23f";
const BLUE = "#3d6fb6";
const SKIN = "#f7dcc4";
const HAIR = "#f0c960";
const HAIR_DARK = "#c99a3c";
const RED = "#b8322f";
const GREEN = "#5f7f4f";
const WOOD = "#8b5a36";
const WOOD_DARK = "#5a3720";
const BRASS = "#c8963e";

type G = CanvasRenderingContext2D;
type R = () => number;

export function rng(seed: number): R {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The engraved face (IM Fell English) as the page loaded it, for canvas text. */
export const fell = () => {
  const v = typeof document === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue("--font-fell").trim();
  return `${v || "Georgia"}, Georgia, serif`;
};

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

export function texture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Fill and ink a path in one go. */
function ink(g: G, fill: string | CanvasGradient | null, path: () => void, lw = 3) {
  g.beginPath();
  path();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (lw > 0) {
    g.strokeStyle = INK;
    g.lineWidth = lw;
    g.stroke();
  }
}

/** A stroke with an ink edge either side: arms, legs, sticks. */
function limb(g: G, color: string, w: number, pts: [number, number][]) {
  const run = () => {
    g.beginPath();
    g.moveTo(...pts[0]);
    if (pts.length === 3) g.quadraticCurveTo(...pts[1], ...pts[2]);
    else for (const p of pts.slice(1)) g.lineTo(...p);
  };
  run();
  g.strokeStyle = INK;
  g.lineWidth = w + 4;
  g.stroke();
  run();
  g.strokeStyle = color;
  g.lineWidth = w;
  g.stroke();
}

function grain(g: G, w: number, h: number, r: R, density = 70, alpha = 0.07) {
  const n = (w * h) / density;
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() < 0.55 ? `rgba(42,33,28,${alpha})` : `rgba(255,250,235,${alpha * 1.4})`;
    g.fillRect(r() * w, r() * h, 1 + r() * 1.6, 1 + r() * 1.6);
  }
}

/** Watercolour unevenness: soft blots of warm and cool tint over the painted parts. */
function wash(g: G, w: number, h: number, r: R, n = 6) {
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = (0.2 + r() * 0.4) * Math.max(w, h);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, r() < 0.5 ? "rgba(120,60,20,0.10)" : "rgba(255,245,220,0.12)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }
}

/**
 * Paint something, tint and grain it, then cut it out of paper: a thin white
 * border all round the silhouette. Leave `border` px of margin when painting.
 */
export function cutout(w: number, h: number, paint: (g: G, r: R) => void, seed = 1, border = 5): HTMLCanvasElement {
  const r = rng(seed);
  const art = canvas(w, h);
  const ag = art.getContext("2d")!;
  ag.lineJoin = "round";
  ag.lineCap = "round";
  paint(ag, r);
  ag.globalCompositeOperation = "source-atop";
  wash(ag, w, h, r);
  grain(ag, w, h, r);
  const light = ag.createLinearGradient(0, 0, 0, h);
  light.addColorStop(0, "rgba(255,248,230,0.08)");
  light.addColorStop(1, "rgba(60,30,10,0.12)");
  ag.fillStyle = light;
  ag.fillRect(0, 0, w, h);

  const sil = canvas(w, h);
  const sg = sil.getContext("2d")!;
  sg.drawImage(art, 0, 0);
  sg.globalCompositeOperation = "source-in";
  sg.fillStyle = BORDER;
  sg.fillRect(0, 0, w, h);

  const out = canvas(w, h);
  const og = out.getContext("2d")!;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    og.drawImage(sil, Math.cos(a) * border, Math.sin(a) * border);
  }
  og.drawImage(art, 0, 0);
  return out;
}

/** Shrink a font until the text fits. */
function fitText(g: G, text: string, x: number, y: number, maxW: number, size: number, style = "") {
  let s = size;
  do {
    g.font = `${style} ${s}px ${fell()}`;
    s -= 1;
  } while (g.measureText(text).width > maxW && s > 6);
  g.fillText(text, x, y);
}

/* ------------------------------------------------------------------ Alice */

export const ALICE_W = 256;
export const ALICE_H = 360;
/** Where her shoe soles sit, from the canvas top. */
export const ALICE_FEET = 330;

/**
 * Alice after Tenniel and The Nursery Alice: yellow dress with a blue band,
 * white pinafore, long fair hair, black shoes, the letter under her arm.
 * `flare` 0..1 billows the skirt; `back` paints her from behind.
 */
export function paintAlice(flare: number, back: boolean): HTMLCanvasElement {
  return cutout(
    ALICE_W,
    ALICE_H,
    (g) => {
      const cx = 128;
      const f = flare;
      const letterSide = back ? -1 : 1;
      const freeSide = -letterSide;
      const waistY = 150;
      const hemY = 248 - f * 22;
      const hw = 58 + f * 34;

      const hairEnd = 168 - f * 40;
      const hairW = 40 + f * 18;
      const longHair = () => {
        g.moveTo(cx - 28, 58);
        g.bezierCurveTo(cx - hairW - 8, 84, cx - hairW - 4, hairEnd - 40, cx - hairW + 2, hairEnd);
        g.quadraticCurveTo(cx - hairW / 2, hairEnd + 8, cx - 10, hairEnd - 6);
        g.quadraticCurveTo(cx, hairEnd + 6, cx + 10, hairEnd - 6);
        g.quadraticCurveTo(cx + hairW / 2, hairEnd + 8, cx + hairW - 2, hairEnd);
        g.bezierCurveTo(cx + hairW + 4, hairEnd - 40, cx + hairW + 8, 84, cx + 28, 58);
        g.closePath();
      };
      const strands = () => {
        g.strokeStyle = HAIR_DARK;
        g.lineWidth = 2;
        for (const s of [-1, 1])
          for (let i = 0; i < 3; i++) {
            g.beginPath();
            g.moveTo(cx + s * (14 + i * 8), 70);
            g.quadraticCurveTo(cx + s * (hairW + 2 - i * 6), 110, cx + s * (hairW - 6 - i * 7), hairEnd - 8);
            g.stroke();
          }
      };
      if (!back) ink(g, HAIR, longHair, 3);

      // legs and shoes
      const spread = 4 + f * 16;
      for (const s of [-1, 1]) {
        const fx = cx + s * (10 + spread);
        limb(g, "#f6f1e7", 12, [
          [cx + s * 9, hemY - 20],
          [fx, ALICE_FEET - 10],
        ]);
        ink(g, "#1f1915", () => g.ellipse(fx + s * 3, ALICE_FEET - 6, 12, 7, 0, 0, Math.PI * 2), 2);
      }

      // petticoat lace peeps out when the skirt billows
      if (f > 0) {
        ink(
          g,
          "#fdfaf2",
          () => {
            g.moveTo(cx - hw + 6, hemY - 8);
            for (let i = 0; i < 9; i++) {
              const x0 = cx - hw + 6 + (i * (2 * hw - 12)) / 9;
              const x1 = x0 + (2 * hw - 12) / 9;
              g.quadraticCurveTo((x0 + x1) / 2, hemY + 14, x1, hemY - 8);
            }
            g.lineTo(cx, hemY - 30);
            g.closePath();
          },
          2,
        );
      }

      // the skirt, with its blue hem band
      const hem = (dy: number) => {
        const n = 6;
        for (let i = 0; i < n; i++) {
          const x0 = cx - hw + (i * 2 * hw) / n;
          const x1 = x0 + (2 * hw) / n;
          g.quadraticCurveTo((x0 + x1) / 2, hemY + 10 + dy, x1, hemY + dy);
        }
      };
      const skirt = () => {
        g.moveTo(cx - 26, waistY);
        g.bezierCurveTo(cx - 34, waistY + 40, cx - hw + 6, hemY - 34, cx - hw, hemY);
        hem(0);
        g.bezierCurveTo(cx + hw - 6, hemY - 34, cx + 34, waistY + 40, cx + 26, waistY);
        g.closePath();
      };
      ink(g, YELLOW, skirt, 0);
      g.save();
      g.beginPath();
      skirt();
      g.clip();
      g.beginPath();
      g.moveTo(cx - hw - 4, hemY - 4);
      hem(-4);
      g.strokeStyle = BLUE;
      g.lineWidth = 14;
      g.stroke();
      // folds
      g.strokeStyle = "rgba(160,110,20,0.55)";
      g.lineWidth = 2;
      for (const s of [-0.55, -0.2, 0.2, 0.55]) {
        g.beginPath();
        g.moveTo(cx + s * 40, waistY + 14);
        g.quadraticCurveTo(cx + s * (hw + 10), hemY - 30, cx + s * hw * 1.1, hemY + 4);
        g.stroke();
      }
      g.restore();
      ink(g, null, skirt, 3);

      if (!back) {
        // pinafore apron
        ink(
          g,
          "#fdfaf2",
          () => {
            g.moveTo(cx - 20, waistY + 2);
            g.quadraticCurveTo(cx - 30 - f * 12, hemY - 40, cx - 32 - f * 14, hemY - 18);
            g.quadraticCurveTo(cx, hemY - 6, cx + 32 + f * 14, hemY - 18);
            g.quadraticCurveTo(cx + 30 + f * 12, hemY - 40, cx + 20, waistY + 2);
            g.closePath();
          },
          2.5,
        );
      }

      // the letter, tucked under her arm
      g.save();
      g.translate(cx + letterSide * 42, 146);
      g.rotate(letterSide * -0.25);
      ink(g, "#fbf3e1", () => g.rect(-24, -15, 48, 30), 2.5);
      g.beginPath();
      g.moveTo(-24, -15);
      g.lineTo(0, 2);
      g.lineTo(24, -15);
      g.strokeStyle = INK;
      g.lineWidth = 1.6;
      g.stroke();
      ink(g, "#a3262e", () => g.arc(0, 2, 5, 0, Math.PI * 2), 1.2);
      g.restore();

      // bodice, sleeves, sash
      ink(g, YELLOW, () => {
        g.moveTo(cx - 25, 102);
        g.quadraticCurveTo(cx, 96, cx + 25, 102);
        g.lineTo(cx + 22, waistY + 4);
        g.lineTo(cx - 22, waistY + 4);
        g.closePath();
      });
      if (!back) {
        ink(g, "#fdfaf2", () => g.rect(cx - 13, 112, 26, waistY - 110), 2);
        for (const s of [-1, 1]) limb(g, "#fdfaf2", 4, [[cx + s * 12, 113], [cx + s * 20, 101]]);
      }
      ink(g, BLUE, () => g.rect(cx - 24, waistY - 5, 48, 11), 2.5);
      if (back) {
        // the pinafore's bow
        for (const s of [-1, 1]) {
          ink(g, "#fdfaf2", () => g.ellipse(cx + s * 17, waistY - 2, 15, 9, s * 0.3, 0, Math.PI * 2), 2.5);
          limb(g, "#fdfaf2", 6, [[cx + s * 3, waistY + 2], [cx + s * 14, waistY + 30]]);
        }
        ink(g, "#fdfaf2", () => g.arc(cx, waistY, 6, 0, Math.PI * 2), 2.5);
      }

      // arms: one flung out against the fall, one holding the letter
      const up = f;
      const hand: [number, number] = [cx + freeSide * (48 + up * 30), 178 - up * 104];
      const elbow: [number, number] = [cx + freeSide * (52 + up * 18), 150 - up * 34];
      limb(g, SKIN, 9, [[cx + freeSide * 30, 112], elbow, hand]);
      ink(g, SKIN, () => g.arc(hand[0], hand[1], 6.5, 0, Math.PI * 2), 2.5);
      limb(g, SKIN, 9, [
        [cx + letterSide * 30, 112],
        [cx + letterSide * 46, 128],
        [cx + letterSide * 52, 154],
      ]);
      ink(g, SKIN, () => g.arc(cx + letterSide * 52, 156, 6.5, 0, Math.PI * 2), 2.5);
      for (const s of [-1, 1]) ink(g, YELLOW, () => g.ellipse(cx + s * 27, 110, 15, 13, 0, 0, Math.PI * 2), 2.5);
      for (const s of [-1, 1]) limb(g, BLUE, 3, [[cx + s * 18, 120], [cx + s * 36, 118]]);

      // neck and head
      ink(g, SKIN, () => g.rect(cx - 6, 90, 12, 14), 2.5);
      if (back) {
        ink(g, HAIR, () => g.arc(cx, 70, 30, 0, Math.PI * 2), 3);
        ink(g, HAIR, longHair, 3);
        strands();
      } else {
        ink(g, SKIN, () => g.arc(cx, 72, 27, 0, Math.PI * 2), 3);
        // fringe
        ink(g, HAIR, () => {
          g.arc(cx, 70, 29, Math.PI * 1.02, Math.PI * 1.98);
          g.quadraticCurveTo(cx + 22, 66, cx + 14, 60);
          g.quadraticCurveTo(cx + 6, 66, cx, 58);
          g.quadraticCurveTo(cx - 8, 66, cx - 16, 58);
          g.quadraticCurveTo(cx - 22, 68, cx - 29, 70);
          g.closePath();
        });
        // face: surprised, as one would be
        g.fillStyle = INK;
        for (const s of [-1, 1]) {
          g.beginPath();
          g.arc(cx + s * 9, 78, 2.8, 0, Math.PI * 2);
          g.fill();
          g.beginPath();
          g.arc(cx + s * 9, 72, 5, Math.PI * 1.2, Math.PI * 1.8);
          g.lineWidth = 1.6;
          g.strokeStyle = INK;
          g.stroke();
          g.fillStyle = "rgba(220,90,80,0.35)";
          g.beginPath();
          g.arc(cx + s * 15, 86, 5, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = INK;
        }
        ink(g, "#8c2a2a", () => g.ellipse(cx, 91, 3, 4, 0, 0, Math.PI * 2), 1.5);
      }
      // hairband
      g.beginPath();
      g.arc(cx, 72, 29, Math.PI * 1.12, Math.PI * 1.88);
      g.strokeStyle = INK;
      g.lineWidth = 8;
      g.stroke();
      g.strokeStyle = BLUE;
      g.lineWidth = 5;
      g.stroke();
    },
    back ? 7 : 3,
    6,
  );
}

/* ---------------------------------------------------- the Queen's gardeners */

const PIPS: Record<string, [number, number][]> = {
  "2": [[0.5, 0.2], [0.5, 0.8]],
  "5": [[0.3, 0.2], [0.7, 0.2], [0.5, 0.5], [0.3, 0.8], [0.7, 0.8]],
  "7": [[0.3, 0.2], [0.7, 0.2], [0.5, 0.35], [0.3, 0.5], [0.7, 0.5], [0.3, 0.8], [0.7, 0.8]],
  "9": [[0.3, 0.2], [0.7, 0.2], [0.3, 0.4], [0.7, 0.4], [0.5, 0.5], [0.3, 0.6], [0.7, 0.6], [0.3, 0.8], [0.7, 0.8]],
  "10": [[0.3, 0.2], [0.7, 0.2], [0.5, 0.3], [0.3, 0.4], [0.7, 0.4], [0.3, 0.6], [0.7, 0.6], [0.5, 0.7], [0.3, 0.8], [0.7, 0.8]],
};
export const CARD_W = 256;
export const CARD_H = 384;
/** The card body inside the canvas, in px: the part that can catch Alice. */
export const CARD_BODY = { x: 52, y: 78, w: 152, h: 228 };

export function paintCard(rank: string, suit: string, red: boolean, seed: number): HTMLCanvasElement {
  return cutout(
    CARD_W,
    CARD_H,
    (g) => {
      const { x, y, w, h } = CARD_BODY;
      // thin legs, a paintbrush for the roses, a waving arm
      for (const s of [-1, 1]) {
        limb(g, INK, 4, [[128 + s * 26, y + h - 4], [128 + s * 34, 360]]);
        ink(g, "#1f1915", () => g.ellipse(128 + s * 40, 362, 11, 6, 0, 0, Math.PI * 2), 2);
      }
      limb(g, INK, 4, [[x + 4, 150], [24, 190]]);
      limb(g, "#8b5a36", 5, [[20, 186], [12, 250]]);
      ink(g, RED, () => g.ellipse(12, 256, 5, 9, 0.1, 0, Math.PI * 2), 2);
      limb(g, INK, 4, [[x + w - 4, 150], [236, 116]]);
      ink(g, SKIN, () => g.arc(237, 112, 7, 0, Math.PI * 2), 2);
      // head
      ink(g, SKIN, () => g.arc(128, 50, 25, 0, Math.PI * 2), 3);
      ink(g, red ? "#7a3a22" : "#3b2a20", () => {
        g.arc(128, 48, 26, Math.PI * 1.05, Math.PI * 1.95);
        g.quadraticCurveTo(128, 38, 102, 46);
      });
      g.fillStyle = INK;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(128 + s * 9, 54, 2.6, 0, Math.PI * 2);
        g.fill();
      }
      g.beginPath();
      g.arc(128, 68, 6, Math.PI * 1.15, Math.PI * 1.85);
      g.strokeStyle = INK;
      g.lineWidth = 2;
      g.stroke();
      // the card
      ink(g, "#fffaf0", () => g.roundRect(x, y, w, h, 14), 4);
      g.strokeStyle = "rgba(42,33,28,0.35)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.roundRect(x + 8, y + 8, w - 16, h - 16, 9);
      g.stroke();
      g.fillStyle = red ? RED : INK;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `700 30px ${fell()}`;
      g.fillText(rank, x + 20, y + 24);
      g.save();
      g.translate(x + w - 20, y + h - 24);
      g.rotate(Math.PI);
      g.fillText(rank, 0, 0);
      g.restore();
      g.font = `30px Georgia, serif`;
      for (const [px, py] of PIPS[rank] ?? PIPS["2"]) g.fillText(suit, x + px * w, y + py * h);
    },
    seed,
    5,
  );
}

/* ------------------------------------------------------- marmalade, empty */

export function paintJar(): HTMLCanvasElement {
  return cutout(
    128,
    160,
    (g) => {
      // jar
      const glass = g.createLinearGradient(26, 0, 102, 0);
      glass.addColorStop(0, "#cfe0d6");
      glass.addColorStop(0.35, "#eef5ef");
      glass.addColorStop(1, "#b9cdc2");
      ink(g, glass, () => g.roundRect(24, 40, 80, 110, 16), 3);
      ink(g, null, () => g.ellipse(64, 46, 36, 5, 0, 0, Math.PI * 2), 1.2);
      g.strokeStyle = "rgba(255,255,255,0.9)";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(36, 58);
      g.quadraticCurveTo(32, 100, 37, 138);
      g.stroke();
      // a last orange smear at the bottom: empty, all the same
      g.fillStyle = "rgba(224,123,36,0.35)";
      g.beginPath();
      g.ellipse(64, 141, 30, 4, 0, 0, Math.PI * 2);
      g.fill();
      // paper cover, tied with string
      ink(g, "#fbf3e1", () => {
        g.moveTo(22, 44);
        for (let i = 0; i <= 10; i++) g.lineTo(22 + i * 8.4, i % 2 ? 50 : 42);
        g.lineTo(100, 30);
        g.quadraticCurveTo(64, 18, 28, 30);
        g.closePath();
      }, 2.5);
      g.strokeStyle = "#9a6a43";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(24, 40);
      g.lineTo(104, 40);
      g.stroke();
      // the label
      ink(g, "#fff6e0", () => g.rect(30, 70, 68, 50), 2);
      g.strokeStyle = "#e07b24";
      g.lineWidth = 2.5;
      g.strokeRect(34, 74, 60, 42);
      g.fillStyle = INK;
      g.textAlign = "center";
      g.textBaseline = "middle";
      fitText(g, "ORANGE", 64, 88, 54, 15);
      fitText(g, "MARMALADE", 64, 104, 56, 12);
    },
    11,
    5,
  );
}

/* --------------------------------------------------- shelves and the walls */

function drawBooks(g: G, x0: number, x1: number, base: number, maxH: number, r: R) {
  const tints = [RED, GREEN, BLUE, "#c99a3c", "#7a4e2f", "#6d4a6b", "#2f4a3a"];
  let x = x0;
  while (x < x1 - 12) {
    const bw = Math.min(x1 - x, 12 + r() * (maxH * 0.25));
    const bh = maxH * (0.62 + r() * 0.38);
    const lean = r() < 0.12 && x > x0 + 20 ? -0.18 : 0;
    const col = tints[Math.floor(r() * tints.length)];
    g.save();
    g.translate(x, base);
    g.rotate(lean);
    ink(g, col, () => g.rect(0, -bh, bw, bh), 2);
    g.strokeStyle = "rgba(240,200,110,0.85)";
    g.lineWidth = 1.6;
    for (const yy of [0.18, 0.24, 0.8]) {
      g.beginPath();
      g.moveTo(2, -bh * yy);
      g.lineTo(bw - 2, -bh * yy);
      g.stroke();
    }
    g.restore();
    x += bw + (lean ? 6 : 0);
  }
}

/** A row of books to stand on a shelf. */
export function paintBookRow(seed: number): HTMLCanvasElement {
  return cutout(
    512,
    168,
    (g, r) => {
      drawBooks(g, 10, 360, 160, 130, r);
      // a lying stack and a little globe
      for (let i = 0; i < 3; i++) ink(g, [GREEN, RED, BLUE][i], () => g.rect(372 + i * 4, 140 - i * 16, 70 - i * 8, 16), 2);
      limb(g, BRASS, 4, [[470, 160], [470, 132]]);
      ink(g, "#8fb3a8", () => g.arc(470, 104, 28, 0, Math.PI * 2), 2.5);
      ink(g, "#7fa36a", () => g.ellipse(462, 98, 12, 16, 0.4, 0, Math.PI * 2), 1.5);
      ink(g, BRASS, () => g.ellipse(470, 161, 22, 5, 0, 0, Math.PI * 2), 2);
    },
    seed,
    5,
  );
}

/** The shelf's gift tag: canvas size, and the nail it hangs from (the sprite's pivot). */
export const TAG = { w: 320, h: 224, nailY: 12 };

/** Split a long segment at the hyphen nearest its middle; cut the middle of what still won't fit. */
function tagLines(g: G, text: string, maxW: number): string[] {
  g.font = `italic 46px ${fell()}`;
  if (g.measureText(text).width <= maxW * 1.15) return [text];
  const cuts = [...text.matchAll(/[-_.]/g)].map((m) => m.index! + 1).filter((i) => i > 1 && i < text.length - 1);
  if (!cuts.length) return [text];
  const mid = text.length / 2;
  const at = cuts.reduce((best, i) => (Math.abs(i - mid) < Math.abs(best - mid) ? i : best));
  const rest = text.slice(at);
  g.font = `italic 30px ${fell()}`;
  let second = rest;
  for (let k = 1; k < rest.length / 2 - 2 && g.measureText(second).width > maxW; k++) {
    const h = Math.floor(rest.length / 2);
    second = rest.slice(0, h - k) + "…" + rest.slice(h + k);
  }
  return [text.slice(0, at), second];
}

export function paintTag(text: string): HTMLCanvasElement {
  const { w, h, nailY } = TAG;
  const cx = w / 2;
  return cutout(
    w,
    h,
    (g) => {
      // the string, from the nail down to the eyelet
      limb(g, "#9a6a43", 2, [[cx, nailY], [cx - 3, 44], [cx, 74]]);
      // the gift tag: top corners clipped, hanging level from its eyelet
      ink(g, "#fbf3e1", () => {
        g.moveTo(cx - 92, 58);
        g.lineTo(cx + 92, 58);
        g.lineTo(cx + 140, 98);
        g.lineTo(cx + 140, 212);
        g.lineTo(cx - 140, 212);
        g.lineTo(cx - 140, 98);
        g.closePath();
      }, 3);
      ink(g, "#e9dcc0", () => g.arc(cx, 78, 7, 0, Math.PI * 2), 2);
      // the nail's head, hammered into the shelf
      const brass = g.createRadialGradient(cx - 2, nailY - 3, 1, cx, nailY, 9);
      brass.addColorStop(0, "#f6dc8a");
      brass.addColorStop(1, "#8a6420");
      ink(g, brass, () => g.arc(cx, nailY, 8, 0, Math.PI * 2), 2);
      g.fillStyle = INK;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const lines = tagLines(g, text, 248);
      if (lines.length === 1) fitText(g, lines[0], cx, 152, 252, 46, "italic");
      else {
        fitText(g, lines[0], cx, 128, 252, 34, "italic");
        fitText(g, lines[1], cx, 174, 252, 34, "italic");
      }
    },
    5,
    5,
  );
}

export const DECOR = ["bookcase", "cupboard", "picture", "map", "portrait"] as const;
export type DecorKind = (typeof DECOR)[number];
export const DECOR_SIZE: Record<DecorKind, [number, number, number, number]> = {
  // canvas w, h, world w, world h
  bookcase: [256, 320, 1.15, 1.44],
  cupboard: [224, 300, 1.0, 1.34],
  picture: [220, 200, 0.86, 0.78],
  map: [240, 220, 0.98, 0.9],
  portrait: [176, 220, 0.62, 0.78],
};

function peg(g: G, x: number, y: number, x0: number, x1: number, yy: number) {
  g.strokeStyle = "#6b4a2b";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x0, yy);
  g.lineTo(x, y);
  g.lineTo(x1, yy);
  g.stroke();
  ink(g, "#5a3720", () => g.arc(x, y, 6, 0, Math.PI * 2), 2);
}

export function paintDecor(kind: DecorKind): HTMLCanvasElement {
  const [w, h] = DECOR_SIZE[kind];
  return cutout(
    w,
    h,
    (g, r) => {
      if (kind === "bookcase") {
        ink(g, WOOD, () => g.rect(10, 14, w - 20, h - 22), 3);
        ink(g, "#3c2618", () => g.rect(24, 30, w - 48, h - 52), 2);
        for (let i = 0; i < 3; i++) {
          const base = 30 + ((i + 1) * (h - 52)) / 3;
          drawBooks(g, 26, w - 26, base - 4, (h - 52) / 3 - 14, r);
          ink(g, WOOD, () => g.rect(20, base - 4, w - 40, 9), 2);
        }
        ink(g, WOOD_DARK, () => g.rect(6, 8, w - 12, 14), 2.5);
      } else if (kind === "cupboard") {
        ink(g, WOOD_DARK, () => g.rect(8, 8, w - 16, 18), 2.5);
        ink(g, WOOD, () => g.rect(14, 24, w - 28, h - 34), 3);
        // right door shut, left door ajar on a shelf of jars
        ink(g, "#2e1d12", () => g.rect(24, 36, w / 2 - 28, h - 58), 2);
        for (const sy of [110, 190]) {
          ink(g, WOOD, () => g.rect(26, sy, w / 2 - 32, 6), 1.5);
          for (let j = 0; j < 3; j++) ink(g, ["#e0a04a", "#d9e6dc", "#b8443a"][j], () => g.roundRect(32 + j * 22, sy - 26, 16, 26, 4), 1.5);
        }
        ink(g, "#9a6a43", () => {
          g.moveTo(24, 36);
          g.lineTo(2, 28);
          g.lineTo(2, h - 10);
          g.lineTo(24, h - 22);
          g.closePath();
        }, 2.5);
        ink(g, "#9a6a43", () => g.rect(w / 2, 36, w / 2 - 24, h - 58), 2.5);
        g.strokeStyle = "rgba(42,33,28,0.5)";
        g.lineWidth = 1.5;
        g.strokeRect(w / 2 + 10, 50, w / 2 - 44, h - 90);
        ink(g, BRASS, () => g.arc(w / 2 + 12, h / 2, 5, 0, Math.PI * 2), 1.5);
      } else if (kind === "picture" || kind === "portrait") {
        const oval = kind === "portrait";
        peg(g, w / 2, 14, 30, w - 30, oval ? 62 : 56);
        const fx = 14;
        const fy = oval ? 40 : 52;
        const fw = w - 28;
        const fh = h - fy - 10;
        const frame = () => (oval ? g.ellipse(w / 2, fy + fh / 2, fw / 2, fh / 2, 0, 0, Math.PI * 2) : g.rect(fx, fy, fw, fh));
        ink(g, BRASS, frame, 3);
        g.save();
        g.beginPath();
        if (oval) g.ellipse(w / 2, fy + fh / 2, fw / 2 - 12, fh / 2 - 12, 0, 0, Math.PI * 2);
        else g.rect(fx + 12, fy + 12, fw - 24, fh - 24);
        g.clip();
        if (oval) {
          // Dinah, who will miss her very much to-night
          g.fillStyle = "#4f6b4a";
          g.fillRect(0, 0, w, h);
          const cx = w / 2;
          const cy = fy + fh / 2 + 10;
          ink(g, "#c98b4a", () => {
            g.moveTo(cx - 34, cy - 12);
            g.lineTo(cx - 30, cy - 52);
            g.lineTo(cx - 10, cy - 32);
            g.lineTo(cx + 10, cy - 32);
            g.lineTo(cx + 30, cy - 52);
            g.lineTo(cx + 34, cy - 12);
            g.quadraticCurveTo(cx + 38, cy + 30, cx, cy + 32);
            g.quadraticCurveTo(cx - 38, cy + 30, cx - 34, cy - 12);
          }, 2.5);
          ink(g, "#e9d47a", () => g.ellipse(cx - 13, cy - 8, 6, 4, 0, 0, Math.PI * 2), 1.5);
          ink(g, "#e9d47a", () => g.ellipse(cx + 13, cy - 8, 6, 4, 0, 0, Math.PI * 2), 1.5);
          ink(g, "#d77a7a", () => g.arc(cx, cy + 6, 3, 0, Math.PI * 2), 1.2);
          g.strokeStyle = INK;
          g.lineWidth = 1.2;
          for (const s of [-1, 1])
            for (let k = 0; k < 2; k++) {
              g.beginPath();
              g.moveTo(cx + s * 6, cy + 10 + k * 4);
              g.lineTo(cx + s * 34, cy + 6 + k * 8);
              g.stroke();
            }
        } else {
          const sky = g.createLinearGradient(0, fy, 0, fy + fh);
          sky.addColorStop(0, "#bcd3d6");
          sky.addColorStop(1, "#efe3c4");
          g.fillStyle = sky;
          g.fillRect(0, 0, w, h);
          ink(g, "#8fb06e", () => {
            g.moveTo(0, fy + fh * 0.7);
            g.quadraticCurveTo(w * 0.3, fy + fh * 0.45, w * 0.6, fy + fh * 0.68);
            g.quadraticCurveTo(w * 0.8, fy + fh * 0.55, w, fy + fh * 0.62);
            g.lineTo(w, h);
            g.lineTo(0, h);
          }, 2);
          ink(g, GREEN, () => g.arc(w * 0.68, fy + fh * 0.42, 18, 0, Math.PI * 2), 2);
          limb(g, "#6b4a2b", 4, [[w * 0.68, fy + fh * 0.5], [w * 0.68, fy + fh * 0.64]]);
          // a white rabbit, in a hurry
          ink(g, "#fffaf0", () => g.ellipse(w * 0.32, fy + fh * 0.62, 7, 5, 0, 0, Math.PI * 2), 1.2);
          ink(g, "#fffaf0", () => g.ellipse(w * 0.3, fy + fh * 0.54, 2, 5, -0.3, 0, Math.PI * 2), 1);
        }
        g.restore();
        ink(g, null, frame, 3);
        if (!oval) ink(g, null, () => g.rect(fx + 12, fy + 12, fw - 24, fh - 24), 2);
      } else {
        // a map of the Antipathies, curling at the corners
        peg(g, w / 2, 12, 40, w - 40, 44);
        ink(g, "#ecdcb0", () => {
          g.moveTo(16, 40);
          g.quadraticCurveTo(w / 2, 34, w - 16, 42);
          g.quadraticCurveTo(w - 10, h / 2, w - 18, h - 18);
          g.quadraticCurveTo(w / 2, h - 10, 18, h - 16);
          g.quadraticCurveTo(10, h / 2, 16, 40);
        }, 3);
        ink(g, "#d9c08a", () => {
          g.moveTo(w - 18, h - 18);
          g.lineTo(w - 40, h - 14);
          g.lineTo(w - 22, h - 40);
          g.closePath();
        }, 2);
        ink(g, "rgba(95,127,79,0.35)", () => {
          g.moveTo(40, 90);
          g.bezierCurveTo(70, 60, 110, 80, 120, 110);
          g.bezierCurveTo(130, 150, 80, 170, 60, 150);
          g.bezierCurveTo(30, 130, 30, 110, 40, 90);
        }, 2);
        ink(g, "rgba(95,127,79,0.35)", () => g.ellipse(170, 150, 30, 20, 0.4, 0, Math.PI * 2), 2);
        g.setLineDash([4, 5]);
        g.strokeStyle = RED;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(90, 115);
        g.quadraticCurveTo(140, 90, 168, 148);
        g.stroke();
        g.setLineDash([]);
        // compass rose
        g.strokeStyle = INK;
        g.lineWidth = 1.5;
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          g.beginPath();
          g.moveTo(190, 86);
          g.lineTo(190 + Math.cos(a) * 18, 86 + Math.sin(a) * 18);
          g.stroke();
        }
        g.fillStyle = INK;
        g.textAlign = "center";
        g.textBaseline = "middle";
        fitText(g, "THE ANTIPATHIES", w / 2, 62, w - 60, 16);
      }
    },
    kind.length * 7,
    5,
  );
}

/** An oil lamp hanging from a peg. The flame sits at FLAME on the canvas. */
export const LAMP = { w: 96, h: 176, flameY: 96 };
export function paintLamp(): HTMLCanvasElement {
  return cutout(
    LAMP.w,
    LAMP.h,
    (g) => {
      ink(g, "#5a3720", () => g.arc(48, 10, 6, 0, Math.PI * 2), 2);
      limb(g, "#4a3a30", 2, [[48, 14], [48, 46]]);
      ink(g, BRASS, () => {
        g.moveTo(30, 58);
        g.lineTo(66, 58);
        g.lineTo(56, 46);
        g.lineTo(40, 46);
        g.closePath();
      }, 2.5);
      // glass chimney, lit from inside
      const lit = g.createRadialGradient(48, LAMP.flameY, 2, 48, LAMP.flameY, 34);
      lit.addColorStop(0, "#fff6c8");
      lit.addColorStop(1, "#f2c776");
      ink(g, lit, () => {
        g.moveTo(38, 58);
        g.quadraticCurveTo(22, 96, 34, 124);
        g.lineTo(62, 124);
        g.quadraticCurveTo(74, 96, 58, 58);
        g.closePath();
      }, 2.5);
      ink(g, BRASS, () => g.roundRect(26, 122, 44, 14, 4), 2.5);
      ink(g, "#a8742e", () => {
        g.moveTo(30, 136);
        g.quadraticCurveTo(18, 156, 48, 166);
        g.quadraticCurveTo(78, 156, 66, 136);
        g.closePath();
      }, 2.5);
    },
    17,
    4,
  );
}

export function paintFlame(): HTMLCanvasElement {
  const c = canvas(64, 64);
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 34, 0, 32, 34, 32);
  gr.addColorStop(0, "rgba(255,250,220,1)");
  gr.addColorStop(0.18, "rgba(255,214,120,0.9)");
  gr.addColorStop(0.5, "rgba(255,150,60,0.25)");
  gr.addColorStop(1, "rgba(255,120,40,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/** Tileable earth for the walls of the well. */
export function paintEarth(dark = false): HTMLCanvasElement {
  const w = 512;
  const h = 512;
  const c = canvas(w, h);
  const g = c.getContext("2d")!;
  const r = rng(dark ? 41 : 29);
  g.fillStyle = dark ? "#3b281b" : "#6e4a30";
  g.fillRect(0, 0, w, h);
  // strata, periodic so the tile repeats cleanly
  const bands = ["#7d5536", "#5e3e28", "#8a6240", "#664530", "#4f3424"];
  for (let i = 0; i < 9; i++) {
    const y0 = (i / 9) * h + r() * 20;
    const amp = 6 + r() * 10;
    const k = 1 + Math.floor(r() * 3);
    const ph = r() * 6;
    const th = 14 + r() * 30;
    g.fillStyle = bands[i % bands.length];
    g.globalAlpha = dark ? 0.35 : 0.55;
    g.beginPath();
    for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 + Math.sin((x / w) * Math.PI * 2 * k + ph) * amp);
    for (let x = w; x >= 0; x -= 8) g.lineTo(x, y0 + th + Math.sin((x / w) * Math.PI * 2 * k + ph + 1) * amp);
    g.fill();
  }
  g.globalAlpha = 1;
  // pebbles and roots, wrapped round the tile edges
  const wrap = (fn: (ox: number, oy: number) => void) => {
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) fn(ox, oy);
  };
  for (let i = 0; i < 70; i++) {
    const x = r() * w;
    const y = r() * h;
    const rx = 3 + r() * 9;
    const ry = rx * (0.5 + r() * 0.4);
    const col = ["#a58a6a", "#8d7357", "#c2a684", "#5b4634"][Math.floor(r() * 4)];
    const rot = r() * 3;
    wrap((ox, oy) => {
      g.beginPath();
      g.ellipse(x + ox, y + oy, rx, ry, rot, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
      g.strokeStyle = "rgba(42,33,28,0.6)";
      g.lineWidth = 1.4;
      g.stroke();
    });
  }
  for (let i = 0; i < 9; i++) {
    const x = r() * w;
    const y = r() * h;
    const len = 60 + r() * 120;
    const bend = (r() - 0.5) * 60;
    wrap((ox, oy) => {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.quadraticCurveTo(x + ox + bend, y + oy + len / 2, x + ox + bend * 0.3, y + oy + len);
      g.strokeStyle = "rgba(42,28,18,0.75)";
      g.lineWidth = 2 + r() * 2;
      g.stroke();
    });
  }
  grain(g, w, h, r, 30, 0.08);
  return c;
}

/**
 * The left-hand wing of the paper stage: earth with a torn, white-edged
 * inner edge. Mirror it for the right. Tiles vertically.
 */
export function paintWing(): HTMLCanvasElement {
  const w = 256;
  const h = 512;
  const earth = paintEarth(true);
  const c = canvas(w, h);
  const g = c.getContext("2d")!;
  const edge = (y: number) =>
    w - 34 + Math.sin((y / h) * Math.PI * 2 * 2) * 5 + Math.sin((y / h) * Math.PI * 2 * 5 + 1) * 3 + Math.sin((y / h) * Math.PI * 2 * 13 + 2) * 2;
  const outline = () => {
    g.beginPath();
    g.moveTo(0, -2);
    for (let y = -2; y <= h + 2; y += 4) g.lineTo(edge(y), y);
    g.lineTo(0, h + 2);
    g.closePath();
  };
  outline();
  g.save();
  g.clip();
  g.drawImage(earth, 0, 0, w, h, 0, 0, w, h);
  const shade = g.createLinearGradient(0, 0, w, 0);
  shade.addColorStop(0, "rgba(10,6,4,0.55)");
  shade.addColorStop(1, "rgba(10,6,4,0)");
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  g.restore();
  // the paper edge: a white rim and a hairline of ink just outside it
  g.beginPath();
  for (let y = -2; y <= h + 2; y += 4) g.lineTo(edge(y), y);
  g.strokeStyle = "rgba(42,33,28,0.8)";
  g.lineWidth = 9;
  g.stroke();
  g.strokeStyle = BORDER;
  g.lineWidth = 6;
  g.stroke();
  return c;
}

/** Wood for the shelf planks. */
export function paintWood(): HTMLCanvasElement {
  const c = canvas(256, 64);
  const g = c.getContext("2d")!;
  const r = rng(5);
  g.fillStyle = WOOD;
  g.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 10; i++) {
    const y = r() * 64;
    g.beginPath();
    for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin(x / 30 + i) * 3);
    g.strokeStyle = `rgba(60,34,18,${0.25 + r() * 0.3})`;
    g.lineWidth = 1 + r() * 2;
    g.stroke();
  }
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.strokeRect(2, 2, 252, 60);
  grain(g, 256, 64, r, 30, 0.08);
  return c;
}

/** "Thump! thump!": the heap of sticks and dry leaves at the bottom. */
export function paintHeap(): HTMLCanvasElement {
  return cutout(
    512,
    220,
    (g, r) => {
      ink(g, "#5e3f24", () => {
        g.moveTo(14, 214);
        g.bezierCurveTo(60, 120, 150, 70, 256, 66);
        g.bezierCurveTo(362, 70, 452, 120, 498, 214);
        g.closePath();
      }, 3);
      const leafCols = ["#c9782f", "#b5542c", "#d9a441", "#8a5a2b", "#a8452a", "#c99a3c"];
      for (let i = 0; i < 150; i++) {
        const t = r();
        const x = 30 + t * 452;
        const top = 214 - Math.sin(t * Math.PI) * 146;
        const y = top + 8 + r() * (214 - top - 8);
        if (r() < 0.2) {
          const a = r() * Math.PI;
          const l = 20 + r() * 30;
          limb(g, "#6b4a2b", 3, [[x - Math.cos(a) * l, y - Math.sin(a) * l * 0.4], [x + Math.cos(a) * l, y + Math.sin(a) * l * 0.4]]);
        } else drawLeaf(g, x, y, 8 + r() * 8, r() * 6, leafCols[Math.floor(r() * leafCols.length)]);
      }
      // a few sticks poking out of the top
      limb(g, "#6b4a2b", 4, [[180, 96], [150, 40]]);
      limb(g, "#6b4a2b", 3, [[330, 92], [372, 50]]);
      limb(g, "#6b4a2b", 3, [[260, 74], [266, 34]]);
    },
    23,
    6,
  );
}

function drawLeaf(g: G, x: number, y: number, s: number, rot: number, col: string) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  ink(g, col, () => {
    g.moveTo(-s, 0);
    g.quadraticCurveTo(0, -s * 0.7, s, 0);
    g.quadraticCurveTo(0, s * 0.7, -s, 0);
  }, 1.5);
  g.beginPath();
  g.moveTo(-s, 0);
  g.lineTo(s, 0);
  g.strokeStyle = "rgba(42,33,28,0.6)";
  g.lineWidth = 1;
  g.stroke();
  g.restore();
}

export function paintLeaf(): HTMLCanvasElement {
  return cutout(64, 64, (g) => drawLeaf(g, 32, 32, 22, 0.5, "#c9782f"), 31, 3);
}

