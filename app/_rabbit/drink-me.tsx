"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CARTOON, SPRITES } from "../_counter/game/pixel";
import { ALICE_FEET, ALICE_H, ALICE_W, paintAlice } from "./chute-paper";
import { clamp01, easeInCubic, easeInOutCubic, easeOutBack, lerp, rng } from "./prologue/timeline";
import paperStyles from "./prologue/prologue.module.css";
import styles from "./drink-me.module.css";

/*
 * Between the rabbit hole and the GameToy: Alice lands beside a little glass
 * table with a bottle labelled DRINK ME. Drinking it shrinks her like a
 * telescope; her paper cut-out drops in resolution (64 px, 40, 24, 16) down to
 * the 10 x 15 sprite, and she falls into the handheld's screen.
 */

const LINES = {
  find: "On a little glass table stood a bottle, labelled DRINK ME.",
  drink: "“What a curious feeling!” said Alice. “I must be shutting up like a telescope.”",
};
// The resolutions she passes through on the way down to a sprite (canvas px tall).
const STEPS = [ALICE_H, 96, 64, 40, 24, 16];
const SPRITE_ROLE: Record<string, keyof typeof CARTOON> = { k: "ink", h: "hair", b: "trim", f: "skin", d: "dress", l: "light" };

interface Props {
  reduced: boolean;
  /** Mount the next scene underneath (the screen is about to open onto it). */
  onSwap: () => void;
  /** The transition has faded away. */
  onDone: () => void;
}

type Phase = "walk" | "find" | "drink" | "portal" | "out";

