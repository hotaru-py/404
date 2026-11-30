/*
 * Real-time play-test over the Chrome DevTools Protocol (no extra deps).
 * Drives the 404 like a player: waits, presses keys, takes screenshots and
 * collects console errors, warnings and uncaught exceptions.
 *
 *   node scripts/playtest.mjs <baseUrl> <outDir>
 *
 * Set CHROME to your Chrome/Edge path if it isn't the Windows default.
 */
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const BASE = process.argv[2] ?? "http://localhost:3000";
const OUT = process.argv[3] ?? join(tmpdir(), "playtest");
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PORT = 9333;
mkdirSync(OUT, { recursive: true });
const profile = join(tmpdir(), `playtest-profile-${Date.now()}`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(CHROME, [
  "--headless=new",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--hide-scrollbars",
  "--no-first-run",
  "about:blank",
]);

let ws;
for (let i = 0; i < 40 && !ws; i++) {
  await sleep(250);
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const page = list.find((t) => t.type === "page");
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  } catch {}
}
if (!ws) throw new Error("Chrome did not start");
await new Promise((r) => ws.addEventListener("open", r, { once: true }));

let seq = 0;
const pending = new Map();
const problems = [];
ws.addEventListener("message", (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) {
    pending.get(d.id)(d);
    pending.delete(d.id);
    return;
  }
  if (d.method === "Runtime.exceptionThrown") problems.push(`EXCEPTION ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`);
  if (d.method === "Runtime.consoleAPICalled" && ["error", "warning", "assert"].includes(d.params.type))
    problems.push(`console.${d.params.type}: ${d.params.args.map((a) => a.value ?? a.description).join(" ")}`);
  if (d.method === "Log.entryAdded" && ["error", "warning"].includes(d.params.entry.level) && !/GPU stall/.test(d.params.entry.text))
    problems.push(`log.${d.params.entry.level}: ${d.params.entry.text}`);
});
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });

await send("Runtime.enable");
await send("Log.enable");
await send("Page.enable");

const viewport = (width, height, mobile = false) =>
  send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile, screenWidth: width, screenHeight: height });
const go = async (path) => {
  await send("Page.navigate", { url: BASE + path });
  await sleep(1500);
};
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(r.result.data, "base64"));
  console.log(`shot ${name}`);
};
const key = async (k, code, vk, holdMs = 60) => {
  // Enter and Space carry their text, so a focused button activates as it would for a person.
  const text = k === "Enter" ? String.fromCharCode(13) : k === " " ? " " : undefined;
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, text });
  await sleep(holdMs);
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
};
const SPACE = [" ", "Space", 32];
const ENTER = ["Enter", "Enter", 13];
const RIGHT = ["ArrowRight", "ArrowRight", 39];
const LEFT = ["ArrowLeft", "ArrowLeft", 37];
const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true })).result?.result?.value;

const scenario = process.argv[4] ?? "all";

if (scenario === "all" || scenario === "intro") {
  // The storybook opening, keyboard only: Enter turns the narrator's lines,
  // picks up the letter, breaks the seal, and goes down the rabbit hole.
  await viewport(1440, 900);
  await go("/deep/missing/route");
  await shot("intro-1-page");
  for (let i = 0; i < 3; i++) {
    await key(...ENTER);
    await sleep(i === 1 ? 3000 : 1500);
  }
  await shot("intro-2-letter-down");
  await key(...ENTER); // pick up the letter
  await sleep(1500);
  await shot("intro-3-envelope");
  await key(...ENTER); // break the seal
  await sleep(4500);
  await shot("intro-4-letter");
  console.log("focused on the letter:", await evaluate(`document.activeElement?.textContent`));
  await key(...ENTER); // down the rabbit hole
  await sleep(4000);
  await shot("intro-5-level1");
}

if (scenario === "brief") {
  // each level opens on a goal-and-controls card; Enter on the focused Start begins it
  await viewport(1440, 900);
  for (const scene of ["chute", "room", "tower"]) {
    await go(`/deep/missing/route?scene=${scene}`);
    await sleep(800);
    await shot(`brief-${scene}-1`);
    console.log(`${scene} focus:`, await evaluate(`document.activeElement?.textContent`));
    await key(...ENTER);
    await sleep(2000);
    console.log(`${scene} started:`, await evaluate(`!document.querySelector('[aria-labelledby="brief-title"]') && !!document.querySelector("canvas")`));
  }
  await viewport(390, 844, true);
  await go("/deep/missing/route?scene=tower");
  await sleep(800);
  await shot("brief-phone");
}

