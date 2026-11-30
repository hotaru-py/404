"use client";

import Matter from "matter-js";
import { useEffect, useRef, useState } from "react";
import type { SceneProps } from "./experience";
import { HoldButton, useSteer } from "./steer";
import styles from "./tower.module.css";

/*
 * Level 3, 1865 engraving: Tower of Tea. At the Mad Tea Party the little
 * door is too high to reach, so Alice stacks the tea things to climb to it.
 * Pieces swing in from above; steer, then drop. Teapots carry the visitor's
 * URL segments, and deeper URLs put the door higher. Hold the stack steady
 * at the door's height for three seconds and Alice climbs through.
 * Lines in quotes are Carroll's (1865, public domain).
 */

const WW = 960; // world size in world units
const WH = 600;
const TABLE = { x: 420, y: 548, w: 560, h: 22 };
const WALL_X = 800;
/** The floating tea tray, nearer the middle than the door: Alice's stepping stone to it.
 *  Drawn only (no physics), so drops pass behind it and can't be stacked on it. */
const TRAY = { x: 610, w: 86, above: 82 };
const HANG_Y = 70;
const HOLD_TO_WIN = 3;
const INK = "#2b2320";
const PAPER = "#f6eedb";
const SHEET = "#fffaf0";

type Kind = "saucer" | "cup" | "teapot" | "sugar" | "hat";
const SEQUENCE: Kind[] = ["saucer", "cup", "teapot", "saucer", "sugar", "teapot", "hat", "cup", "saucer", "teapot"];
const SIZE: Record<Kind, [number, number]> = {
  saucer: [130, 12],
  cup: [64, 50],
  teapot: [108, 68],
  sugar: [82, 44],
  hat: [84, 84],
};
const FALLBACK = ["lost", "dead", "mail", "gone"];

interface Piece {
  body: Matter.Body;
  kind: Kind;
  label: string;
  jitter: number[];
  /** Where the physics body's centre of mass sits inside the drawing's box. */
  offset: { x: number; y: number };
}

/*
 * Physics outlines that match the drawings (box-centred, clockwise, y down).
 * Cups flare at the rim, the sugar bowl narrows to its foot, the hat's
 * brim is wider than its crown. All convex, so no decomposition is needed.
 */
const OUTLINE: Partial<Record<Kind, { x: number; y: number }[]>> = {
  cup: [{ x: -32, y: -25 }, { x: 32, y: -25 }, { x: 23, y: 25 }, { x: -23, y: 25 }],
  sugar: [{ x: -41, y: -22 }, { x: 41, y: -22 }, { x: 31, y: 22 }, { x: -31, y: 22 }],
  hat: [{ x: -41, y: -42 }, { x: 41, y: -42 }, { x: 54, y: 42 }, { x: -54, y: 42 }],
};

interface Hop {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t0: number;
  d: number;
  lift: number;
}

const LINES = {
  start: ["The Hatter", "“No room! No room!” Unless you build some. Stack the tea things up to the little door."],
  drop: [
    ["The Hatter", "“Twinkle, twinkle, little bat!”"],
    ["The March Hare", "“Have some more tea.”"],
    ["The Hatter", "“Why is a raven like a writing-desk?”"],
    ["The Dormouse", "…and they drew all manner of things…"],
  ],
  topple: ["The Hatter and the March Hare", "“No room! No room!” Down it all comes. Again!"],
  stray: ["The March Hare", "“No room!” That one’s gone. Aim for the middle."],
  near: ["Alice", "Nearly there. Hold steady…"],
  win: ["Alice", "Up I go, and through the little door!"],
} as const;

