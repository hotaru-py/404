"use client";

import Matter from "matter-js";
import { useEffect, useRef, useState } from "react";
import { KeyPrompt, useKeyPrompt, type KeySource } from "./keycaps";
import type { SceneProps } from "./experience";
import { ALICE_TALL, drawInkAlice, paintInkAlice } from "./tower-alice";
import paperStyles from "./prologue/prologue.module.css";
import styles from "./tower.module.css";

const DROP_KEYS = new Set([" ", "Enter", "ArrowDown", "s", "S"]);
const DROP_CAPS = [{ id: "drop", glyph: "SPACE", wide: true }];
const DROP_IDS = ["drop"] as const;
/** Mirrors the drop keys onto the [SPACE] cap and the Drop button. */
const dropSource: KeySource = (fn) => {
  const on = (down: boolean) => (e: KeyboardEvent) => {
    if (!DROP_KEYS.has(e.key) || e.repeat || (e.target as HTMLElement).closest("button, a, input")) return;
    fn("drop", down);
  };
  const down = on(true);
  const up = on(false);
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  return () => {
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
  };
};

/*
 * Level 3, 1865 engraving: Tower of Tea. At the Mad Tea Party the little
 * door is too high to reach, so Alice stacks the tea things to climb to it.
 * Pieces sweep to and fro above the table on their own; the player only
 * picks the moment to drop. Teapots carry the visitor's URL segments, and
 * deeper URLs put the door higher. Alice (the inked paper
 * cut-out Eat Me leaves on the table) hops up onto each piece as it settles;
 * once she stands level with the door and the stack holds steady for three
 * seconds, she hops to the floating tray and through the door.
 * Lines in quotes are Carroll's (1865, public domain).
 */

const WW = 960; // world size in world units
const WH = 600;
const TABLE = { x: 420, y: 548, w: 560, h: 22 };
const WALL_X = 800;
/** The floating tea tray, nearer the middle than the door: Alice's stepping stone to it.
 *  Drawn only (no physics), so drops pass behind it and can't be stacked on it. */
const TRAY = { x: 610, w: 86, above: 82 };
const HANG_Y = 56;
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
  /** Seconds it has been at rest. */
  still: number;
  /** Checked once it first comes to rest: did it land on top of Alice's stair? */
  judged: boolean;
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

type Line = readonly [string, string];
const NAME: Record<Kind, string> = { saucer: "saucer", cup: "teacup", teapot: "teapot", sugar: "sugar bowl", hat: "Hatter’s hat" };
const LINES = {
  start: ["The Hatter", "“No room! No room!” The little door is up on the wall. Drop the tea things into a stair and Alice will climb it."],
  drop: [
    ["The Hatter", "“Twinkle, twinkle, little bat!”"],
    ["The March Hare", "“Have some more tea.”"],
    ["The Hatter", "“Why is a raven like a writing-desk?”"],
    ["The Dormouse", "…and they drew all manner of things…"],
  ],
  climb: (k: Kind): Line => ["", `Up she stepped, onto the ${NAME[k]}.`],
  tumble: ["", "Down, down, down she came, back onto the table!"],
  slip: ["", "Down she came, a step or two."],
  topple: ["The Hatter and the March Hare", "“No room! No room!” Down it all comes. Again!"],
  stray: ["The March Hare", "“No room!” That one’s gone over the edge. Wait for the middle."],
  miss: ["The March Hare", "“No room! No room!” he cried, and whisked it away. It must go on top of Alice’s stair."],
  near: ["Alice", "Nearly there. Hold steady…"],
  win: ["Alice", "Up I go, and through the little door!"],
} as const;
const CUP = SIZE.cup[1];
/** How far below its physics outline's top a piece's drawn top is, where Alice stands. */
const SURFACE: Record<Kind, number> = { saucer: 0, cup: 1, teapot: 4, sugar: 4, hat: 0 };
/** Where Alice stands when Eat Me leaves her: the left end of the tea table. */
const HOME = { x: TABLE.x - TABLE.w / 2 + 46, y: TABLE.y };

