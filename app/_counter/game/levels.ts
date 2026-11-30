/*
 * The pool of sorting rooms. Each map is 12×12 cells of 6px inside the
 * room's 2px walls.
 *
 *   .  empty            =  horizontal shelf (2px, centred in the cell)
 *   #  solid crate      |  vertical divider (2px, centred in the cell)
 *   A  Alice's start    H  the HOME cubby
 *   1–4  decoy cubbies, labelled with the visitor's URL segments
 *
 * Alice is 12px across, so a gap needs two clear cells between shelves.
 * HOME is always the cubby at the end of the longest route; the 404
 * cubbies are the ones you pass on the way. Deeper URLs draw from harder
 * tiers: 5–8 turns, then 9–10, then 11. `npm run test:room` proves every
 * level is winnable with 45° turns and reports how many it takes.
 */
import { OUTER_WALLS, type Cubby, type Level, type Rect } from "./room.ts";

const CELL = 6;
const OFF = 2;
const GRID = 12;

export interface LevelDef {
  id: string;
  tier: 1 | 2 | 3;
  startTheta: number;
  map: string[];
}

const BASE: LevelDef[] = [
  // ---- tier 1: one idea each ----

  // ---- tiers 2–4: tiers are set by how many turns the solver needs ----
  {
    id: "zigzag",
    tier: 2,
    startTheta: 0.3,
    map: [
      "111|....|HHH",
      "111|....|HHH",
      "...|....|...",
      "............",
      "............",
      "............",
      "...=========",
      "............",
      "............",
      "=========...",
      "....A.......",
      "............",
    ],
  },
  {
    id: "crate",
    tier: 1,
    startTheta: -0.3,
    map: [
      "111|.HHH.|22",
      "111|.HHH.|22",
      "...|.....|..",
      "............",
      "............",
      "...######...",
      "...######...",
      "............",
      "............",
      "............",
      ".....A......",
      "............",
    ],
  },
  {
    id: "landing",
    tier: 2,
    startTheta: 0.3,
    map: [
      "1111|...|HHH",
      "1111|...|HHH",
      "....|...|...",
      "............",
      "............",
      "............",
      "....========",
      "............",
      "............",
      "====........",
      "222....A....",
      "222.........",
    ],
  },
  {
    id: "switchback",
    tier: 3,
    startTheta: 0.3,
    map: [
      "111|HHHH|222",
      "111|HHHH|222",
      "...|....|...",
      "............",
      "........|...",
      "........|...",
      "...=========",
      "............",
      "............",
      "=========...",
      "33.....A....",
      "33..........",
    ],
  },
  {
    id: "pantry",
    tier: 1,
    startTheta: 0.2,
    map: [
      "111|..|HHHHH",
      "111|..|HHHHH",
      "...|..|.....",
      "............",
      "............",
      "............",
      "######...===",
      "............",
      "....A.......",
      "............",
      "...=====....",
      "22........33",
    ],
  },
  {
    id: "chimney",
    tier: 3,
    startTheta: 0.3,
    map: [
      "11|...222|HH",
      "11|...222|HH",
      "..|......|..",
      "............",
      "....====....",
      "............",
      "............",
      "==.......===",
      "............",
      "............",
      "333|...A....",
      "333|........",
    ],
  },
  {
    id: "warren",
    tier: 2,
    startTheta: -0.3,
    map: [
      "11|.HHHH.|22",
      "11|.HHHH.|22",
      "..|......|..",
      "............",
      "...|........",
      "...|........",
      "=========...",
      "............",
      "............",
      "...=========",
      "33..A.....44",
      "33........44",
    ],
  },
  {
    id: "burrow",
    tier: 1,
    startTheta: -0.3,
    map: [
      "11|222|..HHH",
      "11|222|..HHH",
      "..|...|.....",
      "............",
      "======....##",
      "............",
      "............",
      "....========",
      "............",
      "............",
      "333|.A..|444",
      "333|....|444",
    ],
  },
  {
    id: "maze",
    tier: 2,
    startTheta: -0.3,
    map: [
      "11|.HHHH.|22",
      "11|.HHHH.|22",
      "..|......|..",
      "............",
      "........|...",
      "........|...",
      "...=========",
      "............",
      "............",
      "=========...",
      "....|...A...",
      "....|.......",
    ],
  },
  {
    id: "sidecar",
    tier: 3,
    startTheta: 0.3,
    map: [
      "11|......|22",
      "11|......|22",
      "..|......|..",
      "===.........",
      "HHH.........",
      "HHH.........",
      "=========...",
      "............",
      "............",
      "...=========",
      "....A.......",
      "............",
    ],
  },
];

