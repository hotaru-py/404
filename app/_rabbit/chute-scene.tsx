"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { SceneProps } from "./experience";
import { HoldButton, useSteer } from "./steer";
import { disposeAll, fitTo, precompile, gradientTexture, labelSprite, makeRenderer, runLoop, std } from "./three-kit";
import styles from "./chute.module.css";

/*
 * Level 1, film-lit 3D: the post office's letter chute. Every segment of the
 * broken URL is one floor with one ledge. Steer the falling letter past the
 * Queen's playing-card gardeners (Two, Five and Seven, from the book), who
 * patrol between the ledges. Three hearts; touch a card and lose one. Pick up
 * stamps on the way. Land in the RETURN slot. Lose every heart and it's
 * "Off with its head!" and try again.
 */

const HALF = 2.3; // inner half-width of the chute
const LH = 0.5; // letter half-width
const LEDGE = 2.9; // ledge length from its wall
const SPACING = 5.2;
const FALL = 2.3; // units per second on the first floor
const SLOT = { x0: -0.85, x1: 0.85 };
const HEARTS = 3;
const FALLBACK = ["/lost", "/dead", "/mail", "/nope", "/gone", "/away"];
const CARDS = [
  { rank: "2", suit: "♠", red: false },
  { rank: "5", suit: "♠", red: false },
  { rank: "7", suit: "♠", red: false },
  { rank: "9", suit: "♥", red: true },
  { rank: "10", suit: "♦", red: true },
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
interface Stamp {
  mesh: THREE.Mesh;
  x: number;
  y: number;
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

function cardTexture(rank: string, suit: string, red: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 200;
  c.height = 288;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fffdf6";
  g.beginPath();
  g.roundRect(4, 4, 192, 280, 18);
  g.fill();
  g.strokeStyle = "#2b2320";
  g.lineWidth = 6;
  g.stroke();
  g.fillStyle = red ? "#c4252f" : "#1a1220";
  g.font = "700 46px Georgia, serif";
  g.fillText(rank, 18, 54);
  g.font = "120px Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(suit, 100, 160);
  // a little face: the gardeners are cards with arms and legs, after all
  g.fillStyle = "#1a1220";
  g.beginPath();
  g.arc(78, 228, 7, 0, Math.PI * 2);
  g.arc(122, 228, 7, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stampTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 120;
  c.height = 144;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fffdf6";
  g.fillRect(0, 0, 120, 144);
  // perforated edge
  g.fillStyle = "rgba(0,0,0,0)";
  g.globalCompositeOperation = "destination-out";
  for (let x = 6; x < 120; x += 12) {
    g.beginPath();
    g.arc(x, 0, 5, 0, Math.PI * 2);
    g.arc(x, 144, 5, 0, Math.PI * 2);
    g.fill();
  }
  for (let y = 6; y < 144; y += 12) {
    g.beginPath();
    g.arc(0, y, 5, 0, Math.PI * 2);
    g.arc(120, y, 5, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "#ef476f";
  g.fillRect(14, 14, 92, 116);
  g.fillStyle = "#fffdf6";
  g.font = "64px Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("♥", 60, 66);
  g.font = "700 20px Georgia, serif";
  g.fillText("1d", 60, 116);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function ChuteScene({ path, reduced, onDone }: SceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLDivElement>(null);
  const retryRef = useRef<() => void>(() => {});
  const tryAgainRef = useRef<HTMLButtonElement>(null);
  const steer = useSteer();
  const input = steer.input;
  const [note, setNote] = useState("Steer with ← → or the arrow buttons. Dodge the Queen’s cards; grab the stamps.");
  const [hearts, setHearts] = useState(HEARTS);
  const [got, setGot] = useState(0);
  // one stamp above the first ledge, two per floor
  const totalStamps = 1 + 2 * makeLedges(path).length;
  const [state, setState] = useState<"play" | "won" | "over">("play");

  useEffect(() => {
    if (state === "over") tryAgainRef.current?.focus({ preventScroll: true });
  }, [state]);

  useEffect(() => {
    const host = hostRef.current!;
    const gl = glRef.current!;
    const renderer = makeRenderer(gl);
    const scene = new THREE.Scene();
    scene.background = gradientTexture([[0, "#2b1d2a"], [0.6, "#4a2f3c"], [1, "#7a4a45"]]);
    scene.fog = new THREE.Fog(0x3a2633, 9, 34);
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 120);
    const unfit = fitTo(gl, renderer, camera);

    scene.add(new THREE.HemisphereLight(0xffe2c4, 0x2a1a22, 1.5));
    const key = new THREE.DirectionalLight(0xffd7a0, 2.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 6, bottom: -6, near: 0.5, far: 30 });
    scene.add(key, key.target);
    const glow = new THREE.PointLight(0xffb070, 3, 7, 0);
    scene.add(glow);

    const ledges = makeLedges(path);
    const bottom = ledges[ledges.length - 1].y - SPACING;
    const height = -bottom + 14;
    const midY = 6 - height / 2;
    const wood = std(0x8a5a3c, 0.7);
    const darkWood = std(0x5e3b28, 0.8);
    const addBox = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      o.position.set(x, y, z);
      o.castShadow = true;
      o.receiveShadow = true;
      scene.add(o);
      return o;
    };
    addBox(0.3, height, 3.2, wood, -HALF - 0.15, midY, 0);
    addBox(0.3, height, 3.2, wood, HALF + 0.15, midY, 0);
    addBox(5.2, height, 0.3, darkWood, 0, midY, -1.6);
    const rows = Math.ceil(height / 0.7);
    const cubbies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.06, 0.25), std(0x7a4e33, 0.8), rows * 7);
    const m4 = new THREE.Matrix4();
    let k = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 7; c++) {
        m4.makeTranslation(-1.98 + c * 0.66, 6 - r * 0.7, -1.35);
        cubbies.setMatrixAt(k++, m4);
      }
    }
    scene.add(cubbies);

    const sealMat = std(0x9b2f3a, 0.4);
    const seals = ledges.map((l) => {
      addBox(LEDGE, 0.18, 2.6, wood, (l.x0 + l.x1) / 2, l.y - 0.09, 0);
      const lab = labelSprite(l.label);
      lab.position.set(-l.side * 0.9, l.y + 0.75, 0.6);
      scene.add(lab);
      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 24), sealMat);
      seal.position.set(l.side < 0 ? l.x0 + 0.5 : l.x1 - 0.5, l.y + 0.03, 0.6);
      seal.visible = false;
      scene.add(seal);
      return seal;
    });
    addBox(HALF + SLOT.x0, 0.4, 2.6, wood, (-HALF + SLOT.x0) / 2, bottom - 0.2, 0);
    addBox(HALF - SLOT.x1, 0.4, 2.6, wood, (HALF + SLOT.x1) / 2, bottom - 0.2, 0);
    addBox(SLOT.x1 - SLOT.x0, 0.2, 2.6, std(0x120a0c, 0.9), 0, bottom - 0.6, 0);
    const ret = labelSprite("RETURN", "#1a1014", "rgba(255,241,203,0.95)");
    ret.position.set(0, bottom + 0.9, 0.9);
    scene.add(ret);

    // ---- the Queen's cards: one per floor, two from the second floor down ----
    const cardGeo = new THREE.PlaneGeometry(0.5, 0.72);
    const guards: Guard[] = [];
    let ci = 0;
    for (let i = 0; i < ledges.length; i++) {
      const gapTop = ledges[i].y;
      const ys = i === 0 ? [gapTop - SPACING * 0.55] : [gapTop - SPACING * 0.35, gapTop - SPACING * 0.75];
      for (const y of ys) {
        const c = CARDS[ci++ % CARDS.length];
        const mesh = new THREE.Mesh(cardGeo, new THREE.MeshStandardMaterial({ map: cardTexture(c.rank, c.suit, c.red), roughness: 0.6, side: THREE.DoubleSide }));
        mesh.castShadow = true;
        mesh.position.set(0, y, 0.35);
        scene.add(mesh);
        guards.push({ mesh, name: `${c.rank === "10" ? "Ten" : ["", "", "Two", "", "", "Five", "", "Seven", "", "Nine"][Number(c.rank)]} of ${c.red ? (c.suit === "♥" ? "Hearts" : "Diamonds") : "Spades"}`, y, speed: 1.1 + i * 0.25 + Math.random() * 0.3, phase: Math.random() * Math.PI * 2 });
      }
    }

    // ---- stamps to collect ----
    const stampGeo = new THREE.PlaneGeometry(0.3, 0.36);
    const stampMat = new THREE.MeshStandardMaterial({ map: stampTexture(), roughness: 0.5, transparent: true, side: THREE.DoubleSide, emissive: 0x331018 });
    const stampList: Stamp[] = [];
    const stampYs = [0.2, ...ledges.flatMap((l, i) => [l.y - SPACING * (i === 0 ? 0.25 : 0.55), l.y - SPACING * 0.92])];
    for (const y of stampYs) {
      const x = (Math.random() * 2 - 1) * (HALF - 0.6);
      const mesh = new THREE.Mesh(stampGeo, stampMat);
      mesh.position.set(x, y, 0.4);
      scene.add(mesh);
      stampList.push({ mesh, x, y, taken: false });
    }

    const env = new THREE.Group();
    const paperMat = std(0xfbf3e1, 0.7);
    const paper = new THREE.Mesh(new THREE.BoxGeometry(LH * 2, 0.05, 0.7), paperMat);
    paper.castShadow = true;
    env.add(paper);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 20), sealMat);
    s.position.set(0, 0.04, 0.1);
    env.add(s);
    scene.add(env);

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
    const stamped = new Set<number>();
    let doneTimer = 0;
    const stamp = (i: number) => {
      if (stamped.has(i)) return;
      stamped.add(i);
      seals[i].visible = true;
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
      stamped.clear();
      seals.forEach((sl) => (sl.visible = false));
      stampList.forEach((st) => {
        st.taken = false;
        st.mesh.visible = true;
      });
      setHearts(HEARTS);
      setGot(0);
      setState("play");
      setNote("Again! Dodge the cards, grab the stamps.");
    };
    retryRef.current = reset;

    const tick = (dt: number) => {
      t += dt;
      // the cards patrol whatever the letter is doing
      for (const gd of guards) {
        const span = HALF - 0.35;
        gd.mesh.position.x = Math.sin(t * gd.speed + gd.phase) * span;
        gd.mesh.rotation.y = reduced ? 0 : Math.sin(t * gd.speed * 2 + gd.phase) * 0.35;
        gd.mesh.position.y = gd.y + (reduced ? 0 : Math.abs(Math.sin(t * gd.speed * 3 + gd.phase)) * 0.08);
      }
      for (const st of stampList) if (!st.taken) st.mesh.rotation.y = reduced ? 0 : t * 2.2;

      if (mode === "play") {
        const floor = Math.max(0, Math.min(ledges.length, Math.floor((2 - y) / SPACING)));
        const fall = FALL * (1 + floor * 0.1) * (reduced ? 1.2 : 1);
        const dir = input.read();
        vx += (dir * 5.6 - vx) * Math.min(1, dt * 9);
        x = Math.max(-HALF + LH, Math.min(HALF - LH, x + vx * dt));

        if (typeof resting === "number") {
          if (!overlaps(x, ledges[resting])) resting = null;
        } else if (resting === "floor") {
          if (x - LH >= SLOT.x0 - 0.15 && x + LH <= SLOT.x1 + 0.15) resting = null;
        }
        if (resting === null) {
          const ny = y - fall * dt;
          for (let i = 0; i < ledges.length; i++) {
            const l = ledges[i];
            if (y >= l.y && ny < l.y && overlaps(x, l)) {
              resting = i;
              stamp(i);
              setNote(`Landed on the ${l.label} ledge. Steer off the edge to keep falling.`);
              break;
            }
            if (ny < l.y - 0.4) stamp(i);
          }
          y = resting === null ? ny : ledges[resting].y;
          if (resting === null && y <= bottom) {
            if (x - LH >= SLOT.x0 - 0.15 && x + LH <= SLOT.x1 + 0.15) {
              mode = "won";
              y = bottom - 0.4;
              setState("won");
              setNote(`Returned to sender, with ${got} of ${stampList.length} stamps! Off to the sorting room.`);
              doneTimer = window.setTimeout(onDone, reduced ? 1200 : 2600);
            } else {
              y = bottom;
              resting = "floor";
              setNote("So close. Slide it into the RETURN slot.");
            }
          }
        }

        // cards: lose a heart, a moment of safety, a shove away from the card
        if (t > safeUntil) {
          for (const gd of guards) {
            if (Math.abs(gd.mesh.position.x - x) < LH + 0.22 && Math.abs(gd.mesh.position.y - y) < 0.42) {
              lives -= 1;
              safeUntil = t + 1.3;
              shake = reduced ? 0 : 0.35;
              vx = Math.sign(x - gd.mesh.position.x || 1) * 6;
              setHearts(lives);
              if (lives <= 0) {
                mode = "over";
                setState("over");
                setNote(`The ${gd.name} caught your letter.`);
              } else setNote(`Ouch! The ${gd.name}. ${lives} ${lives === 1 ? "heart" : "hearts"} left.`);
              break;
            }
          }
        }
        // stamps
        for (const st of stampList) {
          if (!st.taken && Math.abs(st.x - x) < LH + 0.1 && Math.abs(st.y - y) < 0.35) {
            st.taken = true;
            st.mesh.visible = false;
            got += 1;
            setGot(got);
          }
        }
      }

      env.position.set(x, y + 0.05, 0.3);
      const falling = resting === null && mode === "play" && !reduced;
      env.rotation.z = falling ? Math.sin(t * 3.1) * 0.3 + vx * 0.05 : vx * 0.04;
      env.rotation.x = falling ? 0.3 + Math.sin(t * 2.3) * 0.22 : 0.1;
      // flash while safe after a hit
      env.visible = mode !== "play" || t > safeUntil || Math.floor(t * 12) % 2 === 0;

      const target = reduced ? Math.round(y / SPACING) * SPACING : y;
      camY += (target - camY) * Math.min(1, dt * (reduced ? 30 : 3));
      shake = Math.max(0, shake - dt);
      const sx = shake ? (Math.random() - 0.5) * shake * 0.6 : 0;
      camera.position.set(x * 0.2 + sx, camY + 1.8, 8.4);
      camera.lookAt(0, camY - 0.7, 0);
      key.position.set(2, camY + 8, 6);
      key.target.position.set(0, camY - 1, 0);
      glow.position.set(x, y + 0.6, 1);
      renderer.render(scene, camera);
    };
    // Compile every shader before the first frame, in parallel where the browser
    // supports it, so the main thread isn't blocked by shader compilation.
    let stop = () => {};
    let cancelled = false;
    precompile(renderer, scene, camera)
      .catch(() => {})
      .then(() => {
        if (!cancelled) stop = runLoop(host, tick);
      });

    return () => {
      cancelled = true;
      stop();
      unfit();
      clearTimeout(doneTimer);
      disposeAll(scene, renderer);
    };
  }, [path, reduced, onDone, input]);

  return (
    <div ref={hostRef} className={styles.scene}>
      <div ref={glRef} className={styles.gl} />
      <p className={styles.note} aria-live="polite">
        {note}
      </p>
      <div className={styles.hud} aria-label={`${hearts} hearts left, ${got} of ${totalStamps} stamps`} role="status">
        <span className={styles.hearts} aria-hidden="true">
          {Array.from({ length: HEARTS }, (_, i) => (
            <svg key={i} viewBox="0 0 24 22" data-lost={i >= hearts ? "" : undefined}>
              <path d="M12 21 2.6 11.6A5.6 5.6 0 0 1 12 4.2a5.6 5.6 0 0 1 9.4 7.4Z" />
            </svg>
          ))}
        </span>
        <span className={styles.count} aria-hidden="true">
          Stamps {got}/{totalStamps}
        </span>
      </div>
      {state === "won" && (
        <p className={styles.stamp} aria-hidden="true">
          Return to sender
        </p>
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
      <div className={styles.pad}>
        <HoldButton dir={-1} input={input} label="Steer left" />
        <HoldButton dir={1} input={input} label="Steer right" />
        {steer.tiltSupported && (
          <button type="button" className={styles.tilt} aria-pressed={steer.tiltOn} onClick={steer.toggleTilt}>
            {steer.tiltOn ? "Tilt on" : "Tilt"}
          </button>
        )}
      </div>
    </div>
  );
}
