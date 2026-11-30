"use client";

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import styles from "./keycaps.module.css";

/*
 * Engraved keycap prompt: "[← A] [→ D] to steer", "[SPACE] to drop".
 * Decorative (aria-hidden); each scene keeps its own spoken instructions.
 * useKeyPrompt drives every element under `root` carrying data-key="<id>":
 * the keycaps here and any real buttons (steer.tsx HoldButton) get data-down
 * while pressed, so keys and touch buttons light up together.
 *
 *   demo    loops a press until the player's first real input
 *   live    mirrors real presses exactly
 *   settled after enough presses the prompt shrinks; 9s idle wakes it again
 */

export type PromptState = "demo" | "live" | "settled";
export type PromptTone = "night" | "paper";

export interface Cap {
  id: string;
  glyph: ReactNode;
  /** Small second legend in the corner, like "A" on the ← cap. */
  corner?: string;
  wide?: boolean;
}

/** Calls fn(id, down) on every real press/release; returns an unsubscribe. */
export type KeySource = (fn: (id: string, down: boolean) => void) => () => void;

export function Arrow({ dir }: { dir: -1 | 1 }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" style={dir < 0 ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M4 12h15M13 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function KeyPrompt({
  caps,
  label,
  state,
  tone = "night",
  className,
}: {
  caps: Cap[];
  label: string;
  state: PromptState;
  tone?: PromptTone;
  className?: string;
}) {
  return (
    <span
      className={className ? `${styles.prompt} ${className}` : styles.prompt}
      data-keyprompt=""
      data-state={state}
      data-tone={tone}
      aria-hidden="true"
    >
      <span className={styles.caps}>
        {caps.map((c) => (
          <span key={c.id} className={styles.cap} data-key={c.id} data-wide={c.wide ? "" : undefined}>
            <span className={styles.face}>
              {c.corner && <span className={styles.corner}>{c.corner}</span>}
              {c.glyph}
            </span>
          </span>
        ))}
      </span>
      <span className={styles.label}>{label}</span>
    </span>
  );
}

const SETTLE_EACH = 2;
const SETTLE_TOTAL = 6;
const SETTLE_AFTER = 1000;
const WAKE_AFTER = 9000;
const PRESS = 180;
const GAP = 400;
const REST = 900;

export function useKeyPrompt(rootRef: RefObject<HTMLElement | null>, keys: readonly string[], source: KeySource) {
  const [state, setState] = useState<PromptState>("demo");
  const keyList = keys.join(" ");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const ids = keyList.split(" ");
    const mark = (id: string, on: boolean) =>
      root.querySelectorAll(`[data-key="${id}"]`).forEach((n) => n.toggleAttribute("data-down", on));
    const markAll = (on: boolean) => ids.forEach((id) => mark(id, on));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let mode: PromptState = "demo";
    let demo = 0;
    let settle = 0;
    let wake = 0;
    let counts = new Map<string, number>();

    // Press each cap in turn, then rest. Reduced motion: no loop, a static pressed state.
    const loop = (i = 0) => {
      if (reduce) {
        markAll(true);
        return;
      }
      const id = ids[i];
      mark(id, true);
      demo = window.setTimeout(() => {
        mark(id, false);
        const last = i === ids.length - 1;
        demo = window.setTimeout(() => loop(last ? 0 : i + 1), last ? REST : GAP);
      }, PRESS);
    };
    const toDemo = () => {
      mode = "demo";
      counts = new Map();
      setState("demo");
      loop();
    };

    const off = source((id, down) => {
      if (mode === "demo") {
        if (!down) return;
        window.clearTimeout(demo);
        markAll(false);
        mode = "live";
        setState("live");
      }
      mark(id, down);
      if (!down) return;
      counts.set(id, (counts.get(id) ?? 0) + 1);
      window.clearTimeout(settle);
      window.clearTimeout(wake);
      const each = ids.every((k) => (counts.get(k) ?? 0) >= SETTLE_EACH);
      const total = [...counts.values()].reduce((a, b) => a + b, 0);
      if (each || total >= SETTLE_TOTAL) {
        settle = window.setTimeout(() => {
          mode = "settled";
          setState("settled");
        }, SETTLE_AFTER);
      }
      wake = window.setTimeout(toDemo, WAKE_AFTER);
    });
    loop();

    return () => {
      off();
      window.clearTimeout(demo);
      window.clearTimeout(settle);
      window.clearTimeout(wake);
      markAll(false);
    };
  }, [rootRef, keyList, source]);

  return state;
}