/** Every room also comes mirrored left-to-right. Physics is symmetric, so the
 *  twin takes the same number of turns, and the solver checks it anyway. */
function mirror(def: LevelDef): LevelDef {
  return {
    ...def,
    id: def.id + "-mirrored",
    startTheta: -def.startTheta,
    map: def.map.map((row) => [...row].reverse().join("")),
  };
}

export const LEVELS: LevelDef[] = [...BASE, ...BASE.map(mirror)];

const FALLBACK_LABELS = ["LOST", "DEAD", "MAIL", "GONE"];

/** URL segments become decoy labels: upper case, 5 characters, our font only. */
export function labelsFromPath(path: string): string[] {
  const segs = path
    .split("/")
    .map((s) => s.toUpperCase().replace(/[^A-Z0-9-]/g, ""))
    .filter(Boolean)
    .map((s) => s.slice(0, 5));
  return FALLBACK_LABELS.map((f, i) => segs[i] ?? f);
}

/** One directory is tier 1 (still a proper puzzle), two is tier 2, three or more is tier 3. */
export function tierForPath(path: string): 1 | 2 | 3 {
  const depth = path.split("/").filter(Boolean).length;
  return Math.max(1, Math.min(3, depth)) as 1 | 2 | 3;
}

/** A random level for this URL's tier, avoiding `avoidId` when possible. */
export function pickLevel(path: string, avoidId?: string, random: () => number = Math.random): Level {
  const tier = tierForPath(path);
  let pool = LEVELS.filter((l) => l.tier === tier);
  if (pool.length > 1 && avoidId) pool = pool.filter((l) => l.id !== avoidId);
  const def = pool[Math.floor(random() * pool.length)] ?? LEVELS[0];
  return parseLevel(def, labelsFromPath(path));
}

export function parseLevel(def: LevelDef, labels: string[]): Level {
  const { map } = def;
  if (map.length !== GRID || map.some((r) => r.length !== GRID)) {
    throw new Error(`Level ${def.id} must be ${GRID}×${GRID}`);
  }
  const at = (r: number, c: number) => map[r]?.[c] ?? ".";
  const planks: Rect[] = [];

  // Merge runs so each shelf is one rect: cleaner collisions, fewer tests.
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; ) {
      const ch = at(r, c);
      if (ch === "=" || ch === "#") {
        let e = c;
        while (at(r, e + 1) === ch) e++;
        const x = OFF + c * CELL;
        const len = (e - c + 1) * CELL;
        planks.push(ch === "=" ? { x, y: OFF + r * CELL + 2, w: len, h: 2 } : { x, y: OFF + r * CELL, w: len, h: CELL });
        c = e + 1;
      } else c++;
    }
  }
  for (let c = 0; c < GRID; c++) {
    for (let r = 0; r < GRID; ) {
      if (at(r, c) === "|") {
        let e = r;
        while (at(e + 1, c) === "|") e++;
        planks.push({ x: OFF + c * CELL + 2, y: OFF + r * CELL, w: 2, h: (e - r + 1) * CELL });
        r = e + 1;
      } else r++;
    }
  }

  const boxes = new Map<string, { r0: number; r1: number; c0: number; c1: number }>();
  let start = { x: OFF + 6 * CELL, y: OFF + 6 * CELL };
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const ch = at(r, c);
      if (ch === "A") start = { x: OFF + c * CELL + CELL / 2, y: OFF + r * CELL + CELL / 2 };
      if (ch === "H" || (ch >= "1" && ch <= "4")) {
        const b = boxes.get(ch);
        if (!b) boxes.set(ch, { r0: r, r1: r, c0: c, c1: c });
        else {
          b.r0 = Math.min(b.r0, r);
          b.r1 = Math.max(b.r1, r);
          b.c0 = Math.min(b.c0, c);
          b.c1 = Math.max(b.c1, c);
        }
      }
    }
  }
  const cubbies: Cubby[] = [...boxes.entries()].map(([ch, b]) => ({
    kind: ch === "H" ? "home" : "decoy",
    label: ch === "H" ? "HOME" : labels[Number(ch) - 1] ?? FALLBACK_LABELS[0],
    x: OFF + b.c0 * CELL,
    y: OFF + b.r0 * CELL,
    w: (b.c1 - b.c0 + 1) * CELL,
    h: (b.r1 - b.r0 + 1) * CELL,
  }));

  return {
    id: def.id,
    tier: def.tier,
    solids: [...OUTER_WALLS, ...planks],
    planks,
    cubbies,
    start,
    startTheta: def.startTheta,
  };
}
