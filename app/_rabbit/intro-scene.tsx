"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { SceneProps } from "./experience";
import { disposeAll, fitTo, precompile, gradientTexture, makeRenderer, runLoop, std } from "./three-kit";
import styles from "./intro.module.css";

/*
 * Opening, film-lit 3D: a riverbank with a flowerbed mound, the river and a
 * castle in the haze. A home mailbox on its post talks (its door is its
 * jaw), raises its flag for mail, and slides the Queen's envelope out onto
 * its open door. The camera swings up to look down on it; opening it lifts
 * the flap, the letter flies out of the top, then slides down into view.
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
  flapPivot: THREE.Group;
  sheet: THREE.Mesh;
  envTop: THREE.MeshStandardMaterial;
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

  // ---- the Queen's letter: an envelope with a hinged flap and a sheet inside ----
  const letter = new THREE.Group();
  const paper = std(0xfbf3e1, 0.75);
  // the envelope's back: fold lines and "For the Lost Visitor", under the flap
  const ec = document.createElement("canvas");
  ec.width = 560;
  ec.height = 400;
  const eg = ec.getContext("2d")!;
  eg.fillStyle = "#fbf3e1";
  eg.fillRect(0, 0, 560, 400);
  eg.strokeStyle = "rgba(43,35,32,0.28)";
  eg.lineWidth = 3;
  eg.beginPath();
  eg.moveTo(0, 400);
  eg.lineTo(280, 190);
  eg.lineTo(560, 400);
  eg.stroke();
  eg.fillStyle = "#2b2320";
  eg.font = "italic 44px Georgia, serif";
  eg.textAlign = "center";
  eg.fillText("For the Lost Visitor", 280, 352);
  const etex = new THREE.CanvasTexture(ec);
  etex.colorSpace = THREE.SRGBColorSpace;
  const envTop = new THREE.MeshStandardMaterial({ map: etex, roughness: 0.75, emissive: 0x000000 });
  const envBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.02, 0.4), [paper, paper, envTop, paper, paper, paper]);
  envBody.castShadow = true;
  letter.add(envBody);
  // the sheet, hidden inside until it flies out
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.006, 0.34), std(0xfffdf6, 0.8));
  sheet.position.set(0, 0, 0);
  letter.add(sheet);
  // the flap, hinged along the back edge, pointing forward, sealed in red wax
  const flapPivot = new THREE.Group();
  flapPivot.position.set(0, 0.0115, -0.2);
  letter.add(flapPivot);
  const flapShape = new THREE.Shape();
  flapShape.moveTo(-0.28, 0);
  flapShape.lineTo(0.28, 0);
  flapShape.lineTo(0, 0.25);
  flapShape.lineTo(-0.28, 0);
  const flap = new THREE.Mesh(
    new THREE.ShapeGeometry(flapShape),
    new THREE.MeshStandardMaterial({ color: 0xf1e3c6, roughness: 0.75, side: THREE.DoubleSide }),
  );
  flap.rotation.x = Math.PI / 2; // lie flat, apex toward the front
  flap.castShadow = true;
  flapPivot.add(flap);
  const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 24), std(0x9b2f3a, 0.35));
  seal.rotation.x = Math.PI / 2;
  seal.position.set(0, 0.19, -0.007); // on the flap's upper face
  flap.add(seal);
  const crownMark = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 5), std(0xd9a441, 0.3, 0.6));
  crownMark.rotation.x = Math.PI / 2;
  crownMark.position.set(0, 0.19, -0.012);
  flap.add(crownMark);
  const letterHit = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.6), new THREE.MeshBasicMaterial({ visible: false }));
  letter.add(letterHit);
  letter.position.set(0, 2.115, 0.2);
  letter.visible = false;
  box.add(letter);
  scene.add(box);

  return { scene, camera, box, door, flag, eyes, pupils, letter, letterHit, clouds, flapPivot, sheet, envTop };
}

type Phase = "talk" | "wait" | "out" | "pan" | "inspect" | "opening" | "read";

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export default function IntroScene({ path, reduced, onDone }: SceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLDivElement>(null);
  const sayRef = useRef<HTMLSpanElement>(null);
  const moreRef = useRef<HTMLSpanElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const advanceRef = useRef<() => void>(() => {});
  const openRef = useRef<() => void>(() => {});
  const [spoken, setSpoken] = useState(LINES[0]);
  const [canOpen, setCanOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [black, setBlack] = useState(false);
  const leaving = useRef(false);

  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    setBlack(true);
    window.setTimeout(onDone, reduced ? 200 : 900);
  }, [onDone, reduced]);

  useEffect(() => {
    if (reading) goRef.current?.focus({ preventScroll: true });
  }, [reading]);

  useEffect(() => {
    const host = hostRef.current!;
    const gl = glRef.current!;
    const say = sayRef.current!;
    const more = moreRef.current!;
    const renderer = makeRenderer(gl);
    const w = buildWorld();
    const unfit = fitTo(gl, renderer, w.camera);
    const camBase = new THREE.Vector3(-0.8, 2.3, 9.6);
    const look = new THREE.Vector3(0.7, 1.95, 0);
    const pointer = new THREE.Vector2();
    const ray = new THREE.Raycaster();
    let px = 0;
    let py = 0;

    let phase: Phase = "talk";
    let lineIdx = 0;
    let typeT = 0;
    let typed = 0;
    let doneAt = 0;
    let clock = 0;
    let out = 0; // letter sliding out, 0..1
    let pan = 0; // camera pan to the top view, 0..1
    let openT = 0; // seconds since the envelope was opened
    let hovered = false;
    let nextBlink = 2.5;
    let blinkT = 0;
    const timers: number[] = [];
    const panFrom = new THREE.Vector3();
    const lookFrom = new THREE.Vector3();
    const envWorld = new THREE.Vector3();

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
    const releaseLetter = () => {
      phase = "out";
      more.hidden = true;
      say.textContent = "It’s for you…";
      w.letter.visible = true;
    };
    const startPan = () => {
      phase = "pan";
      pan = 0;
      panFrom.copy(w.camera.position);
      lookFrom.copy(look);
    };
    const inspect = () => {
      phase = "inspect";
      say.textContent = "A letter from the Queen! Click the envelope to open it.";
      setSpoken("A letter from the Queen. The view is now above the envelope. Use Open the envelope, or press Enter.");
      setCanOpen(true);
    };
    const open = () => {
      if (phase !== "inspect") return;
      phase = "opening";
      openT = 0;
      hovered = false;
      host.style.cursor = "";
      w.envTop.emissive.setHex(0x000000);
      setCanOpen(false);
      say.textContent = "…";
      setSpoken("The envelope opens, and a letter flies out.");
      timers.push(window.setTimeout(() => setReading(true), reduced ? 250 : 1350));
      timers.push(window.setTimeout(leave, 12000));
    };
    const advance = () => {
      if (phase === "talk") finishLine();
      else if (phase === "wait") {
        if (lineIdx < LINES.length - 1) startLine(lineIdx + 1);
        else releaseLetter();
      } else if (phase === "inspect") open();
    };
    advanceRef.current = advance;
    openRef.current = open;

    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      px = pointer.x;
      py = pointer.y;
    };
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("button, a, [data-dialog]")) return;
      if (phase === "inspect" && hovered) open();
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
    host.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey);

    startLine(0);
    const tick = (dt: number) => {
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

      // the mailbox: door as jaw, flag up for mail, blinking eyes that follow you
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

      // the envelope slides out onto the open door
      if (w.letter.visible) {
        out = Math.min(1, out + dt * (reduced ? 10 : 1.2));
        w.letter.position.z = 0.2 + (1 - Math.pow(1 - out, 3)) * 0.75;
        if (phase === "out" && out >= 1) startPan();
      }
      w.letter.getWorldPosition(envWorld);

      if (phase === "pan" || phase === "inspect" || phase === "opening" || phase === "read") {
        // camera swings up to look straight down on the envelope
        pan = Math.min(1, pan + dt / (reduced ? 0.05 : 1.6));
        const k = ease(pan);
        const target = envWorld.clone().add(new THREE.Vector3(0, 1.3, 0.34));
        w.camera.position.lerpVectors(panFrom, target, k);
        look.lerpVectors(lookFrom, envWorld, k);
        w.camera.lookAt(look);
        if (phase === "pan" && pan >= 1) inspect();
      } else {
        const portrait = w.camera.aspect < 1;
        look.x = portrait ? 1.55 : 0.7;
        const drift = reduced ? 0 : Math.sin(clock * 0.25) * 0.25;
        w.camera.position.set(camBase.x + (portrait ? 1.4 : 0) + px * 0.5 + drift, camBase.y + py * 0.2, camBase.z);
        w.camera.lookAt(look);
      }

      // hover glow on the envelope while it waits to be opened
      if (phase === "inspect") {
        ray.setFromCamera(pointer, w.camera);
        const hit = ray.intersectObject(w.letterHit).length > 0;
        if (hit !== hovered) {
          hovered = hit;
          host.style.cursor = hit ? "pointer" : "";
        }
        const glow = hovered ? 0.18 + Math.sin(clock * 6) * 0.06 : 0.04 + Math.sin(clock * 3) * 0.03;
        w.envTop.emissive.setRGB(glow, glow * 0.8, glow * 0.4);
        w.letter.position.y = 2.115 + (hovered ? 0.02 : 0);
      }

      // the flap lifts, then the letter flies out of the top and away
      if (phase === "opening") {
        openT += dt * (reduced ? 4 : 1);
        const f = Math.min(1, openT / 0.5);
        w.flapPivot.rotation.x = -2.8 * ease(f);
        const s = Math.max(0, Math.min(1, (openT - 0.45) / 0.9));
        w.sheet.position.y = 0.01 + s * 0.9 + Math.max(0, s - 0.5) * 1.2;
        w.sheet.position.z = -s * 0.55;
        w.sheet.rotation.x = s * 0.5;
        if (openT > 1.6) phase = "read";
      }

      for (const [i, c] of w.clouds.entries()) {
        c.position.x += dt * (0.4 + i * 0.05);
        if (c.position.x > 60) c.position.x = -60;
      }
      renderer.render(w.scene, w.camera);
    };
    // Compile every shader before the first frame, in parallel where the browser
    // supports it, so the main thread isn't blocked by shader compilation.
    let stop = () => {};
    let cancelled = false;
    w.letter.visible = true; // compile the envelope too, so its reveal doesn't hitch
    precompile(renderer, w.scene, w.camera)
      .catch(() => {})
      .then(() => {
        w.letter.visible = false;
        if (!cancelled) stop = runLoop(host, tick);
      });

    return () => {
      cancelled = true;
      stop();
      unfit();
      timers.forEach(clearTimeout);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKey);
      disposeAll(w.scene, renderer);
    };
  }, [reduced, leave]);

  return (
    <div ref={hostRef} className={styles.scene}>
      <div ref={glRef} className={styles.gl} />

      {!reading && (
        // The whole box is the Continue button, so keyboard focus lands somewhere you can see.
        <button
          type="button"
          className={styles.dialog}
          data-dialog=""
          aria-label="Continue"
          onClick={() => advanceRef.current()}
        >
          <span className={styles.who}>Mailbox</span>
          <span ref={sayRef} className={styles.say} aria-hidden="true" />
          <span ref={moreRef} className={styles.more} aria-hidden="true" hidden>
            ▼
          </span>
        </button>
      )}
      <p className="visually-hidden" aria-live="polite">
        Mailbox: {spoken}
      </p>

      {canOpen && (
        <button type="button" className={styles.read} onClick={() => openRef.current()}>
          Open the envelope
        </button>
      )}

      {reading && (
        <div className={styles.paperLayer}>
          <article className={styles.paper} aria-labelledby="queen-letter">
            <Crown className={styles.paperCrown} />
            <h2 id="queen-letter" className={styles.q}>
              For the Lost Visitor.
            </h2>
            <p className={styles.body}>
              The Queen regrets that the page you were looking for has moved. You are invited to find your way home by
              way of the Rabbit Hole, at once.
            </p>
            <p className={styles.from}>Returned from {path}</p>
            <button ref={goRef} type="button" className={styles.go} onClick={leave}>
              Down the rabbit hole
            </button>
          </article>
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
