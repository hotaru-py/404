"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CARTOON, SPRITES } from "../_counter/game/pixel";
import { ALICE_H, ALICE_W, paintAlice } from "./chute-paper";
import { clamp01, easeInOutCubic, lerp, rng } from "./prologue/timeline";
import paperStyles from "./prologue/prologue.module.css";
import styles from "./eat-me.module.css";

/*
 * Between the GameToy and the Tower of Tea. Alice drops into HOME and keeps
 * falling, out through the bottom of the screen; the screen's pixels pour
 * out after her like sugar and land as ink hatching that draws the tea
 * table. A small cake says EAT ME, and eating it grows her back out of the
 * 8-bit world into pen and ink.
 */

const LINES = {
  land: "She landed on a tea table. On it lay a very small cake, with a label that said EAT ME.",
  grow: "“Curiouser and curiouser!” cried Alice. “Now I’m opening out like the largest telescope that ever was!”",
};
const STEPS = [16, 24, 40, 64, 96, ALICE_H];
const SPRITE_ROLE: Record<string, keyof typeof CARTOON> = { k: "ink", h: "hair", b: "trim", f: "skin", d: "dress", l: "light" };
const INK = "#2a211c";

interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  c: string;
  delay: number;
  landed: boolean;
}

interface Props {
  reduced: boolean;
  onSwap: () => void;
  onDone: () => void;
}

type Phase = "pour" | "land" | "grow" | "out";

function spriteCanvas(name: "alice" | "aliceFall"): HTMLCanvasElement {
  const rows = SPRITES[name];
  const c = document.createElement("canvas");
  c.width = rows[0].length;
  c.height = rows.length;
  const g = c.getContext("2d")!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const role = SPRITE_ROLE[ch];
      if (!role) return;
      g.fillStyle = CARTOON[role];
      g.fillRect(x, y, 1, 1);
    }),
  );
  return c;
}

