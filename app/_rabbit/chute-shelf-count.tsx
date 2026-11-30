import styles from "./chute.module.css";

/**
 * The third row of the borrower's card: which shelf Alice has reached, out of
 * one shelf per URL segment. Kept on its own so the metric can change later.
 */
export function ShelfCount({ at, of }: { at: number; of: number }) {
  return (
    <p className={styles.shelf}>
      <span className={styles.rowLabel}>Shelf</span>{" "}
      <span className={styles.rowValue}>
        {Math.max(1, Math.min(of, at))} of {of}
      </span>
    </p>
  );
}
