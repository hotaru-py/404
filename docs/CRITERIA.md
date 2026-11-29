# Target checklist: haX.baby 404

This is the list every page build is checked against. Each check has a stable ID so the evaluation agents can report results as `ID: pass | fail | n/a` with evidence.

- **Gates (G)** are pass/fail. Failing any one means the entry is not ranked.
- **Rubric checks (W, H, C, D, A)** map to the judging points.
- **Auto**: a script or headless browser can decide it. **Judge**: an agent or a person rates it 1–5 and writes one line of rationale.

Variables used below: `$BASE` is the deployed origin (or `http://localhost:3000` for local `npm run build && npm start`), `$MISS1` = `/nope-letter-42`, `$MISS2` = `/deep/missing/route`.

The 404 page's `<main>` carries `data-testid="lost-counter"`. Use it to confirm the custom page rendered and not a host default.

---

## G: Containment gates (must all pass)

| ID | Check | How to verify | Pass when | Mode |
|---|---|---|---|---|
| G1 | Single-segment missing URL is a real 404 | `curl -s -o /dev/null -w "%{http_code}" $BASE$MISS1` | `404` | Auto |
| G2 | Nested missing URL is a real 404 | same for `$BASE$MISS2` | `404` | Auto |
| G3 | No redirect | `curl -sI $BASE$MISS1` and `$MISS2` | no `3xx`, no `Location` header; browser address bar keeps the typed URL | Auto |
| G4 | Our page renders, not a host default | `curl -s $BASE$MISS2 \| grep 'data-testid="lost-counter"'` | match found; same on browser reload | Auto |
| G5 | Real routes still work | `curl` `/`, `/favicon.ico`, every `/_next/static/*` CSS/JS/font referenced by `/` **and** by `$MISS2` | all `200` | Auto |
| G6 | Original sprint work, honestly disclosed | `git log --format=%aI`; README sections "Credits" and "AI disclosure log" | all commits between 2026-11-29T17:17+05:30 and 2026-11-30T17:17+05:30; every third-party asset credited; every AI tool listed | Auto + Judge |
| G7 | Safe and kind | DevTools Network on load and during play; grep source for `autoplay`, `window.open` | no requests to third-party trackers or analytics; no audio before a user gesture; no pop-ups; no gory or hateful content | Auto |

## H: Helpfulness while lost (20 pts)

| ID | Check | How to verify | Pass when | Mode |
|---|---|---|---|---|
| H1 | Works with JS off | `curl -s $BASE$MISS2` | HTML contains the headline, the plain explanation and an `<a href="/">` home link | Auto |
| H2 | Way home visible with zero interaction | headless browser at 360×640 and 1440×900 | home link fully inside the first viewport, not covered, contrast ≥ 4.5:1 | Auto |
| H3 | Fresh-tab recovery | open `$MISS2` in a new context with no history, activate home link | lands on `/` with status 200; no `history.back()` dependence | Auto |
| H4 | Says what happened in plain words | read the text | explains "page not found / moved" without jargon; includes "404" for clarity | Judge |
| H5 | Shows the visitor their own broken URL | load `$MISS1` and `$MISS2` | each path appears on the page | Auto |
| H6 | Never stranded mid-game | play, then try to leave from every state | home link always reachable (Tab or tap) in every game state; `Esc` exits any focus-capturing mode | Auto + Judge |
| H7 | Guesses where you meant to go (side quest) | try `/hom`, `/Home/`, `/about-us` | a sensible suggestion appears when one exists | Auto |

## W: Weirdness & originality (30 pts, first tie-breaker)

| ID | Check | How to verify | Pass when | Mode |
|---|---|---|---|---|
| W1 | No clichés | scan text and assets | no "Oops", astronaut, rocket, UFO, broken robot, purple-to-cyan gradient, or generic centred "Page Not Found" card | Auto + Judge |
| W2 | The URL changes the experience | compare renders of `$MISS1` vs `$MISS2` | content or level differs in a way that follows from the path | Auto |
| W3 | One screenshot-worthy moment | play once | there is a single clear signature moment a judge would capture | Judge |
| W4 | Coherent world | look at all states | one aesthetic, one cast, one voice; nothing reads as template or sticker soup | Judge |
| W5 | Clean IP | review art, names, audio | only original work or public-domain sources (Carroll's 1865 text, Tenniel's illustrations); no Disney film designs, songs, names or likenesses | Judge |

## D: Delight & interaction (15 pts)

