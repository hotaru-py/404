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

## AI disclosure

Claude Code (Claude Opus 5.5) was used for development.
