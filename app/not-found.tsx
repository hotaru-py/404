import type { Metadata } from "next";
import Link from "next/link";
import { GameSlot } from "./_counter/game-slot";
import { MovedAddress } from "./_counter/moved-address";
import styles from "./_counter/console.module.css";

/*
 * Root not-found: Next.js renders this for every unmatched URL
 * (/nope, /deep/missing/route) and sends HTTP 404.
 *
 * Status-code rule for this file: do NOT read request-time APIs here
 * (headers(), cookies(), searchParams). Under Cache Components that
 * commits a 200 shell before the 404 can be decided. Anything URL-
 * specific runs on the client (MovedAddress, the game).
 *
 * The page must make sense with JS off and zero interaction: the
 * envelope's 404 postmark, the message and "Just take me home" are all
 * server HTML.
 */

export const metadata: Metadata = {
  title: "Return to sender",
  description: "This page has moved. Help Alice through the tilted sorting room, or head straight home.",
};

export default function NotFound() {
  return (
    <main id="main" className={styles.page} data-testid="lost-counter">
      <div className={styles.console}>
        <GameSlot>
          <div>
            <p className={styles.wordmark}>
              GameToy <em>Vivid</em>
            </p>
            <p className={styles.legal}>(legally distinct)</p>
          </div>
        </GameSlot>
        <div className={styles.grille} aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>

      <article className={styles.letter} aria-labelledby="nf-title">
        <div className={styles.letterHead}>
          <p className={styles.to}>
            <span className={styles.toLabel}>To</span>
            Miss Alice
            <br />
            c/o The Sorting Room
            <br />
            <MovedAddress />
            <br />
            1 Rabbit Hole Lane, Wonderland
            <br />
            WL1 865
          </p>
          <Postmark />
        </div>

        <p className="visually-hidden">Error 404: page not found. This letter is being returned to sender.</p>
        <h1 id="nf-title" className={styles.letterTitle}>
          Uh oh, we gotta leave now!
        </h1>
        <p className={styles.letterBody}>
          Help Alice make her way back by turning the room and dropping her at home.
        </p>
        <Link href="/" className={styles.home}>
          Just take me home
        </Link>
      </article>
    </main>
  );
}

/** Circular postmark with cancellation waves: the error, said the post office way. */
function Postmark() {
  return (
    // Ring text sits on r=38 (glyphs reach ~r=45), with clear space to the
    // outer ring (r=52) and the inner ring (r=31).
    <svg className={styles.postmark} viewBox="0 0 156 124" aria-hidden="true">
      <defs>
        <path id="postmark-ring" d="M101 62m-38 0a38 38 0 1 1 76 0a38 38 0 1 1-76 0" />
      </defs>
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <path d="M2 44q5-6 10 0t10 0 10 0 10 0" strokeWidth="2.5" />
        <path d="M2 62q5-6 10 0t10 0 10 0 10 0" strokeWidth="2.5" />
        <path d="M2 80q5-6 10 0t10 0 10 0 10 0" strokeWidth="2.5" />
        <circle cx="101" cy="62" r="52" strokeWidth="3.5" />
        <circle cx="101" cy="62" r="31" strokeWidth="2" />
      </g>
      <text fill="currentColor" fontSize="9" fontWeight="700">
        <textPath href="#postmark-ring" textLength="232" lengthAdjust="spacing">
          PAGE NOT FOUND · RETURN TO SENDER ·
        </textPath>
      </text>
      <text x="101" y="70" fill="currentColor" fontSize="22" fontWeight="800" textAnchor="middle">
        404
      </text>
    </svg>
  );
}
