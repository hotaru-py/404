"use client";

import { useSyncExternalStore } from "react";
import styles from "./console.module.css";

/** Pencils the missing path onto the label. Reads window.location on the
 *  client, because the not-found shell is prerendered once for every URL. */
const subscribeNever = () => () => {};
const readPath = () => window.location.pathname;

export function MovedAddress() {
  const path = useSyncExternalStore(subscribeNever, readPath, () => null);
  return <span className={styles.pencil}>{path ? decodeSafe(path) : "a page that moved"}</span>;
}

function decodeSafe(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}
