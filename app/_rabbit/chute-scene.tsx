"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { SceneProps } from "./experience";
import { Arrow, KeyPrompt, useKeyPrompt } from "./keycaps";
import { HoldButton, STEER_KEYS, useSteer, useSteerSource } from "./steer";
import { disposeAll, fitTo, lowPower, makeRenderer, precompile, runLoop } from "./three-kit";
import * as P from "./chute-paper";
import styles from "./chute.module.css";
import { ShelfCount } from "./chute-shelf-count";

/*
 * Level 1, a paper theatre in 3D: Alice falling down the rabbit hole.
 * "She looked at the sides of the well, and noticed that they were filled with
 * cupboards and book-shelves; here and there she saw maps and pictures hung
 * upon pegs." Every segment of the broken URL is one bookshelf. Steer her past
 * the Queen's playing-card gardeners (Two, Five and Seven, from the book), who
 * patrol between the shelves. Three hearts; touch a card and lose one. Take
 * down the jars of ORANGE MARMALADE on the way (empty, every one). Land on the
 * heap of sticks and dry leaves. Lose every heart and it's "Off with its head!"
 */

const HALF = 2.3; // inner half-width of the well, where Alice can go
const LH = 0.5; // Alice's half-width (the letter's, so the game plays the same)
const BODY = 0.45; // her middle, above her feet: what the cards and jars touch
const LEDGE = 2.9; // shelf length from its wall
const SPACING = 5.2;
const FALL = 2.0; // units per second on the first floor: slowly, as in the book
const SLOT = { x0: -0.85, x1: 0.85 }; // the heap
const HEARTS = 3;
const WELL_R = 3.6; // the well is round; its axis sits behind the play
const WELL_Z = -1.6;
const FALLBACK = ["/down", "/deeper", "/darker", "/lost", "/gone", "/away"];
const CARDS = [
  { rank: "2", suit: "♠", red: false },
  { rank: "5", suit: "♠", red: false },
  { rank: "7", suit: "♠", red: false },
  { rank: "9", suit: "♥", red: true },
  { rank: "10", suit: "♦", red: true },
];
const JAR_LINES = [
  "She took down a jar: ORANGE MARMALADE. Empty. How disappointing.",
  "Another jar. Empty, of course.",
  "ORANGE MARMALADE, said the label. It was not.",
  "Empty again! She tucked it into a cupboard as she fell past.",
  "Not a spoonful left. How very disappointing.",
];
const STEER_CAPS = [
  { id: "left", glyph: <Arrow dir={-1} />, corner: "A" },
  { id: "right", glyph: <Arrow dir={1} />, corner: "D" },
];

interface Ledge {
  y: number;
  side: -1 | 1;
  x0: number;
  x1: number;
  label: string;
}
interface Guard {
  mesh: THREE.Mesh;
  name: string;
  y: number;
  speed: number;
  phase: number;
}
interface Jar {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  phase: number;
  taken: boolean;
}

function makeLedges(path: string): Ledge[] {
  const segs = path
    .split("/")
    .filter(Boolean)
    .map((s) => "/" + s.toLowerCase());
  const n = Math.max(3, Math.min(6, segs.length));
  return Array.from({ length: n }, (_, i) => {
    const side: -1 | 1 = i % 2 ? 1 : -1;
    return {
      y: -3 - i * SPACING,
      side,
      x0: side < 0 ? -HALF : HALF - LEDGE,
      x1: side < 0 ? -HALF + LEDGE : HALF,
      label: segs[i] ?? FALLBACK[i],
    };
  });
}

const overlaps = (x: number, l: { x0: number; x1: number }) => x + LH > l.x0 + 0.05 && x - LH < l.x1 - 0.05;
const onHeap = (x: number) => x - LH >= SLOT.x0 - 0.15 && x + LH <= SLOT.x1 + 0.15;
const cardName = (c: (typeof CARDS)[number]) =>
  `${c.rank === "10" ? "Ten" : ["", "", "Two", "", "", "Five", "", "Seven", "", "Nine"][Number(c.rank)]} of ${c.red ? (c.suit === "♥" ? "Hearts" : "Diamonds") : "Spades"}`;

