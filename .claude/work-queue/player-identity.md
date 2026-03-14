# Player Identity System

## Problem
Players currently get random names (`player_XXXX`) with no persistence. There's no way to keep your identity across sessions or devices. A Discord replacement needs real identity.

## Design Decisions
- **Anonymous by default** — zero friction. Players enter the world immediately with a generated name. No login wall.
- **Discord-style names** — players pick a display name, uniqueness enforced with a `#XXXX` discriminator (e.g., `scott#1234`). Allows duplicate display names across users.
- **Optional registration** — players can link their identity to auth.ljs.app to persist across devices/browsers. Unregistered players persist via localStorage only.
- **No feature gating** — guests have full access (chat, minigames, XP). The only incentive to register is cross-device persistence.

## Acceptance Criteria
- [x] First-time visitors get a name selection screen (BBS-style "choose your handle")
- [x] Name format: `display_name#XXXX` where XXXX is a random 4-digit discriminator
- [x] Display name rules: 2-16 chars, alphanumeric + underscores, case-insensitive uniqueness per discriminator
- [x] Identity stored in localStorage (survives refresh, lost on clear)
- [ ] "Register" option in-game (maybe at the welcome terminal in the plaza) links identity to auth.ljs.app
- [ ] Registered players get their identity back on any device after logging in
- [ ] Player state persisted server-side for registered users (level, XP, title, position)
- [ ] Unregistered players still earn XP and level up, stored in localStorage
- [x] The `@name` rendered in-world shows the display name (without discriminator for brevity)
- [x] Full `name#XXXX` shown in chat log, player inspect, etc.

## Implementation Approach

### Client-side (localStorage identity)
1. On first visit, show a name selection scene (between title and world)
2. Generate random `#XXXX` discriminator
3. Store `{ name, discriminator, id, level, xp, ... }` in localStorage
4. On subsequent visits, load from localStorage and skip name selection
5. Pass identity to WebSocket `join` message

### Server-side (registered identity)
1. Add auth routes to server (reuse surge's auth.ljs.app integration)
2. On login, server looks up player by auth userId in a store
3. If found, sends stored state; if not, creates new record from current client state
4. Server persists state changes (level up, position) for registered users
5. For MVP: use in-memory Map on server, later migrate to D1

### Name Selection Scene
- BBS-style screen: "ENTER YOUR HANDLE:" with blinking cursor
- Typing feedback, Enter to confirm
- Show the generated discriminator after confirmation
- "Press Enter to continue to the office..."

## Relevant Files
- `src/scenes/world.ts` — player creation, currently hardcoded random name
- `src/scenes/title.ts` — could navigate to name selection scene before world
- `server/index.ts` — WebSocket server, player join handling
- `server/bots.ts` — bots need to work with the new identity format
- `web/play/main.ts` — localStorage read/write, auth state

## Constraints
- Must not break existing bot system (bots bypass name selection)
- Name selection should feel retro/BBS (not a modern form)
- No database yet — use in-memory server-side + localStorage client-side for MVP
- Auth.ljs.app integration is optional for MVP — the core is localStorage identity + name selection
