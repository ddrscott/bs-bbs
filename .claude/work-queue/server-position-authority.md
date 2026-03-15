# Server-Authoritative Player Position

## Problem
The server is a pure WebSocket relay — it stores positions in memory (`ConnectedPlayer.player`) but doesn't validate or persist them. This causes:
1. On reconnect, player restarts at spawn (server lost their position when the old connection closed)
2. No protection against teleportation — server blindly trusts `move` messages with absolute coordinates
3. Diagonal movement sends absolute positions, not deltas — any client bug can teleport a player

## Current Architecture
- **Client** (`src/scenes/world.ts`): moves optimistically, sends `{ type: "move", worldX, worldY, z }` (absolute position)
- **Server** (`worker/world-do.ts`): stores position in `ConnectedPlayer.player`, broadcasts to others, no validation
- **On join**: client sends its full `PlayerState` including position — server trusts it entirely
- **On reconnect**: `ws.onclose` → `setTimeout(connect, 3000)` → sends a new `join` with whatever position the client has (usually spawn after re-enter)

## What Needs to Change

### Phase 1: Server Persists Position (minimal, high-value)
- Server stores player positions in Durable Object storage (`this.state.storage`) keyed by player ID
- On `join`: if player ID exists in storage, send back their last position in the `state` response
- Client checks the `state` response for a stored position and uses it instead of spawn
- **No validation yet** — just persistence. This alone fixes the reconnect/refresh problem.

### Phase 2: Server Validates Moves (anti-cheat)
- Change `move` message to send deltas `{ type: "move", dx, dy }` instead of absolute positions
- Server applies delta to stored position, validates:
  - Delta is +-1 in each axis (no teleportation)
  - Target tile is walkable (server runs same deterministic procgen from world seed)
- If invalid, server sends a `position_correction` message with the authoritative position
- Client snaps to corrected position
- **Requires**: sharing procgen code between client and server (already deterministic, just needs import path)

### Phase 3: Rate Limiting Movement
- Server enforces max ~20 moves/sec per player (matches the 50ms tick rate)
- Prevents speed hacking

## Acceptance Criteria
- [ ] Player position persists across page refreshes / reconnects (Phase 1)
- [ ] Server rejects moves > 1 tile distance (Phase 2)
- [ ] Client corrects position if server disagrees (Phase 2)
- [ ] No noticeable movement lag (optimistic updates preserved)

## Relevant Files
- `worker/world-do.ts` — Durable Object: `ConnectedPlayer`, `webSocketMessage` move handler
- `server/index.ts` — local dev server (mirror changes here too)
- `src/net/client.ts` — `sendMove()` currently sends absolute `{ worldX, worldY, z }`
- `src/scenes/world.ts` — `handleServerMessage` for `state` response, movement handling
- `src/player/movement.ts` — `movePlayer()` — client-side validation to mirror on server
- `src/world/chunk.ts` — `generateChunk()` — deterministic procgen the server would use
- `src/types.ts` — `ClientMessage` type needs `dx/dy` variant, `ServerMessage` needs `position_correction`

## Constraints
- World gen must remain deterministic (server uses same seed + procgen to validate walkability)
- Don't add perceptible latency — keep optimistic client movement
- Phase 1 can ship independently and gives immediate value
- Local dev server (`server/index.ts`) must be kept in sync with DO changes
