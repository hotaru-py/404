"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { SceneProps } from "./experience";
import { disposeAll, fitTo, gradientTexture, makeRenderer, runLoop, std } from "./three-kit";
import styles from "./intro.module.css";

/*
 * Opening, film-lit 3D: a riverbank with a flowerbed mound, the river and a
 * castle in the haze. A home mailbox on its post talks (its door is its
 * jaw), raises its flag for mail, and pushes out the Queen's letter. Opening
 * the letter fills the screen, then everything goes black into level one.
 */

const LINES = ["Oh, hello there!", "You have mail…"];

interface World {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  box: THREE.Group;
  door: THREE.Group;
  flag: THREE.Group;
  eyes: THREE.Mesh[];
  pupils: THREE.Mesh[];
  letter: THREE.Group;
  letterHit: THREE.Mesh;
  clouds: THREE.Group[];
}

function buildWorld(): World {
  const scene = new THREE.Scene();
  scene.background = gradientTexture([[0, "#7fb6de"], [0.55, "#cfe6f2"], [1, "#f6e7cf"]]);
  scene.fog = new THREE.Fog(0xdde9ee, 24, 80);
  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 220);

  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x58734a, 1.7));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.6);
  sun.position.set(-6, 11, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  scene.add(sun);

  const plane = (w: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
    p.rotation.x = -Math.PI / 2;
    p.position.set(x, y, z);
    p.receiveShadow = true;
    scene.add(p);
  };
  plane(90, 30, std(0x86b463), 0, 0, 5); // near bank
  plane(90, 9, std(0x76b2d6, 0.12, 0.35), 0, 0.02, -14.5); // the river
  plane(160, 70, std(0x9cc07a), 0, 0, -54); // far bank
  const reedGeo = new THREE.ConeGeometry(0.05, 1.2, 5);
  const reedMat = std(0x5d8a45);
  for (let i = 0; i < 40; i++) {
    const reed = new THREE.Mesh(reedGeo, reedMat);
    reed.position.set(-20 + Math.random() * 40, 0.5, -9.6 - Math.random() * 0.6);
    reed.scale.y = 0.8 + Math.random() * 0.5;
    scene.add(reed);
  }
  for (const [x, z, r, c] of [[-30, -70, 26, 0x9fb98a], [20, -78, 34, 0xa9c094], [55, -66, 22, 0x9fb98a]]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), std(c));
    hill.scale.y = 0.28;
    hill.position.set(x, 0, z);
    scene.add(hill);
  }

  // flowerbed mound
  const R = 3.4, SX = 1.35, SY = 0.32, MX = -2.8, MZ = -2.4;
  const mound = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), std(0x72a654));
  mound.scale.set(SX, SY, 1);
  mound.position.set(MX, 0, MZ);
  mound.receiveShadow = true;
  scene.add(mound);
  const N = 380;
  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.08, 8, 6), std(0xffffff, 0.6), N);
  const petals = [0xffb3c7, 0xfff3f0, 0xffd166, 0xe86a92, 0xc9a7ff, 0xffffff, 0xff8fab];
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (R - 0.25);
    const h = Math.sqrt(Math.max(0, R * R - r * r)) * SY;
    m4.makeTranslation(MX + Math.cos(a) * r * SX, h + 0.06, MZ + Math.sin(a) * r);
    flowers.setMatrixAt(i, m4);
    flowers.setColorAt(i, col.setHex(petals[i % petals.length]));
  }
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  flowers.castShadow = true;
  scene.add(flowers);

  // trees
  const trunkMat = std(0x6b4a33);
  const leafMat = std(0x4f8a3e);
  const tree = (x: number, z: number, s: number) => {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.26 * s, 1.7 * s, 8), trunkMat);
    trunk.position.y = 0.85 * s;
    trunk.castShadow = true;
    g.add(trunk);
    for (const [px, py, pz, r] of [[0, 2.2, 0, 1.1], [0.65, 1.9, 0.2, 0.8], [-0.6, 2.0, -0.1, 0.85], [0.1, 2.85, 0, 0.75]]) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(r * s, 16, 12), leafMat);
      f.position.set(px * s, py * s, pz * s);
      f.castShadow = true;
      g.add(f);
    }
    g.position.set(x, 0, z);
    scene.add(g);
  };
  tree(-8.5, -5, 1.4);
  tree(-12, -14, 1.6);
  tree(8, -7, 1.2);
  tree(13, -26, 1.8);
  tree(-17, -30, 2);
  tree(-24, -40, 2.4);

  // castle in the haze
  const castle = new THREE.Group();
  const stone = std(0xdcd2e8, 0.9);
  const roofMat = std(0xb98ea6);
  const tower = (x: number, h: number, r: number) => {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, h, 16), stone);
    t.position.set(x, h / 2, 0);
    castle.add(t);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(r * 1.3, h * 0.45, 16), roofMat);
    roof.position.set(x, h + h * 0.22, 0);
    castle.add(roof);
  };
  tower(-3, 6, 0.9);
  tower(3, 6.5, 0.9);
  tower(0, 9, 1.2);
  tower(-1.7, 4.6, 0.6);
  tower(1.9, 5, 0.6);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.2, 1.2), stone);
  wall.position.y = 1.6;
  castle.add(wall);
  castle.position.set(12, 0, -50);
  castle.scale.setScalar(1.35);
  scene.add(castle);

  // clouds
  const clouds: THREE.Group[] = [];
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.92 });
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 5; k++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1.2 + Math.random(), 16, 12), cloudMat);
      puff.position.set(k * 1.5 - 3, Math.random() * 0.8, Math.random() * 1.2);
      c.add(puff);
    }
    c.position.set(-40 + i * 16, 14 + Math.random() * 6, -60 - Math.random() * 20);
    c.scale.setScalar(1.4);
    scene.add(c);
    clouds.push(c);
  }

  // ---- a classic home mailbox on its post ----
  const box = new THREE.Group();
  box.position.set(1.7, 0, 1.0);
  box.rotation.y = 0.15;
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.38, metalness: 0.3 });
  const wood = std(0x7a5236, 0.85);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = box) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  add(new THREE.BoxGeometry(0.22, 2.04, 0.22), wood, 0, 1.02, -0.1); // post
  add(new THREE.BoxGeometry(0.5, 0.06, 1.3), wood, 0, 2.05, 0); // mounting board
  add(new THREE.BoxGeometry(0.6, 0.35, 1.2), metal, 0, 2.255, 0); // body
  add(new THREE.CylinderGeometry(0.3, 0.3, 1.2, 40), metal, 0, 2.43, 0).rotation.x = Math.PI / 2; // rounded roof
  for (const z of [-0.35, 0, 0.35]) add(new THREE.TorusGeometry(0.302, 0.012, 6, 40, Math.PI), metal, 0, 2.43, z);
  const FRONT = 0.6;
  const doorShape = new THREE.Shape();
  doorShape.moveTo(-0.31, 0);
  doorShape.lineTo(0.31, 0);
  doorShape.lineTo(0.31, 0.35);
  doorShape.absarc(0, 0.35, 0.31, 0, Math.PI, false);
  doorShape.lineTo(-0.31, 0);
  const mouth = new THREE.Mesh(new THREE.ShapeGeometry(doorShape), new THREE.MeshBasicMaterial({ color: 0x0d0a0c }));
  mouth.scale.set(0.94, 0.94, 1);
  mouth.position.set(0, 2.09, FRONT + 0.002);
  box.add(mouth);
  const door = new THREE.Group();
  door.position.set(0, 2.08, FRONT + 0.004);
  box.add(door);
  add(new THREE.ExtrudeGeometry(doorShape, { depth: 0.025, bevelEnabled: false }), metal, 0, 0, 0, door);
  add(new THREE.BoxGeometry(0.12, 0.05, 0.06), std(0x2a2a2e, 0.4, 0.6), 0, 0.62, 0.04, door); // latch
  const eyes: THREE.Mesh[] = [];
  const pupils: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    eyes.push(add(new THREE.SphereGeometry(0.1, 20, 16), std(0xffffff, 0.3), s * 0.13, 2.74, FRONT - 0.16));
    pupils.push(add(new THREE.SphereGeometry(0.05, 16, 12), std(0x120a0c, 0.2), s * 0.13, 2.76, FRONT - 0.08));
  }
  const flag = new THREE.Group();
  flag.position.set(-0.33, 2.22, -0.5); // on the side the camera sees
  box.add(flag);
  add(new THREE.BoxGeometry(0.03, 0.04, 0.5), std(0x9b1d24, 0.45), 0, 0, 0.22, flag);
  add(new THREE.BoxGeometry(0.03, 0.2, 0.18), std(0xd62c34, 0.4), 0, 0.08, 0.42, flag);
  // stick-on house number
  const nc = document.createElement("canvas");
  nc.width = 256;
  nc.height = 96;
  const ng = nc.getContext("2d")!;
  ng.fillStyle = "#15110f";
  ng.fillRect(0, 0, 256, 96);
  ng.fillStyle = "#e3b34a";
  ng.font = "700 70px Georgia, serif";
  ng.textAlign = "center";
  ng.textBaseline = "middle";
  ng.fillText("404", 128, 52);
  const ntex = new THREE.CanvasTexture(nc);
  ntex.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.15), new THREE.MeshStandardMaterial({ map: ntex, roughness: 0.4, metalness: 0.2 }));
  plate.position.set(-0.302, 2.26, 0.32);
  plate.rotation.y = -Math.PI / 2;
  box.add(plate);

  // the letter, waiting inside
  const letter = new THREE.Group();
  add(new THREE.BoxGeometry(0.42, 0.02, 0.6), std(0xfbf3e1, 0.7), 0, 0, 0, letter);
  add(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 20), std(0x9b2f3a, 0.4), 0, 0.02, 0.12, letter);
  const letterHit = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.9), new THREE.MeshBasicMaterial({ visible: false }));
  letter.add(letterHit);
  letter.position.set(0, 2.115, 0.2);
  letter.visible = false;
  box.add(letter);
  scene.add(box);

  return { scene, camera, box, door, flag, eyes, pupils, letter, letterHit, clouds };
}

