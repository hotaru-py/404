"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import styles from "./experience.module.css";

/*
 * The whole 404 journey, back through 160 years of Alice:
 *   opening (film-lit 3D) → level 1 chute (3D) → level 2 room (8-bit)
 *   → level 3 tower (1865 engraving) → finale (all three at once).
 * Each scene is its own lazily loaded chunk, so three.js and Matter.js
 * download only when their scene starts. The server-rendered heading bar
 * (404 message + home link) stays on top of every scene.
 */

export interface SceneProps {
  path: string;
  depth: number;
  reduced: boolean;
  onDone: () => void;
}

function Loading() {
  return <p className={styles.loading}>Loading…</p>;
}

const Intro = dynamic(() => import("./intro-scene"), { ssr: false, loading: Loading });
const Chute = dynamic(() => import("./chute-scene"), { ssr: false, loading: Loading });
const Room = dynamic(() => import("./room-scene"), { ssr: false, loading: Loading });
const Tower = dynamic(() => import("./tower-scene"), { ssr: false, loading: Loading });
const Finale = dynamic(() => import("./finale-scene"), { ssr: false, loading: Loading });

type Scene = "intro" | "chute" | "room" | "tower" | "finale";
const ORDER: Scene[] = ["intro", "chute", "room", "tower", "finale"];
const TITLES: Record<Scene, { kicker: string; title: string }> = {
  intro: { kicker: "Return to sender", title: "You have mail" },
  chute: { kicker: "Level one", title: "The Letter Chute" },
  room: { kicker: "Level two", title: "The Tipped Sorting Room" },
  tower: { kicker: "Level three", title: "Tower of Tea" },
  finale: { kicker: "Home at last", title: "Yay! We’re going home!" },
};
const SKIP_LABEL: Record<Scene, string | null> = {
  intro: "Skip intro",
  chute: "Skip level",
  room: "Skip level",
  tower: "Skip level",
  finale: null,
};

const subscribeNever = () => () => {};
function readPath(): string {
  try {
    return decodeURIComponent(window.location.pathname);
  } catch {
    return window.location.pathname;
  }
}
/** QA hook: /any/missing/url?scene=tower starts on that scene (for testing and eval agents). */
function readRequestedScene(): Scene {
  const q = new URLSearchParams(window.location.search).get("scene");
  return (ORDER as string[]).includes(q ?? "") ? (q as Scene) : "intro";
}

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(prefers-reduced-motion: reduce)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

export function Experience() {
  const path = useSyncExternalStore(subscribeNever, readPath, () => "/");
  const depth = path.split("/").filter(Boolean).length;
  const reduced = useReducedMotion();
  const requested = useSyncExternalStore(subscribeNever, readRequestedScene, () => "intro" as Scene);
  const [chosen, setScene] = useState<Scene | null>(null);
  const scene = chosen ?? requested;
  const [curtain, setCurtain] = useState<null | Scene>(null);
  const [announce, setAnnounce] = useState("");
  const timers = useRef<number[]>([]);
  const busy = useRef(false);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  /** Black curtain with the next title card, swap scenes behind it, lift it. */
  const goTo = useCallback(
    (next: Scene) => {
      if (busy.current) return;
      busy.current = true;
      setCurtain(next);
      setAnnounce(`${TITLES[next].kicker}: ${TITLES[next].title}`);
      const swap = reduced ? 150 : 700;
      const lift = swap + (reduced ? 900 : 1700);
      timers.current.push(
        window.setTimeout(() => setScene(next), swap),
        window.setTimeout(() => {
          setCurtain(null);
          busy.current = false;
        }, lift),
      );
    },
    [reduced],
  );

  const advance = useCallback(() => {
    const i = ORDER.indexOf(scene);
    if (i < ORDER.length - 1) goTo(ORDER[i + 1]);
  }, [scene, goTo]);

  const props: SceneProps = { path, depth, reduced, onDone: advance };
  const skip = SKIP_LABEL[scene];

  return (
    <div className={styles.stage} data-scene={scene}>
      {scene === "intro" && <Intro {...props} />}
      {scene === "chute" && <Chute {...props} />}
      {scene === "room" && <Room {...props} />}
      {scene === "tower" && <Tower {...props} />}
      {scene === "finale" && <Finale {...props} onDone={() => goTo("chute")} />}

      <div className={styles.curtain} data-on={curtain ? "" : undefined} aria-hidden="true">
        {curtain && (
          <p className={styles.titlecard}>
            <span>{TITLES[curtain].kicker}</span>
            <strong>{TITLES[curtain].title}</strong>
          </p>
        )}
      </div>

      {skip && (
        <button type="button" className={styles.skip} onClick={advance}>
          {skip}
        </button>
      )}
      <p className="visually-hidden" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
