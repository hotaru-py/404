"use client";

import Link from "next/link";
import { forwardRef, useId, useState } from "react";
import { Crown } from "./crown";
import styles from "./prologue.module.css";

export type Net = "loading" | "ready" | "slow" | "offline";

/** Today's date as a postmark prints it: 30 NOV 2026. */
function postmarkDate(): string {
  return new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
}

/** A scalloped Hearts Post stamp, cancelled by a round 404 postmark. */
function Postmark() {
  const id = useId();
  const ring = `pm-${id.replace(/[^a-zA-Z0-9-]/g, "")}`;
  const date = postmarkDate();
  const sx = 70, sy = 6, sw = 54, sh = 68;
  const holes: [number, number][] = [];
  for (let x = sx; x <= sx + sw; x += 6) holes.push([x, sy], [x, sy + sh]);
  for (let y = sy + 6; y < sy + sh; y += 6) holes.push([sx, y], [sx + sw, y]);
  return (
    <svg className={styles.post} viewBox="0 0 130 82" role="img" aria-label={`Postmark: 404, return to sender, ${date}`}>
      <rect x={sx} y={sy} width={sw} height={sh} fill="#f8c9ba" />
      {holes.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.3" fill="#fffdf7" />
      ))}
      <rect x={sx + 5} y={sy + 5} width={sw - 10} height={sh - 10} fill="none" stroke="#b87579" strokeWidth="0.8" />
      <svg x={sx + 15} y={sy + 14} width="24" height="18" viewBox="0 0 24 18">
        <Crown tone="stamp" />
      </svg>
      <text x={sx + sw / 2} y={sy + 46} textAnchor="middle" className={styles.pmCaps} fontSize="6.4" fill="#592a35">
        Hearts Post
      </text>
      <text x={sx + sw / 2} y={sy + 56} textAnchor="middle" className={styles.pmItal} fontSize="6" fill="#592a35">
        no pence
      </text>
      <g fill="none" stroke="#592a35" strokeWidth="1.1" opacity="0.82">
        {[30, 37, 44, 51, 58].map((y) => (
          <path key={y} d={`M74 ${y} q7 -4 14 0 t14 0 t14 0 t14 0`} />
        ))}
      </g>
      <g transform="rotate(-10 42 42)" opacity="0.88">
        <circle cx="42" cy="42" r="29" fill="none" stroke="#592a35" strokeWidth="1.6" />
        <circle cx="42" cy="42" r="19" fill="none" stroke="#592a35" strokeWidth="0.9" />
        <path id={ring} d="M42 42 m-23.6 0 a23.6 23.6 0 1 1 47.2 0 a23.6 23.6 0 1 1 -47.2 0" fill="none" />
        <text className={styles.pmCaps} fontSize="4.9" letterSpacing="0.35" fill="#592a35">
          <textPath href={`#${ring}`}>Return to sender · {date}</textPath>
        </text>
        <text x="42" y="47.5" textAnchor="middle" className={styles.pmNum} fontSize="15" fill="#592a35">
          404
        </text>
      </g>
    </svg>
  );
}

interface LetterProps {
  path: string;
  net: Net;
  onDown: () => void;
}

/** The Queen's letter: what broke, where it was going, and the two ways on. */
export const Letter = forwardRef<HTMLDivElement, LetterProps>(function Letter({ path, net, onDown }, ref) {
  const offline = net === "offline";
  const canGo = net === "ready" || net === "slow";
  const [name, setName] = useState("");
  return (
    <div ref={ref} className={styles.page} hidden>
      <div className={styles.letter}>
        <div className={styles.lhead}>
          <p className={styles.addr}>
            <span>To the page formerly at</span>
            <span className={styles.to}>{path}</span>
            <span>No forwarding address</span>
          </p>
          <Postmark />
        </div>
        <div className={styles.lbody}>
          <Crown className={styles.crestBig} />
          <p className={styles.kicker}>By order of the Queen of Hearts</p>
          <h2 className={styles.title}>Return to sender</h2>
          <p className={styles.errline}>Error 404 · Page not found</p>
          <label className={styles.nameRow}>
            <span>Dear</span>
            <input
              className={styles.nameIn}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={20}
              placeholder="Wanderer"
              aria-label="Your name (optional)"
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
            <span aria-hidden="true">,</span>
          </label>
          {offline ? (
            <p className={styles.copy}>
              This page has moved, and your connection dropped while we packed for the trip. The way home works
              without one.
            </p>
          ) : (
            <p className={styles.copy}>
              This page has moved and left no forwarding address. Alice has gone after it. Help her bring it home.
            </p>
          )}
          <div className={styles.acts}>
            {offline ? (
              <>
                <Link href="/" prefetch={false} className={styles.btn} data-primary="">
                  Take me home
                </Link>
                <button type="button" className={`${styles.btn} ${styles.ghost}`} disabled>
                  Down the rabbit hole
                </button>
              </>
            ) : (
              <>
                <button type="button" className={styles.btn} onClick={onDown} disabled={!canGo} data-primary="">
                  {canGo ? "Down the rabbit hole" : "Packing your bags…"}
                </button>
              </>
            )}
          </div>
          <p className={styles.status} role="status">
            {offline
              ? "The rabbit hole opens again when you’re back online."
              : net === "slow"
                ? "Still packing on a slow connection. It may take a moment."
                : ""}
          </p>
        </div>
      </div>
    </div>
  );
});