export default function IntroScene({ path, reduced, onDone }: SceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLDivElement>(null);
  const sayRef = useRef<HTMLSpanElement>(null);
  const moreRef = useRef<HTMLSpanElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const advanceRef = useRef<() => void>(() => {});
  const openRef = useRef<() => void>(() => {});
  const cardFocusRef = useRef<(on: boolean) => void>(() => {});
  const [spoken, setSpoken] = useState(LINES[0]);
  const [letterOut, setLetterOut] = useState(false);
  const [opening, setOpening] = useState<"" | "on" | "flap" | "rise" | "fill">("");
  const [black, setBlack] = useState(false);

  useEffect(() => {
    const host = hostRef.current!;
    const gl = glRef.current!;
    const say = sayRef.current!;
    const more = moreRef.current!;
    const card = cardRef.current!;
    const renderer = makeRenderer(gl);
    const w = buildWorld();
    const unfit = fitTo(gl, renderer, w.camera);
    const camBase = new THREE.Vector3(-0.8, 2.3, 9.6);
    const look = new THREE.Vector3(0.7, 1.95, 0);
    const pointer = new THREE.Vector2();
    const ray = new THREE.Raycaster();
    let px = 0;
    let py = 0;

    let phase: "talk" | "wait" | "letter" | "open" = "talk";
    let lineIdx = 0;
    let typeT = 0;
    let typed = 0;
    let doneAt = 0;
    let clock = 0;
    let out = 0;
    let hovered = false;
    let nextBlink = 2.5;
    let blinkT = 0;
    const timers: number[] = [];

    const startLine = (i: number) => {
      lineIdx = i;
      typed = 0;
      typeT = 0;
      phase = "talk";
      more.hidden = true;
      if (i > 0) setSpoken(LINES[i]);
    };
    const finishLine = () => {
      say.textContent = LINES[lineIdx];
      typed = LINES[lineIdx].length;
      doneAt = clock;
      more.hidden = false;
      phase = "wait";
    };
    const placeCard = () => {
      const v = new THREE.Vector3();
      w.letter.getWorldPosition(v);
      v.project(w.camera);
      card.style.left = `${((v.x + 1) / 2) * 100}%`;
      card.style.top = `${((1 - v.y) / 2) * 100}%`;
    };
    const showCard = (on: boolean) => {
      if (on) placeCard();
      card.hidden = !on;
    };
    const releaseLetter = () => {
      phase = "letter";
      more.hidden = true;
      say.textContent = "It’s for you. Hover the letter to see who sent it.";
      setSpoken("It's for you. The letter is out of the mailbox. Use Open the letter to read it.");
      w.letter.visible = true;
      setLetterOut(true);
    };
    const open = () => {
      if (phase === "open") return;
      phase = "open";
      showCard(false);
      const k = reduced ? 0.15 : 1;
      setOpening("on");
      timers.push(
        window.setTimeout(() => setOpening("flap"), 500 * k),
        window.setTimeout(() => setOpening("rise"), 1300 * k),
        window.setTimeout(() => setOpening("fill"), 2100 * k),
        window.setTimeout(() => setBlack(true), reduced ? 2600 : 5600),
        window.setTimeout(onDone, reduced ? 3000 : 6500),
      );
    };
    const advance = () => {
      if (phase === "talk") finishLine();
      else if (phase === "wait") {
        if (lineIdx < LINES.length - 1) startLine(lineIdx + 1);
        else releaseLetter();
      } else if (phase === "letter") open();
    };
    advanceRef.current = advance;
    openRef.current = open;
    cardFocusRef.current = (on) => {
      if (on && phase === "letter") showCard(true);
      else if (!on && !hovered) showCard(false);
    };

    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      px = pointer.x;
      py = pointer.y;
    };
    const onLeave = () => {
      if (phase === "letter") {
        hovered = false;
        showCard(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("button, a, [data-dialog]")) return;
      if (phase === "letter" && hovered) open();
      else if (phase === "talk" || phase === "wait") advance();
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("button, a")) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        advance();
      }
    };
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerleave", onLeave);
    host.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey);

    startLine(0);
    const stop = runLoop(host, (dt) => {
      clock += dt;
      if (phase === "talk") {
        typeT += dt * (reduced ? 400 : 26);
        const n = Math.min(LINES[lineIdx].length, Math.floor(typeT));
        if (n !== typed) {
          typed = n;
          say.textContent = LINES[lineIdx].slice(0, n);
        }
        if (typed >= LINES[lineIdx].length) finishLine();
      } else if (phase === "wait" && clock - doneAt > 1.6) advance();

      const talking = phase === "talk";
      const jaw = talking ? (reduced ? 0.3 : Math.abs(Math.sin(clock * 15)) * 0.5) : 0;
      const doorTarget = w.letter.visible ? Math.PI / 2 : jaw;
      w.door.rotation.x += (doorTarget - w.door.rotation.x) * Math.min(1, dt * (talking ? 30 : 6));
      const flagTarget = lineIdx >= 1 || w.letter.visible ? -Math.PI / 2 : 0;
      w.flag.rotation.x += (flagTarget - w.flag.rotation.x) * Math.min(1, dt * (reduced ? 30 : 5));
      w.box.rotation.z = talking && !reduced ? Math.sin(clock * 9) * 0.015 : w.box.rotation.z * 0.9;

      if (clock > nextBlink) {
        blinkT = 0.14;
        nextBlink = clock + 2.2 + Math.random() * 2.5;
      }
      blinkT = Math.max(0, blinkT - dt);
      const lid = blinkT > 0 ? 0.12 : 1;
      w.eyes.forEach((e) => (e.scale.y = lid));
      w.pupils.forEach((p, i) => {
        p.scale.y = lid;
        p.position.x = (i ? 1 : -1) * 0.13 + px * 0.03;
        p.position.y = 2.76 + py * 0.02;
      });

      if (w.letter.visible) {
        out = Math.min(1, out + dt * (reduced ? 10 : 1.2));
        const e = 1 - Math.pow(1 - out, 3);
        w.letter.position.z = 0.2 + e * 0.82;
        w.letter.rotation.x = hovered ? Math.sin(clock * 6) * 0.04 : 0;
        w.letter.position.y = 2.115 + (hovered ? 0.05 : 0);
        if (phase === "letter") {
          ray.setFromCamera(pointer, w.camera);
          const hit = ray.intersectObject(w.letterHit).length > 0;
          if (hit !== hovered) {
            hovered = hit;
            host.style.cursor = hit ? "pointer" : "";
            showCard(hit);
          }
          if (hovered) placeCard();
        }
      }
      const drift = reduced ? 0 : Math.sin(clock * 0.25) * 0.25;
      const portrait = w.camera.aspect < 1;
      look.x = portrait ? 1.55 : 0.7;
      w.camera.position.set(camBase.x + (portrait ? 1.4 : 0) + px * 0.5 + drift, camBase.y + py * 0.2, camBase.z);
      w.camera.lookAt(look);
      for (const [i, c] of w.clouds.entries()) {
        c.position.x += dt * (0.4 + i * 0.05);
        if (c.position.x > 60) c.position.x = -60;
      }
      renderer.render(w.scene, w.camera);
    });

    return () => {
      stop();
      unfit();
      timers.forEach(clearTimeout);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKey);
      disposeAll(w.scene, renderer);
    };
  }, [reduced, onDone]);

  return (
    <div ref={hostRef} className={styles.scene}>
      <div ref={glRef} className={styles.gl} />

      <div className={styles.dialog} data-dialog="" onClick={() => advanceRef.current()}>
        <span className={styles.who}>Mailbox</span>
        <span ref={sayRef} className={styles.say} aria-hidden="true" />
        <span ref={moreRef} className={styles.more} aria-hidden="true" hidden>
          ▼
        </span>
        <button type="button" className="visually-hidden" onClick={() => advanceRef.current()}>
          Continue
        </button>
      </div>
      <p className="visually-hidden" aria-live="polite">
        Mailbox: {spoken}
      </p>

      <div ref={cardRef} className={styles.card} hidden aria-hidden="true">
        <Crown className={styles.crown} />
        <span className={styles.for}>For the Lost Visitor.</span>
        <span className={styles.what}>
          An invitation from the Queen
          <br />
          to find your way home.
        </span>
      </div>

      {letterOut && !opening && (
        <button
          type="button"
          className={styles.read}
          onClick={() => openRef.current()}
          onFocus={() => cardFocusRef.current(true)}
          onBlur={() => cardFocusRef.current(false)}
        >
          Open the letter
        </button>
      )}

      {opening && (
        <div className={styles.openLayer} data-stage={opening}>
          <div className={styles.env}>
            <div className={styles.envBack} />
            <div className={styles.sheet}>
              <Crown className={styles.sheetCrown} />
              <span className={styles.q}>For the Lost Visitor.</span>
              <span className={styles.body}>
                The Queen regrets that the page you were looking for has moved. You are invited to find your way home
                by way of the Rabbit Hole, at once.
              </span>
              <span className={styles.from}>Returned from {path}</span>
            </div>
            <div className={styles.envFront} />
            <div className={styles.envFlap} />
          </div>
        </div>
      )}
      <div className={styles.black} data-on={black ? "" : undefined} />
    </div>
  );
}

function Crown({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 60 44" aria-hidden="true">
      <path d="M8 26 4 8l12 10L30 2l14 16 12-10-4 18Z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx="30" cy="36" r="7" fill="#9b2f3a" />
      <circle cx="30" cy="36" r="3.5" fill="none" stroke="#f4e8cf" strokeWidth="1.2" />
    </svg>
  );
}
