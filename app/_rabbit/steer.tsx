"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import styles from "./steer.module.css";

/*
 * Left/right steering shared by level 1 (chute) and level 3 (tower):
 * keyboard (← → or A D), on-screen hold buttons, and phone tilt.
 * `input` is created once and never changes identity, so scenes can depend
 * on it without rebuilding their worlds.
 */

export interface SteerInput {
  /** -1..1, combining keys, held buttons and tilt. */
  read(): number;
  press(dir: -1 | 1): void;
  release(dir: -1 | 1): void;
  setTilt(v: number): void;
  clear(): void;
}

function createInput(): SteerInput {
  const held = new Set<number>();
  let tilt = 0;
  return {
    read: () => Math.max(-1, Math.min(1, (held.has(1) ? 1 : 0) - (held.has(-1) ? 1 : 0) + tilt)),
    press: (d) => void held.add(d),
    release: (d) => void held.delete(d),
    setTilt: (v) => {
      tilt = Math.max(-1, Math.min(1, v));
    },
    clear: () => {
      held.clear();
      tilt = 0;
    },
  };
}

const KEYS: Record<string, -1 | 1> = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
const subscribeNever = () => () => {};
const canTilt = () => "DeviceOrientationEvent" in window && window.matchMedia("(pointer: coarse)").matches;
type OrientationPermission = { requestPermission?: () => Promise<"granted" | "denied"> };

export function useSteer() {
  const [input] = useState(createInput);
  const [tiltOn, setTiltOn] = useState(false);
  const tiltSupported = useSyncExternalStore(subscribeNever, canTilt, () => false);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const d = KEYS[e.key];
      if (!d || (e.target as HTMLElement).closest("input, textarea")) return;
      e.preventDefault();
      input.press(d);
    };
    const up = (e: KeyboardEvent) => {
      const d = KEYS[e.key];
      if (d) input.release(d);
    };
    const blur = () => input.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      input.clear();
    };
  }, [input]);

  useEffect(() => {
    if (!tiltOn) return;
    const onOrientation = (e: DeviceOrientationEvent) => {
      const angle = screen.orientation?.angle ?? 0;
      const raw = angle === 90 ? e.beta : angle === 270 || angle === -90 ? -(e.beta ?? 0) : e.gamma;
      const deg = raw ?? 0;
      input.setTilt(Math.abs(deg) < 5 ? 0 : (deg - Math.sign(deg) * 5) / 25);
    };
    window.addEventListener("deviceorientation", onOrientation);
    return () => {
      window.removeEventListener("deviceorientation", onOrientation);
      input.setTilt(0);
    };
  }, [tiltOn, input]);

  const toggleTilt = useCallback(async () => {
    if (tiltOn) return setTiltOn(false);
    const DOE = window.DeviceOrientationEvent as unknown as OrientationPermission;
    if (typeof DOE.requestPermission === "function") {
      try {
        if ((await DOE.requestPermission()) !== "granted") return;
      } catch {
        return;
      }
    }
    setTiltOn(true);
  }, [tiltOn]);

  return { input, tiltOn, tiltSupported, toggleTilt };
}

/** Hold to steer. Keyboard activation gives a short nudge. */
export function HoldButton({ dir, input, label }: { dir: -1 | 1; input: SteerInput; label: string }) {
  return (
    <button
      type="button"
      className={styles.hold}
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        input.press(dir);
      }}
      onPointerUp={() => input.release(dir)}
      onPointerCancel={() => input.release(dir)}
      onLostPointerCapture={() => input.release(dir)}
      onClick={(e) => {
        if (e.detail !== 0) return;
        input.press(dir);
        window.setTimeout(() => input.release(dir), 260);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" style={dir < 0 ? { transform: "scaleX(-1)" } : undefined}>
        <path d="M4 12h15M13 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