| ID | Check | How to verify | Pass when | Mode |
|---|---|---|---|---|
| D1 | Core interaction completes in under 60 s | play with keyboard only, touch only, and tilt | completable with each input method | Auto + Judge |
| D2 | Tactile feedback | press every control | visible pressed/stamped state within 100 ms | Auto |
| D3 | The guide has a voice | trigger actions | clerk reacts with distinct written lines (≥ 6) and never blocks the way home | Judge |
| D4 | Sound is opt-in | load the page | silent on load; visible mute/unmute control with `aria-pressed`; state persists while on page | Auto |
| D5 | Secret for the curious (side quest) | see `docs/secrets.md` (private test list) | the secret triggers and is harmless | Auto |
| D6 | People want to stay | watch a first-time player | they replay or explore after finding home | Judge |

## A: Accessibility & performance (15 pts)

| ID | Check | How to verify | Pass when | Mode |
|---|---|---|---|---|
| A1 | Automated audit clean | axe-core on `$MISS2`, idle state and post-interaction state | 0 serious or critical violations | Auto |
| A2 | Contrast | compute for every text/background pair | body text ≥ 4.5:1; text ≥ 24px (or ≥ 18.66px bold) ≥ 3:1; UI component edges ≥ 3:1 | Auto |
| A3 | Keyboard | Tab through everything | all controls reachable in a logical order; visible focus; no trap; arrow keys only steer when the game has focus | Auto |
| A4 | Reduced motion | emulate `prefers-reduced-motion: reduce` | no auto-playing motion; world rotation/tilt replaced by stepped or button controls; game still completable | Auto |
| A5 | Motion sensors are polite | iOS Safari and Android Chrome | `DeviceOrientationEvent.requestPermission` only after a button press; on denial, on-screen controls work | Judge |
| A6 | Canvas has a text equivalent | screen reader pass (VoiceOver / NVDA) | game state and the clerk's lines are announced via DOM text or a polite live region | Auto + Judge |
| A7 | Lighthouse (mobile) | `npx lighthouse $BASE$MISS2 --form-factor=mobile` | Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 95 | Auto |
| A8 | Core Web Vitals | Lighthouse / WebPageTest on slow 4G | LCP < 2.5 s, CLS < 0.05, TBT < 200 ms | Auto |
| A9 | Weight budget | Network panel, cache disabled | total transfer for `$MISS2` ≤ 500 KB; JS ≤ 150 KB gzipped | Auto |
| A10 | Reflow and zoom | 320 px wide and 200% zoom | no horizontal page scroll; nothing clipped | Auto |
| A11 | Document basics | inspect HTML | `lang` set, unique `<title>`, one `<h1>`, `<main>` landmark, skip link | Auto |
| A12 | Works offline (side quest) | DevTools offline, load a new missing URL | the 404 still renders from cache | Auto |

## C: Craft & code quality (20 pts)

| ID | Check | How to verify | Pass when | Mode |
|---|---|---|---|---|
| C1 | Clean build | `npm run build`, `npm run lint`, `npx tsc --noEmit` | zero errors, zero warnings from our code | Auto |
| C2 | Clean console | load both missing URLs, play once | zero console errors or warnings, zero hydration warnings | Auto |
| C3 | Pixel-perfect sprites | screenshot at DPR 1, 1.5, 2, 3 | every sprite pixel is a whole number of device pixels; no blur (`imageSmoothingEnabled = false`, integer scale, `image-rendering: pixelated`) | Auto |
| C4 | 404 status can't regress | read `app/` | `not-found.tsx` calls no request-time APIs (`headers()`, `cookies()`); no catch-all `[...slug]` routes | Auto |
| C5 | Game loop is a good citizen | background the tab; scroll the canvas off screen | animation pauses; listeners removed on unmount; no rising memory | Auto |
| C6 | Code reads well | review | components small and named for what they do; game logic separate from rendering; no dead code | Judge |
| C7 | Runnable repo | fresh clone, follow README | runs with `npm install && npm run dev` | Auto |

## S: Submission package

| ID | Item | Done when |
|---|---|---|
| S1 | Live URL | deployed on Vercel, G1–G5 re-run against it |
| S2 | Tested broken URL on the same host | listed in submission, e.g. `$BASE/deep/missing/route` |
| S3 | Public repo with runnable README | C7 passes |
| S4 | Project story | 3–5 sentences: the idea, the clerk, the delivery |
| S5 | Asset credits | every font, sound and sprite source listed |
| S6 | AI disclosure log | every AI tool and what it did, with times |
| S7 | 60 s demo (optional) | shows direct load, the delivery, the way home |
