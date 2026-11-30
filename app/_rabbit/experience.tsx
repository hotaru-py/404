"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import styles from "./experience.module.css";
import PrologueScene from "./prologue/prologue-scene";

/*
 * The whole 404 journey, back through 160 years of Alice:
 *   opening (a moving storybook page) → level 1 rabbit hole (3D paper theatre)
 *   → level 2 room (8-bit) → level 3 tower (1865 engraving) → finale.
 * The opening ships in the first chunk: no WebGL, so it paints at once and
 * still works if the connection drops. Each level is its own lazily loaded
 * chunk, fetched in the background while the narrator talks. The
 * server-rendered way-home sign (404 + home link) stays on top.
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

const Chute = dynamic(() => import("./chute-scene"), { ssr: false, loading: Loading });
const Room = dynamic(() => import("./room-scene"), { ssr: false, loading: Loading });
const Tower = dynamic(() => import("./tower-scene"), { ssr: false, loading: Loading });
const Finale = dynamic(() => import("./finale-scene"), { ssr: false, loading: Loading });
// Transitions that replace the black title card between two chapters.
const DrinkMe = dynamic(() => import("./drink-me"), { ssr: false });
const EatMe = dynamic(() => import("./eat-me"), { ssr: false });

type Scene = "intro" | "chute" | "room" | "tower" | "finale";
const ORDER: Scene[] = ["intro", "chute", "room", "tower", "finale"];
const TITLES: Record<Scene, { kicker: string; title: string }> = {
  intro: { kicker: "Return to sender", title: "You have mail" },
  chute: { kicker: "Level one", title: "Down the Rabbit-Hole" },
  room: { kicker: "Level two", title: "The Tipped Sorting Room" },
  tower: { kicker: "Level three", title: "Tower of Tea" },
  finale: { kicker: "Home at last", title: "Yay! We’re going home!" },
};
/** The card before each level: what to do, and how. The level starts only once it is dismissed. */
const BRIEFS: Partial<Record<Scene, { goal: string; controls: string[] }>> = {
  chute: {
    goal: "Steer Alice down the well. Dodge the card gardeners and catch the marmalade jars.",
    controls: ["← → or A / D to steer", "On a phone: drag, or turn on Tilt"],
  },
  room: {
    goal: "Turn the whole room so Alice tumbles into the HOME slot.",
    controls: ["← → arrow keys, or the A and B buttons", "On a phone: tap A / B, or tilt it"],
  },
  tower: {
    goal: "Stack the tea things into a stair up to the little door. Hold it steady for 3 seconds.",
    controls: ["The dropper swings by itself", "Space, Enter, click or tap to drop"],
  },
};
const SKIP_LABEL: Record<Scene, string | null> = {
  intro: null, // Esc jumps the narration straight to the letter instead (prologue-scene)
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
  /**
   * A between-chapters moment playing over the stage, in place of the title card:
   * Drink Me (rabbit hole → GameToy) and Eat Me (GameToy → Tower of Tea).
   */
  const [between, setBetween] = useState<null | "drink" | "eat">(null);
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

  /** Swap the scene with no curtain: the transition overlay is covering the stage. */
  const swapUnder = useCallback((next: Scene) => {
    setScene(next);
    setAnnounce(`${TITLES[next].kicker}: ${TITLES[next].title}`);
  }, []);

  const advance = useCallback(() => {
    if (between) {
      // Skip during a transition: straight into the next chapter.
      swapUnder(between === "drink" ? "room" : "tower");
      setBetween(null);
      return;
    }
    if (scene === "chute") {
      setBetween("drink");
      return;
    }
    if (scene === "room") {
      setBetween("eat");
      return;
    }
    const i = ORDER.indexOf(scene);
    if (i < ORDER.length - 1) goTo(ORDER[i + 1]);
  }, [scene, goTo, between, swapUnder]);

  const props: SceneProps = { path, depth, reduced, onDone: advance };
  const skip = between ? "Skip" : SKIP_LABEL[scene];
  // Levels wait behind their brief card until the player presses Start.
  const [started, setStarted] = useState<Scene | null>(null);
  const brief = BRIEFS[scene];
  const live = !brief || started === scene;
  // After Start the level mounts at once and the card's backdrop fades away over it.
  const [fading, setFading] = useState<Scene | null>(null);
  const start = () => {
    setStarted(scene);
    setFading(scene);
    timers.current.push(window.setTimeout(() => setFading(null), reduced ? 50 : 700));
  };
  const startBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (live || between || curtain) return;
    const t = window.setTimeout(() => startBtn.current?.focus({ preventScroll: true }), 50);
    return () => window.clearTimeout(t);
  }, [live, between, curtain, scene]);

  return (
    <div className={styles.stage} data-scene={scene}>
      {scene === "intro" && <PrologueScene {...props} />}
      {live && scene === "chute" && <Chute {...props} />}
      {live && scene === "room" && <Room {...props} />}
      {live && scene === "tower" && <Tower {...props} />}
      {brief && (!live || fading === scene) && (
        <div
          className={styles.brief}
          role="dialog"
          aria-modal="false"
          aria-labelledby="brief-title"
          data-out={live ? "" : undefined}
          aria-hidden={live || undefined}
        >
          <div className={styles.briefCard}>
            <p className={styles.briefKicker}>{TITLES[scene].kicker}</p>
            <h2 id="brief-title" className={styles.briefTitle}>
              {TITLES[scene].title}
            </h2>
            <p className={styles.briefGoal}>
              <strong>Goal:</strong> {brief.goal}
            </p>
            <ul className={styles.briefKeys}>
              {brief.controls.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <button ref={startBtn} type="button" className={styles.briefGo} onClick={start} disabled={live}>
              Start
            </button>
          </div>
        </div>
      )}
      {scene === "finale" && <Finale {...props} onDone={() => goTo("chute")} />}

      {between === "drink" && (
        <DrinkMe reduced={reduced} onSwap={() => swapUnder("room")} onDone={() => setBetween(null)} />
      )}
      {between === "eat" && <EatMe reduced={reduced} onSwap={() => swapUnder("tower")} onDone={() => setBetween(null)} />}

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