/** A paper cut-out material: alpha-tested so it sorts and shadows like card. */
const paperMat = (map: THREE.Texture, side: THREE.Side = THREE.FrontSide, color = 0xffffff) =>
  new THREE.MeshStandardMaterial({ map, color, alphaTest: 0.5, roughness: 0.92, side });

export default function ChuteScene({ path, reduced, onDone }: SceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLDivElement>(null);
  const retryRef = useRef<() => void>(() => {});
  const tryAgainRef = useRef<HTMLButtonElement>(null);
  // The stage hands over a new onDone when it starts the next transition; keep
  // the landed well on screen under it instead of rebuilding from the top.
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);
  const steer = useSteer();
  const input = steer.input;
  const prompt = useKeyPrompt(hostRef, STEER_KEYS, useSteerSource(input));
  const [note, setNote] = useState("Down, down, down.");
  const [hearts, setHearts] = useState(HEARTS);
  const [got, setGot] = useState(0);
  // one jar above the first shelf, two per floor
  const totalShelves = makeLedges(path).length; // one shelf per URL segment
  const totalJars = 1 + 2 * totalShelves;
  const [shelf, setShelf] = useState(0);
  const [state, setState] = useState<"play" | "won" | "over">("play");

  useEffect(() => {
    if (state === "over") tryAgainRef.current?.focus({ preventScroll: true });
  }, [state]);

  useEffect(() => {
    const host = hostRef.current!;
    const gl = glRef.current!;
    const low = lowPower();
    const renderer = makeRenderer(gl);
    const scene = new THREE.Scene();
    const fogTop = new THREE.Color(0x2a1a12);
    const fogDeep = new THREE.Color(0x0b0604);
    const fogCol = fogTop.clone();
    scene.background = fogCol;
    scene.fog = new THREE.Fog(fogCol, 9, 25);
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 120);
    const unfit = fitTo(gl, renderer, camera);

    // Textures with lettering repaint once the engraved face has loaded.
    const repaint: (() => void)[] = [];
    const lettered = (paint: () => HTMLCanvasElement) => {
      const t = P.texture(paint());
      repaint.push(() => {
        t.image = paint();
        t.needsUpdate = true;
      });
      return t;
    };

    const hemi = new THREE.HemisphereLight(0xffe6c8, 0x2a1a12, 1.0);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffd7a0, 1.5);
    key.castShadow = !low;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0015;
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 6, bottom: -6, near: 0.5, far: 30 });
    scene.add(key, key.target);
    const glow = new THREE.PointLight(0xffc890, 2.2, 5, 1);
    scene.add(glow);

    const ledges = makeLedges(path);
    const bottom = ledges[ledges.length - 1].y - SPACING;
    const heapTop = bottom + 0.5;
    const top = 8;
    const height = top - bottom;
    const midY = (top + bottom) / 2;

    // ---- the well: a round earthen shaft, seen through a paper proscenium ----
    const earthTex = P.texture(P.paintEarth());
    earthTex.wrapS = earthTex.wrapT = THREE.RepeatWrapping;
    earthTex.repeat.set(4, height / 3.5);
    const arcStart = Math.acos(2.5 / WELL_R); // open at the front, like a stage
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(WELL_R, WELL_R, height, 48, 1, true, arcStart, Math.PI * 2 - arcStart * 2),
      new THREE.MeshStandardMaterial({ map: earthTex, roughness: 1, side: THREE.BackSide }),
    );
    wall.position.set(0, midY, WELL_Z);
    wall.receiveShadow = true;
    scene.add(wall);
    const floorTex = earthTex.clone();
    floorTex.repeat.set(3, 2.4);
    // the floor runs out under the stage's footlights, so the camera never sees past it
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(13, 11), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 1, color: 0xc8b4a0 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, bottom, 0);
    floor.receiveShadow = true;
    scene.add(floor);

    const wingTex = P.texture(P.paintWing());
    wingTex.wrapT = THREE.RepeatWrapping;
    wingTex.repeat.set(1, height / 9);
    const wingMat = paperMat(wingTex, THREE.DoubleSide, 0xb8a898);
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.PlaneGeometry(4, height), wingMat);
      wing.position.set(s * 3.97, midY, 0.75);
      wing.scale.x = s < 0 ? 1 : -1;
      scene.add(wing);
    }

    // ---- oil lamps on pegs, a few lights handed between them ----
    const lampMat = paperMat(P.texture(P.paintLamp()));
    const lampGeo = new THREE.PlaneGeometry(0.42, (0.42 * P.LAMP.h) / P.LAMP.w);
    const flameMat = new THREE.SpriteMaterial({ map: P.texture(P.paintFlame()), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true });
    const lampH = (0.42 * P.LAMP.h) / P.LAMP.w;
    const flameDrop = lampH / 2 + (P.LAMP.flameY / P.LAMP.h - 0.5) * lampH;
    const lamps: { swing: THREE.Group; flame: THREE.Sprite; y: number; phase: number }[] = [];
    let li = 0;
    for (let y = 4; y > bottom + 1; y -= 3.6, li++) {
      const phi = (li % 2 ? 1 : -1) * 0.84;
      const g = new THREE.Group();
      g.position.set(Math.sin(phi) * (WELL_R - 0.2), y, WELL_Z - Math.cos(phi) * (WELL_R - 0.2));
      g.rotation.y = -phi;
      const swing = new THREE.Group();
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.y = -lampH / 2;
      const flame = new THREE.Sprite(flameMat);
      flame.position.set(0, -flameDrop, 0.03);
      flame.scale.setScalar(0.55);
      swing.add(lamp, flame);
      g.add(swing);
      scene.add(g);
      lamps.push({ swing, flame, y, phase: li * 1.7 });
    }
    const lights = Array.from({ length: low ? 2 : 3 }, () => {
      const l = new THREE.PointLight(0xffa44f, 7, 7.5, 1);
      scene.add(l);
      return l;
    });

    // ---- cupboards, book-shelves, maps and pictures hung upon pegs ----
    const rand = P.rng(path.length + 7);
    const placed: Record<P.DecorKind, THREE.Matrix4[]> = { bookcase: [], cupboard: [], picture: [], map: [], portrait: [] };
    const weights: [P.DecorKind, number][] = [["bookcase", 2.2], ["cupboard", 2], ["picture", 1.4], ["map", 1.2], ["portrait", 1]];
    const pick = () => {
      let v = rand() * weights.reduce((a, [, w]) => a + w, 0);
      for (const [k, w] of weights) if ((v -= w) <= 0) return k;
      return "bookcase" as P.DecorKind;
    };
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    let row = 0;
    for (let y = top - 1; y > bottom + 0.6; y -= 1.75, row++) {
      const n = 3;
      for (let i = 0; i < n; i++) {
        const phi = -1.25 + (i + (row % 2) * 0.5) * 0.95 + (rand() - 0.5) * 0.3;
        if (phi > 1.35) continue;
        const yy = y + (rand() - 0.5) * 0.5;
        if (lamps.some((l, j) => Math.abs(l.y - lampH / 2 - yy) < 1 && Math.abs((j % 2 ? 1 : -1) * 0.84 - phi) < 0.38)) continue;
        const kind = pick();
        const [, , w, h] = P.DECOR_SIZE[kind];
        const hung = kind === "picture" || kind === "map" || kind === "portrait";
        e.set(0, -phi, hung ? (rand() - 0.5) * 0.12 : 0);
        q.setFromEuler(e);
        const r = WELL_R - 0.05 - i * 0.004;
        placed[kind].push(new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(phi) * r, yy, WELL_Z - Math.cos(phi) * r), q, new THREE.Vector3(w, h, 1)));
      }
    }
    const unitPlane = new THREE.PlaneGeometry(1, 1);
    for (const kind of P.DECOR) {
      const list = placed[kind];
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(unitPlane.clone(), paperMat(P.texture(P.paintDecor(kind)), THREE.FrontSide, 0xd9c9b2), list.length);
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.receiveShadow = true;
      scene.add(im);
      if (kind === "map") {
        const t = (im.material as THREE.MeshStandardMaterial).map!;
        repaint.push(() => {
          t.image = P.paintDecor("map");
          t.needsUpdate = true;
        });
      }
    }
    unitPlane.dispose();

    // ---- one bookshelf per URL segment, labelled with its segment ----
    const woodTex = P.texture(P.paintWood());
    const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85 });
    const bookMats = [0, 1].map((i) => paperMat(P.texture(P.paintBookRow(13 + i * 17)), THREE.DoubleSide));
    const bookGeo = new THREE.PlaneGeometry(1.75, (1.75 * 168) / 512);
    const tags: { mat: THREE.SpriteMaterial; th: number; w: number; phase: number }[] = [];
    for (const [i, l] of ledges.entries()) {
      const x0 = l.side < 0 ? l.x0 - 0.9 : l.x0;
      const x1 = l.side < 0 ? l.x1 : l.x1 + 0.9;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.16, 1.3), woodMat);
      plank.position.set((x0 + x1) / 2, l.y - 0.08, 0.05);
      plank.castShadow = plank.receiveShadow = true;
      scene.add(plank);
      const books = new THREE.Mesh(bookGeo, bookMats[i % 2]);
      books.position.set(l.side < 0 ? l.x0 + 0.95 : l.x1 - 0.95, l.y + (1.75 * 168) / 512 / 2 - 0.02, -0.4);
      books.scale.x = l.side;
      books.castShadow = true;
      scene.add(books);
      // a gift tag on a string, from a nail in the shelf front near the open end
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: lettered(() => P.paintTag(l.label)), alphaTest: 0.5, fog: false }));
      const tagW = 1.5;
      tag.scale.set(tagW, (tagW * P.TAG.h) / P.TAG.w, 1);
      tag.center.set(0.5, 1 - P.TAG.nailY / P.TAG.h); // pivot on the nail
      tag.position.set((l.side < 0 ? l.x1 : l.x0) + l.side * 0.8, l.y - 0.1, 0.72);
      tag.material.rotation = reduced ? 0.05 : 0;
      scene.add(tag);
      tags.push({ mat: tag.material, th: 0, w: 0, phase: i * 1.3 });
    }

    // ---- the heap of sticks and dry leaves ----
    const heap = new THREE.Mesh(new THREE.PlaneGeometry(2.9, (2.9 * 220) / 512), paperMat(P.texture(P.paintHeap()), THREE.DoubleSide));
    heap.position.set(0, bottom - 0.12 + (2.9 * 220) / 512 / 2, 0.3);
    heap.castShadow = heap.receiveShadow = true;
    scene.add(heap);
    const leafMat = paperMat(P.texture(P.paintLeaf()), THREE.DoubleSide);
    const leafGeo = new THREE.PlaneGeometry(0.17, 0.17);
    const leaves = Array.from({ length: reduced ? 0 : 14 }, () => {
      const m = new THREE.Mesh(leafGeo, leafMat);
      m.position.set(0, bottom + 0.3, 0.6);
      scene.add(m);
      return { m, v: new THREE.Vector3(), spin: 0 };
    });

    // ---- the Queen's cards: one per floor, two from the second floor down ----
    const cardScale = 0.5 / P.CARD_BODY.w; // the card body keeps the old 0.5 × 0.72
    const cardGeo = new THREE.PlaneGeometry(P.CARD_W * cardScale, P.CARD_H * cardScale);
    const cardLift = (P.CARD_H / 2 - (P.CARD_BODY.y + P.CARD_BODY.h / 2)) * cardScale;
    cardGeo.translate(0, cardLift, 0);
    const guards: Guard[] = [];
    let ci = 0;
    for (let i = 0; i < ledges.length; i++) {
      const gapTop = ledges[i].y;
      const ys = i === 0 ? [gapTop - SPACING * 0.55] : [gapTop - SPACING * 0.35, gapTop - SPACING * 0.75];
      for (const y of ys) {
        const c = CARDS[ci % CARDS.length];
        const seed = ci++;
        const mesh = new THREE.Mesh(cardGeo, paperMat(lettered(() => P.paintCard(c.rank, c.suit, c.red, seed + 3)), THREE.DoubleSide));
        mesh.castShadow = true;
        mesh.position.set(0, y, 0.42);
        scene.add(mesh);
        guards.push({ mesh, name: cardName(c), y, speed: 1.1 + i * 0.25 + Math.random() * 0.3, phase: Math.random() * Math.PI * 2 });
      }
    }

    // ---- jars of ORANGE MARMALADE ----
    const jarGeo = new THREE.PlaneGeometry(0.42, 0.525);
    const jarMat = paperMat(lettered(P.paintJar), THREE.DoubleSide);
    const jarList: Jar[] = [];
    const jarYs = [0.2, ...ledges.flatMap((l, i) => [l.y - SPACING * (i === 0 ? 0.25 : 0.55), l.y - SPACING * 0.92])];
    for (const y of jarYs) {
      const x = (Math.random() * 2 - 1) * (HALF - 0.6);
      const mesh = new THREE.Mesh(jarGeo, jarMat);
      mesh.position.set(x, y + BODY, 0.48);
      mesh.castShadow = true;
      scene.add(mesh);
      jarList.push({ mesh, x, y, phase: Math.random() * 6, taken: false });
    }

    // ---- Alice: a double-sided paper cut-out, skirt billowing ----
    const aliceW = 0.95;
    const aliceH = (aliceW * P.ALICE_H) / P.ALICE_W;
    const feet = aliceH / 2 - (P.ALICE_FEET / P.ALICE_H) * aliceH; // feet below the plane's middle
    const fronts = [0, 0.65, 1].map((f) => P.texture(P.paintAlice(f, false)));
    const backs = [0, 0.65, 1].map((f) => P.texture(P.paintAlice(f, true)));
    const aliceGeo = new THREE.PlaneGeometry(aliceW, aliceH);
    const frontMat = paperMat(fronts[0]);
    const backMat = paperMat(backs[0]);
    const alice = new THREE.Group(); // at her feet: squash from here
    const turn = new THREE.Group(); // at her middle: sway and spin from here
    turn.position.y = BODY + 0.1;
    const front = new THREE.Mesh(aliceGeo, frontMat);
    const back = new THREE.Mesh(aliceGeo, backMat);
    back.rotation.y = Math.PI;
    for (const m of [front, back]) {
      m.position.y = -feet - turn.position.y; // soles on the group's origin
      m.castShadow = true;
      turn.add(m);
    }
    back.position.z = -0.002;
    alice.add(turn);
    scene.add(alice);
    const setFrame = (k: number) => {
      if (frontMat.map !== fronts[k]) {
        frontMat.map = fronts[k];
        backMat.map = backs[k];
      }
    };

    // ---- game state ----
    let x = 0;
    let y = 2;
    let vx = 0;
    let resting: number | "floor" | null = null;
    let mode: "play" | "won" | "over" = "play";
    let t = 0;
    let camY = y;
    let lives = HEARTS;
    let safeUntil = 0;
    let shake = 0;
    let got = 0;
    let doneTimer = 0;
    let squashAt = -10;
    let landAt = -10;
    let saidAt = -10;
    let jarLine = 0;
    let milestones = 0;
    let shownShelf = -1;
    const fallTotal = 2 - heapTop;
    const say = (line: string) => {
      saidAt = t;
      setNote(line);
    };
    const reset = () => {
      x = 0;
      y = 2;
      vx = 0;
      resting = null;
      mode = "play";
      camY = y;
      lives = HEARTS;
      safeUntil = t + 1;
      got = 0;
      milestones = 0;
      landAt = -10;
      jarList.forEach((j) => {
        j.taken = false;
        j.mesh.visible = true;
      });
      leaves.forEach((l) => (l.m.visible = false));
      setHearts(HEARTS);
      setGot(0);
      setState("play");
      say("Down, down, down, once more. Dodge the cards; take down the jars.");
    };
    retryRef.current = reset;

    const v = new THREE.Vector3();
    const tick = (dt: number) => {
      t += dt;
      // the cards patrol whatever Alice is doing
      for (const gd of guards) {
        const span = HALF - 0.35;
        gd.mesh.position.x = Math.sin(t * gd.speed + gd.phase) * span;
        gd.mesh.rotation.y = reduced ? 0 : Math.sin(t * gd.speed * 2 + gd.phase) * 0.35;
        gd.mesh.position.y = gd.y + (reduced ? 0 : Math.abs(Math.sin(t * gd.speed * 3 + gd.phase)) * 0.08);
      }
      for (const j of jarList)
        if (!j.taken && !reduced) {
          j.mesh.rotation.y = Math.sin(t * 1.4 + j.phase) * 0.55;
          j.mesh.position.y = j.y + BODY + Math.sin(t * 2 + j.phase) * 0.05;
        }

      if (mode === "play") {
        const floorN = Math.max(0, Math.min(ledges.length, Math.floor((2 - y) / SPACING)));
        const fall = FALL * (1 + floorN * 0.1) * (reduced ? 1.2 : 1);
        const dir = input.read();
        vx += (dir * 5.6 - vx) * Math.min(1, dt * 9);
        x = Math.max(-HALF + LH, Math.min(HALF - LH, x + vx * dt));

        if (typeof resting === "number") {
          if (!overlaps(x, ledges[resting])) resting = null;
        } else if (resting === "floor") {
          if (onHeap(x)) resting = null;
        }
        if (resting === null) {
          const ny = y - fall * dt;
          for (let i = 0; i < ledges.length; i++) {
            const l = ledges[i];
            if (y >= l.y && ny < l.y && overlaps(x, l)) {
              resting = i;
              squashAt = t;
              tags[i].w += 0.8; // the shelf jolts and the tag swings
              say(`She landed on the ${l.label} shelf. Steer off the edge to keep falling.`);
              break;
            }
          }
          y = resting === null ? ny : ledges[resting].y;
          if (resting === null && y <= heapTop && onHeap(x)) {
            mode = "won";
            y = heapTop;
            landAt = squashAt = t;
            setState("won");
            say(`Thump! thump! Down she came upon a heap of sticks and dry leaves, and the fall was over. ${got} of ${jarList.length} jars, every one empty.`);
            leaves.forEach((l, i) => {
              l.m.visible = true;
              l.m.position.set(x + (Math.random() - 0.5) * 0.8, heapTop + 0.1, 0.6 + Math.random() * 0.3);
              const a = (i / leaves.length) * Math.PI - Math.PI;
              l.v.set(Math.cos(a) * -1.6 * (0.5 + Math.random()), 2 + Math.random() * 2, (Math.random() - 0.3) * 0.8);
              l.spin = (Math.random() - 0.5) * 12;
            });
            doneTimer = window.setTimeout(() => doneRef.current(), reduced ? 1400 : 3000);
          } else if (resting === null && y <= bottom) {
            y = bottom;
            resting = "floor";
            say("So close. Steer onto the heap of sticks and dry leaves.");
          }
        }

        // the book's asides, on the way down
        const progress = (2 - y) / fallTotal;
        if (mode === "play" && milestones === 0 && progress > 0.48) {
          milestones = 1;
          say("Down, down, down. Would the fall never come to an end!");
        } else if (mode === "play" && milestones === 1 && progress > 0.8) {
          milestones = 2;
          say("“I wonder if I shall fall right through the earth!”");
        }

        // cards: lose a heart, a moment of safety, a shove away from the card
        if (t > safeUntil && mode === "play") {
          for (const gd of guards) {
            if (Math.abs(gd.mesh.position.x - x) < LH + 0.22 && Math.abs(gd.mesh.position.y - (y + BODY)) < 0.42) {
              lives -= 1;
              safeUntil = t + 1.3;
              shake = reduced ? 0 : 0.35;
              vx = Math.sign(x - gd.mesh.position.x || 1) * 6;
              setHearts(lives);
              if (lives <= 0) {
                mode = "over";
                setState("over");
                say(`The ${gd.name} caught Alice.`);
              } else say(`Ouch! The ${gd.name}. ${lives} ${lives === 1 ? "heart" : "hearts"} left.`);
              break;
            }
          }
        }
        // jars, and a word from the narrator now and then
        for (const j of jarList) {
          if (!j.taken && Math.abs(j.x - x) < LH + 0.1 && Math.abs(j.y - y) < 0.5) {
            j.taken = true;
            j.mesh.visible = false;
            got += 1;
            setGot(got);
            if (mode === "play" && t - saidAt > 1.6) say(JAR_LINES[jarLine++ % JAR_LINES.length]);
          }
        }
      }

      // which shelf she has reached: every shelf at or above her feet
      let reached = 0;
      for (const l of ledges) if (y <= l.y) reached++;
      if (reached !== shownShelf) {
        shownShelf = reached;
        setShelf(reached);
      }

      // ---- Alice ----
      const falling = resting === null && mode === "play";
      const motion = !reduced;
      setFrame(falling ? (motion ? 1 + (Math.floor(t * 5.5) % 2) : 2) : 0);
      let hop = 0;
      const since = t - landAt;
      if (mode === "won" && motion && since < 0.75) {
        hop = since < 0.42 ? Math.sin((since / 0.42) * Math.PI) * 0.26 : Math.sin(((since - 0.42) / 0.33) * Math.PI) * 0.09;
        if (since >= 0.42 && since - dt < 0.42) squashAt = t; // thump!
      }
      alice.position.set(x, y + hop, 0.55);
      const sq = motion ? Math.exp(-(t - squashAt) * 9) * Math.cos((t - squashAt) * 16) * 0.2 : 0;
      alice.scale.set(1 + sq * 0.6, 1 - sq, 1);
      let spin = 0;
      if (falling && motion) {
        const s = (t + 3) % 7.5;
        if (s < 1.3) spin = (1 - Math.cos((s / 1.3) * Math.PI)) * Math.PI;
      }
      turn.rotation.y = (falling && motion ? Math.sin(t * 0.9) * 0.3 : 0) + spin;
      turn.rotation.z = falling && motion ? Math.sin(t * 1.7) * 0.12 - vx * 0.05 : -vx * 0.03;
      // flash while safe after a hit
      alice.visible = mode !== "play" || t > safeUntil || Math.floor(t * 12) % 2 === 0;

      for (const l of leaves) {
        if (!l.m.visible) continue;
        l.v.y -= 6 * dt;
        l.v.multiplyScalar(1 - dt * 1.2);
        l.m.position.addScaledVector(l.v, dt);
        l.m.rotation.z += l.spin * dt;
        l.m.rotation.x += l.spin * 0.5 * dt;
        if (l.m.position.y < bottom + 0.05) l.m.position.y = bottom + 0.05;
      }

      // ---- camera, light and the dark below ----
      const target = Math.max(reduced ? Math.round(y / SPACING) * SPACING : y, bottom + 1.3);
      camY += (target - camY) * Math.min(1, dt * (reduced ? 30 : 3));
      shake = Math.max(0, shake - dt);
      const sx = shake ? (Math.random() - 0.5) * shake * 0.6 : 0;
      camera.position.set(x * 0.2 + sx, camY + 1.8, 8.4);
      camera.lookAt(0, camY - 0.7, 0);
      key.position.set(2, camY + 8, 6);
      key.target.position.set(0, camY - 1, 0);
      glow.position.set(x, y + 1.1, 1.6);
      const depth = Math.max(0, Math.min(1, (2 - camY) / fallTotal));
      fogCol.copy(fogTop).lerp(fogDeep, depth);
      hemi.intensity = 1.0 - depth * 0.45;
      key.intensity = 1.5 - depth * 0.6;

      // the shelf tags: a damped pendulum, with a little sway in the draught
      if (!reduced) {
        const h = Math.min(dt, 1 / 30);
        for (const g of tags) {
          g.w += (-3.2 * 3.2 * g.th - 1.4 * g.w) * h;
          g.th += g.w * h;
          g.mat.rotation = g.th + Math.sin(t * 0.8 + g.phase) * 0.025;
        }
      }

      // the lamps sway in the draught as she passes; the nearest ones are lit
      for (const l of lamps) {
        const near = Math.exp(-Math.abs(l.y - y) * 0.6);
        l.swing.rotation.z = reduced ? 0 : Math.sin(t * 1.3 + l.phase) * (0.04 + near * 0.16);
        if (!reduced) l.flame.scale.setScalar(0.5 + Math.sin(t * 13 + l.phase * 3) * 0.03 + Math.sin(t * 7.3 + l.phase) * 0.03);
      }
      for (let j = 0; j < lights.length; j++) {
        let best = -1;
        for (let i = j; i < lamps.length; i += lights.length) if (best < 0 || Math.abs(lamps[i].y - camY) < Math.abs(lamps[best].y - camY)) best = i;
        if (best < 0) continue;
        lamps[best].flame.getWorldPosition(v);
        v.x *= 0.85;
        v.z += 0.5;
        lights[j].position.copy(v);
        lights[j].intensity = 7 * (reduced ? 1 : 0.92 + Math.sin(t * 11 + best) * 0.05 + Math.sin(t * 5.1 + best * 2) * 0.03);
      }
      renderer.render(scene, camera);
    };

    // Compile every shader before the first frame, in parallel where the browser
    // supports it, so the main thread isn't blocked by shader compilation.
    let stop = () => {};
    let cancelled = false;
    for (const tx of [...fronts, ...backs]) renderer.initTexture(tx);
    precompile(renderer, scene, camera)
      .catch(() => {})
      .then(() => {
        leaves.forEach((l) => (l.m.visible = false));
        if (!cancelled) stop = runLoop(host, tick);
      });
    const fam = P.fell();
    document.fonts
      ?.load(`italic 40px ${fam}`)
      .then(() => document.fonts.load(`40px ${fam}`))
      .then(() => {
        if (!cancelled) repaint.forEach((f) => f());
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      stop();
      unfit();
      clearTimeout(doneTimer);
      for (const tx of [...fronts, ...backs, floorTex]) tx.dispose();
      disposeAll(scene, renderer);
    };
  }, [path, reduced, input]);

  return (
    <div ref={hostRef} className={styles.scene}>
      <div ref={glRef} className={styles.gl} />
      <div className={styles.vignette} aria-hidden="true" />
      <div className={styles.slip}>
        <p className={styles.note} aria-live="polite">
          {note}
        </p>
      </div>
      <div className={styles.ledger}>
        <svg className={styles.inkDefs} aria-hidden="true" focusable="false">
          <filter id="chute-ink" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" result="d" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.7 1.3" result="m" />
            <feComposite in="d" in2="m" operator="in" />
          </filter>
        </svg>
        <p className={styles.cardHead} aria-hidden="true">
          Borrower&rsquo;s card
        </p>
        <div className={styles.hud} aria-label={`${hearts} hearts left, ${got} of ${totalJars} marmalade jars`} role="status">
          <span className={styles.hearts} aria-hidden="true">
            {Array.from({ length: HEARTS }, (_, i) => (
              <svg key={i} viewBox="0 0 24 22" data-lost={i >= hearts ? "" : undefined}>
                <path d="M12 21 2.6 11.6A5.6 5.6 0 0 1 12 4.2a5.6 5.6 0 0 1 9.4 7.4Z" />
              </svg>
            ))}
          </span>
          <span className={styles.count} aria-hidden="true">
            <span className={styles.longLabel}>Marmalade j</span>
            <span className={styles.shortLabel}>J</span>ars {got}/{totalJars}
          </span>
        </div>
        <ShelfCount at={shelf} of={totalShelves} />
        <p className={styles.stamp} aria-hidden="true">
          <span>Due back</span>
          <strong>Never</strong>
        </p>
      </div>
      <p className="visually-hidden">
        Steer with the left and right arrow keys, or A and D. On a touch screen, hold the left or right button. Dodge
        the cards; take down the jars.
      </p>
      {state === "play" && (
        <>
          <KeyPrompt caps={STEER_CAPS} label="to steer" state={prompt} className={styles.keys} />
          <p className={styles.thumbLabel} data-thumblabel="" data-state={prompt} aria-hidden="true">
            Hold to steer
          </p>
        </>
      )}
      {state === "won" && (
        <div className={styles.thumpSlip} aria-hidden="true">
          <p className={styles.thump}>Thump! thump!</p>
        </div>
      )}
      {state === "over" && (
        <div className={styles.over} role="alertdialog" aria-labelledby="off-with" aria-describedby="off-with-why">
          <p className={styles.overKicker}>The Queen of Hearts</p>
          <h2 id="off-with" className={styles.overTitle}>
            &ldquo;Off with its head!&rdquo;
          </h2>
          <p id="off-with-why" className={styles.overWhy}>
            {note} You can try again, or skip this level.
          </p>
          <button ref={tryAgainRef} type="button" className={styles.again} onClick={() => retryRef.current()}>
            Try again
          </button>
        </div>
      )}
      <HoldButton dir={-1} input={input} label="Steer left" className={styles.thumbL} />
      <HoldButton dir={1} input={input} label="Steer right" className={styles.thumbR} />
      <div className={styles.pad}>
        {steer.tiltSupported && (
          <button type="button" className={styles.tilt} aria-pressed={steer.tiltOn} onClick={steer.toggleTilt}>
            {steer.tiltOn ? "Tilt on" : "Tilt"}
          </button>
        )}
      </div>
    </div>
  );
}
