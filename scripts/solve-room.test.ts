/*
 * Proves every sorting room in the pool can be won with 45° turns (the
 * keyboard and reduced-motion path), using the game's real physics, and
 * that harder tiers really take more turns.
 * Run: npm run test:room
 */
import { LEVELS, labelsFromPath, parseLevel, pickLevel, tierForPath } from "../app/_counter/game/levels.ts";
import { RADIUS, solve } from "../app/_counter/game/room.ts";

const MIN_MOVES: Record<number, number> = { 1: 5, 2: 9, 3: 11 };
let failed = 0;
const fail = (msg: string) => {
  failed++;
  console.log("FAIL  " + msg);
};

for (const def of LEVELS) {
  const level = parseLevel(def, labelsFromPath("/a/b/c/d"));
  // Alice must start in open space (a 1.5px overlap is resolved on the first frame).
  const s = level.start;
  const blocked = level.solids.some((r) => {
    const cx = Math.max(r.x, Math.min(s.x, r.x + r.w));
    const cy = Math.max(r.y, Math.min(s.y, r.y + r.h));
    return Math.hypot(s.x - cx, s.y - cy) < RADIUS - 1.5;
  });
  if (blocked) fail(`${def.id}: Alice starts inside a wall`);
  if (!level.cubbies.some((c) => c.kind === "home")) fail(`${def.id}: no HOME cubby`);

  const moves = solve(level, 16);
  const label = `tier ${def.tier}  ${def.id.padEnd(13)}`;
  if (moves === null) fail(`${label} unsolvable within 16 turns`);
  else if (moves < MIN_MOVES[def.tier]) fail(`${label} solved in ${moves} turns; tier ${def.tier} wants at least ${MIN_MOVES[def.tier]}`);
  else console.log(`PASS  ${label} ${moves} turns`);
}

// HOME sits at the end of the maze: no 404 cubby may take more turns to reach than HOME.
for (const def of LEVELS.filter((l) => !l.id.endsWith("-mirrored"))) {
  const home = solve(parseLevel(def, labelsFromPath("/a/b/c/d")), 18) ?? 0;
  const decoys = [...new Set(def.map.join("").split("").filter((c) => c >= "1" && c <= "4"))];
  for (const ch of decoys) {
    const map = def.map.map((row) => [...row].map((c) => (c === "H" ? ch : c === ch ? "H" : c)).join(""));
    const turns = solve(parseLevel({ ...def, map }, labelsFromPath("/a/b/c/d")), 18);
    if (turns !== null && turns > home) fail(`${def.id}: decoy ${ch} is further (${turns} turns) than HOME (${home})`);
  }
}

// URL depth picks the tier; segments label the decoys.
const checks: [string, number][] = [["/404", 1], ["/a/b", 2], ["/deep/missing/route", 3], ["/a/b/c/d/e/f", 3]];
for (const [path, tier] of checks) {
  if (tierForPath(path) !== tier) fail(`${path} should be tier ${tier}`);
  if (pickLevel(path).tier !== tier) fail(`${path} picked a level outside tier ${tier}`);
}
const labels = labelsFromPath("/deep/missing/route");
if (labels.join(",") !== "DEEP,MISSI,ROUTE,GONE") fail(`labels were ${labels.join(",")}`);

console.log(failed ? `\n${failed} failed` : "\nall rooms winnable");
process.exit(failed ? 1 : 0);
