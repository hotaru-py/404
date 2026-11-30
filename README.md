# 404-hax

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

## Credits

- Fonts: [Fraunces](https://fonts.google.com/specimen/Fraunces), [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) and [IM Fell English](https://fonts.google.com/specimen/IM+Fell+English), all under the SIL Open Font License, self-hosted through `next/font`.
- Libraries: [three.js](https://threejs.org) (MIT) for the 3D scenes and [Matter.js](https://brm.io/matter-js/) (MIT) for the tea tower's physics.
- Source material: Lewis Carroll's *Alice's Adventures in Wonderland* (1865) and John Tenniel's illustrations, both public domain. Every sprite, model and drawing in the game is original.

## AI disclosure

Claude Code (Claude Opus 5.5) was used for development.