if (scenario === "box") {
  // clicking the pillar box itself moves the narration on, and picks the letter up at the end
  await viewport(1440, 900);
  await go("/deep/missing/route");
  await sleep(1500);
  for (let i = 0; i < 4; i++) {
    const r = await evaluate(`(() => { const b = document.querySelector('[class*="box"][aria-hidden]'); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: r[0], y: r[1], button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r[0], y: r[1], button: "left", clickCount: 1 });
    await sleep(i === 1 ? 2500 : 1200);
    console.log(`box click ${i + 1}:`, await evaluate(`document.querySelector('[aria-live="polite"]')?.textContent`));
  }
  await shot("box-1");
}

if (scenario === "all" || scenario === "between") {
  // Drink Me (rabbit hole → GameToy) and Eat Me (GameToy → tower), each played with Enter.
  await viewport(1440, 900);
  for (const [scene, name] of [["chute", "drink"], ["room", "eat"]]) {
    await go(`/deep/missing/route?scene=${scene}`);
    await sleep(3000);
    await evaluate(`[...document.querySelectorAll("button")].find((b) => /^Skip/.test(b.textContent))?.click()`);
    await sleep(3000);
    await shot(`between-${name}-1`);
    await key(...ENTER);
    await sleep(2500);
    await shot(`between-${name}-2`);
    await sleep(4000);
    console.log(`after ${name}:`, await evaluate(`document.querySelector("[data-scene]")?.dataset.scene`));
  }
}

if (scenario === "all" || scenario === "tower") {
  await viewport(1440, 900);
  await go("/deep/missing/route?scene=tower");
  await sleep(1200);
  await shot("tower-1-hanging");
  // nudge each piece a little left or right before dropping, like a player would
  for (let i = 0; i < 7; i++) {
    await key(...(i % 2 ? RIGHT : LEFT), 90);
    await key(...SPACE);
    await sleep(1700);
  }
  await shot("tower-2-stack");
  console.log("tower meter:", await evaluate(`document.querySelector('[class*="meter"] em')?.textContent`));
}

if (scenario === "chute2") {
  // hands off: the cards should catch the letter, and hearts should drop
  await viewport(1440, 900);
  await go("/deep/missing/route?scene=chute");
  await sleep(9000);
  await shot("chute2-1-play");
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    const over = await evaluate(`!!document.querySelector('[role="alertdialog"]')`);
    if (over) break;
  }
  console.log("hud:", await evaluate(`document.querySelector('[role="status"]')?.getAttribute("aria-label")`));
  await shot("chute2-2-end");
}

if (scenario === "chuteover") {
  // weave left and right through the floors until the cards catch the letter
  await viewport(1440, 900);
  await go("/deep/missing/route?scene=chute");
  await sleep(2000);
  for (let i = 0; i < 45; i++) {
    await key(...(i % 2 ? RIGHT : LEFT), 900);
    if (await evaluate(`!!document.querySelector('[role="alertdialog"]')`)) break;
  }
  console.log("hud:", await evaluate(`document.querySelector('[role="status"]')?.getAttribute("aria-label")`));
  console.log("game over shown:", await evaluate(`!!document.querySelector('[role="alertdialog"]')`));
  await shot("chuteover-1");
}

if (scenario === "roomkeys") {
  // arrow keys must turn the room with no click first
  await viewport(1440, 900);
  await go("/nope?scene=room");
  await sleep(2500);
  await shot("roomkeys-1-before");
  await key(...RIGHT, 2500);
  await sleep(500);
  await shot("roomkeys-2-after-right");
}

if (scenario === "towerwin") {
  // A one-segment URL has the lowest door. Drop straight down until the stack holds, then watch the climb.
  await viewport(1440, 900);
  await go("/nope?scene=tower");
  await sleep(1000);
  let meter = "";
  for (let i = 0; i < 14; i++) {
    await key(...SPACE);
    await sleep(1600);
    meter = await evaluate(`document.querySelector('[class*="meter"] em')?.textContent`);
    console.log(`drop ${i + 1}: ${meter}`);
    if (/Hold steady/.test(meter ?? "")) break;
  }
  await shot("towerwin-1-holding");
  await sleep(3200);
  for (let i = 0; i < 9; i++) {
    await shot(`towerwin-2-climb-${i}`);
    await sleep(800);
  }
}

if (scenario === "all" || scenario === "finale") {
  await viewport(1440, 900);
  await go("/deep/missing/route?scene=finale");
  await sleep(5500);
  await shot("finale-1");
}

if (scenario === "all" || scenario === "phone") {
  await viewport(390, 844, true);
  await go("/deep/missing/route");
  await sleep(3500);
  await shot("phone-intro");
  await go("/deep/missing/route?scene=room");
  await sleep(2500);
  await shot("phone-room");
  await go("/deep/missing/route?scene=tower");
  await sleep(1500);
  await shot("phone-tower");
  await go("/deep/missing/route?scene=chute");
  await sleep(2500);
  await shot("phone-chute");
}

console.log(problems.length ? `\n${problems.length} console problem(s):\n` + problems.join("\n") : "\nno console errors or warnings");
ws.close();
chrome.kill();
await sleep(500);
try {
  rmSync(profile, { recursive: true, force: true });
} catch {}
process.exit(0);
