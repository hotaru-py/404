"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { SceneProps } from "./experience";
import { HoldButton, useSteer } from "./steer";
import { disposeAll, fitTo, gradientTexture, labelSprite, makeRenderer, runLoop, std } from "./three-kit";
import styles from "./chute.module.css";

/*
 * Level 1, film-lit 3D: the post office's letter chute. Every segment of the
 * broken URL is one floor with one ledge. Steer the falling letter; if it
 * lands on a ledge, steer it off the edge. Every ledge it passes gets a wax
 * seal. Land it in the RETURN slot at the bottom.
 */

const HALF = 2.3; // inner half-width of the chute
const LH = 0.5; // letter half-width
const LEDGE = 2.9; // ledge length from its wall
const SPACING = 5;
const FALL = 2.4; // units per second
const SLOT = { x0: -0.85, x1: 0.85 };
const FALLBACK = ["/lost", "/dead", "/mail", "/nope", "/gone", "/away"];

interface Ledge {
  y: number;
  side: -1 | 1;
  x0: number;
  x1: number;
  label: string;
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

export default function ChuteScene({ path, reduced, onDone }: SceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLDivElement>(null);
  const steer = useSteer();
  const input = steer.input;
  const [note, setNote] = useState("Steer the letter with ← →, A and D, or the arrow buttons.");
  const [won, setWon] = useState(false);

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
    // pigeonholes lining the back wall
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
    // the floor, with the RETURN slot in the middle
    addBox(HALF + SLOT.x0, 0.4, 2.6, wood, (-HALF + SLOT.x0) / 2, bottom - 0.2, 0);
    addBox(HALF - SLOT.x1, 0.4, 2.6, wood, (HALF + SLOT.x1) / 2, bottom - 0.2, 0);
    addBox(SLOT.x1 - SLOT.x0, 0.2, 2.6, std(0x120a0c, 0.9), 0, bottom - 0.6, 0);
    const ret = labelSprite("RETURN", "#1a1014", "rgba(255,241,203,0.95)");
    ret.position.set(0, bottom + 0.9, 0.9);
    scene.add(ret);

    const env = new THREE.Group();
    const paper = new THREE.Mesh(new THREE.BoxGeometry(LH * 2, 0.05, 0.7), std(0xfbf3e1, 0.7));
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
    let done = false;
    let t = 0;
    let camY = y;
    const stamped = new Set<number>();
    const stamp = (i: number) => {
      if (stamped.has(i)) return;
      stamped.add(i);
      seals[i].visible = true;
    };
    let doneTimer = 0;

    const stop = runLoop(host, (dt) => {
      t += dt;
      if (!done) {
        const dir = input.read();
        vx += (dir * 5.5 - vx) * Math.min(1, dt * 9);
        x = Math.max(-HALF + LH, Math.min(HALF - LH, x + vx * dt));

        if (typeof resting === "number") {
          if (!overlaps(x, ledges[resting])) resting = null;
        } else if (resting === "floor") {
          if (x - LH >= SLOT.x0 - 0.15 && x + LH <= SLOT.x1 + 0.15) resting = null;
        }
        if (resting === null) {
          const ny = y - FALL * dt * (reduced ? 1.4 : 1);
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
          if (resting === null) y = ny;
          else y = ledges[resting].y;
          if (resting === null && y <= bottom) {
            if (x - LH >= SLOT.x0 - 0.15 && x + LH <= SLOT.x1 + 0.15) {
              done = true;
              y = bottom - 0.4;
              setWon(true);
              setNote("Returned to sender! Off to the sorting room.");
              doneTimer = window.setTimeout(onDone, reduced ? 900 : 2200);
            } else {
              y = bottom;
              resting = "floor";
              setNote("So close. Slide it into the RETURN slot.");
            }
          }
        }
      }
      env.position.set(x, y + 0.05, 0.3);
      const flutter = resting === null && !done && !reduced;
      env.rotation.z = flutter ? Math.sin(t * 3.1) * 0.3 + vx * 0.05 : vx * 0.04;
      env.rotation.x = flutter ? 0.3 + Math.sin(t * 2.3) * 0.22 : 0.1;
      // reduced motion: the camera cuts between floors instead of falling with the letter
      const target = reduced ? Math.round(y / SPACING) * SPACING : y;
      camY += (target - camY) * Math.min(1, dt * (reduced ? 30 : 3));
      camera.position.set(x * 0.2, camY + 1.8, 8.4);
      camera.lookAt(0, camY - 0.7, 0);
      key.position.set(2, camY + 8, 6);
      key.target.position.set(0, camY - 1, 0);
      glow.position.set(x, y + 0.6, 1);
      renderer.render(scene, camera);
    });

    return () => {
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
      {won && (
        <p className={styles.stamp} aria-hidden="true">
          Return to sender
        </p>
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
