"use client";

import { GameSlot } from "../_counter/game-slot";
import type { SceneProps } from "./experience";
import styles from "./room.module.css";

/*
 * Level 2, 8-bit cartoon: the tipped sorting room on the GameToy Vivid.
 * Alice walked out of the chute into the post office's sorting room, which
 * tipped over when the page moved. Get her and the letter into HOME (the
 * little door), and the art bleeds into pen-and-ink for level three.
 */
export default function RoomScene({ onDone }: SceneProps) {
  return (
    <div className={styles.scene}>
      <div className={styles.sky} aria-hidden="true" />
      <div className={styles.shell}>
        <GameSlot palette="cartoon" onComplete={onDone}>
          <div>
            <p className={styles.wordmark}>
              GameToy <em>Vivid</em>
            </p>
            <p className={styles.legal}>(legally distinct)</p>
          </div>
        </GameSlot>
      </div>
    </div>
  );
}
