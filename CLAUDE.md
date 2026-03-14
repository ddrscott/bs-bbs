# BS-BBS Development Guide

## Core Principles

These are non-negotiable and should inform every decision:

1. **This is a Discord replacement, not a game.** The product is a social space where people hang out, chat, and see each other. Game mechanics (minigames, leveling, exploration) exist to give people reasons to be in the space — they are not the point. Every feature should be evaluated by: "does this help people connect with each other?"

2. **Low friction first-time experience.** A new user who clicks a link should be chatting with people in under 30 seconds. No login walls, no tutorials, no instruction manuals. Show-don't-tell. The name selection screen is the only gate, and even that has a "skip" option. If a user has to read instructions to figure out how to move or chat, we've failed.

3. **Must work on mobile.** Most Discord usage is mobile. If BS-BBS doesn't work on phones, it's not a real Discord replacement. Touch controls (swipe to move, tap to interact, chat overlay with virtual keyboard, pinch to zoom) are first-class, not afterthoughts. Font sizes, viewport calculations, and UI elements must all account for small screens.

## Language & Tone

- **Social, not game-oriented.** Say "space" not "world" in user-facing text. Say "hang out" not "play". Say "people" not "players".
- **Show, don't tell.** No control manuals in the UI. Subtle contextual hints only. If someone needs help, they press Esc.
- **Warm, not corporate.** "Hey scott, welcome in" not "Welcome to BS-BBS, user scott#1234!"

## Architecture

- **World generation is client-side and deterministic.** Server never sends tile data. All clients generate identical worlds from a shared seed.
- **Server is a pure WebSocket relay.** It holds player positions and relays chat. No game logic server-side.
- **Each world is a Durable Object.** World slug → DO name. Infinite scaling.
- **Responsive terminal.** Font size is fixed (14px desktop, 10px mobile), cols/rows derived from viewport. Readability is the constraint, resolution is the output.

## Development

```sh
npm run dev:all     # server + web + bots
npm run deploy      # build + wrangler deploy to bbs.ljs.app
```

## Key Files

| File | Purpose |
|------|---------|
| `src/types.ts` | All types, layout computation, world seed derivation |
| `src/render.ts` | ANSI frame buffer rendering, status bar, chat panel |
| `src/scenes/world.ts` | Main scene — movement, chat, interactions, camera |
| `src/scenes/name.ts` | Name selection (first-time user flow) |
| `src/world/procgen.ts` | BSP room generation, corridor system, furniture |
| `src/world/chunk.ts` | Chunk loading, biome logic, building names |
| `server/index.ts` | Node.js WebSocket server (local dev) |
| `server/bots.ts` | AI persona bots |
| `worker/index.ts` | Cloudflare Worker entry (production) |
| `worker/world-do.ts` | Durable Object per world (production WebSocket) |
| `web/play/main.ts` | Browser entry — xterm.js, touch controls, scene system |
| `web/play/touch.ts` | Touch gesture controller (swipe, tap, pinch) |
