"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SceneProps } from "../experience";
import { Crown } from "./crown";
import { Letter, type Net } from "./letter";
import { PaperScene, PILLAR, SKYLINE, type PaperLayout } from "./paper";
import {
  FLAP_OPEN,
  HARD_CAP_MS,
  TIMING as T,
  clamp01,
  easeInCubic,
  easeInOutCubic,
  easeInOutQuint,
  easeInOutSine,
  easeOutExpo,
  hash,
  hingeAt,
  lerp,
  progress,
} from "./timeline";
import styles from "./prologue.module.css";

/*
 * The opening, as a moving storybook page. It ships in the first chunk with no
 * WebGL, so it paints at once and survives a dropped connection. While the
 * narrator talks, the levels download in the background; by the time the
 * letter is open we know whether the rabbit hole can open.
 */

const LINES = [
  "Oh, hello there!",
  "You have mail…",
  "It’s addressed to the page you were looking for.",
  "Go on. Open it.",
];
const SLOW_MS = 8000;
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
/**
 * The opening, in ms after mount: the drawing washes in from the pillar box,
 * a quiet beat, the slot flap clacks twice, the letter pops out and drops to
 * the grass, and the narrator's slip unrolls and types its first line.
 */
const INTRO = { wash: 1350, clack: 1800, drop: 2060, slip: 2860, done: 2960 } as const;
const TYPE_PAUSE_MS = 380;

type Phase = "scene" | "arrive" | "inspect" | "opening" | "page" | "tear";

// The flap outline: x across the width, u along the flap's length (0 hinge, 1 tip).
const OUTLINE: [number, number][] = [
  [1, 0], [0.56, 0.93], [0.545, 0.965], [0.52, 0.99], [0.5, 1], [0.48, 0.99], [0.455, 0.965], [0.44, 0.93], [0, 0],
];
const clipFor = (i: number, inner: boolean) =>
  `polygon(${OUTLINE.map(([x, u]) => `${x * 100}% ${inner ? 100 - (u * 3 - i) * 100 : (u * 3 - i) * 100}%`).join(",")})`;

