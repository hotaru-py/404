# Alice in 404-land

> A returned letter, a lost page, and the long way home.

**Quick links:** [Live site](https://404-hax.vercel.app/) · [Broken-URL example](https://404-hax.vercel.app/this-does-not-exist) · [Setup](#setup)

Our entry for the haX.baby 404 Hackathon: a 404 page where a letter is returned to sender and Alice has to carry it home.

- **Live site:** https://404-hax.vercel.app/
- **Broken-URL examples (real HTTP 404):** https://404-hax.vercel.app/this-does-not-exist and https://404-hax.vercel.app/deep/lost/page
- **Team: The Mavericks:** `abd.builds` and `hotaru` (haX.baby handles)

## Setup

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev          # http://localhost:3000
```

Production build:

```bash
npm run build
npm start
```

Checks:

```bash
npm run lint
npm run typecheck
npm run test:room    # proves every level is winnable
node scripts/playtest.mjs http://localhost:3000 ./playtest   # real-time play-test in headless Chrome
```

Any missing URL can start on a given level for testing: `/any/missing/url?scene=chute` (or `room`, `tower`, `finale`).

## Stack

Next.js 16 (App Router, React 19, TypeScript), deployed on Vercel. The opening is a 2D canvas and CSS 3D, level 1 uses [three.js](https://threejs.org), level 2 is a hand-written pixel engine on a canvas, and level 3 uses [Matter.js](https://brm.io/matter-js/) for physics. Each level is its own lazily loaded chunk.

## How the 404 routing works

- Every URL that matches no route renders [app/not-found.tsx](app/not-found.tsx), the App Router's root not-found page. Next.js sends it with HTTP status 404, for top-level and nested paths alike (`/nope`, `/deep/missing/route`).
- There are no catch-all (`[...slug]`) routes and no rewrites or redirects, so nothing can turn a missing page into a 200 or a 302.
- `not-found.tsx` reads no request-time data (`headers()`, `cookies()`), which would commit a 200 response before the 404 is decided. The missing path is read in the browser instead.
- The heading bar ("404 · This page has moved") and the "Just take me home" link are server HTML, so they work without JavaScript and in a fresh tab with no history.

Check it on any deployment:

```bash
curl -I https://<host>/this-route-does-not-exist   # HTTP/2 404
curl -I https://<host>/a/b/c                       # HTTP/2 404
```

## The story

We picked the Cute world, the Pocket Post Office. The lost destination is the page itself: a letter addressed to it comes back "Return to sender", and Alice goes down the rabbit hole to deliver it home.

1. **The letter:** a moving storybook page, drawn in ink and hand tint. A narrator speaks, a letter flutters out of a green Victorian pillar box, and its crown seal cracks open on the Queen's letter: a pencilled address with the missing path, a 404 postmark, and the way home. It needs no WebGL, so it loads fast, and if the connection drops the letter says so and keeps the way home first.
2. **Down the Rabbit-Hole:** the well from Chapter I, as a paper theatre in 3D. Steer Alice past the Queen's card gardeners and catch marmalade jars, with one shelf per segment of the URL.
3. **Drink Me:** Alice shrinks into a 10 × 15 sprite and drops into the GameToy Vivid.
4. **The Tipped Sorting Room:** turn the room to drop Alice into HOME. Deeper URLs get harder rooms.
5. **Eat Me:** the screen's pixels pour out as ink, and Alice grows back into an engraving.
6. **The Tower of Tea:** stack the teapots, hold for three seconds, and Alice climbs to the door.
7. **Home:** fireworks, and Alice floats down under an umbrella.

Every level can be skipped, and "Just take me home" is on screen throughout.

Team: The Mavericks (`abd.builds`, `hotaru`).

## Credits

- Fonts: [Fraunces](https://fonts.google.com/specimen/Fraunces), [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) and [IM Fell English](https://fonts.google.com/specimen/IM+Fell+English), all under the SIL Open Font License, self-hosted through `next/font`.
- Libraries: [three.js](https://threejs.org) (MIT) for the 3D scenes and [Matter.js](https://brm.io/matter-js/) (MIT) for the tea tower's physics.
- Source material: Lewis Carroll's *Alice's Adventures in Wonderland* (1865) and John Tenniel's illustrations, both public domain. The quotes in the game are Carroll's. Every sprite, model and drawing is original, drawn in code; there are no image files.
- The pillar box follows the public-domain 1866 Penfold design, with our own Queen of Hearts monogram in place of a royal cipher.

## AI disclosure

- **Claude Code (Claude Opus 5.5)** was used for development. It helped plan the journey and its interactive mock-ups, wrote most of the code (the scenes, the drawing and physics, the transitions, the level solver), and ran the checks: builds, headless play-tests, accessibility and performance audits, and the 404 status checks.
- No other AI tools were used, and no AI-generated images or audio are in the game.
