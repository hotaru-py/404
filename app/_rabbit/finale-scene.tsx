"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CARTOON, ctx2d, makeCanvas, makeGfx } from "../_counter/game/pixel";
import type { SceneProps } from "./experience";
import styles from "./finale.module.css";

/*
 * Finale: every firework bursts in three layers, one per era (soft film
 * glow, chunky 8-bit pixels, cream ink-stroke rays) while 8-bit Alice (the
 * same sprite as level 2) floats down under her umbrella. Then: home, or replay from level one (onDone).
 */

type Part =
  | { type: "glow"; x: number; y: number; vx: number; vy: number; life: number; age: number; c: string }
  | { type: "pix"; x: number; y: number; vx: number; vy: number; life: number; age: number; c: string }
  | { type: "ink"; x: number; y: number; vx: number; vy: number; life: number; age: number; a: number };

const GLOW = ["#ffe2b8", "#ffb3c7", "#fff4d6", "#ffd166"];

function glowSprite(color: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, color);
  gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return c;
}
const PIX = ["#ffd23f", "#06d6a0", "#ef476f", "#3a86ff", "#ffffff"];

export default function FinaleScene({ reduced, onDone }: SceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const homeRef = useRef<HTMLAnchorElement>(null);
  const [landed, setLanded] = useState(reduced);

  useEffect(() => {
    document.documentElement.dataset.delivered = "true";
    return () => {
      delete document.documentElement.dataset.delivered;
    };
  }, []);

  useEffect(() => {
    if (landed) homeRef.current?.focus({ preventScroll: true });
  }, [landed]);

  useEffect(() => {
    const host = hostRef.current!;
    const cv = canvasRef.current!;
    const g = cv.getContext("2d")!;
    let W = 0;
    let H = 0;
    const stars = Array.from({ length: 110 }, () => [Math.random(), Math.random() * 0.7, Math.random()]);
    let rockets: { x: number; y: number; vx: number; vy: number; ty: number }[] = [];
    let parts: Part[] = [];
    let t = 0;
    const start = performance.now();
    let nextLaunch = 0.2;
    let landedOnce = reduced;
    const sprites = new Map(GLOW.map((c) => [c, glowSprite(c)]));

    const burst = (x: number, y: number) => {
      const k = Math.min(W, H) / 400;
      for (let i = 0; i < 70; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = (60 + Math.random() * 120) * k;
        parts.push({ type: "glow", x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.6 + Math.random() * 0.6, age: 0, c: GLOW[i % GLOW.length] });
      }
      for (let i = 0; i < 40; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = (40 + Math.random() * 150) * k;
        parts.push({ type: "pix", x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.4 + Math.random() * 0.8, age: 0, c: PIX[i % PIX.length] });
      }
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + Math.random() * 0.1;
        const s = (90 + Math.random() * 30) * k;
        parts.push({ type: "ink", x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.1, age: 0, a });
      }
    };

    // 8-bit Alice under her umbrella, composed once at 1×, drawn at a whole-number scale.
    const SPR_W = 22;
    const SPR_H = 24;
    const sprite = makeCanvas(SPR_W, SPR_H);
    const sg = makeGfx(ctx2d(sprite), CARTOON);
    sg.sprite("umbrella", 0, 0);
    sg.sprite("alice", 10, 9);
    const drawAlice = (x: number, y: number) => {
      const px = Math.max(3, Math.floor(Math.min(W, H) / 90));
      g.imageSmoothingEnabled = false;
      g.drawImage(sprite, Math.round(x - (SPR_W / 2) * px), Math.round(y - (SPR_H / 2) * px), SPR_W * px, SPR_H * px);
    };

    const frame = (dt: number) => {
      t += dt;
      const fallT = reduced ? 99 : (performance.now() - start) / 1000;
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#1d1430");
      sky.addColorStop(0.65, "#4a2f5a");
      sky.addColorStop(1, "#f0a38a");
      g.globalCompositeOperation = "source-over";
      g.fillStyle = sky;
      g.fillRect(0, 0, W, H);
      for (const [x, y, p] of stars) {
        g.fillStyle = `rgba(255,241,203,${0.3 + 0.5 * Math.abs(Math.sin(t * 1.5 + p * 9))})`;
        g.fillRect(x * W, y * H, 1.5, 1.5);
      }
      g.fillStyle = "#2a1c33";
      g.beginPath();
      g.moveTo(0, H);
      for (let x = 0; x <= W; x += W / 12) g.lineTo(x, H * (0.9 - 0.05 * Math.sin((x / W) * 7)));
      g.lineTo(W, H);
      g.fill();

      if (!reduced && t > nextLaunch && t < 14) {
        rockets.push({ x: W * (0.15 + Math.random() * 0.7), y: H, vx: (Math.random() - 0.5) * 30, vy: -(H * 0.9 + Math.random() * H * 0.3), ty: H * (0.15 + Math.random() * 0.3) });
        nextLaunch = t + 0.45 + Math.random() * 0.5;
      }
      rockets = rockets.filter((r) => {
        r.vy += H * 0.5 * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        g.fillStyle = "#fff4d6";
        g.fillRect(r.x - 1.5, r.y - 1.5, 3, 3);
        if (r.y <= r.ty || r.vy >= 0) {
          burst(r.x, r.y);
          return false;
        }
        return true;
      });
      parts = parts.filter((p) => {
        p.age += dt;
        if (p.age > p.life) return false;
        const drag = p.type === "ink" ? 0.9 : 0.96;
        p.vx *= Math.pow(drag, dt * 60);
        p.vy = p.vy * Math.pow(drag, dt * 60) + (p.type === "ink" ? 0 : 40) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const k = 1 - p.age / p.life;
        if (p.type === "glow") {
          g.globalCompositeOperation = "lighter";
          const r = 6 * k + 1;
          g.globalAlpha = k;
          g.drawImage(sprites.get(p.c)!, p.x - r, p.y - r, r * 2, r * 2);
          g.globalAlpha = 1;
        } else if (p.type === "pix") {
          g.globalCompositeOperation = "source-over";
          if (Math.random() < 0.85) {
            const q = 5;
            g.fillStyle = p.c;
            g.globalAlpha = Math.min(1, k * 1.4);
            g.fillRect(Math.round(p.x / q) * q, Math.round(p.y / q) * q, q, q);
            g.globalAlpha = 1;
          }
        } else {
          g.globalCompositeOperation = "source-over";
          g.strokeStyle = `rgba(255,241,203,${k})`;
          g.lineWidth = 1.4;
          g.lineCap = "round";
          const len = 14 * k + 4;
          g.beginPath();
          g.moveTo(p.x - Math.cos(p.a) * len, p.y - Math.sin(p.a) * len);
          g.lineTo(p.x, p.y);
          g.stroke();
        }
        return true;
      });
      g.globalCompositeOperation = "source-over";
      const s = Math.min(W, H) / 330;
      const target = H * 0.42;
      const yy = Math.min(target, -120 * s + fallT * 70 * s);
      drawAlice(W * 0.5 + (reduced ? 0 : Math.sin(t * 0.9) * 18 * s), yy + (reduced ? 0 : Math.sin(t * 1.7) * 3 * s));
      if (yy >= target && !landedOnce) {
        landedOnce = true;
        setLanded(true);
      }
    };

    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = host.clientWidth;
      H = host.clientHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reduced) {
        // one still frame: a few frozen bursts and Alice already landed
        parts = [];
        burst(W * 0.28, H * 0.3);
        burst(W * 0.72, H * 0.24);
        for (const p of parts) {
          p.age = p.life * 0.35;
          p.x += p.vx * 0.35;
          p.y += p.vy * 0.35;
        }
        frame(0);
      }
    };
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    fit();

    let raf = 0;
    let last = 0;
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
      last = ts;
      if (!document.hidden) frame(dt);
    };
    if (!reduced) raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [reduced]);

  return (
    <div ref={hostRef} className={styles.scene}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        role="img"
        aria-label="Night sky full of layered fireworks: glowing sparks, square pixel sparks and ink-line rays. Alice floats down under a red umbrella."
      />
      <div className={styles.yay} data-on={landed ? "" : undefined}>
        <p className={styles.yayText}>Yay! We&rsquo;re going home!</p>
        <div className={styles.row}>
          <Link ref={homeRef} href="/" prefetch={false} className={styles.home}>
            Home
          </Link>
          <button type="button" className={styles.replay} onClick={onDone}>
            Replay
          </button>
        </div>
      </div>
    </div>
  );
}
