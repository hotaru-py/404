import type { Metadata } from "next";
import Link from "next/link";
import { Experience } from "./_rabbit/experience";
import styles from "./_rabbit/experience.module.css";

/*
 * Root not-found: Next.js renders this for every unmatched URL
 * (/nope, /deep/missing/route) and sends HTTP 404.
 *
 * Status-code rule for this file: do NOT read request-time APIs here
 * (headers(), cookies(), searchParams). Under Cache Components that
 * commits a 200 shell before the 404 can be decided. Anything URL-
 * specific runs on the client.
 *
 * Without JavaScript or interaction, the heading, the signpost home link
 * ("404 · Page not found" / "Take me home") and the explanation below are
 * server HTML.
 */

export const metadata: Metadata = {
  title: "Return to sender",
  description: "This page has moved. Follow Alice down the rabbit hole and back home, or head straight there.",
};

export default function NotFound() {
  return (
    <main id="main" className={styles.page} data-testid="lost-counter">
      <h1 className="visually-hidden">404 · Page not found</h1>
      {/*
        The way home, as one object in the scene: a wooden signpost in the
        storybook meadow, then (once Alice falls) a luggage tag on a string.
        Server HTML, so it shows at the first frame with or without JS.
      */}
      <Link href="/" prefetch={false} className={styles.sign}>
        <span className={styles.post} aria-hidden="true" />
        <span className={styles.eyelet} aria-hidden="true" />
        <span className={styles.plank}>
          <span className={styles.forSign}>404 · Page not found</span>
          <span className={styles.forTag}>No. 404 · Return to sender</span>
        </span>
        <span className={`${styles.plank} ${styles.arrow}`}>Take me home</span>
      </Link>

      <p className="visually-hidden">
        Error 404: the page you were looking for doesn&rsquo;t exist any more. A pillar box has a letter returned to
        sender, and Alice has to carry it home through three short levels. Press Escape to skip straight to the
        letter, skip any level, or use the Take me home sign at any time.
      </p>

      <Experience />

      <noscript>
        <div className={styles.nojs}>
          <div>
            <h2>This page has moved.</h2>
            <p>
              Nobody lives at this address any more (error 404, page not found). The rabbit-hole game needs
              JavaScript, but the way home doesn&rsquo;t.
            </p>
            <Link href="/" prefetch={false}>Just take me home</Link>
          </div>
        </div>
      </noscript>
    </main>
  );
}
