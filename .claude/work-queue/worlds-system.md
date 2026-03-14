# Worlds System (Discord Server Equivalent)

## Problem
All players spawn in the same world at the same plaza. With growth, this creates:
- Crowd density at spawn making chat unusable (50+ speech bubbles)
- No way for communities to have private/semi-private spaces
- No way to invite friends to "your" space
- Single WebSocket server becomes a bottleneck

## Design: Worlds = Discord Servers

Each **world** is an isolated instance with its own URL, seed, player list, and chat. Just like Discord servers.

### URL Structure
```
bbs.ljs.app/play              → public lobby (default world)
bbs.ljs.app/w/cool-team       → "cool-team" world
bbs.ljs.app/w/indie-devs      → "indie-devs" world
bbs.ljs.app/w/scott            → scott's personal world
```

The `/w/$slug` IS the invite link. Share it like a Discord invite. No codes needed.

### World Properties
Each world has:
- **slug** — URL-safe identifier (3-32 chars, lowercase alphanumeric + hyphens)
- **seed** — derived from slug hash (deterministic, unique city per world)
- **name** — display name (e.g., "Cool Team HQ")
- **owner** — player who created it (optional, for moderation)
- **players** — who's currently online in this world
- **WebSocket** — separate connection per world (one Durable Object per world on CF)

### How It Works
1. Player visits `bbs.ljs.app/w/cool-team`
2. Client extracts slug from URL, connects WebSocket to `/ws/cool-team`
3. Server routes to the correct world instance (or creates it)
4. World seed = `hash("cool-team")` → unique procedural city
5. Player sees only other players in the same world
6. Chat is isolated to the world

### World Creation
- **Implicit** — visiting any `/w/$slug` creates the world if it doesn't exist
- No signup/registration needed to create a world
- First visitor becomes the de facto "owner" (for future moderation)
- Worlds with 0 players for 24h can be garbage collected (but the seed is deterministic, so the city regenerates identically)

### Public Lobby
- `bbs.ljs.app/play` is the default public world (slug: "lobby")
- Could have a player cap (e.g., 100) with auto-overflow to "lobby-2", "lobby-3" etc.
- New visitors who don't have a world link land here
- Landing page at `bbs.ljs.app/` shows: create world, join lobby, or enter world slug

## Acceptance Criteria
- [ ] `/w/$slug` route serves the game connected to that world's WebSocket
- [ ] Each world has its own isolated player list and chat
- [ ] World seed derived from slug (different city per world)
- [ ] `/play` remains as the public lobby (backward compatible)
- [ ] Landing page (`/`) shows options: join lobby, create/enter world
- [ ] WebSocket server routes connections by world slug
- [ ] Multiple worlds can run simultaneously
- [ ] World slug shown in status bar (e.g., "♦ BS-BBS [cool-team]  Plaza")

## Implementation (MVP)

### Client Changes
- `web/play/main.ts` — extract world slug from URL path
- Pass slug to WebSocket connection URL: `/ws/$slug` or `/ws?world=$slug`
- Pass slug to scene context so status bar can display it
- Add `/w/$slug/` route in Vite config

### Server Changes
- `server/index.ts` — route WebSocket connections by world slug
- Each world gets its own player Map: `Map<string, Map<string, ConnectedPlayer>>`
- Broadcast scoped to world (already works if we separate the maps)
- Derive world seed from slug: `hash(slug)` → pass to clients or let them compute

### Web Changes
- `web/index.html` — update landing page with world creation form
- Add `web/w/index.html` — same as play but reads slug from URL
- Or: single play page that reads slug from `window.location.pathname`

### Vite/Routing
- Add route for `/w/:slug` that serves the same play page
- Client reads slug from URL and passes to game

## Relevant Files
- `web/play/main.ts` — entry point, WebSocket connection
- `web/vite.config.ts` — routing
- `server/index.ts` — WebSocket server
- `server/bots.ts` — bots need a world parameter
- `src/scenes/world.ts` — world seed, status bar
- `src/render.ts` — status bar display
- `web/index.html` — landing page

## Future (Cloudflare Workers)
- Each world = one Durable Object
- Slug → DO name mapping is trivial
- D1 stores world metadata (owner, name, created_at)
- Scales infinitely — each world is independent
- Rate limiting per world

## Constraints
- Must not break current single-world development flow
- `npm run dev` should still work (defaults to "lobby" world)
- Bots should be assignable to specific worlds
- World slugs must be URL-safe (no spaces, special chars)
- Keep it simple — worlds are just isolated WebSocket rooms with different seeds
