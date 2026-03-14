# BS-BBS — Bulletin Board Services

ASCII multiplayer social world. Explore infinite procedural office buildings. Chat at the water cooler. Play minigames at your desk. Level up from Intern to CEO.

**The office never closes.**

## Quick Start

```sh
npm install

# Start everything (server + web + bots)
npm run dev:all

# Or start individually:
npm run dev:server   # WebSocket server on :3001
npm run dev:web      # Vite dev server on :5173
npm run dev:bots     # 5 AI bot personas
```

Open http://localhost:5173/play/ in your browser.

## Architecture

- **200x120** xterm.js terminal — high-res ASCII rendering at 20 FPS
- **Infinite procedural city** — Minecraft-style chunked generation (64x64 tile chunks)
- **BSP room generation** — each building floor has unique rooms (offices, break rooms, server rooms, lobbies, conference rooms)
- **Multiplayer** — WebSocket server, see other players, proximity chat with speech bubbles
- **5 AI personas** — Carol_HR, Dave_IT, Janet_CEO, Mike_Intern, Priya_Dev walk around and chat autonomously

## Controls

### Keyboard

| Key | Action |
|-----|--------|
| WASD / Arrows | Move |
| Tab | Toggle move/chat mode |
| / | Quick chat |
| E | Interact with adjacent objects |
| M | Toggle minimap |
| < > | Stairs up/down |
| Esc | Back to title |

### Mobile (Touch)

| Gesture | Action |
|---------|--------|
| Swipe | Move (hold to keep walking) |
| Tap | Interact with adjacent objects |
| Two-finger tap | Open chat |
| Pinch | Zoom in/out |
| Chat button | Open chat overlay with virtual keyboard |

## Interactable Objects

| Symbol | Object | Action |
|--------|--------|--------|
| ■ | Computer | Typing Speed Test minigame |
| O | Water Cooler | Social hub |
| ▌ | Vending Machine | Coffee Rush (coming soon) |
| ▓ | Elevator | Change floors |
| < > | Stairs | Go up/down |
| ☕ | Coffee Machine | Heal HP |

## Leveling

Earn XP by exploring (100 new tiles = 10 XP), chatting, and playing minigames.

| Level | Title |
|-------|-------|
| 1 | Intern |
| 2 | Junior Dev |
| 5 | Developer |
| 10 | Senior Dev |
| 15 | Tech Lead |
| 20 | Staff Engineer |
| 30 | Principal |
| 50 | VP of Engineering |
| 99 | CEO |

## Project Structure

```
bs-bbs/
├── src/                  # Shared game code (platform-agnostic)
│   ├── types.ts          # All types
│   ├── render.ts         # ANSI rendering (200x120 frame buffer)
│   ├── world/            # Chunk system, procgen, tiles, streets
│   ├── player/           # Movement, collision, leveling
│   ├── chat/             # Speech bubbles (rendered client-side)
│   ├── net/              # WebSocket client, protocol
│   ├── scenes/           # Title, world, help scenes
│   └── minigames/        # Typing speed test
├── web/                  # Browser entry (xterm.js)
│   ├── play/main.ts      # xterm.js setup + scene system
│   └── vite.config.ts    # Vite + WS proxy
├── server/               # Backend
│   ├── index.ts          # WebSocket server
│   └── bots.ts           # AI bot personas
└── package.json
```

## Tech Stack

- TypeScript, Vite 7, xterm.js 6
- WebSocket server (ws)
- Zero runtime dependencies
- Deterministic seeded RNG for identical world generation across clients

## Infrastructure Best Practices

- World generation is client-side and deterministic — server never transmits tile data
- Server only handles player presence and chat relay
- All rendering uses ANSI escape codes — same pipeline works in Node.js terminal and xterm.js browser
- Chunks are 64x64 tiles, ~12 loaded at once around the player viewport
- Bots connect as regular WebSocket clients — no special server-side handling needed