interface Hop {
  x0: number;
  y0: number;
  t0: number;
  d: number;
  lift: number;
  fall: boolean;
  /** Where she lands, read live so she lands on a piece even if it shifts. */
  to: () => { x: number; y: number };
  /** The piece she lands on (null: the table), or undefined for the tray and door. */
  onto?: Piece | null;
  land: () => void;
}

export default function TowerScene({ path, depth, reduced, onDone }: SceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dropRef = useRef<() => void>(() => {});
  const prompt = useKeyPrompt(hostRef, DROP_IDS, dropSource);
  const [caption, setCaption] = useState<Line>(LINES.start);
  const [meter, setMeter] = useState({ pct: 0, text: "" });
  const [count, setCount] = useState<number | null>(null);
  const [taught, setTaught] = useState(false);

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
    let sweepDir = 1;
    let hangY = 360;
    let spawnAt = 0.4;
    let clock = 0;
    let toppleUntil = 0;
    let holdFor = 0;
    let won = false;
    let doorOpen = false;
    let lastCaptionAt = 0;
    let doneTimer = 0;
    const art = paintInkAlice();
    const say = (line: Line) => {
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
      return { body, kind, label, jitter, offset, still: 0, judged: false };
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
    };
    dropRef.current = drop;

    const resetStack = () => {
      for (const p of pieces) Composite.remove(engine.world, p.body);
      pieces.length = 0;
      holdFor = 0;
    };

    // ---- input: the piece sweeps by itself; the player only picks when to let go ----
    const onDown = (e: PointerEvent) => {
      if (e.button === 0 || e.pointerType !== "mouse") drop();
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("button, a, input")) return;
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        if (!e.repeat) drop();
      }
    };
    canvas.addEventListener("pointerdown", onDown);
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
      const open = doorOpen;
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
      // Alice last, always in front of the tea things
      drawAliceNow();
    };

    // ---- Alice: no physics, she stands on the highest settled piece ----
    const al = { x: HOME.x, y: HOME.y, on: null as Piece | null, onY: HOME.y, onAngle: 0, hop: null as Hop | null, landAt: -9, gone: false, hops: 0 };
    /** The body's top surface at x (its outline's highest edge there), in world units. */
    const surfaceAt = (p: Piece, x: number) => {
      const v = p.body.vertices;
      let y = Infinity;
      for (let i = 0; i < v.length; i++) {
        const a = v[i];
        const b = v[(i + 1) % v.length];
        if ((x < a.x && x < b.x) || (x > a.x && x > b.x) || a.x === b.x) continue;
        y = Math.min(y, a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y));
      }
      // drawn lids and knobs sit a touch below the outline's top corners
      return (y === Infinity ? p.body.bounds.min.y : y) + SURFACE[p.kind];
    };
    /** Where her soles go on a piece: over its middle, kept inside its top surface. */
    const topOf = (p: Piece | null) => {
      if (!p) return HOME;
      const { min, max } = p.body.bounds;
      const inset = Math.min(16, (max.x - min.x) / 2 - 2);
      const x = Math.max(min.x + inset, Math.min(max.x - inset, p.body.position.x));
      return { x, y: surfaceAt(p, x) };
    };
    /** Has this piece gone from under her: taken away, sunk, or tipped over? */
    const lost = (p: Piece | null, y: number, angle: number) =>
      p !== null && (!pieces.includes(p) || p.body.bounds.min.y - y > 26 || Math.abs(p.body.angle - angle) > 0.6);
    const hopTo = (to: () => { x: number; y: number }, land: () => void, opts: { fall?: boolean; delay?: number; onto?: Piece | null } = {}) => {
      const b = to();
      const dist = Math.hypot(b.x - al.x, b.y - al.y);
      const fall = !!opts.fall;
      al.hop = {
        x0: al.x,
        y0: al.y,
        t0: clock + (opts.delay ?? 0),
        d: reduced ? 0 : fall ? 0.45 + dist / 1600 : 0.34 + dist / 1500,
        lift: fall ? 10 : 22 + Math.min(40, dist * 0.08),
        fall,
        to,
        onto: opts.onto,
        land,
      };
    };
    const standOn = (p: Piece | null) => () => {
      al.on = p;
      const t = topOf(p);
      al.onY = p ? p.body.bounds.min.y : t.y;
      al.onAngle = p ? p.body.angle : 0;
    };
    /** The highest piece that has come to rest (or the table). */
    const bestSpot = (except?: Piece | null): Piece | null => {
      let best: Piece | null = null;
      for (const p of pieces) {
        if (p === except || p.still < 0.25 || p.body.position.y > TABLE.y + 10) continue;
        if (!best || p.body.bounds.min.y < best.body.bounds.min.y) best = p;
      }
      return best;
    };
    const fallTo = (p: Piece | null) => {
      const drop = topOf(p).y - al.y;
      if (!won && drop > 40) say(p ? LINES.slip : LINES.tumble);
      hopTo(() => topOf(p), standOn(p), { fall: true, onto: p });
    };
    /*
     * A ballistic arc whose peak clears both the take-off and the landing tops,
     * so she never cuts through a piece's side. The landing point is read live.
     */
    const arc = (h: Hop, u: number, b: { x: number; y: number }) => {
      const peak = Math.min(h.y0, b.y) - h.lift;
      const r0 = Math.sqrt(h.y0 - peak);
      const r1 = Math.sqrt(b.y - peak);
      const um = r0 / (r0 + r1);
      const y = u < um ? peak + (h.y0 - peak) * (1 - u / um) ** 2 : peak + (b.y - peak) * ((u - um) / (1 - um)) ** 2;
      return { x: h.x0 + (b.x - h.x0) * u, y };
    };
    const updateAlice = () => {
      if (al.gone) return;
      const h = al.hop;
      if (h) {
        // what she's hopping to went from under her: come down instead
        if (h.onto && (!pieces.includes(h.onto) || (!h.fall && h.onto.body.speed > 1.5))) {
          al.hop = null;
          fallTo(bestSpot(h.onto));
          return;
        }
        const u = h.d > 0 ? Math.max(0, Math.min(1, (clock - h.t0) / h.d)) : clock >= h.t0 ? 1 : 0;
        const p = arc(h, u, h.to());
        al.x = p.x;
        al.y = p.y;
        if (u >= 1) {
          al.hop = null;
          al.landAt = clock;
          h.land();
        }
        return;
      }
      if (won) return;
      if (lost(al.on, al.onY, al.onAngle)) {
        fallTo(bestSpot(al.on));
        return;
      }
      // feet glued to whatever she's standing on, as it shifts or wobbles
      const here = topOf(al.on);
      al.x = here.x;
      al.y = here.y;
      const best = bestSpot();
      if (best && best !== al.on && topOf(best).y < here.y - 8) {
        hopTo(() => topOf(best), standOn(best), { onto: best });
        al.hops++;
        if (al.hops === 1) setTaught(true);
        if (al.hops <= 2 || clock - lastCaptionAt > 5 || Math.random() < 0.5) say(LINES.climb(best.kind));
        else say(LINES.drop[Math.floor(Math.random() * LINES.drop.length)]);
      }
    };
    const drawAliceNow = () => {
      if (al.gone) return;
      const h = al.hop;
      const air = !!h && clock >= h.t0 && h.d > 0;
      let sx = 1;
      let sy = 1;
      const k = (clock - al.landAt) / 0.22;
      if (!reduced && k >= 0 && k < 1) {
        const s = Math.sin(Math.PI * k);
        sy = 1 - 0.12 * s;
        sx = 1 + 0.07 * s;
      }
      let turn = 0;
      if (h && h.fall && air) {
        const u = Math.min(1, (clock - h.t0) / h.d);
        turn = Math.sin(Math.PI * u) * 0.7 * (h.to().x < h.x0 ? -1 : 1);
      }
      drawInkAlice(ctx, air ? art.air : art.stand, al.x, al.y, sx, sy, turn);
    };

    // ---- loop ----
    let raf = 0;
    let last = 0;
    let acc = 0;
    let stackTop = TABLE.y;
    let nearSaid = false;
    let shownText = "";
    let shownPct = -1;
    let shownCount: number | null = null;
    const DOOR_X = WALL_X + 30 + 23;
    const TRAY_SPOT = () => ({ x: TRAY.x, y: doorBottom - TRAY.above });
    const DOOR_SPOT = () => ({ x: DOOR_X, y: doorBottom });
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
      last = ts;
      if (document.hidden) return;
      clock += dt;

      if (!won) {
        // Level with the door: nothing more to drop, just hold steady.
        const atDoor = !al.hop && al.on !== null && al.y <= doorBottom + 6;
        if (atDoor && hanging) {
          Composite.remove(engine.world, hanging.body);
          hanging = null;
        }
        if (!hanging && !atDoor && clock >= spawnAt && clock >= toppleUntil) spawn();
        if (hanging) {
          // a steady ping-pong sweep over the table, a little quicker as she climbs
          const [hw, hh] = SIZE[hanging.kind];
          const lo = TABLE.x - TABLE.w / 2 + hw / 2 - 20;
          const hi = TABLE.x + TABLE.w / 2 - hw / 2 + 20;
          const climbed = Math.max(0, Math.min(1, (TABLE.y - al.y) / (TABLE.y - doorBottom)));
          hangX += sweepDir * (150 + 90 * climbed) * (reduced ? 0.55 : 1) * dt;
          if (hangX > hi) {
            hangX = hi;
            sweepDir = -1;
          } else if (hangX < lo) {
            hangX = lo;
            sweepDir = 1;
          }
          // swing clear above Alice's head
          const wantY = Math.max(HANG_Y, Math.min(400, Math.min(stackTop, al.y) - ALICE_TALL - 22 - hh / 2));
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
        if (clock - lastCaptionAt > 1.2) say(LINES.topple);
        resetStack();
        toppleUntil = clock + 1.2;
        nearSaid = false;
      } else if (fallen.length === 1) {
        if (clock - lastCaptionAt > 1.2) say(LINES.stray);
        Composite.remove(engine.world, fallen[0].body);
        pieces.splice(pieces.indexOf(fallen[0]), 1);
      }

      // how tall, and how steady?
      stackTop = TABLE.y;
      let steady = pieces.length > 0;
      for (const p of pieces) {
        stackTop = Math.min(stackTop, p.body.bounds.min.y);
        const rest = p.body.isSleeping || (p.body.speed < 0.08 && Math.abs(p.body.angularSpeed) < 0.005);
        p.still = rest ? p.still + dt : 0;
        if (!rest) steady = false;
      }
      // A piece that comes to rest below Alice's spot missed her stair: whisk it away, so
      // the table never silts up with stray tea things.
      if (!won) {
        const level = al.hop ? al.hop.to().y : al.y;
        for (const p of [...pieces]) {
          if (p.judged || p.still < 0.25) continue;
          p.judged = true;
          if (p !== al.on && p !== al.hop?.onto && topOf(p).y >= level - 8) {
            Composite.remove(engine.world, p.body);
            pieces.splice(pieces.indexOf(p), 1);
            say(LINES.miss);
          }
        }
      }
      updateAlice();

      if (!won) {
        const standing = !al.hop && al.on !== null;
        const reached = standing && al.y <= doorBottom + 6;
        if (reached && steady) {
          holdFor += dt;
          if (!nearSaid) {
            say(LINES.near);
            nearSaid = true;
          }
        } else holdFor = 0;
        const feet = al.hop ? al.hop.to().y : al.y;
        const pct = Math.round(Math.max(0, Math.min(1, (TABLE.y - feet) / (TABLE.y - doorBottom))) * 100);
        const short = Math.ceil(Math.max(0, feet - doorBottom - 6) / CUP);
        const text = reached
          ? "Level with the door. Hold steady!"
          : short <= 0
            ? "Alice is nearly level with the door"
            : `Alice is ${short === 1 ? "a teacup" : `${short} teacups`} below the door`;
        if (text !== shownText || pct !== shownPct) {
          shownText = text;
          shownPct = pct;
          setMeter({ pct, text });
        }
        const n = holdFor > 0 ? Math.max(1, Math.ceil(HOLD_TO_WIN - holdFor)) : null;
        if (n !== shownCount) {
          shownCount = n;
          setCount(n);
        }
        if (holdFor >= HOLD_TO_WIN) {
          won = true;
          if (hanging) {
            Composite.remove(engine.world, hanging.body);
            hanging = null;
          }
          for (const p of pieces) Body.setStatic(p.body, true);
          setCount(null);
          setMeter({ pct: 100, text: "Up she goes!" });
          say(LINES.win);
          // a moment to look up, onto the tray, then a leap through the door
          hopTo(TRAY_SPOT, () => {
            hopTo(
              DOOR_SPOT,
              () => {
                doneTimer = window.setTimeout(() => {
                  al.gone = true;
                  doneTimer = window.setTimeout(onDone, reduced ? 300 : 800);
                }, reduced ? 300 : 450);
              },
              { delay: reduced ? 0.5 : 0.15 },
            );
          }, { delay: reduced ? 0.5 : 0.35 });
        }
      } else if (al.hop && al.hop.to === DOOR_SPOT && clock >= al.hop.t0) doorOpen = true;

      drawWorld();
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(doneTimer);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
        window.removeEventListener("keydown", onKey);
      Composite.clear(engine.world, false);
      Engine.clear(engine);
    };
  }, [path, depth, reduced, onDone]);

  return (
    <div ref={hostRef} className={styles.scene}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        role="img"
        aria-label="An engraving-style tea table with a little door high on the wall. Alice stands on the table; tea things sweep to and fro above it, to be dropped into a stair for her. Click or tap to drop."
      />
      <div className={styles.say} aria-live="polite">
        <span className={paperStyles.sheet}>
          <span>
            {caption[0] && <span className={styles.who}>{caption[0]}: </span>}
            {caption[1]}
          </span>
        </span>
        <span className={styles.hint} data-on={taught ? undefined : ""} aria-hidden="true">
          The tea things swing by themselves
          <span className={styles.fineOnly}>
            <KeyPrompt caps={DROP_CAPS} label="to drop" state={prompt} tone="paper" />
          </span>
          <span className={styles.coarseOnly}>· tap or Drop to let go</span>
        </span>
      </div>
      {count !== null && (
        <div className={styles.countdown} role="timer" aria-live="assertive" aria-label={`Hold steady: ${count}`}>
          <span key={count} className={styles.countNum}>
            {count}
          </span>
          <span className={styles.countLabel}>Hold steady!</span>
        </div>
      )}
      <div className={styles.meter} aria-hidden="true">
        <span style={{ width: `${meter.pct}%` }} />
        <em>{meter.text}</em>
      </div>
      <p className="visually-hidden">
        A piece of the tea things sweeps left and right above the table by itself. Press Space, Enter or the Drop
        button, or tap the picture, to let it go.
        Alice hops up onto each piece once it settles. Build her a stair up to the dashed line by the little door,
        then keep it steady for three seconds and she climbs through.
      </p>
      <div className={styles.pad}>
        <button type="button" className={styles.drop} data-key="drop" onClick={() => dropRef.current()} aria-label="Drop the swinging piece">
          Drop
        </button>
      </div>
    </div>
  );
}
