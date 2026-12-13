# Puzzle Bareng

Online co-op jigsaw puzzle: 1–10 players build the same puzzle together in real time, on phones, tablets, or laptops. No accounts: create a room, share the link, play. Players can upload their own photo.

## Features

- Pieces with classic tab shapes, cut from any image (12 built-in landscapes, 27 public-domain paintings and Japanese prints hot-linked from Wikimedia Commons, or an uploaded photo)
- 12 to 500 pieces
- Drag with mouse or finger, pinch/scroll to zoom, drag empty space to pan
- Pieces snap to their correct neighbours and move as a group
- 6-character join code per room (type it on the home page, or share the link)
- Glow + vibration when pieces join, confetti and a summary card when the puzzle is finished
- Real-time co-op: everyone sees moves live; a piece someone is holding gets that player's colour outline and is locked for others
- Sound effects and ambient background sound (wind, rain, waves, forest), all synthesized with the Web Audio API (no audio files). Settings are saved per device.
- Home page sidebar lists the puzzles you finished on this device (stored in localStorage)
- Room progress is saved (30 days after the last move), so the same link resumes the puzzle
- Reference picture toggle, zoom buttons, "fit all" button, progress %

## Stack

- Next.js (App Router) on Vercel
- WebSockets served by Vercel Functions (`src/app/api/ws/route.ts`, using `upgradeWebSocket` from `@vercel/functions`)
- Redis (`REDIS_URL`) for room state, piece locks, presence, and pub/sub between function instances
- Vercel Blob (`BLOB_READ_WRITE_TOKEN`) for uploaded photos. Without it, photos are kept in Redis.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

`npm run dev` starts `server/dev.ts`, a small custom server that runs Next.js and the `/api/ws` socket in one process (plain `next dev` cannot serve WebSocket upgrades). Without `REDIS_URL` it uses an in-memory store, which is fine for local testing. To test with Redis: `REDIS_URL=redis://localhost:6379 npm run dev`.

Other devices on your Wi-Fi can join at `http://<your-computer-ip>:3000`.

## Deploy to Vercel

1. Import this repository in Vercel (framework: Next.js, defaults are fine). Fluid compute must be on (it is by default for new projects).
2. In the project, open **Storage** and add a **Redis** database from the Marketplace (e.g. Upstash). Connect it to the project so `REDIS_URL` is set.
3. Optional but recommended: add a **Blob** store and connect it, so `BLOB_READ_WRITE_TOKEN` is set.
4. Redeploy.

Vercel closes a WebSocket when the function reaches its max duration (`maxDuration` in the ws route). The client reconnects automatically and reloads the room state, so players should only see a short "Menyambung ulang…" notice.

## Code map

| Path | What it does |
| --- | --- |
| `src/lib/puzzle.ts` | Puzzle model shared by client and server: grid, tab shapes, scatter, snapping |
| `src/lib/protocol.ts` | WebSocket message types |
| `src/server/room.ts` | Per-socket room logic: join, grab/lock, move, drop, presence |
| `src/server/store.ts` | Redis store and in-memory fallback |
| `src/client/game.ts` | Canvas renderer, input (mouse/touch/pinch), networking, reconnect |
| `src/app/page.tsx`, `create-room.tsx` | Home: pick/upload image, piece count, name |
| `src/app/r/[id]/` | Room page |
| `server/dev.ts` | Local dev server with WebSocket support |
