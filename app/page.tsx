import styles from "./home.module.css";

// The real home route (must keep returning 200). A plain <a>, not <Link>,
// so the jump is a full document load and the visitor gets a genuine 404.
export default function Home() {
  return (
    <main id="main" className={styles.main}>
      <h1 className={styles.title}>You&rsquo;re safe right now.</h1>
      <p className={styles.lede}>This isn&rsquo;t ideal. Jump into the rabbithole:</p>
      <a href="/404" className={styles.jump}>
        Jump in
      </a>
    </main>
  );
}
