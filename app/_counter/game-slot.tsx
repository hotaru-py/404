"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import type { Controller } from "./game/controller";
import { SPEAKER_NAME } from "./game/lines";
import styles from "./console.module.css";

/*
 * The GameToy Vivid's screen and controls. The markup is server-rendered so
 * the console looks right before (or without) JavaScript; the game engine is
 * imported lazily once this mounts, so no other route downloads it.
 */

// B (left) and A (right), as on the console. Z/X are the classic emulator keys.
const KEY_DIR: Record<string, -1 | 1> = {
  ArrowLeft: -1,
  q: -1,
  Q: -1,
  z: -1,
  Z: -1,
  ArrowRight: 1,
  e: 1,
  E: 1,
  x: 1,
  X: 1,
};

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

const subscribeNever = () => () => {};
const canTilt = () =>
  "DeviceOrientationEvent" in window &&
  window.matchMedia("(pointer: coarse)").matches;

type TiltState = "off" | "on" | "denied";
type OrientationPermission = {
  requestPermission?: () => Promise<"granted" | "denied">;
};

function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export function GameSlot({
  children,
  palette = "parcel",
  onComplete,
}: {
  children: ReactNode;
  palette?: "parcel" | "cartoon";
  /** When set, a delivery hands off to the next level instead of the win screen. */
  onComplete?: () => void;
}) {
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);
  const lcdRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zoomBtnRef = useRef<HTMLButtonElement>(null);
  const yayHomeRef = useRef<HTMLAnchorElement>(null);
  const ctrl = useRef<Controller | null>(null);
  const autoZoomed = useRef(false);

  const [ready, setReady] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [said, setSaid] = useState("");
  const [delivered, setDelivered] = useState(false);
  const [tilt, setTilt] = useState<TiltState>("off");
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const tiltSupported = useSyncExternalStore(
    subscribeNever,
    canTilt,
    () => false,
  );

  // Zoom: the LCD becomes a full-viewport layer and the canvas FLIPs from its
  // old box to the new one, so the screen grows smoothly, then lands on a
  // whole-number pixel scale.
  const zoomTo = useCallback(
    (next: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      ctrl.current?.cancel();
      const first = canvas.getBoundingClientRect();
      flushSync(() => setZoomed(next));
      ctrl.current?.fit();
      const last = canvas.getBoundingClientRect();
      if (!reduced && first.width > 0 && last.width > 0) {
        const s = first.width / last.width;
        canvas.animate(
          [
            {
              transformOrigin: "0 0",
              transform: `translate(${first.left - last.left}px, ${first.top - last.top}px) scale(${s})`,
            },
            { transformOrigin: "0 0", transform: "none" },
          ],
          { duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
      }
      if (!next) {
        autoZoomed.current = false;
        zoomBtnRef.current?.focus({ preventScroll: true });
      } else if (yayHomeRef.current)
        yayHomeRef.current.focus({ preventScroll: true });
      else boxRef.current?.focus({ preventScroll: true });
    },
    [reduced],
  );
  const zoomToRef = useRef(zoomTo);
  useEffect(() => {
    zoomToRef.current = zoomTo;
  }, [zoomTo]);

  // Boot the engine.
  useEffect(() => {
    let alive = true;
    const root = document.documentElement;
    import("./game/controller").then(({ createController }) => {
      if (!alive || !canvasRef.current || !boxRef.current) return;
      ctrl.current = createController({
        canvas: canvasRef.current,
        box: boxRef.current,
        path: decodePath(window.location.pathname),
        reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        palette,
        onLine: (l) => setSaid(`${SPEAKER_NAME[l.who]}: ${l.text}`),
        onDelivered: () => {
          root.dataset.delivered = "true";
          setDelivered(true);
          // Part of a longer journey: let the stamp land, then move on.
          if (onCompleteRef.current) {
            const done = onCompleteRef.current;
            window.setTimeout(done, 2200);
            return;
          }
          // Game over: zoom into the screen for the celebration.
          if (!lcdRef.current?.classList.contains(styles.zoomed)) {
            autoZoomed.current = true;
            zoomToRef.current(true);
          } else {
            requestAnimationFrame(() =>
              yayHomeRef.current?.focus({ preventScroll: true }),
            );
          }
        },
        onReset: () => {
          delete root.dataset.delivered;
          setDelivered(false);
        },
      });
      setReady(true);
    });
    return () => {
      alive = false;
      ctrl.current?.destroy();
      ctrl.current = null;
      delete root.dataset.delivered;
    };
  }, [palette]);

  useEffect(() => {
    ctrl.current?.setReduced(reduced);
  }, [reduced]);

  // Phone tilt steers the room like a wheel: lean left or right.
  useEffect(() => {
    if (tilt !== "on") return;
    const onOrientation = (e: DeviceOrientationEvent) => {
      const angle = screen.orientation?.angle ?? 0;
      const raw =
        angle === 90
          ? e.beta
          : angle === 270 || angle === -90
            ? -(e.beta ?? 0)
            : e.gamma;
      const deg = raw ?? 0;
      const dead = 5;
      const v = Math.abs(deg) < dead ? 0 : (deg - Math.sign(deg) * dead) / 30;
      ctrl.current?.setTilt(v);
    };
    window.addEventListener("deviceorientation", onOrientation);
    return () => {
      window.removeEventListener("deviceorientation", onOrientation);
      ctrl.current?.setTilt(0);
    };
  }, [tilt]);

  const toggleTilt = useCallback(async () => {
    if (tilt === "on") {
      setTilt("off");
      return;
    }
    const DOE =
      window.DeviceOrientationEvent as unknown as OrientationPermission;
    if (typeof DOE.requestPermission === "function") {
      try {
        if ((await DOE.requestPermission()) !== "granted") {
          setTilt("denied");
          return;
        }
      } catch {
        setTilt("denied");
        return;
      }
    }
    setTilt("on");
  }, [tilt]);

  const replay = useCallback(() => {
    ctrl.current?.replay();
    if (autoZoomed.current) zoomTo(false);
    else boxRef.current?.focus({ preventScroll: true });
  }, [zoomTo]);

  // Lock page scroll before the browser paints the zoomed layout, so the
  // FLIP measurement isn't thrown off by a disappearing scrollbar.
  useLayoutEffect(() => {
    if (!zoomed) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev;
    };
  }, [zoomed]);

  // While zoomed: Esc exits, Tab stays inside the layer.
  useEffect(() => {
    if (!zoomed) return;
    const onKey = (e: KeyboardEvent) => {
      const layer = lcdRef.current;
      if (e.key === "Escape") {
        e.preventDefault();
        zoomToRef.current(false);
      } else if (e.key === "Tab" && layer) {
        const items = Array.from(
          layer.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], [tabindex="0"]',
          ),
        );
        if (!items.length) return;
        const firstItem = items[0];
        const lastItem = items[items.length - 1];
        const active = document.activeElement;
        if (!layer.contains(active)) {
          e.preventDefault();
          firstItem.focus();
        } else if (e.shiftKey && active === firstItem) {
          e.preventDefault();
          lastItem.focus();
        } else if (!e.shiftKey && active === lastItem) {
          e.preventDefault();
          firstItem.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [zoomed]);

  // Keys work from the first moment, wherever focus is: no click on the screen needed.
  // Enter and Space are left alone on buttons and links so those still activate.
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const c = ctrl.current;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (!c || target?.closest("input, textarea, select")) return;
      const dir = KEY_DIR[e.key];
      if (dir) {
        e.preventDefault();
        if (!e.repeat) c.press(dir);
      } else if (
        (e.key === "Enter" || e.key === " ") &&
        !target?.closest("button, a")
      ) {
        e.preventDefault();
        c.advance();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const dir = KEY_DIR[e.key];
      if (dir) ctrl.current?.release(dir);
    };
    const onBlur = () => ctrl.current?.cancel();
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  return (
    <div className={styles.deck}>
      <div className={styles.bezel}>
        <div className={styles.bezelTop}>
          <span
            className={styles.led}
            data-on={ready ? "" : undefined}
            aria-hidden="true"
          />
          <span>404 · Page moved</span>
        </div>

        <div className={styles.lcdSlot}>
          <div
            ref={lcdRef}
            className={zoomed ? `${styles.lcd} ${styles.zoomed}` : styles.lcd}
            role={zoomed ? "dialog" : undefined}
            aria-modal={zoomed ? true : undefined}
            aria-label={
              zoomed
                ? delivered
                  ? "Delivered"
                  : "Zoomed game screen"
                : undefined
            }
          >
            <div
              ref={boxRef}
              className={styles.box}
              tabIndex={0}
              role="group"
              aria-roledescription="game"
              aria-label="The tilted sorting room"
              aria-describedby="game-help"
            >
              <canvas
                ref={canvasRef}
                className={styles.canvas}
                width={160}
                height={144}
                aria-hidden="true"
              />
              {!ready && (
                <p className={styles.booting}>
                  Insert cartridge…
                  <noscript>
                    {" "}
                    This game needs JavaScript. The way home works without it.
                  </noscript>
                </p>
              )}
            </div>
            {zoomed && (
              <>
                {delivered ? (
                  <div className={styles.zoomBar}>
                    <p className={styles.yay} role="status">
                      Yay! We&rsquo;re going home!
                    </p>
                    <div className={styles.zoomActions}>
                      <Link
                        ref={yayHomeRef}
                        href="/"
                        className={styles.zoomHome}
                      >
                        Home
                      </Link>
                      <button
                        type="button"
                        className={styles.zoomExit}
                        onClick={replay}
                      >
                        Replay
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={styles.zoomBar}>
                    <div className={styles.zoomActions}>
                      <TurnButton dir={-1} ctrl={ctrl} variant="arrow" />
                      <TurnButton dir={1} ctrl={ctrl} variant="arrow" />
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  className={styles.zoomOut}
                  onClick={() => zoomTo(false)}
                >
                  Zoom out
                </button>
              </>
            )}
          </div>
        </div>

        {children}
      </div>

      <div className={styles.controls}>
        <div className={styles.pills}>
          <button
            ref={zoomBtnRef}
            type="button"
            className={styles.pill}
            aria-pressed={zoomed}
            onClick={() => zoomTo(!zoomed)}
            disabled={!ready}
          >
            Zoom
          </button>
          {tiltSupported && (
            <button
              type="button"
              className={styles.pill}
              aria-pressed={tilt === "on"}
              onClick={toggleTilt}
              disabled={!ready}
            >
              {tilt === "on"
                ? "Tilt on"
                : tilt === "denied"
                  ? "No tilt"
                  : "Tilt"}
            </button>
          )}
          <button
            type="button"
            className={styles.pill}
            onClick={() => ctrl.current?.reset()}
            disabled={!ready}
          >
            Reset
          </button>
        </div>
        <div className={styles.turns}>
          <div className={styles.turnWrap}>
            <TurnButton dir={-1} ctrl={ctrl} disabled={!ready} />
            <span aria-hidden="true">Left</span>
          </div>
          <div className={styles.turnWrap}>
            <TurnButton dir={1} ctrl={ctrl} disabled={!ready} />
            <span aria-hidden="true">Right</span>
          </div>
        </div>
      </div>

      <p id="game-help" className="visually-hidden">
        Alice fell into a sorting room that tipped over when your page moved.
        Turn the room with the left and right arrow keys, or the B and A
        buttons, so gravity carries her into the cubby marked HOME. Enter skips
        dialogue. The Take me home link works at any time.
      </p>
      <p className="visually-hidden" aria-live="polite">
        {said}
      </p>
    </div>
  );
}

function TurnButton({
  dir,
  ctrl,
  disabled,
  variant = "ab",
}: {
  dir: -1 | 1;
  ctrl: RefObject<Controller | null>;
  disabled?: boolean;
  /** "ab": the console's B/A buttons. "arrow": the zoomed screen's arrows. */
  variant?: "ab" | "arrow";
}) {
  const onDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    ctrl.current?.press(dir);
  };
  const onUp = () => ctrl.current?.release(dir);
  const arrow = variant === "arrow";
  return (
    <button
      type="button"
      className={arrow ? `${styles.turn} ${styles.turnArrow}` : styles.turn}
      aria-label={
        arrow
          ? dir < 0
            ? "Turn the room left"
            : "Turn the room right"
          : dir < 0
            ? "B: turn the room left"
            : "A: turn the room right"
      }
      disabled={disabled}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onLostPointerCapture={onUp}
      onClick={(e) => {
        if (e.detail === 0) ctrl.current?.step(dir);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {arrow ? (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          style={dir < 0 ? { transform: "scaleX(-1)" } : undefined}
        >
          <path
            d="M4 12h15M13 5l7 7-7 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : dir < 0 ? (
        "B"
      ) : (
        "A"
      )}
    </button>
  );
}