export default function TowerScene({ path, depth, reduced, onDone }: SceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dropRef = useRef<() => void>(() => {});
  const steer = useSteer();
  const input = steer.input;
  const [caption, setCaption] = useState<readonly [string, string]>(LINES.start);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const host = hostRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const { Engine, Bodies, Body, Composite, Sleeping, Vertices } = Matter;

    const tier = Math.max(1, Math.min(4, depth || 1));
    const doorBottom = TABLE.y - (170 + tier * 62);
    const labels = (() => {
      const segs = path.split("/").filter(Boolean).map((s) => s.toLowerCase().slice(0, 10));
      return segs.length ? segs : FALLBACK;
    })();

    // next/font's family for IM Fell English, resolved once for canvas text
    const fell = `${getComputedStyle(document.documentElement).getPropertyValue("--font-fell").trim() || "Georgia"}, Georgia, serif`;

    const engine = Engine.create({ enableSleeping: true, positionIterations: 12, velocityIterations: 10 });
    engine.gravity.y = 1;
    const table = Bodies.rectangle(TABLE.x, TABLE.y + TABLE.h / 2, TABLE.w, TABLE.h, { isStatic: true, friction: 1 });
    Composite.add(engine.world, table);

    // hatch pattern for shading
    const hatchTile = document.createElement("canvas");
    hatchTile.width = hatchTile.height = 8;
    const ht = hatchTile.getContext("2d")!;
    ht.strokeStyle = INK;
    ht.lineWidth = 0.8;
    ht.beginPath();
    ht.moveTo(0, 8);
    ht.lineTo(8, 0);
    ht.stroke();
    const hatch = ctx.createPattern(hatchTile, "repeat")!;

    // ---- view: fit the 960×600 world into the canvas ----
    let scale = 1;
    let ox = 0;
    let oy = 0;
    let dpr = 1;
    const fit = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = host.clientWidth;
      const h = host.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const top = 120; // room for the heading bar and caption
      const bottom = 96; // room for the controls
      scale = Math.min(w / WW, (h - top - bottom) / WH);
      ox = (w - WW * scale) / 2;
      oy = top + (h - top - bottom - WH * scale) / 2;
    };
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    fit();

    // ---- pieces ----
    let seq = 0;
    let teapots = 0;
    const pieces: Piece[] = [];
    let hanging: Piece | null = null;
    let hangX = 300;
    let hangY = 360;
    let spawnAt = 0.4;
    let clock = 0;
    let toppleUntil = 0;
    let holdFor = 0;
    let won = false;
    let climbT = 0;
    let lastCaptionAt = 0;
    let doneTimer = 0;
    const say = (line: readonly [string, string]) => {
      setCaption(line);
      lastCaptionAt = clock;
    };

    const makePiece = (kind: Kind): Piece => {
      const [w, h] = SIZE[kind];
      const opts: Matter.IBodyDefinition = {
        friction: 1,
        frictionStatic: 4,
        frictionAir: 0.02,
        restitution: 0,
        slop: 0.02,
        density: 0.002,
      };
      const outline = OUTLINE[kind];
      let body: Matter.Body;
      let offset = { x: 0, y: 0 };
      if (outline) {
        offset = Vertices.centre(outline.map((v) => ({ ...v })) as Matter.Vector[]);
        body = Body.create({ ...opts, position: { x: hangX, y: hangY }, vertices: outline.map((v) => ({ ...v })) as Matter.Vector[] });
      } else {
        // flat-bottomed, so teapots and saucers sit instead of rolling
        const chamfer = { radius: kind === "teapot" ? [22, 22, 3, 3] : [3, 3, 3, 3] };
        body = Bodies.rectangle(hangX, hangY, w, h, { ...opts, chamfer });
      }
      // Create dynamic, then pin: Matter saves the real mass for when it's released.
      Body.setStatic(body, true);
      const label = kind === "teapot" ? labels[teapots++ % labels.length] : "";
      const jitter = Array.from({ length: 24 }, () => (Math.random() - 0.5) * 1.6);
      return { body, kind, label, jitter, offset };
    };
    const spawn = () => {
      hanging = makePiece(SEQUENCE[seq++ % SEQUENCE.length]);
      Composite.add(engine.world, hanging.body);
    };
    const drop = () => {
      if (!hanging || won) return;
      Body.setStatic(hanging.body, false);
      Body.setVelocity(hanging.body, { x: 0, y: 0 });
      Body.setAngularVelocity(hanging.body, 0);
      Sleeping.set(hanging.body, false);
      pieces.push(hanging);
      hanging = null;
      spawnAt = clock + 0.9;
      if (clock - lastCaptionAt > 4 && Math.random() < 0.45) say(LINES.drop[Math.floor(Math.random() * LINES.drop.length)]);
    };
    dropRef.current = drop;

    const resetStack = () => {
      for (const p of pieces) Composite.remove(engine.world, p.body);
      pieces.length = 0;
      holdFor = 0;
    };

    // ---- input: pointer drag to aim, tap to drop; Space / ↓ / S to drop ----
    let pointerX: number | null = null;
    let downAt = 0;
    let downX = 0;
    const toWorldX = (clientX: number) => (clientX - canvas.getBoundingClientRect().left - ox) / scale;
    const onDown = (e: PointerEvent) => {
      downAt = performance.now();
      downX = e.clientX;
      pointerX = toWorldX(e.clientX);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || e.buttons) pointerX = toWorldX(e.clientX);
    };
    const onUp = (e: PointerEvent) => {
      if (performance.now() - downAt < 300 && Math.abs(e.clientX - downX) < 12) drop();
      if (e.pointerType !== "mouse") pointerX = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("button, a")) return;
      if (e.key === " " || e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        if (!e.repeat) drop();
      }
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onKey);

    // ---- drawing ----
    const wobble = (p: Piece, i: number) => p.jitter[i % p.jitter.length];
    const inkLine = (w = 1.6) => {
      ctx.strokeStyle = INK;
      ctx.lineWidth = w;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
    };
    const drawPiece = (p: Piece) => {
      const [w, h] = SIZE[p.kind];
      ctx.save();
      ctx.translate(p.body.position.x, p.body.position.y);
      ctx.rotate(p.body.angle);
      ctx.translate(-p.offset.x, -p.offset.y);
      inkLine();
      const j = (i: number) => wobble(p, i);
      if (p.kind === "saucer") {
        ctx.fillStyle = SHEET;
        ctx.beginPath();
        ctx.ellipse(0, 0, w / 2 + j(0), h / 2 + 1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = hatch;
        ctx.beginPath();
        ctx.ellipse(0, 2, w / 2 - 6, h / 2 - 2, 0, 0, Math.PI);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, -1, w / 4, 2.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === "cup") {
        ctx.fillStyle = SHEET;
        ctx.beginPath();
        ctx.moveTo(-w / 2 + j(1), -h / 2);
        ctx.lineTo(w / 2 + j(2), -h / 2);
        ctx.lineTo(w / 2 - 9, h / 2);
        ctx.lineTo(-w / 2 + 9, h / 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = hatch;
        ctx.beginPath();
        ctx.moveTo(w / 2 - 14, -h / 2 + 6);
        ctx.lineTo(w / 2 - 4, -h / 2 + 6);
        ctx.lineTo(w / 2 - 11, h / 2 - 2);
        ctx.lineTo(w / 2 - 20, h / 2 - 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, -h / 2, w / 2, 4, 0, 0, Math.PI * 2);
        ctx.fillStyle = SHEET;
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(w / 2 + 2, -2, 8, 11, 0, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
      } else if (p.kind === "teapot") {
        ctx.fillStyle = SHEET;
        ctx.beginPath();
        ctx.ellipse(0, 6, w / 2 - 6 + j(3), h / 2 - 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = hatch;
        ctx.beginPath();
        ctx.ellipse(0, 6, w / 2 - 6, h / 2 - 6, 0, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.lineTo(0, 6);
        ctx.fill();
        // spout and handle
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 8, 0);
        ctx.quadraticCurveTo(-w / 2 - 10, -6 + j(4), -w / 2 - 14, -h / 2 + 4);
        ctx.moveTo(-w / 2 + 8, 12);
        ctx.quadraticCurveTo(-w / 2 - 4, 6, -w / 2 - 14, -h / 2 + 4);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(w / 2 - 6, 4, 12, 16, 0, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
        // lid
        ctx.fillStyle = SHEET;
        ctx.beginPath();
        ctx.ellipse(0, -h / 2 + 9, 22, 7, 0, Math.PI, 0);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -h / 2 + 1, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // the visitor's URL segment, lettered on the pot
        ctx.fillStyle = INK;
        ctx.font = `italic 15px ${fell}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("/" + p.label, 0, 8);
      } else if (p.kind === "sugar") {
        ctx.fillStyle = SHEET;
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 4, -h / 2 + 10);
        ctx.quadraticCurveTo(-w / 2 + j(5), h / 2, 0, h / 2);
        ctx.quadraticCurveTo(w / 2, h / 2, w / 2 - 4, -h / 2 + 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, -h / 2 + 10, w / 2 - 4, 6, 0, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -h / 2 + 2, 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = hatch;
        ctx.fillRect(-w / 2 + 10, 0, w / 3, h / 2 - 6);
      } else {
        // the Hatter's hat, "In this Style 10/6"
        ctx.fillStyle = SHEET;
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 2, -h / 2);
        ctx.lineTo(w / 2 - 2 + j(6), -h / 2);
        ctx.lineTo(w / 2 - 12, h / 2 - 8);
        ctx.lineTo(-w / 2 + 12, h / 2 - 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = hatch;
        ctx.fillRect(-w / 2 + 11, h / 2 - 26, w - 22, 14);
        ctx.strokeRect(-w / 2 + 11, h / 2 - 26, w - 22, 14);
        ctx.fillStyle = SHEET;
        ctx.beginPath();
        ctx.ellipse(0, h / 2 - 5, w / 2 + 12, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.save();
        ctx.translate(14, -h / 2 + 30);
        ctx.rotate(0.12);
        ctx.fillRect(-14, -9, 28, 18);
        ctx.strokeRect(-14, -9, 28, 18);
        ctx.fillStyle = INK;
        ctx.font = `12px ${fell}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("10/6", 0, 1);
        ctx.restore();
      }
      ctx.restore();
    };

    const drawAlice = (x: number, y: number, s = 1, step = 0) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      inkLine(1.4);
      ctx.fillStyle = SHEET;
      ctx.beginPath(); // legs
      ctx.moveTo(-4, -12);
      ctx.lineTo(-5 + Math.sin(step) * 3, 0);
      ctx.moveTo(4, -12);
      ctx.lineTo(5 - Math.sin(step) * 3, 0);
      ctx.stroke();
      ctx.beginPath(); // dress
      ctx.moveTo(-6, -40);
      ctx.lineTo(6, -40);
      ctx.lineTo(15, -12);
      ctx.lineTo(-15, -12);
      ctx.closePath();
      ctx.fillStyle = hatch;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath(); // pinafore
      ctx.moveTo(-4, -38);
      ctx.lineTo(4, -38);
      ctx.lineTo(9, -15);
      ctx.lineTo(-9, -15);
      ctx.closePath();
      ctx.fillStyle = SHEET;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath(); // hair
      ctx.moveTo(-7, -50);
      ctx.quadraticCurveTo(-12, -38, -8, -30);
      ctx.moveTo(7, -50);
      ctx.quadraticCurveTo(12, -38, 8, -30);
      ctx.stroke();
      ctx.beginPath(); // head
      ctx.arc(0, -48, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 2.4; // hair band
      ctx.beginPath();
      ctx.arc(0, -49, 7.5, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.restore();
    };

    const drawWorld = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, host.clientWidth, host.clientHeight);
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);

      // the wall with the little door
      ctx.fillStyle = hatch;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(WALL_X, -40, WW - WALL_X + 40, WH + 80);
      ctx.globalAlpha = 1;
      inkLine(2);
      ctx.beginPath();
      ctx.moveTo(WALL_X, -40);
      ctx.lineTo(WALL_X, WH + 40);
      ctx.stroke();
      const dw = 46;
      const dh = 64;
      const dx = WALL_X + 30;
      const open = won && hops.length > 0 && climbT > hops[hops.length - 1].t0;
      ctx.fillStyle = open ? INK : SHEET;
      ctx.beginPath();
      ctx.moveTo(dx, doorBottom);
      ctx.lineTo(dx, doorBottom - dh + dw / 2);
      ctx.arc(dx + dw / 2, doorBottom - dh + dw / 2, dw / 2, Math.PI, 0);
      ctx.lineTo(dx + dw, doorBottom);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (!open) {
        ctx.beginPath();
        ctx.arc(dx + dw - 9, doorBottom - 26, 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = INK;
      ctx.font = `italic 17px ${fell}`;
      ctx.textAlign = "center";
      ctx.fillText("HOME", dx + dw / 2, doorBottom - dh - 10);
      // a little ledge to step onto
      ctx.beginPath();
      ctx.moveTo(WALL_X - 4, doorBottom);
      ctx.lineTo(dx + dw + 10, doorBottom);
      ctx.stroke();

      // the floating tea tray
      {
        const ty = doorBottom - TRAY.above + (reduced || won ? 0 : Math.sin(clock * 1.8) * 3);
        inkLine(1.8);
        ctx.fillStyle = SHEET;
        ctx.beginPath();
        ctx.ellipse(TRAY.x, ty + 3, TRAY.w / 2, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(TRAY.x, ty + 1, TRAY.w / 2 - 10, 3.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = hatch;
        ctx.beginPath();
        ctx.ellipse(TRAY.x, ty + 5, TRAY.w / 2 - 4, 5, 0, 0, Math.PI);
        ctx.fill();
        inkLine(1.1);
        for (const dx of [-24, 0, 24]) {
          ctx.beginPath();
          ctx.moveTo(TRAY.x + dx - 6, ty + 18);
          ctx.quadraticCurveTo(TRAY.x + dx, ty + 24, TRAY.x + dx + 6, ty + 18);
          ctx.stroke();
        }
        ctx.fillStyle = INK; // the label below is plain ink, not hatching
      }

      // the height you need
      ctx.setLineDash([6, 8]);
      inkLine(1.2);
      ctx.beginPath();
      ctx.moveTo(TABLE.x - TABLE.w / 2, doorBottom);
      ctx.lineTo(WALL_X, doorBottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `italic 15px ${fell}`;
      ctx.textAlign = "left";
      ctx.fillText("the height of the little door", TABLE.x - TABLE.w / 2, doorBottom - 8);

      // the table
      inkLine(2);
      ctx.fillStyle = SHEET;
      ctx.fillRect(TABLE.x - TABLE.w / 2, TABLE.y, TABLE.w, TABLE.h);
      ctx.strokeRect(TABLE.x - TABLE.w / 2, TABLE.y, TABLE.w, TABLE.h);
      ctx.fillStyle = hatch;
      ctx.fillRect(TABLE.x - TABLE.w / 2 + 4, TABLE.y + 12, TABLE.w - 8, 8);
      for (const lx of [TABLE.x - TABLE.w / 2 + 30, TABLE.x + TABLE.w / 2 - 44]) {
        ctx.fillStyle = hatch;
        ctx.fillRect(lx, TABLE.y + TABLE.h, 14, 60);
        ctx.strokeRect(lx, TABLE.y + TABLE.h, 14, 60);
      }

      for (const p of pieces) drawPiece(p);
      if (hanging) {
        // the string it swings on
        inkLine(1);
        ctx.beginPath();
        ctx.moveTo(hanging.body.position.x, -30);
        ctx.lineTo(hanging.body.position.x, hanging.body.position.y - SIZE[hanging.kind][1] / 2);
        ctx.stroke();
        drawPiece(hanging);
      }

      // Alice: waits at the foot of the table, then climbs and goes through the door
      if (!won) {
        drawAlice(TABLE.x - TABLE.w / 2 - 34, TABLE.y + TABLE.h + 60, 1.1);
      } else {
        const a = aliceAt(climbT);
        if (!a.gone) drawAlice(a.x, a.y, 1.1, a.air ? 0.6 : 0);
      }
    };

    // ---- loop ----
    let raf = 0;
    let last = 0;
    let acc = 0;
    let stackTop = TABLE.y;
    let nearSaid = false;
    let hops: Hop[] = [];
    const ALICE_HOME = { x: TABLE.x - TABLE.w / 2 - 34, y: TABLE.y + TABLE.h + 60 };
    const DOOR_X = WALL_X + 30 + 23;
    /** Floor, table edge, the top of each piece (lowest first), then a leap to the door's ledge. */
    const planHops = (): Hop[] => {
      const pts = [ALICE_HOME, { x: TABLE.x - TABLE.w / 2 + 22, y: TABLE.y }];
      const tops = pieces
        .map((p) => ({ x: p.body.position.x, y: p.body.bounds.min.y }))
        .sort((a, b) => b.y - a.y);
      let lastY = TABLE.y;
      for (const t of tops) {
        if (t.y < lastY - 12) {
          pts.push(t);
          lastY = t.y;
        }
      }
      pts.push({ x: TRAY.x, y: doorBottom - TRAY.above });
      pts.push({ x: DOOR_X, y: doorBottom });
      const out: Hop[] = [];
      let t0 = 0.5; // a moment to look up first
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const leap = i === pts.length - 2;
        const d = 0.34 + dist / (leap ? 900 : 1400);
        out.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y, t0, d, lift: 26 + dist * (leap ? 0.32 : 0.12) });
        t0 += d + 0.12;
      }
      return out;
    };
    /** Alice's feet at time t of her climb, and whether she's in the air. */
    const aliceAt = (t: number): { x: number; y: number; air: boolean; gone: boolean } => {
      if (!hops.length) return { ...ALICE_HOME, air: false, gone: false };
      for (const h of hops) {
        if (t < h.t0) return { x: h.x0, y: h.y0, air: false, gone: false };
        if (t <= h.t0 + h.d) {
          const u = (t - h.t0) / h.d;
          const y = h.y0 + (h.y1 - h.y0) * u - Math.sin(Math.PI * u) * h.lift;
          return { x: h.x0 + (h.x1 - h.x0) * u, y, air: true, gone: false };
        }
      }
      const end = hops[hops.length - 1];
      return { x: end.x1, y: end.y1, air: false, gone: t > end.t0 + end.d + 0.5 };
    };
    let lastShown = 0;
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
      last = ts;
      if (document.hidden) return;
      clock += dt;

      if (!won) {
        if (!hanging && clock >= spawnAt && clock >= toppleUntil) spawn();
        if (hanging) {
          if (pointerX !== null) hangX += (pointerX - hangX) * Math.min(1, dt * 12);
          else hangX += input.read() * 380 * dt;
          const half = SIZE[hanging.kind][0] / 2;
          hangX = Math.max(TABLE.x - TABLE.w / 2 + half - 30, Math.min(TABLE.x + TABLE.w / 2 - half + 30, hangX));
          const wantY = Math.max(HANG_Y, Math.min(400, stackTop - 130));
          hangY += (wantY - hangY) * Math.min(1, dt * 4);
          Body.setPosition(hanging.body, { x: hangX, y: hangY });
          Body.setAngle(hanging.body, 0);
        }
      }

      acc += dt;
      let steps = 0;
      while (acc >= 1 / 120 && steps < 8) {
        Engine.update(engine, 1000 / 120);
        acc -= 1 / 120;
        steps++;
      }

      // Off the table: one stray piece just goes; two or more is a collapse, start again.
      const fallen = won ? [] : pieces.filter((p) => p.body.position.y > WH + 60);
      if (fallen.length >= 2) {
        say(LINES.topple);
        resetStack();
        toppleUntil = clock + 1.2;
        nearSaid = false;
      } else if (fallen.length === 1) {
        say(LINES.stray);
        Composite.remove(engine.world, fallen[0].body);
        pieces.splice(pieces.indexOf(fallen[0]), 1);
      }

      // how tall, and how steady?
      stackTop = TABLE.y;
      let steady = pieces.length > 0;
      for (const p of pieces) {
        stackTop = Math.min(stackTop, p.body.bounds.min.y);
        if (!p.body.isSleeping && (p.body.speed > 0.08 || Math.abs(p.body.angularSpeed) > 0.005)) steady = false;
      }
      const reached = stackTop <= doorBottom + 6;
      if (!won) {
        if (reached && steady) {
          holdFor += dt;
          if (!nearSaid) {
            say(LINES.near);
            nearSaid = true;
          }
        } else holdFor = 0;
        const pct = Math.round(Math.min(1, (TABLE.y - stackTop) / (TABLE.y - doorBottom)) * 100);
        // only re-render when the shown value changes (whole percent, or half-second steps while holding)
        const shown = reached && steady ? 100 + Math.floor(Math.min(HOLD_TO_WIN, holdFor) * 2) / 2 : pct;
        if (shown !== lastShown) {
          lastShown = shown;
          setProgress(shown);
        }
        if (holdFor >= HOLD_TO_WIN) {
          won = true;
          if (hanging) {
            Composite.remove(engine.world, hanging.body);
            hanging = null;
          }
          for (const p of pieces) Body.setStatic(p.body, true);
          hops = planHops();
          setProgress(200);
          const total = hops.length ? hops[hops.length - 1].t0 + hops[hops.length - 1].d : 0;
          say(LINES.win);
          doneTimer = window.setTimeout(onDone, ((total + 1.3) / (reduced ? 2.5 : 1)) * 1000);
        }
      } else climbT += dt * (reduced ? 2.5 : 1);

      drawWorld();
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(doneTimer);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKey);
      Composite.clear(engine.world, false);
      Engine.clear(engine);
    };
  }, [path, depth, reduced, onDone, input]);

  const holding = progress > 100;
  const countdown = holding && progress < 200 ? Math.max(1, Math.ceil(HOLD_TO_WIN - (progress - 100))) : null;
  return (
    <div ref={hostRef} className={styles.scene}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        role="img"
        aria-label="An engraving-style tea table with a little door high on the wall. Tea things swing in from above to be stacked into a tower."
      />
      <div className={styles.caption} aria-live="polite">
        <span className={styles.who}>{caption[0]}</span> <span>{caption[1]}</span>
      </div>
      {countdown !== null && (
        <div className={styles.countdown} role="timer" aria-live="assertive" aria-label={`Hold steady: ${countdown}`}>
          <span key={countdown} className={styles.countNum}>
            {countdown}
          </span>
          <span className={styles.countLabel}>Hold steady…</span>
        </div>
      )}
      <div className={styles.meter} aria-hidden="true">
        <span style={{ width: `${Math.min(100, progress)}%` }} />
        <em>{progress >= 200 ? "Up she goes!" : holding ? `Hold steady… ${Math.max(0, Math.ceil(HOLD_TO_WIN - (progress - 100)))}` : `${Math.min(100, progress)}% of the way up`}</em>
      </div>
      <p className="visually-hidden">
        Move the swinging piece with the left and right arrow keys, or drag. Press Space or the Drop button to let go.
        Build the tower up to the dashed line and keep it steady for three seconds.
      </p>
      <div className={styles.pad}>
        <HoldButton dir={-1} input={input} label="Move left" />
        <button type="button" className={styles.drop} onClick={() => dropRef.current()}>
          Drop
        </button>
        <HoldButton dir={1} input={input} label="Move right" />
      </div>
    </div>
  );
}