export default function PrologueScene({ path, reduced, onDone }: SceneProps) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const paper = useRef<PaperScene | null>(null);
  const layout = useRef<PaperLayout | null>(null);
  const slip = useRef<HTMLButtonElement>(null);
  const hit = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLButtonElement>(null);
  const [pops, setPops] = useState(0);
  const envWrap = useRef<HTMLDivElement>(null);
  const envBtn = useRef<HTMLButtonElement>(null);
  const flap = useRef<HTMLSpanElement>(null);
  const segs = useRef<(HTMLSpanElement | null)[]>([]);
  const outers = useRef<(HTMLSpanElement | null)[]>([]);
  const seal = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const tear = useRef<HTMLCanvasElement>(null);
  const raf = useRef(0);
  const phaseRef = useRef<Phase>("scene");

  const [line, setLine] = useState(0);
  const [typedLen, setTypedLen] = useState(reduced ? Infinity : 0);
  const [slipIn, setSlipIn] = useState(reduced);
  const [washing, setWashing] = useState(!reduced);
  const introRef = useRef(!reduced);
  const skipType = useRef(false);
  const finishIntro = useRef<() => void>(() => {});
  const [phase, setPhaseState] = useState<Phase>("scene");
  const [letterOn, setLetterOn] = useState(false);
  const [net, setNet] = useState<Net>("loading");
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };

  /* ---- the page itself ---- */
  useEffect(() => {
    const c = canvas.current!;
    const place = (l: PaperLayout) => {
      layout.current = l;
      const [wx, wy] = l.toPx(PILLAR.cx, PILLAR.slotY);
      host.current?.style.setProperty("--wx", `${wx.toFixed(1)}px`);
      host.current?.style.setProperty("--wy", `${wy.toFixed(1)}px`);
      const s = slip.current;
      if (s) {
        const [ax, ay] = l.toPx(PILLAR.cx, PILLAR.top);
        const w = s.offsetWidth;
        const h = s.offsetHeight;
        const x = Math.min(Math.max(ax, 16 + w / 2), l.width - 16 - w / 2);
        // Above the pillar box; on tall screens, up in the empty sky clear of the castle.
        const tall = l.height > l.width;
        const sky = l.toPx(0, SKYLINE)[1] - 18;
        const y = Math.max(tall ? Math.min(ay - 14, sky) : ay - 14, 72 + h);
        s.style.left = `${x}px`;
        s.style.top = `${y - h}px`;
      }
      const pb = box.current;
      if (pb) {
        const [x0, y0] = l.toPx(PILLAR.cx - 62, PILLAR.top - 20);
        const [x1, y1] = l.toPx(PILLAR.cx + 62, PILLAR.endY - 40);
        Object.assign(pb.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
      }
      const b = hit.current;
      if (b) {
        const [x0, y0] = l.toPx(PILLAR.endX - 55, PILLAR.endY - 36);
        const [x1, y1] = l.toPx(PILLAR.endX + 55, PILLAR.endY + 34);
        Object.assign(b.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
      }
    };
    paper.current = new PaperScene(c, reduced, place);
    const ro = new ResizeObserver(() => layout.current && place(layout.current));
    if (slip.current) ro.observe(slip.current);
    return () => {
      ro.disconnect();
      paper.current?.destroy();
      paper.current = null;
      cancelAnimationFrame(raf.current);
    };
  }, [reduced]);

  /* ---- the opening: wash, beat, clack, the letter, the slip ---- */
  useEffect(() => {
    const p = paper.current;
    if (!p) return;
    if (reduced) {
      introRef.current = false;
      p.tweenEnv(1, 0);
      return;
    }
    introRef.current = true;
    p.wakeNow();
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    at(INTRO.wash, () => setWashing(false));
    at(INTRO.clack, () => p.clack());
    at(INTRO.slip, () => setSlipIn(true));
    at(INTRO.drop, () => p.drop());
    at(INTRO.done, () => (introRef.current = false));
    const finish = () => {
      if (!introRef.current) return;
      introRef.current = false;
      skipType.current = true;
      timers.forEach((t) => window.clearTimeout(t));
      setWashing(false);
      setSlipIn(true);
      p.drop();
    };
    finishIntro.current = finish;
    window.addEventListener("pointerdown", finish);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("pointerdown", finish);
      finishIntro.current = () => {};
    };
  }, [reduced]);

  /* ---- fetch the levels while the narrator talks ---- */
  useEffect(() => {
    let alive = true;
    let slowTimer = 0;
    const attempt = () => {
      if (!navigator.onLine) {
        setNet((n) => (n === "ready" ? n : "offline"));
        return;
      }
      setNet((n) => (n === "ready" ? n : "loading"));
      window.clearTimeout(slowTimer);
      slowTimer = window.setTimeout(() => alive && setNet((n) => (n === "loading" ? "slow" : n)), SLOW_MS);
      Promise.all([import("../chute-scene"), import("../room-scene")])
        .then(() => {
          if (!alive) return;
          setNet("ready");
          // the later chapters can trickle in behind the first
          void import("../tower-scene").catch(() => {});
          void import("../finale-scene").catch(() => {});
        })
        .catch(() => alive && setNet((n) => (n === "ready" ? n : "offline")));
    };
    const offline = () => setNet((n) => (n === "ready" ? n : "offline"));
    // Start on the visitor's first click or key (the narration still has a few
    // lines to go), or after a quiet spell, so the first paint stays smooth.
    let started = false;
    const kick = () => {
      if (started) return;
      started = true;
      window.removeEventListener("pointerdown", kick);
      window.removeEventListener("keydown", kick);
      attempt();
    };
    if (!navigator.onLine) kick(); // already offline: say so straight away
    window.addEventListener("pointerdown", kick, { once: true });
    window.addEventListener("keydown", kick, { once: true });
    const quiet = window.setTimeout(kick, 10000);
    window.addEventListener("online", attempt);
    window.addEventListener("offline", offline);
    return () => {
      alive = false;
      window.clearTimeout(slowTimer);
      window.clearTimeout(quiet);
      window.removeEventListener("pointerdown", kick);
      window.removeEventListener("keydown", kick);
      window.removeEventListener("online", attempt);
      window.removeEventListener("offline", offline);
    };
  }, []);

  /* ---- the narrator types each line ---- */
  useEffect(() => {
    const text = LINES[line];
    if (reduced || (line === 0 && !slipIn)) return;
    let id = 0;
    const t0 = performance.now() + (line === 0 ? TYPE_PAUSE_MS : 0);
    const step = (now: number) => {
      const skip = line === 0 && skipType.current;
      const n = skip ? text.length : Math.max(0, Math.min(text.length, Math.floor((now - t0) / 34)));
      setTypedLen(n);
      if (n < text.length) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [line, reduced, slipIn]);

  /* ---- the same letter comes off the grass and up to your eyes ---- */
  const arrive = useCallback(() => {
    if (phaseRef.current !== "scene") return;
    setPhase("arrive");
    const wrap = envWrap.current!;
    const l = layout.current;
    // the ground letter goes this frame; the envelope starts exactly where it lay
    const from = paper.current?.take() ?? null;
    const set = (dx: number, dy: number, s: number, rot: number) => {
      wrap.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${s}) rotate(${rot}deg)`;
    };
    const done = () => {
      wrap.style.opacity = "";
      set(0, 0, 1, -2);
      setPhase("inspect");
      requestAnimationFrame(() => envBtn.current?.focus({ preventScroll: true }));
    };
    if (reduced || !l || !from) {
      if (!reduced) return done();
      // reduced motion: no travel, a short fade in place
      set(0, 0, 1, -2);
      wrap.style.opacity = "0";
      wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out" }).finished.then(done, done);
      return;
    }
    const sx = from.x - l.width / 2;
    const sy = from.y - l.height * 0.52;
    // the layer is still hidden this frame, so size the envelope from its CSS: min(84vw, 460px)
    const s0 = from.w / Math.min(window.innerWidth * 0.84, 460, l.width);
    const LIFT = 120;
    const GLIDE = 560;
    const lift = 8;
    set(sx, sy, s0, from.deg);
    const t0 = performance.now();
    const step = (now: number) => {
      const t = now - t0;
      if (t < LIFT) {
        const u = easeOutCubic(t / LIFT);
        set(sx, sy - lift * u, s0 * (1 + 0.06 * u), from.deg);
      } else {
        const u = easeOutCubic(clamp01((t - LIFT) / GLIDE));
        set(lerp(sx, 0, u), lerp(sy - lift, 0, u), lerp(s0 * 1.06, 1, u), lerp(from.deg, -2, u));
      }
      if (t < LIFT + GLIDE) raf.current = requestAnimationFrame(step);
      else done();
    };
    raf.current = requestAnimationFrame(step);
  }, [reduced]);

  const advance = useCallback(() => {
    if (phaseRef.current !== "scene") return;
    if (line >= LINES.length - 1) return arrive();
    const next = line + 1;
    setTypedLen(0);
    setLine(next);
    const p = paper.current;
    // the opening usually hands the letter over already; never pull it back up
    const env = p?.state.env ?? 0;
    if (next >= 1 && env <= 0) p?.drop(200);
    if (next === 3) {
      p?.setReady(true);
      if (document.activeElement === slip.current) requestAnimationFrame(() => hit.current?.focus({ preventScroll: true }));
    }
  }, [line, arrive]);

  /* ---- breaking the seal: one fixed timeline ---- */
  const showPage = useCallback(() => {
    cancelAnimationFrame(raf.current);
    paper.current?.take();
    setLetterOn(true);
    setPhase("page");
    requestAnimationFrame(() => {
      const pg = page.current;
      if (!pg) return;
      pg.hidden = false;
      Object.assign(pg.style, { left: "", top: "", width: "", height: "", opacity: "" });
      pg.dataset.final = "";
      if (envWrap.current) envWrap.current.style.opacity = "0";
      requestAnimationFrame(() => (pg.dataset.show = ""));
      window.setTimeout(() => {
        const primary = pg.querySelector<HTMLElement>("[data-primary]:not([disabled])") ?? pg.querySelector<HTMLElement>("a");
        primary?.focus({ preventScroll: true });
      }, 450);
    });
  }, []);

  const open = useCallback(() => {
    if (phaseRef.current !== "inspect") return;
    setPhase("opening");
    if (reduced) return showPage();
    const t0 = performance.now();
    const cap = window.setTimeout(() => phaseRef.current === "opening" && showPage(), HARD_CAP_MS);
    let torn = false;
    let from: { l: number; t: number; w: number; h: number } | null = null;
    let to: { l: number; t: number; w: number; h: number } | null = null;
    const step = (now: number) => {
      const t = (now - t0) / 1000;
      const press = Math.sin(progress(t, T.press) * Math.PI);
      const sl = seal.current;
      if (sl && !torn) sl.style.transform = `translate(-50%, -50%) translateZ(1px) scale(${1 - 0.1 * press})`;
      if (t >= T.tear && !torn && sl) {
        torn = true;
        sl.dataset.torn = "";
      }
      // the flap swings on a damped spring; its tip lags the hinge like paper
      const h = hingeAt(t, (tt) => easeInOutSine(progress(tt, T.flap)) * FLAP_OPEN);
      const curl = Math.max(-0.7, Math.min(0.7, -h.velocity * 0.05));
      let prev = 0;
      for (let i = 0; i < 3; i++) {
        const k = (i + 0.5) / 3;
        const phi = h.angle + curl * k * k;
        const sg = segs.current[i];
        if (sg) sg.style.transform = `rotateX(${(phi - prev).toFixed(4)}rad)`;
        const o = outers.current[i];
        if (o) o.style.filter = `brightness(${(1 - 0.22 * Math.sin(Math.min(Math.PI, phi))).toFixed(3)})`;
        prev = phi;
      }
      if (flap.current) flap.current.style.zIndex = h.angle > Math.PI / 2 ? "1" : "4";
      // the card rises behind the front panels, then comes forward
      const rise = easeInOutCubic(progress(t, T.cardRise));
      const lift = easeOutExpo(progress(t, T.cardLift));
      const cd = card.current;
      if (cd) {
        cd.style.zIndex = t >= T.cardLift[0] ? "5" : "2";
        cd.style.transform = `translateY(${(-58 * rise - 6 * lift).toFixed(2)}%) scale(${1 + 0.05 * lift}) rotate(${(-1.4 * lift).toFixed(2)}deg)`;
      }
      if (t >= T.cardLift[0]) setLetterOn(true);
      // reframe, then push into the card until it is the page
      const rf = easeInOutCubic(progress(t, T.reframe));
      const wrap = envWrap.current;
      if (wrap) wrap.style.transform = `translate(-50%, calc(-50% + ${press * 2}px + ${26 * rf}%)) scale(${1 - 0.06 * rf}) rotate(${-2 * (1 - rf)}deg)`;
      const pu = progress(t, T.push);
      const pg = page.current;
      if (pu > 0 && pg && host.current && cd) {
        if (!from || !to) {
          const sr = host.current.getBoundingClientRect();
          const cr = cd.getBoundingClientRect();
          from = { l: cr.left - sr.left, t: cr.top - sr.top, w: cr.width, h: cr.height };
          pg.hidden = false;
          pg.dataset.final = "";
          const fr = pg.getBoundingClientRect();
          delete pg.dataset.final;
          to = { l: fr.left - sr.left, t: fr.top - sr.top, w: fr.width, h: fr.height };
        }
        const e = easeInOutQuint(pu);
        Object.assign(pg.style, {
          opacity: String(Math.min(1, pu * 5)),
          left: `${lerp(from.l, to.l, e)}px`,
          top: `${lerp(from.t, to.t, e)}px`,
          width: `${lerp(from.w, to.w, e)}px`,
          height: `${lerp(from.h, to.h, e)}px`,
        });
        if (wrap) wrap.style.opacity = String(1 - progress(t, T.fade));
      }
      if (t < T.total) raf.current = requestAnimationFrame(step);
      else {
        window.clearTimeout(cap);
        showPage();
      }
    };
    raf.current = requestAnimationFrame(step);
  }, [reduced, showPage]);

  // Enter, Space or → turns the page too, without having to find the slip first.
  // Esc skips the rest of the intro and opens the letter, so anyone skipping
  // still reads what broke and how to leave.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && ["scene", "arrive", "inspect", "opening"].includes(phaseRef.current)) {
        e.preventDefault();
        showPage();
        return;
      }
      if (phaseRef.current !== "scene") return;
      if (introRef.current) {
        // the first key during the opening skips it rather than turning a page
        if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") e.preventDefault();
        return finishIntro.current();
      }
      const t = e.target as HTMLElement;
      if (t.closest("button, a, input, textarea, select")) return;
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, showPage]);

  /* ---- the tear: a ragged hole opens in the letter and you fall through ---- */
  const down = useCallback(() => {
    if (phaseRef.current !== "page") return;
    setPhase("tear");
    const cv = tear.current;
    const hs = host.current;
    if (!cv || !hs || reduced) return onDone();
    const r = hs.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cx = r.width / 2;
    const cy = r.height * 0.55;
    const R = Math.hypot(Math.max(cx, r.width - cx), Math.max(cy, r.height - cy)) * 1.2;
    const N = 56;
    const jag = Array.from({ length: N }, (_, i) => 0.82 + hash(i * 31 + 5) * 0.3);
    const ring = (rad: number) => {
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const rr = rad * jag[i % N];
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.closePath();
    };
    const t0 = performance.now();
    const step = (now: number) => {
      const p = clamp01((now - t0) / 1000);
      const rad = easeInCubic(p) * R + 2;
      g.clearRect(0, 0, r.width, r.height);
      ring(rad + 9);
      g.fillStyle = "rgba(255,252,242,0.96)";
      g.fill();
      g.strokeStyle = "rgba(200,180,150,0.7)";
      g.lineWidth = 0.8;
      g.beginPath();
      for (let i = 0; i < N * 2; i++) {
        const a = (i / (N * 2)) * Math.PI * 2;
        const rr = (rad + 4) * jag[(i >> 1) % N];
        const len = 7 + hash(i) * 6;
        g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        g.lineTo(cx + Math.cos(a) * (rr + len), cy + Math.sin(a) * (rr + len));
      }
      g.stroke();
      ring(rad);
      g.fillStyle = "#000";
      g.fill();
      if (p < 1) raf.current = requestAnimationFrame(step);
      else {
        g.fillRect(0, 0, r.width, r.height);
        onDone();
      }
    };
    raf.current = requestAnimationFrame(step);
  }, [reduced, onDone]);

  const layerOn = phase !== "scene";
  const last = line === LINES.length - 1;

  return (
    <div ref={host} className={styles.scene} data-letter={letterOn ? "" : undefined}>
      <canvas ref={canvas} className={styles.canvas} data-wash={washing && !reduced ? "" : undefined} aria-hidden="true" />

      <button
        ref={slip}
        type="button"
        className={styles.slip}
        onClick={advance}
        data-done={last ? "" : undefined}
        data-intro={reduced ? undefined : slipIn ? "in" : "wait"}
        aria-label={last ? `${LINES[line]} Opens the letter.` : `${LINES[line]} Continue.`}
        hidden={layerOn}
      >
        <span className={styles.sheet}>
          <svg className={styles.portrait} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
            <rect x="7" y="0" width="2" height="1" fill="#2f5e45" />
            <rect x="4" y="1" width="8" height="2" fill="#2f5e45" />
            <rect x="3" y="3" width="10" height="2" fill="#2b2d42" />
            <rect x="4" y="4" width="8" height="11" fill="#2f5e45" />
            <rect x="4" y="4" width="2" height="11" fill="#4f8a64" />
            <rect x="6" y="5" width="4" height="1" fill="#e0b040" />
            <rect x="5" y="7" width="6" height="1" fill="#2b2d42" />
            <rect x="6" y="9" width="4" height="3" fill="#fffcf2" />
            <rect x="3" y="14" width="10" height="2" fill="#2b2d42" />
          </svg>
          <span className={styles.name} aria-hidden="true">
            Post box
          </span>
          <span className={styles.say} aria-hidden="true">
            {reduced ? LINES[line] : LINES[line].slice(0, typedLen)}
            {!reduced && typedLen < LINES[line].length && <span className={styles.caret} />}
          </span>
          <span className={styles.more} aria-hidden="true">
            ▼
          </span>
        </span>
      </button>
      <p className="visually-hidden" aria-live="polite">
        {LINES[line]}
      </p>

      {/* The pillar box itself is clickable: a knock pops a heart from the slot and moves the story on. */}
      <button
        ref={box}
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        className={styles.box}
        onClick={() => {
          setPops((n) => n + 1);
          advance();
        }}
        hidden={layerOn}
      >
        {pops > 0 && (
          <span key={pops} className={styles.pop}>
            ♥
          </span>
        )}
      </button>

      <button
        ref={hit}
        type="button"
        className={styles.hit}
        onClick={arrive}
        aria-label="Pick up the letter"
        hidden={!last || layerOn}
      />

      <div className={styles.layer} data-on={layerOn ? "" : undefined} data-ready={phase === "inspect" ? "" : undefined} hidden={!layerOn}>
        <div className={styles.dim} />
        <div ref={envWrap} className={styles.envWrap}>
          <button ref={envBtn} type="button" className={styles.env} onClick={open} aria-label="Break the seal and open the letter" disabled={phase !== "inspect"}>
            <span className={`${styles.back} ${styles.liner}`} />
            <span ref={card} className={styles.card}>
              <Crown className={styles.crest} />
              <span className={styles.cardK}>By order of the Queen</span>
              <span className={styles.cardT}>Return to sender</span>
              <span className={styles.ruled} />
            </span>
            <span className={styles.pocket}>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 100 L50 54 L100 100" fill="none" stroke="rgb(42 33 28 / 0.22)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
              </svg>
              <span className={styles.forWho}>To the Wanderer</span>
            </span>
            <span ref={flap} className={styles.flap}>
              <span ref={(el) => { segs.current[0] = el; }} className={styles.seg}>
                <span ref={(el) => { outers.current[0] = el; }} className={`${styles.face} ${styles.outer}`} style={{ clipPath: clipFor(0, false) }} />
                <span className={`${styles.face} ${styles.inner} ${styles.liner}`} style={{ clipPath: clipFor(0, true) }} />
                <span ref={(el) => { segs.current[1] = el; }} className={`${styles.seg} ${styles.segIn}`}>
                  <span ref={(el) => { outers.current[1] = el; }} className={`${styles.face} ${styles.outer}`} style={{ clipPath: clipFor(1, false) }} />
                  <span className={`${styles.face} ${styles.inner} ${styles.liner}`} style={{ clipPath: clipFor(1, true) }} />
                  <span ref={(el) => { segs.current[2] = el; }} className={`${styles.seg} ${styles.segIn}`}>
                    <span ref={(el) => { outers.current[2] = el; }} className={`${styles.face} ${styles.outer}`} style={{ clipPath: clipFor(2, false) }} />
                    <span className={`${styles.face} ${styles.inner} ${styles.liner}`} style={{ clipPath: clipFor(2, true) }} />
                    <span ref={seal} className={styles.seal}>
                      <i>
                        <Crown tone="wax" />
                      </i>
                      <i>
                        <Crown tone="wax" />
                      </i>
                    </span>
                  </span>
                </span>
              </span>
            </span>
          </button>
        </div>
        <p className={styles.envHint} aria-hidden="true">
          Click the envelope to break the seal
        </p>
        {letterOn && <Letter ref={page} path={path} net={net} onDown={down} />}
        <canvas ref={tear} className={styles.tear} aria-hidden="true" />
      </div>
    </div>
  );
}