export default function EatMe({ reduced, onSwap, onDone }: Props) {
  const pour = useRef<HTMLCanvasElement>(null);
  const alice = useRef<HTMLCanvasElement>(null);
  const cake = useRef<HTMLButtonElement>(null);
  const raf = useRef(0);
  const [phase, setPhaseState] = useState<Phase>("pour");
  const phaseRef = useRef<Phase>("pour");
  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const [bites, setBites] = useState(0);

  const art = useMemo(() => {
    if (typeof document === "undefined") return null;
    return { hi: paintAlice(0, false), stand: spriteCanvas("alice"), fall: spriteCanvas("aliceFall") };
  }, []);

  /** Alice at `rows` px of resolution: the sprite at 16, the paper cut-out at full size. */
  const paint = useCallback(
    (rows: number) => {
      const c = alice.current;
      if (!c || !art) return;
      const g = c.getContext("2d")!;
      if (rows <= 16) {
        c.width = art.stand.width;
        c.height = art.stand.height;
        g.imageSmoothingEnabled = false;
        g.drawImage(art.stand, 0, 0);
        return;
      }
      const h = Math.round(rows);
      const w = Math.max(1, Math.round((h * ALICE_W) / ALICE_H));
      c.width = w;
      c.height = h;
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(art.hi, 0, 0, w, h);
    },
    [art],
  );

  /* ---- the pour: the GameToy's pixels fall out of the screen as sugar ---- */
  useEffect(() => {
    void import("./tower-scene").catch(() => {});
    paint(16);
    const cv = pour.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = window.innerWidth;
    const H = window.innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const floor = H * 0.78;

    // Sample the LCD as it looked at the moment she dropped into HOME.
    const grains: Grain[] = [];
    const lcd = document.querySelector<HTMLCanvasElement>('[data-scene="room"] canvas');
    const r = rng(5);
    let box = { x: W / 2 - 120, y: H * 0.3, w: 240, h: 216 };
    if (lcd && lcd.width > 0) {
      const b = lcd.getBoundingClientRect();
      if (b.width > 0) box = { x: b.left, y: b.top, w: b.width, h: b.height };
      try {
        const src = lcd.getContext("2d")?.getImageData(0, 0, lcd.width, lcd.height);
        if (src) {
          const step = Math.max(2, Math.round(lcd.width / 80));
          for (let y = 0; y < lcd.height; y += step)
            for (let x = 0; x < lcd.width; x += step) {
              const i = (y * lcd.width + x) * 4;
              grains.push({
                x: box.x + (x / lcd.width) * box.w,
                y: box.y + (y / lcd.height) * box.h,
                vx: (r() - 0.5) * 60,
                vy: 0,
                c: `rgb(${src.data[i]},${src.data[i + 1]},${src.data[i + 2]})`,
                delay: (1 - y / lcd.height) * 0.6 + r() * 0.25,
                landed: false,
              });
            }
        }
      } catch {
        /* a tainted or missing canvas just means no grains */
      }
    }
    if (!grains.length) {
      for (let i = 0; i < 1800; i++)
        grains.push({ x: box.x + r() * box.w, y: box.y + r() * box.h, vx: (r() - 0.5) * 60, vy: 0, c: CARTOON.bg, delay: r() * 0.8, landed: false });
    }
    const size = Math.max(2, (box.w / 80) * 0.9);
    const hatch: number[] = [];

    if (reduced) {
      raf.current = requestAnimationFrame(() => go("land"));
      return () => cancelAnimationFrame(raf.current);
    }
    const t0 = performance.now();
    let last = t0;
    const frame = (now: number) => {
      const t = (now - t0) / 1000;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      g.clearRect(0, 0, W, H);
      // the ink table, drawn by the sugar as it lands
      g.strokeStyle = INK;
      g.globalAlpha = 0.7;
      g.lineWidth = 0.7;
      g.beginPath();
      for (const x of hatch) {
        g.moveTo(x, floor + 3);
        g.lineTo(x - 9, floor + 15);
      }
      g.stroke();
      g.globalAlpha = 1;
      if (hatch.length > 20) {
        const k = Math.min(1, hatch.length / 200);
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(W * (0.5 - 0.44 * k), floor);
        g.lineTo(W * (0.5 + 0.44 * k), floor);
        g.stroke();
      }
      let airborne = 0;
      for (const p of grains) {
        if (p.landed || t < p.delay) {
          if (!p.landed) {
            g.fillStyle = p.c;
            g.fillRect(p.x, p.y, size, size);
            airborne++;
          }
          continue;
        }
        p.vy += 1500 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y >= floor) {
          p.landed = true;
          // each grain that lands adds one stroke of hatching somewhere along the table's edge
          if (hatch.length < 240) hatch.push(W * 0.08 + r() * W * 0.84);
          continue;
        }
        airborne++;
        // the colour drains to ink on the way down
        const k = clamp01((p.y - box.y - box.h) / (floor - box.y - box.h));
        g.globalAlpha = 1;
        g.fillStyle = k > 0.55 ? INK : p.c;
        g.fillRect(p.x, p.y, size * (1 - k * 0.5), size * (1 - k * 0.5));
      }
      // Alice falls ahead of the sugar
      if (art) {
        const fy = Math.min(floor, box.y + box.h * 0.6 + 0.5 * 1500 * Math.max(0, t - 0.1) ** 2);
        const s = Math.max(3, Math.round(box.w / 160) * 2);
        g.imageSmoothingEnabled = false;
        const landed = fy >= floor;
        const img = landed ? art.stand : art.fall;
        if (!landed || t < 0.9) g.drawImage(img, W * 0.36 - (img.width * s) / 2, fy - img.height * s, img.width * s, img.height * s);
      }
      if (t > 0.9 && phaseRef.current === "pour") go("land");
      if (airborne > 0 || t < 1.6) raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf.current);
  }, [paint, reduced, art]);

  useEffect(() => {
    if (phase !== "land") return;
    const t = window.setTimeout(() => cake.current?.focus({ preventScroll: true }), 500);
    return () => window.clearTimeout(t);
  }, [phase]);

  const finish = useCallback(() => {
    if (phaseRef.current === "out") return;
    go("out");
    onSwap();
    window.setTimeout(onDone, reduced ? 150 : 700);
  }, [onSwap, onDone, reduced]);

  /* ---- eating: three bites, then she grows back into ink ---- */
  const eat = useCallback(() => {
    if (phaseRef.current !== "land") return;
    go("grow");
    if (reduced) {
      paint(ALICE_H);
      window.setTimeout(finish, 1400);
      return;
    }
    const a = alice.current!;
    const t0 = performance.now();
    let step = -1;
    const frame = (now: number) => {
      const t = (now - t0) / 1000;
      setBites(Math.min(3, Math.floor(t / 0.22) + 1));
      const k = clamp01((t - 0.7) / 1.8);
      const e = easeInOutCubic(k);
      const idx = Math.min(STEPS.length - 1, Math.floor(e * STEPS.length));
      if (idx !== step) {
        step = idx;
        paint(STEPS[idx]);
      }
      a.style.transform = `translateX(-50%) scale(${lerp(0.16, 1, e)})`;
      a.style.filter = `grayscale(${e}) contrast(${1 + 0.35 * e}) sepia(${0.15 * e}) drop-shadow(0 8px 8px rgb(0 0 0 / ${0.25 * e}))`;
      if (t < 4.2) raf.current = requestAnimationFrame(frame);
      else finish();
    };
    raf.current = requestAnimationFrame(frame);
  }, [paint, reduced, finish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phaseRef.current !== "land") return;
      if ((e.target as HTMLElement).closest("button, a")) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        eat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [eat]);

  return (
    <div className={styles.root} data-phase={phase}>
      <div className={styles.paper} aria-hidden="true" />
      <canvas ref={pour} className={styles.pour} aria-hidden="true" />

      <div className={styles.set} data-on={phase !== "pour" ? "" : undefined}>
        <div className={styles.aliceSpot}>
          <canvas ref={alice} className={styles.alice} data-pixel={phase === "land" ? "" : undefined} aria-hidden="true" />
        </div>
        <button ref={cake} type="button" className={styles.cake} onClick={eat} disabled={phase !== "land"} aria-label="Eat the little cake marked EAT ME" data-bites={bites}>
          <svg viewBox="0 -30 100 100" aria-hidden="true">
            <ellipse cx="50" cy="60" rx="46" ry="8" fill="#fbf8f0" stroke={INK} strokeWidth="1.4" />
            <path d="M14 56 L14 34 Q50 22 86 34 L86 56 Q50 66 14 56 Z" fill="#f3e3c4" stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M14 34 Q50 46 86 34" fill="none" stroke={INK} strokeWidth="1.2" />
            <g stroke={INK} strokeWidth="0.6" opacity="0.7">
              {Array.from({ length: 12 }, (_, i) => (
                <line key={i} x1={66 + i * 1.8} y1={40} x2={60 + i * 1.8} y2={58} />
              ))}
            </g>
            {/* currants dotted over the icing */}
            <g fill="#3b1f1a">
              {[[30, 33], [42, 30], [56, 31], [68, 34], [36, 38], [62, 38]].map(([x, y]) => (
                <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="1.8" ry="1.2" />
              ))}
            </g>
            {/* the label, on a little pick stuck in the top */}
            <line x1="50" y1="33" x2="50" y2="-2" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
            <g transform="rotate(-4 50 -14)">
              <path d="M22 -26 H78 V-4 H22 Z" fill="#fffaf0" stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
              <text x="50" y="-10.5" textAnchor="middle" className={styles.tag}>
                EAT ME
              </text>
            </g>
          </svg>
        </button>
      </div>

      <p className={styles.say} aria-live="polite" data-on={phase !== "pour" ? "" : undefined}>
        <span className={paperStyles.sheet}>{phase === "grow" || phase === "out" ? LINES.grow : LINES.land}</span>
      </p>
      <p className={styles.hint} data-on={phase === "land" ? "" : undefined} aria-hidden="true">
        Click the cake to eat it
      </p>
    </div>
  );
}
