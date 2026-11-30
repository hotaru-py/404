# User in Wonderland

> A returned letter, a lost page, and the long way home.

Our entry for the haX.baby 404 Hackathon (Direction: Cute world - Pocket Post Office). A letter addressed to the missing page comes back "Return to sender", and Alice carries it home through three game levels.

- **Live:** https://404-hax.vercel.app/
- **Real 404s:** [/this-does-not-exist](https://404-hax.vercel.app/this-does-not-exist) · [/deep/lost/page](https://404-hax.vercel.app/deep/lost/page)
- **Team, The Mavericks:** `abd.builds`, `hotaru`

## Why Alice

It is human to wander, and a 404 is where wandering ends up. Getting lost while looking for something made us think of Alice. We tried a game console and a postman's route first, then merged them into one story down the rabbit hole, loosely based on "Alice in Wonderland": something to play, and something to take home.

## Run it

Needs Node.js 22.13+.

```bash
npm install
npm run dev                  # http://localhost:3000
npm run build && npm start   # production
npm run lint && npm run typecheck
npm run test:room            # proves every room is winnable
node scripts/playtest.mjs http://localhost:3000 ./playtest   # headless Chrome play-test
```

Jump to a level on any missing URL: `/anything?scene=chute` (or `room`, `tower`, `finale`).

## How the 404 works

- Unmatched URLs, shallow or nested, render the root [`app/not-found.tsx`](app/not-found.tsx), which Next.js serves with HTTP 404 ([docs](https://nextjs.org/docs/app/api-reference/file-conventions/not-found)).
- There are no catch-all routes, rewrites or redirects, so nothing can turn a miss into a 200 or 302.
- `not-found.tsx` reads no request-time data, which would commit a 200 before the 404. The missing path is read in the browser.
- The "Take me home" signpost is server HTML: it works without JavaScript and in a fresh tab.

```bash
curl -I https://404-hax.vercel.app/a/b/c   # HTTP/2 404
```

## The journey

| Stage                   | What happens                                                                                                                                                                                                       | Code                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| The letter              | A storybook page in ink and tint: a letter flutters out of a pillar box and its crown seal opens on the missing path, a 404 postmark and the way home. No WebGL, so it loads fast and degrades gracefully offline. | [`prologue/`](app/_rabbit/prologue)                |
| Down the Rabbit-Hole    | A 3D paper theatre of the well. Steer past the card gardeners and catch marmalade jars, one shelf per URL segment.                                                                                                 | [`chute-scene.tsx`](app/_rabbit/chute-scene.tsx)   |
| Drink Me                | Alice shrinks into a 10 × 15 sprite and drops into the GameToy.                                                                                                                                                    | [`drink-me.tsx`](app/_rabbit/drink-me.tsx)         |
| The Tipped Sorting Room | Turn the room to drop Alice into HOME. Deeper URLs get harder rooms.                                                                                                                                               | [`room-scene.tsx`](app/_rabbit/room-scene.tsx)     |
| Eat Me                  | The screen's pixels pour out as ink, and Alice grows back into an engraving.                                                                                                                                       | [`eat-me.tsx`](app/_rabbit/eat-me.tsx)             |
| The Tower of Tea        | Drop tea things into a stair, hold it steady, and Alice climbs to the little door.                                                                                                                                 | [`tower-scene.tsx`](app/_rabbit/tower-scene.tsx)   |
| Home                    | Fireworks, and Alice floats down under an umbrella.                                                                                                                                                                | [`finale-scene.tsx`](app/_rabbit/finale-scene.tsx) |

Every level can be skipped, and the way home is always on screen.

## Stack

[Next.js 16](https://nextjs.org) (App Router, React 19, TypeScript) on [Vercel](https://vercel.com). Canvas 2D and CSS 3D for the opening, [three.js](https://threejs.org) for the rabbit hole, our own pixel engine for the console, [Matter.js](https://brm.io/matter-js/) for the tower. Each level is a lazily loaded chunk.

## Credits and references

- **Text:** Lewis Carroll, [_Alice's Adventures in Wonderland_](https://www.gutenberg.org/ebooks/11) (1865), public domain. The quotes in the game are Carroll's.
- **Look:** Alice's figure follows [John Tenniel](https://en.wikipedia.org/wiki/John_Tenniel)'s 1865 engravings, and her colours [_The Nursery Alice_](https://en.wikipedia.org/wiki/The_Nursery_Alice) (1890), both public domain. The pillar box follows the 1866 [Penfold](https://en.wikipedia.org/wiki/Pillar_box) design, with our own Queen of Hearts monogram.
- **Art:** every sprite, model and drawing is original and drawn in code. There are no image files.
- **Mood references:** Disney's animated film (1951) and the live-action film (2010). Nothing from either is used.
- **Fonts:** [Fraunces](https://fonts.google.com/specimen/Fraunces), [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans), [IM Fell English](https://fonts.google.com/specimen/IM+Fell+English) (SIL OFL), self-hosted via `next/font`.
- **Libraries:** [three.js](https://github.com/mrdoob/three.js) (MIT), [Matter.js](https://github.com/liabru/matter-js) (MIT).

## AI disclosure

[Claude Code](https://www.anthropic.com/claude-code) (Claude Opus 5.5) helped plan the journey, wrote most of the code, and ran the checks: builds, headless play-tests, accessibility and performance audits, and the 404 status checks. No other AI tools were used, and the game contains no AI-generated images or audio.
