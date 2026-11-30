/*
 * Shared three.js plumbing for the film-lit 3D scenes (opening, level 1).
 * three 0.187: physically based lights, sRGB output by default.
 */
import * as THREE from "three";

/**
 * Phones, tablets, machines with 4 or fewer cores, or Data Saver: draw at a
 * lower pixel density, skip antialiasing and shadows, and cap at 30 fps.
 * The scenes look nearly the same and the main thread stays free.
 */
export function lowPower(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  return (
    window.matchMedia("(pointer: coarse)").matches ||
    (nav.hardwareConcurrency ?? 8) <= 4 ||
    nav.connection?.saveData === true
  );
}

export function makeRenderer(host: HTMLElement): THREE.WebGLRenderer {
  const low = lowPower();
  const r = new THREE.WebGLRenderer({ antialias: !low, powerPreference: low ? "low-power" : "high-performance" });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.25 : 1.75));
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = !low;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.domElement.setAttribute("aria-hidden", "true");
  r.domElement.style.display = "block";
  r.domElement.style.width = "100%";
  r.domElement.style.height = "100%";
  host.appendChild(r.domElement);
  return r;
}

/** Keep the renderer and camera matched to the host's size. Returns a disposer. */
export function fitTo(host: HTMLElement, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): () => void {
  const fit = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Portrait phones: widen the view so the subject stays in frame.
    camera.fov = w / h < 1 ? 52 : 36;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(fit);
  ro.observe(host);
  fit();
  return () => ro.disconnect();
}

export function gradientTexture(stops: [number, string][]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 256);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const std = (color: number, roughness = 0.8, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

/** A pill-shaped text label that always faces the camera. */
export function labelSprite(text: string, color = "#fff1cb", bg = "rgba(43,29,42,0.88)"): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(8, 16, 496, 96, 40);
  g.fill();
  g.fillStyle = color;
  g.font = "700 58px 'Courier New', monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text.length > 14 ? text.slice(0, 13) + "…" : text, 256, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true }));
  s.scale.set(1.9, 0.475, 1);
  return s;
}

/**
 * rAF loop that only runs while the host is on screen and the tab is visible.
 * `tick` gets seconds since the last frame (capped). Returns a stopper.
 */
export function runLoop(host: HTMLElement, tick: (dt: number) => void): () => void {
  let raf = 0;
  let last = 0;
  let visible = true;
  const minGap = lowPower() ? 1000 / 30 - 2 : 0; // ms between frames
  const io = new IntersectionObserver((es) => {
    visible = es.some((e) => e.isIntersecting);
  });
  io.observe(host);
  const loop = (ts: number) => {
    raf = requestAnimationFrame(loop);
    if (last && ts - last < minGap) return;
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    if (visible && !document.hidden) tick(dt);
  };
  raf = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(raf);
    io.disconnect();
  };
}

/** Free every GPU resource the scene holds, then the context itself. */
export function disposeAll(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
    const mats = Array.isArray(m) ? m : m ? [m] : [];
    for (const x of mats) {
      (x as THREE.MeshStandardMaterial).map?.dispose();
      x.dispose();
    }
  });
  (scene.background as THREE.Texture | null)?.dispose?.();
  renderer.dispose();
  renderer.forceContextLoss();
  renderer.domElement.remove();
}

/**
 * Compile every shader before the first frame. Where the browser has
 * KHR_parallel_shader_compile this happens off the main thread; elsewhere it
 * compiles synchronously (calling compileAsync there logs a warning).
 */
export async function precompile(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  if (renderer.extensions.has("KHR_parallel_shader_compile")) {
    await renderer.compileAsync(scene, camera);
  } else {
    renderer.compile(scene, camera);
  }
}
