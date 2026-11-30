/*
 * What the cast says. The White Rabbit is the counter clerk (fussy, kind,
 * always late); Alice is the lost visitor's stand-in. Both characters and
 * "Curiouser and curiouser" are Carroll's (1865, public domain); every other
 * line is original.
 */

export type Speaker = "rabbit" | "alice";

export interface Line {
  who: Speaker;
  text: string;
}

export const SPEAKER_NAME: Record<Speaker, string> = {
  rabbit: "White Rabbit",
  alice: "Alice",
};

function shortPath(path: string): string {
  return path.length > 22 ? path.slice(0, 21) + "…" : path;
}

export function introLines(path: string): Line[] {
  return [
    {
      who: "rabbit",
      text: `Oh my ears and whiskers! The Queen's letter for ${shortPath(path)}!`,
    },
    {
      who: "rabbit",
      text: "It goes in the HOME cubby, or it's off with all our heads!",
    },
    {
      who: "alice",
      text: "Then turn the room for me. Gently, if you please.",
    },
  ];
}

export function wrongCubbyLine(label: string): Line {
  return {
    who: "rabbit",
    text: `That's the ${label} cubby, not HOME. Keep turning, Alice!`,
  };
}

export const LINES = {
  firstTurn: { who: "alice", text: "Oh! It turns! Slowly, if you please." },
  stuck: {
    who: "alice",
    text: "I'm quite stuck. Try turning the other way.",
  },
  dizzy: { who: "alice", text: "Curiouser and curiouser! And rather dizzier." },
  idle: {
    who: "rabbit",
    text: "Turn with the arrow keys, the A and B buttons, or tilt your phone.",
  },
  won: [
    {
      who: "rabbit",
      text: "Delivered! Now through the little door, quick, quick!",
    },
  ],
  reset: {
    who: "alice",
    text: "Back where I started. Turn the room to get me HOME.",
  },
  replay: {
    who: "rabbit",
    text: "Another letter, another room. Oh my ears and whiskers!",
  },
} satisfies Record<string, Line | Line[]>;