export default function DrinkMe({ reduced, onSwap, onDone }: Props) {
  const alice = useRef<HTMLCanvasElement>(null);
  const bottle = useRef<HTMLButtonElement>(null);
  const lcd = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const spot = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>(reduced ? "find" : "walk");
  const phaseRef = useRef<Phase>(reduced ? "find" : "walk");
  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const hi = useMemo(() => (typeof document === "undefined" ? null : paintAlice(0, false)), []);
  const sprite = useMemo(() => {
    if (typeof document === "undefined") return null;
    const rows = SPRITES.alice;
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
  }, []);

  /** Draw Alice at `rows` px of resolution (the sprite itself at the end). */
  const paint = useCallback(
    (rows: number) => {
      const c = alice.current;
      if (!c || !hi || !sprite) return;
      const g = c.getContext("2d")!;
      if (rows <= 16) {
        c.width = sprite.width;
        c.height = sprite.height;
        g.imageSmoothingEnabled = false;
        g.clearRect(0, 0, c.width, c.height);
        g.drawImage(sprite, 0, 0);
        return;
      }
      const h = Math.round(rows);
      const w = Math.max(1, Math.round((h * ALICE_W) / ALICE_H));
      c.width = w;
      c.height = h;
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.clearRect(0, 0, w, h);
      g.drawImage(hi, 0, 0, w, h);
    },
    [hi, sprite],
  );

  useEffect(() => {
    // the GameToy comes next: make sure it is on its way
    void import("./room-scene").catch(() => {});
    paint(ALICE_H);
    let t = 0;
    const ready = () => {
      if (phaseRef.current === "walk") go("find");
      t = window.setTimeout(() => bottle.current?.focus({ preventScroll: true }), 120);
    };
    // She walks in from the left on her own: a paper-puppet waddle (rock, hop, squash).
    const s = spot.current;
    const a = alice.current;
    if (phaseRef.current === "walk" && s && a) {
      const from = -(s.getBoundingClientRect().left + a.getBoundingClientRect().width);
      const dur = 2.6;
      const t0 = performance.now();
      const frame = (now: number) => {
        if (phaseRef.current !== "walk") return;
        const t = Math.min(1, (now - t0) / 1000 / dur);
        const k = 1 - Math.pow(1 - t, 2);
        const ph = (now - t0) / 1000 * Math.PI * 3.2 * (1 - t * 0.25);
        const hop = t < 1 ? Math.abs(Math.sin(ph)) : 0;
        s.style.translate = `${lerp(from, 0, k)}px ${-hop * 6}px`;
        a.style.rotate = t < 1 ? `${Math.sin(ph) * 5 * (1 - t * t)}deg` : "0deg";
        s.style.setProperty("--squash", String(1 - hop * 0.25));
        if (t < 1) raf.current = requestAnimationFrame(frame);
        else {
          s.style.translate = "";
          a.style.rotate = "";
          ready();
        }
      };
      s.style.translate = `${from}px 0`;
      raf.current = requestAnimationFrame(frame);
    } else ready();
    return () => {
      window.clearTimeout(t);
      cancelAnimationFrame(raf.current);
    };
  }, [paint]);

  const finish = useCallback(() => {
    if (phaseRef.current === "out") return;
    go("out");
    onSwap();
    window.setTimeout(onDone, reduced ? 150 : 650);
  }, [onSwap, onDone, reduced]);

  const drink = useCallback(() => {
    if (phaseRef.current === "walk") {
      // impatient: she is at the table at once
      cancelAnimationFrame(raf.current);
      spot.current?.style.removeProperty("translate");
      alice.current?.style.removeProperty("rotate");
    } else if (phaseRef.current !== "find") return;
    go("drink");
    if (reduced) {
      paint(16);
      window.setTimeout(finish, 1200);
      return;
    }
    const a = alice.current!;
    const b = bottle.current!;
    const box = lcd.current!;
    const t0 = performance.now();
    let step = -1;
    let portal = false;
    const frame = (now: number) => {
      const t = (now - t0) / 1000;
      // 0 - 0.7 s: the bottle hops over to her and tips up
      const hop = clamp01(t / 0.7);
      b.style.transform = `translate(${lerp(0, -62, easeInOutCubic(hop))}%, ${-Math.sin(hop * Math.PI) * 40}%) rotate(${lerp(0, -70, hop)}deg)`;
      b.style.opacity = String(1 - clamp01((t - 0.7) / 0.25));
      // 0.9 - 2.5 s: shrinking like a telescope, losing resolution as she goes
      const k = clamp01((t - 0.9) / 1.6);
      const e = easeInOutCubic(k);
      const idx = Math.min(STEPS.length - 1, Math.floor(e * STEPS.length));
      if (idx !== step) {
        step = idx;
        paint(STEPS[idx]);
      }
      const size = lerp(1, 0.18, e);
      const wob = Math.sin(t * 22) * (1 - k) * k * 6;
      if (!portal) a.style.transform = `translateX(-50%) scale(${size}) rotate(${wob}deg)`;
      // 2.75 s, once she is fully 8-bit: the GameToy's screen opens behind her...
      if (t > 2.75 && !portal) {
        portal = true;
        go("portal");
        const spot = box.parentElement!.getBoundingClientRect();
        const ar = a.getBoundingClientRect();
        const side = Math.max(90, ar.height * 2.4);
        Object.assign(box.style, {
          left: `${ar.left + ar.width / 2 - spot.left}px`,
          top: `${ar.top + ar.height / 2 - spot.top}px`,
          bottom: "auto",
          width: `${side}px`,
          translate: "none",
        });
      }
      if (portal) {
        const open = easeOutBack(clamp01((t - 2.75) / 0.5), 1.5);
        // ...shimmers a moment, then closes around her like an iris and takes her in
        const close = easeInCubic(clamp01((t - 3.5) / 0.6));
        const swirl = close * 120;
        box.style.transform = `translate(-50%, -50%) scale(${open * (1 - close)}) rotate(${swirl}deg)`;
        box.style.boxShadow = `0 0 ${30 + 50 * close}px rgb(154 209 245 / ${0.6 + 0.4 * close})`;
        a.style.transform = `translateX(-50%) scale(${0.18 * (1 - close)}) rotate(${swirl}deg)`;
        a.style.translate = `0 ${-9 * close}%`;
      }
      // 4.1 s: the portal has shut; the screen fades onto the GameToy
      if (t < 4.1) raf.current = requestAnimationFrame(frame);
      else finish();
    };
    raf.current = requestAnimationFrame(frame);
  }, [paint, reduced, finish]);

  // Enter or Space drinks, even without finding the bottle first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phaseRef.current !== "find" && phaseRef.current !== "walk") return;
      if ((e.target as HTMLElement).closest("button, a")) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        drink();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drink]);

  const leaves = useMemo(() => {
    const r = rng(23);
    const cols = ["#a0602c", "#c47f35", "#7d4a22", "#d39a45", "#8f3f22"];
    return Array.from({ length: 46 }, (_, i) => {
      const u = r();
      const x = 8 + u * 84;
      const y = 78 + (1 - Math.abs(u - 0.5) * 2) * -16 + r() * 18;
      return { x, y, rot: r() * 180, s: 0.7 + r() * 0.7, c: cols[i % cols.length] };
    });
  }, []);

  return (
    <div ref={root} className={styles.root} data-phase={phase}>
      <div className={styles.set}>
        <svg className={styles.heap} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {[12, 30, 52, 70, 86].map((x, i) => (
            <line key={x} x1={x} y1={94} x2={x + (i % 2 ? 14 : -12)} y2={74 + (i % 3) * 4} stroke="#4a2e1a" strokeWidth="1.4" strokeLinecap="round" />
          ))}
          {leaves.map((l, i) => (
            <ellipse key={i} cx={l.x} cy={l.y} rx={3.6 * l.s} ry={1.6 * l.s} fill={l.c} stroke="#2a211c" strokeWidth="0.35" transform={`rotate(${l.rot.toFixed(1)} ${l.x.toFixed(1)} ${l.y.toFixed(1)})`} />
          ))}
        </svg>

        <div ref={spot} className={styles.aliceSpot} style={{ ["--feet" as string]: `${(1 - ALICE_FEET / ALICE_H) * 100}%` }}>
          <div className={styles.shadow} aria-hidden="true" />
          <div ref={lcd} className={styles.lcd} aria-hidden="true" />
          <canvas ref={alice} className={styles.alice} data-pixel={phase !== "find" ? "" : undefined} aria-hidden="true" />
        </div>

        <svg className={styles.table} viewBox="0 0 200 220" aria-hidden="true">
          <g stroke="#e9dcc0" strokeLinecap="round">
            <line x1="44" y1="124" x2="32" y2="214" strokeWidth="3.4" />
            <line x1="156" y1="124" x2="168" y2="214" strokeWidth="3.4" />
            <line x1="100" y1="132" x2="100" y2="218" strokeWidth="3.4" />
            <ellipse cx="100" cy="122" rx="82" ry="13" fill="rgb(214 236 242 / 0.82)" stroke="#fffaf0" strokeWidth="1.8" />
            <path d="M34 120 q66 8 132 0" fill="none" stroke="#fffaf0" strokeWidth="1.4" opacity="0.8" />
          </g>
        </svg>
        <button ref={bottle} type="button" className={styles.bottle} onClick={drink} disabled={phase !== "find"} aria-label="Drink the bottle labelled DRINK ME">
          <svg viewBox="0 0 60 100" aria-hidden="true">
            <rect x="24" y="4" width="12" height="11" rx="2" fill="#a87a4f" stroke="#2a211c" strokeWidth="1.2" />
            <path d="M22 98 L22 52 Q22 40 27 34 L27 15 L33 15 L33 34 Q38 40 38 52 L38 98 Z" fill="rgb(126 176 164 / 0.7)" stroke="#2a211c" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M26 60 L26 92" stroke="#fffdf7" strokeWidth="2" opacity="0.6" strokeLinecap="round" />
            <path d="M30 26 q-14 14 -18 34" fill="none" stroke="#2a211c" strokeWidth="0.8" />
            <g transform="rotate(-8 12 66)">
              <rect x="0" y="58" width="34" height="18" fill="#fffaf0" stroke="#2a211c" strokeWidth="1" />
              <text x="17" y="70.5" textAnchor="middle" textLength="30" lengthAdjust="spacingAndGlyphs" className={styles.label}>DRINK ME</text>
            </g>
          </svg>
        </button>
      </div>

      <p className={styles.say} aria-live="polite">
        <span className={paperStyles.sheet}>{phase === "find" || phase === "walk" ? LINES.find : LINES.drink}</span>
      </p>
      <p className={styles.hint} data-on={phase === "find" ? "" : undefined} aria-hidden="true">
        Drink: tap the bottle or press Enter
      </p>
    </div>
  );
}
