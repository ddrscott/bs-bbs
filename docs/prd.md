# BS-BBS Product Requirements Document

## 1. Overview

### 1.1 Product Name
**BS-BBS** — Bulletin Board Services

### 1.2 Tagline
*The office never closes.*

### 1.3 Vision
BS-BBS is a multiplayer ASCII social world inspired by 1990s bulletin board systems. Players explore an infinite procedurally generated city of office buildings rendered in a responsive character terminal via xterm.js (sized dynamically for readability). The core experience is spatial social interaction — you walk up to people to talk, explore procedural offices, play minigames at your desk, and level up from Intern to CEO. It is a replacement for Discord-style chat rooms, where presence is physical and conversation is emergent.

### 1.4 Target Audience
- Developers and tech workers who appreciate ASCII aesthetics and BBS nostalgia
- Communities looking for an alternative to Discord that emphasizes spatial presence
- Fans of roguelike games who want a social twist on the genre

### 1.5 Core Thesis
Proximity chat in a shared physical space creates social dynamics that channel-based chat cannot. The constraint of walking to someone to talk transforms conversation from a firehose into meaningful encounters. You see activity (speech bubbles) from across the room and choose to walk toward it — or away. Your physical presence *is* your social signal.

---

## 2. Product Architecture

### 2.1 Tech Stack

| Component | Technology | Rationale |
|-----------|-----------|-----------|
| Language | TypeScript (strict, ES modules) | Type safety, shared code between client and server |
| Terminal | xterm.js 6 + WebGL addon | Browser-based terminal rendering at dynamically computed resolution |
| Rendering | Raw ANSI escape codes | Same pipeline works in Node.js and xterm.js; zero rendering dependencies |
| Build | Vite 7 | Fast HMR, native ESM, handles xterm.js CSS |
| Server | Node.js + `ws` WebSocket library | Simple, stateful WebSocket relay |
| Runtime | tsx (dev), tsc (build) | TypeScript execution without compile step in dev |
| Future backend | Cloudflare Workers + Durable Objects + D1 | Serverless WebSocket rooms, SQL persistence, scales to zero |

### 2.2 Resolution & Layout

The terminal dimensions are **computed dynamically** based on the browser viewport and a readable font size. Instead of fixing a resolution and shrinking the font to fit (which made text unreadable on smaller screens), the system starts from a **14px baseline font** and calculates how many columns and rows fit.

#### The Readability Problem

ASCII art in a browser terminal presents a fundamental tension: **more tiles = more world visible, but smaller text = harder to read**. A 200x120 grid at 14px font needs a 1680x2016px viewport — far beyond most screens. Shrinking the font to fit a typical 1440px-wide display pushes it below 8px, where chat text, status bars, and tile glyphs become illegible.

The solution is to invert the equation: readability is the constraint, resolution is the output.

#### Responsive Sizing Algorithm

```
1. Start with BASE_FONT_SIZE = 14px (clamped to 12-20px range)
2. Character cell dimensions:
   - charWidth  = fontSize × 0.6  (monospace char aspect ratio)
   - charHeight = fontSize × 1.2  (line-height factor)
3. cols = floor(windowWidth / charWidth)    // clamp to min 80
4. rows = floor(windowHeight / charHeight)  // clamp to min 24
5. Derive all layout regions from cols/rows (see below)
```

On a typical 1440×900 display at 14px, this yields roughly **170 cols × 53 rows** — readable text with a generously wide viewport. On a 2560×1440 display, it expands to ~300×85. On a phone in landscape, it might bottom out at 80×24.

#### Layout Derivation

All layout constants are computed from the dynamic `cols` and `rows` via `computeLayout()`:

```
Row 0:        ╔══════════════════════════════════╗   Top border
Row 1:        ║ ♦ BS-BBS  Floor 1  Lv.1 ████░░  ║   Status bar
Row 2:        ╠══════════════════════════════════╣   Divider
Rows 3-N:     ║     GAME VIEWPORT (cols-2 × H)  ║   World rendering
Row N+1:      ╠══════════════════════════════════╣   Chat divider
Rows N+2-M:   ║     CHAT HISTORY (dynamic lines) ║   Message log
Row M+1:      ╠══════════════════════════════════╣   Input divider
Row M+2:      ║ [wasd] move  [e] interact  ...   ║   Input / controls
Row M+3:      ╚══════════════════════════════════╝   Bottom border
```

| Property | Formula | Example (170×53) |
|----------|---------|------------------|
| `viewportW` | `cols - 2` (borders) | 168 |
| `viewportH` | `rows - overhead - chatLines` | ~39 |
| `chatLines` | 15% of content rows, clamped 4-20 | 6 |
| `overhead` | 7 fixed rows (borders, status, dividers, input) | 7 |

The viewport width always fills the terminal. The viewport height and chat area split the remaining vertical space proportionally, so the layout adapts gracefully from 24-row minimums to large displays.

#### Keeping the View "Square"

Monospace characters are taller than wide (~0.6:1 aspect ratio). A 100×100 character grid renders as a tall rectangle, not a square. To get a *visually* square viewport, you'd need roughly 2× as many columns as rows. The responsive system doesn't force exact squareness, but the natural outcome of filling a widescreen display with 0.6-ratio characters produces a viewport that's wider than tall — close to visually square on 16:9 screens.

#### Resize Behavior

On window resize (debounced 150ms):
1. Recompute `cols`/`rows` from new window dimensions at the same font size
2. Call `term.resize(cols, rows)` to update xterm.js
3. Recompute `LayoutConfig` from new dimensions
4. Update `SceneContext` with new layout
5. Re-enter current scene to redraw at new size

**Status bar** displays: game title, current location (floor + building name), player level, XP progress bar, HP hearts, clock, online player count.

**Game viewport** (`viewportW × viewportH` tiles) renders the world with a camera centered on the player. Layers are composited bottom-to-top: ground tiles → furniture → entities → players → speech bubbles → minimap overlay.

**Chat history** shows the most recent messages (dynamic line count based on terminal height), formatted by type (proximity, zone, system, whisper).

**Input line** shows current mode (move controls or chat input with cursor).

### 2.3 The ASCII Readability Challenge

Building a social world in a terminal emulator creates unique design constraints that don't exist in pixel-based games:

**Every element competes for the same fixed-width grid.** A chat message, a wall tile, a player name, and a speech bubble all occupy the same character cells. There's no z-layering with transparency — bubbles overwrite the world beneath them. This means UI density must be carefully managed: too much on screen and everything becomes noise.

**Font size is a hard floor, not a preference.** In a pixel game, you can render a 4px detail that's visible because it has color contrast. In a terminal, a 4px font makes *all* text illegible — chat, status bars, and game content alike. The minimum readable monospace font is ~12px, which constrains maximum resolution far more than pixel art would.

**Character aspect ratio distorts spatial reasoning.** Players intuitively expect "up 10, right 10" to be a diagonal. But because characters are ~60% as wide as they are tall, moving 10 tiles right covers less screen distance than moving 10 tiles down. The world feels stretched vertically. This is inherent to the medium and accepted as part of the ASCII aesthetic.

**Chat readability is non-negotiable.** The core product is a social world — if players can't read chat messages, the product fails regardless of how beautiful the world looks. This is why font size is the fixed input and resolution is the derived output, not the other way around.

### 2.3 Rendering Pipeline

1. Create a `Cell[][]` frame buffer (`viewportW × viewportH`)
2. Render ground/furniture from loaded chunks into buffer
3. Render remote players, then local player
4. Render speech bubbles above players
5. Render minimap overlay (24x12, top-right corner)
6. Serialize buffer to ANSI string with color diffing (only emit color codes when they change)
7. Compose full frame: status bar + viewport rows + chat + input
8. Write to xterm.js via `term.write()` — xterm.js is a pure "ANSI-to-DOM" converter
9. Runs at **20 FPS** (50ms tick interval)

---

## 3. World System

### 3.1 Chunk Architecture

The world is divided into **64x64 tile chunks**. Each chunk is identified by `(cx, cy, z)` where `z` is the floor/vertical level.

- Chunks are generated **client-side** from a deterministic seed using a mulberry32-based RNG
- The server **never transmits tile data** — all clients generate identical worlds from the shared seed (`12345`)
- Chunks are loaded dynamically to cover the current viewport (varies by screen size)
- Chunks are loaded/unloaded dynamically as the player moves
- Generation is instant (<1ms per chunk) — no loading screens

### 3.2 Biome System

Chunk biome is determined by grid position:

| Biome | Condition | Content |
|-------|-----------|---------|
| `plaza` | `cx === 0 && cy === 0` | Spawn plaza with welcome terminal, notice board, decorative plants |
| `street` | `cx % 3 === 0` or `cy % 3 === 0` | Roads with lane markings, sidewalks, lamp posts, benches, mailboxes, trees |
| `park` | 8% chance on non-street chunks | Grass, trees, fountains, park benches, walking paths |
| `building` | All remaining chunks | BSP-generated office floor with rooms and furniture |

This creates a natural city grid: streets every 3 chunks form a grid, with 2x2 building blocks between them. The spawn plaza sits at the origin.

### 3.3 Street Generation

Streets are directional based on which axis they occupy:
- `cx % 3 === 0` → vertical road
- `cy % 3 === 0` → horizontal road
- Both → crossroads with crosswalks

Streets feature:
- 8-tile-wide roads with dashed yellow center lines
- 2-tile sidewalks on each side
- Lamp posts every 12 tiles along road edges
- Random decorations: benches, mailboxes, trash cans, trees

### 3.4 Building Generation (BSP Algorithm)

Each building chunk represents one floor of an office building. The generation algorithm:

1. **Outer walls** — chunk perimeter drawn with box-drawing characters (`┌─┐│└─┘`)
2. **Entrance doors** — 3 open doors placed on each outer wall (at offsets -4, 0, +4 from center) for street access
3. **BSP subdivision** — interior recursively split horizontally or vertically to depth 4, creating 4-8 rooms per floor
4. **Room assignment** — each leaf node becomes a room with a type:
   - `lobby` (always first room) — reception desk, couches, carpet, plants
   - `office` — desks, computers, chairs, filing cabinets in grid layout
   - `conference` — long table, chairs on both sides, whiteboard
   - `break_room` — water cooler, vending machine, coffee machine, tables
   - `server_room` — server racks in rows
   - `bathroom` — tiled floor
5. **Room walls** — drawn with box-drawing characters
6. **Doors** — 1-2 doors per room on random walls
7. **Furniture** — type-specific placement (see Tile Palette below)
8. **Vertical connections** — elevator and stairs placed at consistent position (`CHUNK_SIZE - 5`) on every floor of the same building

### 3.5 Multi-Floor Buildings

Buildings have 2-8 floors (determined by seed). Floor transitions:
- **Elevator** (`▓`) — interact to change floors, prompts floor selection
- **Stairs up** (`<`) — auto-transition to floor above
- **Stairs down** (`>`) — auto-transition to floor below

Elevators and stairs are placed at the same local coordinates on every floor, ensuring consistent vertical navigation. Floor changes trigger a full chunk reload at the new `z` level.

### 3.6 Tile Palette

Each tile has: glyph (1 char), foreground color (ANSI), background color (ANSI), walkability, interactability, interaction type.

**Structural tiles:**

| Glyph | Name | Walkable | Notes |
|-------|------|----------|-------|
| `│` `─` `┌` `┐` `└` `┘` | Walls | No | Box-drawing characters, dim white on dark bg |
| `+` | Door (closed) | Yes | Yellow, interactable, auto-opens on walk-through |
| `'` | Door (open) | Yes | Dim yellow on floor bg |
| `·` | Floor | Yes | Gray dot on dark floor bg |
| `░` | Carpet | Yes | Dim red on maroon bg |

**Furniture tiles:**

| Glyph | Name | Walkable | Interactable | Interaction |
|-------|------|----------|-------------|-------------|
| `╤` | Desk | No | No | — |
| `h` | Chair | Yes | Yes | Sit (flavor text) |
| `■` | Computer | No | Yes | Launches Typing Speed Test minigame |
| `▐` | Filing cabinet | No | No | — |
| `▒` | Whiteboard | No | Yes | Flavor text |
| `═` | Table | No | No | — |
| `♣` | Plant | No | No | Decoration |
| `▬` | Couch | No | Yes | Sit |
| `O` | Water cooler | No | Yes | Social hub flavor text |
| `▌` | Vending machine | No | Yes | Future: Coffee Rush minigame |
| `☕` | Coffee machine | No | Yes | Heals +10 HP |
| `█` | Server rack | No | No | Bright green, blinks |
| `▄` | Reception desk | No | No | — |

**Vertical transport:**

| Glyph | Name | Interaction |
|-------|------|-------------|
| `▓` | Elevator | Change floors (any floor) |
| `<` | Stairs up | Go up one floor |
| `>` | Stairs down | Go down one floor |

**Outdoor tiles:**

| Glyph | Name | Context |
|-------|------|---------|
| ` ` (space) | Road | Dark gray background |
| `·` | Sidewalk | Gray bg |
| `═` | Crosswalk | White on road bg |
| `┬` | Lamp post | Bright yellow, non-walkable |
| `▪` | Mailbox | Blue |
| `○` | Trash can | Dim white |
| `♣` | Tree | Bright green (park: on grass bg; street: on sidewalk bg) |
| `◎` | Fountain | Bright blue, park only |

### 3.7 Building Names

Each building chunk gets a procedurally generated corporate name from two pools:

**Prefixes** (25): Initech, Globex, Dunder, Hooli, Pied Piper, Sterling, Acme, Cybus, Tyrell, Umbrella, Weyland, Soylent, Oscorp, Wayne, Stark, Vandelay, Prestige, Axiom, Nexus, Dynamo, Aperture, Black Mesa, Massive, Virtucon, Rekall

**Suffixes** (15): Corp, Inc, Systems, Labs, Solutions, Global, Tech, Digital, Industries, Group, Dynamics, Ventures, Holdings, Partners, Co

Building name is displayed in the status bar when inside a building and announced on floor changes.

---

## 4. Player System

### 4.1 Player Entity

```typescript
interface PlayerState {
  id: string;          // UUID (generated client-side, confirmed by server)
  name: string;        // Display name (auto-generated: player_XXXX)
  glyph: string;       // Character avatar ("@" default)
  color: string;       // ANSI color code for glyph
  worldX: number;      // Absolute world X position
  worldY: number;      // Absolute world Y position
  z: number;           // Floor level (0 = ground)
  level: number;       // 1-99
  xp: number;          // Current XP toward next level
  hp: number;          // Current health
  maxHp: number;       // Max health (100 + level * 10)
  title: string;       // Rank title (e.g., "Intern", "Senior Dev")
  status: string;      // "walking" | "chatting" | "in_minigame" | "idle"
}
```

### 4.2 Movement

- **4-directional** — WASD or arrow keys
- **Tile-by-tile** — 1 tile per keypress, discrete movement (no interpolation needed)
- **Collision detection** — target tile's `walkable` property checked before each move
- **Auto-walk** — planned: hold direction for 500ms to start continuous movement at 5 tiles/sec
- **Camera follows player** — viewport always centered on player position

### 4.3 Rendering

- **Local player** — bold bright white `@` with bright cyan name above
- **Remote players** — player's chosen color `@` with dimmed name above
- **Names** — centered above player glyph, 1 row up
- **Overlap** — later-rendered players overwrite earlier ones (local player renders last)

### 4.4 Leveling System

XP required per level: `level² × 20 + 80` (quadratic scaling)

| Level | XP to Next | Cumulative XP | Title |
|-------|-----------|--------------|-------|
| 1 | 100 | 0 | Intern |
| 2 | 160 | 100 | Junior Dev |
| 5 | 580 | 620 | Developer |
| 10 | 2,080 | 4,520 | Senior Dev |
| 15 | 4,580 | 15,020 | Tech Lead |
| 20 | 8,080 | 34,020 | Staff Engineer |
| 30 | 18,080 | 102,020 | Principal |
| 40 | 32,080 | 228,020 | Distinguished |
| 50 | 50,080 | 422,020 | VP of Engineering |
| 75 | 112,580 | 1,390,520 | CTO |
| 99 | 196,100 | 3,421,660 | CEO |

### 4.5 XP Sources

| Activity | XP | Trigger |
|----------|-----|---------|
| Exploration | 10 | Every 100 new tiles walked |
| New floor visited | 15 | First time entering a floor |
| Minigame completion | 50-200+ | Based on score (score/10 + 50) |
| Secret room discovery | 50 | Planned: hidden BSP rooms |
| Social interaction | 25 | Planned: chatting with new players |
| Quest completion | 200 | Planned: quest system |
| Daily login | 50 | Planned: daily reward |

### 4.6 Level-Up Effects

On level up:
- Title updates automatically
- Max HP increases by 10 (`100 + level * 10`)
- HP fully restored
- System message broadcast to chat log
- Planned unlocks: custom glyph colors (Lv.2), custom glyph characters (Lv.5), title customization (Lv.10), private rooms (Lv.15), custom emotes (Lv.20), building naming rights (Lv.30)

---

## 5. Chat System

### 5.1 Proximity Chat

The core social mechanic. Messages appear as **speech bubbles** floating above players in the game viewport, visible only to players within a **30-tile radius**.

This forces spatial proximity for conversation. You walk to someone to talk. You see bubbles from across the room and choose to investigate. The physical constraint makes encounters feel real.

### 5.2 Speech Bubbles

```
┌─────────────────┐
│ hey anyone here? │
└────────┬────────┘
      player_name
          @
```

- **Max width**: 28 characters (text word-wraps)
- **Duration**: 100 ticks (5 seconds at 20 FPS)
- **Fade**: dims during last 20 ticks (1 second)
- **Position**: centered above player name, clamped to viewport edges
- **Pointer**: `▼` character below bubble pointing to player
- **Multiple**: new bubble replaces old for same player
- **Background**: dark semi-transparent (ANSI 256-color bg)

### 5.3 Chat History Panel

The bottom panel (14 lines) shows a scrollable log of all messages:

```
[00:42] player_name: proximity message
[00:42] [zone] player_name: zone-wide message        (planned)
[00:43] → player_name whispers: private message      (planned)
[00:43] ★ player_name reached level 5!               (system)
```

Message types:
- **proximity** — from nearby players (within 30 tiles)
- **zone** — zone-wide broadcast (planned: `/zone` prefix)
- **system** — connection/disconnection, level-ups, interaction feedback
- **whisper** — private messages (planned: `/w name message`)

### 5.4 Input Modes

Two modes, toggled with **Tab**:

**Move mode** (default):
- WASD/arrows move the player
- `/` enters chat mode for one message
- `E` interacts with adjacent tiles
- `M` toggles minimap
- `<` / `>` for stairs

**Chat mode**:
- All typing goes to chat input
- `Enter` sends message and returns to move mode
- `Esc` cancels and returns to move mode
- `Backspace` deletes last character

### 5.5 Chat Log Management

- Maximum 200 messages stored
- Auto-pruned to last 100 when limit reached
- Only the most recent 14 displayed in the panel

---

## 6. Multiplayer

### 6.1 Architecture

```
Browser (xterm.js)  ←WebSocket→  Node.js Server  ←WebSocket→  Bot Clients
     │                               │
     │  Client-side:                 │  Server-side:
     │  - World generation           │  - Player registry
     │  - Rendering                  │  - Message relay
     │  - Collision detection        │  - Ping/timeout
     │  - Input handling             │  - Broadcast
```

The server is a **pure relay** — it holds no game state except player positions and names. All world generation, rendering, and game logic happens client-side. This makes the server extremely lightweight.

### 6.2 WebSocket Protocol

All messages are JSON over WebSocket.

**Client → Server:**

| Message | Fields | Description |
|---------|--------|-------------|
| `join` | `player: PlayerState` | Connect with player info |
| `move` | `worldX, worldY, z` | Position update (sent on each tile move) |
| `chat` | `text` | Send chat message |
| `interact` | `tileX, tileY` | Interact with world tile (planned) |
| `ping` | — | Keepalive (every 5 seconds) |

**Server → Client:**

| Message | Fields | Description |
|---------|--------|-------------|
| `state` | `players[], you` | Full state on join (all current players + assigned ID) |
| `player_join` | `player: PlayerState` | New player connected |
| `player_left` | `id` | Player disconnected |
| `player_move` | `id, worldX, worldY, z` | Player position update |
| `player_chat` | `id, name, text, worldX, worldY` | Chat message with sender position |
| `pong` | — | Keepalive response |

### 6.3 Connection Lifecycle

1. **Connect** — client opens WebSocket to `ws://host/ws`
2. **Join** — client sends `join` with player state
3. **State sync** — server responds with `state` containing all current players
4. **Play** — client sends `move`/`chat` on user input; receives broadcasts from server
5. **Disconnect** — server detects WebSocket close or 30-second ping timeout
6. **Reconnect** — client automatically reconnects after 3-second delay

### 6.4 Proximity Filtering

Chat messages include sender world position. The **client** performs proximity filtering:
- Messages from players within 30 tiles → shown in chat log + speech bubble
- Messages from players beyond 30 tiles → silently dropped

This means the server broadcasts all chat to all players. Filtering is client-side for simplicity. A future optimization could have the server perform distance-based filtering.

### 6.5 Server Implementation

The WebSocket server (`server/index.ts`) is ~120 lines:
- In-memory `Map<string, ConnectedPlayer>` — no database
- `broadcast(excludeId, msg)` sends to all except sender
- 30-second ping timeout check runs every 30 seconds
- Logs connections/disconnections with player count

### 6.6 Vite Proxy

In development, the Vite dev server proxies `/ws` to the WebSocket server on port 3001, so the client connects to a single origin.

---

## 7. Minigames

### 7.1 Framework

Minigames are triggered by interacting (`E` key) with certain objects. When a minigame starts:

1. World tick loop is paused
2. World key handler is removed
3. Player status set to `in_minigame`
4. Minigame takes over the full viewport (dynamic size based on current layout)
5. Minigame manages its own tick loop and input handler
6. On completion, returns a result with score/XP
7. World tick loop and key handler are restored
8. XP is granted based on performance

The WebSocket connection stays open during minigames — the player remains visible to others but frozen in place.

### 7.2 Typing Speed Test

**Trigger**: interact with Computer tile (`■`)

**Gameplay**:
- Office jargon words fall from the top of an 80x30 game area
- Player types words to destroy them before they reach the bottom
- Words are matched by prefix — typing locks onto the closest matching word
- Matched characters highlighted green, target word highlighted bright cyan
- Score: `word.length × 10 + position bonus` (higher = caught earlier)
- Duration: 60 seconds
- New word spawns every 2 seconds
- Word speed: 0.3-0.7 tiles/tick (randomized per word)

**Word pool** (65 words): office jargon and tech terms — synergy, bandwidth, deliverables, stakeholder, pipeline, kubernetes, docker, terraform, refactor, standup, retrospective, deployment, etc.

**Results screen** shows: final score, WPM, accuracy percentage, words typed. Press Enter/Esc to return to world.

**XP reward**: `score/10 + 50` (minimum 10 XP even for 0 score)

### 7.3 Planned Minigames

| Minigame | Trigger Object | Description |
|----------|---------------|-------------|
| Coffee Rush | Vending machine (`▌`) | Whack-a-mole: collect coffee cups by pressing letter keys. 30 seconds. |
| Bug Squash | Computer (alternate) | Simplified surge port: bugs crawl across lanes, type to kill. 2 minutes. |
| Spreadsheet Solver | Computer (Lv.5+) | Math problems in ASCII spreadsheet. Fill cells with sums. 60 seconds. |
| Network Repair | Server rack (Lv.10+) | ASCII maze: trace path from source to destination through circuit board. |
| Water Cooler Trivia | Water cooler (`O`) | Multiplayer trivia about tech/office culture. First to buzz in wins. |

---

## 8. AI Personas

### 8.1 Architecture

AI bots connect to the WebSocket server as regular clients. They run server-side via `server/bots.ts` — no browser instances required. Each bot:

1. Opens a WebSocket connection to the game server
2. Sends `join` with its persona's player state
3. Runs an AI loop at 100ms intervals
4. Moves toward targets based on movement style
5. Generates context-appropriate chat messages
6. Responds to nearby player chat with 20% probability (3-8 second delay)

Bots use the same deterministic world generation to validate walkability before moving.

### 8.2 Persona Definitions

Each persona has: name, glyph color, title, level, personality description, movement style, and three phrase pools (greetings, idle phrases, responses).

| Name | Color | Title | Level | Movement | Personality |
|------|-------|-------|-------|----------|-------------|
| Carol_HR | Magenta | VP of HR | 42 | Social | Cheerful HR rep organizing team events. Moves toward nearby players. |
| Dave_IT | Green | Sysadmin | 67 | Homebody | Cynical sysadmin. Moves slowly, stays in small area. |
| Janet_CEO | Bright Yellow | CEO | 99 | Wanderer | Inspiring but out-of-touch executive. Speaks in corporate buzzwords. |
| Mike_Intern | Bright Blue | Intern | 1 | Explorer | Enthusiastic but clueless. Moves fast, covers large area. |
| Priya_Dev | Bright Cyan | Staff Engineer | 55 | Wanderer | Brilliant developer. Makes algorithm jokes and coding philosophy. |

### 8.3 Movement Styles

| Style | Move Interval | Target Range | Special Behavior |
|-------|--------------|-------------|-----------------|
| `social` | 400ms | ±15 tiles | Moves toward nearest player when others are nearby |
| `homebody` | 800ms | ±8 tiles | Stays in small area, slow movement |
| `wanderer` | 400ms | ±25 tiles | Random exploration, medium pace |
| `explorer` | 200ms | ±40 tiles | Fast movement, covers large distances |

Movement algorithm:
1. Pick a random target position within range
2. Move toward target tile-by-tile (prefer primary axis, try alternatives if blocked)
3. If stuck, pick new target
4. Social bots override target with nearest player position when others are within range

### 8.4 Chat Behavior

- **Idle chat**: 3% chance per 100ms tick (roughly every 30 seconds)
- **Social idle**: 8% chance when near other players
- **Response to player chat**: 20% chance within 30-tile radius, delayed 3-8 seconds
- **Chat cooldown**: 8-25 seconds between messages (randomized)
- **Context awareness**: greetings when near players, idle phrases when alone, responses when replying

### 8.5 Example Dialogue

**Carol_HR**:
- "Oh hi! Have you signed up for the potluck yet?"
- "Remember: no running in the hallways please."
- "Ooh, we should bring that up at the next all-hands!"

**Dave_IT**:
- "Have you tried turning it off and on again?"
- "chmod 777? Over my dead body."
- "That's a layer 8 problem."

**Janet_CEO**:
- "Let's leverage our bandwidth to optimize deliverables."
- "Synergy! That's what I'm talking about!"
- "Has anyone seen my golden stapler?"

**Mike_Intern**:
- "I can't figure out how the printer works..."
- "Wait, am I supposed to be in a meeting right now?"
- "Wow, really? That's amazing! *writes it down*"

**Priya_Dev**:
- "To abstract or not to abstract, that is the question."
- "This code comment from 2019 says 'TODO: fix this later'. It's later."
- "Ship it! We'll fix it in prod."

---

## 9. Scenes

### 9.1 Title Screen

BBS-style login screen with:
- Modem connection simulation text ("CONNECT 2400/ARQ/V32/LAPM")
- Large ASCII art logo (block characters)
- "BULLETIN BOARD SERVICES" subtitle
- "The office never closes." tagline
- Menu: Enter → Connect, H → Help, Q → Disconnect
- Message of the Day box with welcome text

### 9.2 Help Screen

Control reference showing:
- Movement keys (WASD/arrows)
- Action keys (E, Tab, /, M, Esc)
- Chat commands (/zone, /w)
- Interactable object legend
- Leveling explanation
- Press any key to return

### 9.3 World Scene

The main game — renders the procedural world, handles movement, chat, interactions, minigames. Contains the full game loop and all gameplay logic. Manages WebSocket connection lifecycle.

---

## 10. Minimap

Toggle with `M` key. Rendered as a **24x12 character** overlay in the top-right corner of the viewport.

- Bordered with dim cyan box-drawing characters
- Dark background (ANSI 256-color 232)
- Each cell samples an 8x8 area of the world
- Non-walkable tiles shown as `▪` (dim white)
- Local player shown as `@` (bold bright white)
- Remote players shown as `·` (bold bright green)
- Updates every frame

---

## 11. Project Structure

```
bs-bbs/
├── package.json                # Scripts: dev, dev:all, dev:server, dev:web, dev:bots
├── tsconfig.json               # Strict TypeScript, ES modules
├── README.md                   # Quick start + architecture overview
├── docs/
│   └── prd.md                  # This document
├── src/                        # Platform-agnostic game code
│   ├── types.ts                # All types, interfaces, layout constants
│   ├── render.ts               # ANSI rendering: frame buffer, compositing, serialization
│   ├── world/
│   │   ├── seed.ts             # Deterministic RNG (mulberry32), coordinate hashing
│   │   ├── tiles.ts            # Tile definitions with ANSI colors
│   │   ├── procgen.ts          # BSP room generation, furniture placement
│   │   ├── streets.ts          # Street, park, plaza generation
│   │   └── chunk.ts            # Chunk cache, biome logic, building names, load/unload
│   ├── player/
│   │   ├── movement.ts         # Move validation, collision, adjacent tile queries
│   │   └── leveling.ts         # XP formula, titles, level-up logic
│   ├── chat/                   # (Bubbles rendered inline in render.ts)
│   ├── net/
│   │   ├── protocol.ts         # Re-exports protocol types
│   │   └── client.ts           # WebSocket client with reconnection
│   ├── scenes/
│   │   ├── title.ts            # BBS login screen
│   │   ├── help.ts             # Controls reference
│   │   └── world.ts            # Main game loop, input, interactions, minigame integration
│   └── minigames/
│       └── typing.ts           # Typing Speed Test (falling office jargon words)
├── web/                        # Browser entry
│   ├── index.html              # Landing page
│   ├── play/
│   │   ├── index.html          # Game page (xterm.js container)
│   │   └── main.ts             # xterm.js setup, scene system, input emitter, resize
│   └── vite.config.ts          # Vite config with WS proxy and trailing slash plugin
└── server/
    ├── index.ts                # WebSocket relay server (~120 lines)
    └── bots.ts                 # 5 AI persona bots with movement + chat AI
```

---

## 12. Development Workflow

### 12.1 Commands

```sh
npm install              # Install dependencies
npm run dev:all          # Start server + web + bots concurrently
npm run dev:server       # WebSocket server only (port 3001)
npm run dev:web          # Vite dev server only (port 5173)
npm run dev:bots         # AI bot personas only
npm run build:web        # Production build via Vite
npm run build            # TypeScript compile + web build
```

### 12.2 Dependencies

**Dev dependencies** (zero runtime deps):
- `@xterm/xterm` `^6.0.0` — terminal emulation
- `@xterm/addon-fit` `^0.11.0` — auto-fit terminal to viewport
- `@xterm/addon-webgl` `^0.19.0` — GPU-accelerated rendering at 200x120
- `vite` `^7.3.1` — build tool + dev server
- `typescript` `^5.9.3` — type checking
- `tsx` `^4.21.0` — TypeScript execution
- `ws` `^8.18.0` — WebSocket server
- `concurrently` `^9.0.0` — run multiple processes
- `@types/ws` `^8.5.0` — WebSocket type definitions
- `@types/node` `^22.0.0` — Node.js type definitions

---

## 13. Roadmap

### 13.1 Current State (v0.1.0 — MVP)

- [x] Responsive xterm.js rendering at 20 FPS (dynamic cols/rows from readable 14px font)
- [x] Infinite procedural city with BSP buildings, streets, parks, plaza
- [x] Multi-floor buildings with elevators and stairs
- [x] Player movement with collision detection
- [x] Camera system centered on player
- [x] Multiplayer via WebSocket (see other players, real-time sync)
- [x] Proximity chat with speech bubbles (30-tile radius)
- [x] Chat history panel (14 lines)
- [x] Move/chat input modes (Tab toggle)
- [x] Typing Speed Test minigame (interact with computers)
- [x] Leveling system (XP from exploration + minigames)
- [x] Minimap overlay (24x12, toggle with M)
- [x] 5 AI bot personas with autonomous movement + chat
- [x] Object interaction system (E key)
- [x] Building names (procedurally generated corporate names)

### 13.2 v0.2.0 — Social Layer

- [ ] Authentication via auth.ljs.app (reuse surge's auth flow)
- [ ] Persistent player profiles (D1 database)
- [ ] Custom player names (user-chosen on first login)
- [ ] Guest mode (temporary players, no persistence)
- [ ] Zone chat (`/zone` command for area-wide messages)
- [ ] Whisper system (`/w name message`)
- [ ] Player profiles on inspect (level, title, stats)
- [ ] "Who's online" list
- [ ] Chat message history persistence

### 13.3 v0.3.0 — Game Mechanics

- [ ] Coffee Rush minigame (vending machines)
- [ ] Bug Squash minigame (surge-lite port)
- [ ] Water Cooler Trivia (multiplayer, proximity-triggered)
- [ ] Quest system (NPC quest givers, fetch/deliver tasks)
- [ ] Inventory system (items from minigames)
- [ ] XP for social interaction (chatting with new players)
- [ ] Daily login XP bonus
- [ ] Secret rooms (hidden BSP rooms with bonus XP)
- [ ] Auto-walk (hold direction for continuous movement)

### 13.4 v0.4.0 — Customization

- [ ] Custom glyph colors (unlock at Lv.2)
- [ ] Custom glyph characters (unlock at Lv.5)
- [ ] Custom titles (unlock at Lv.10)
- [ ] Building naming rights (claim at Lv.30)
- [ ] Emote system (unlock at Lv.20)
- [ ] Player profiles with stats display
- [ ] Achievements/badges

### 13.5 v0.5.0 — Infrastructure

- [ ] Migrate to Cloudflare Workers + Durable Objects
- [ ] Zone-based Durable Objects (one DO per 3x3 chunk zone)
- [ ] Cross-zone player visibility (connect to 1-4 DOs near boundaries)
- [ ] D1 database for player persistence (profiles, inventory, quests)
- [ ] Deploy to bbs.ljs.app
- [ ] Anti-cheat: server-side move validation (single-tile, walkable)
- [ ] Rate limiting on chat

### 13.6 v1.0.0 — Launch

- [ ] LLM-powered AI personas (Claude API for dynamic conversation)
- [ ] Mobile-optimized input (touch controls, virtual d-pad for phones)
- [ ] Sound effects (Web Audio API)
- [ ] Music (ambient office sounds)
- [ ] Public launch

---

## 14. Design Principles

### 14.1 Proximity Creates Meaning
Every social interaction requires physical presence. Walking to someone is an intentional act. Speech bubbles create a visual heat map of activity. The spatial constraint turns chat from a firehose into encounters.

### 14.2 The World Is the Interface
No menus, no sidebars, no modals. Everything happens in the ASCII viewport. Want to chat? Walk to someone. Want to play a game? Find a computer. Want to go upstairs? Find the elevator. The metaphor is the interface.

### 14.3 Emergent Over Designed
The procedural world creates surprise. Every building is different. Every floor is new. Players stumble into each other at water coolers and break rooms. The best moments are unscripted.

### 14.4 Lightweight by Design
Zero runtime dependencies. The server is a 120-line relay. World generation is client-side. The whole system can run on a single Durable Object per zone. Complexity lives in the client, not the infrastructure.

### 14.5 BBS Aesthetic Is the Soul
Every screen looks like you connected to a 2400 baud modem. Box-drawing characters. Dim colors. Blinking cursors. The aesthetic isn't decoration — it's the entire emotional register of the product. The constraint of ASCII forces creativity in communication (speech bubbles, tile art, clever glyph choices).

### 14.6 Readability Over Resolution
The terminal is a social medium first. If you can't read chat, the product is broken — no matter how much world is visible. Font size is the fixed input; screen resolution is the derived output. A readable 80-column terminal beats a beautiful but illegible 200-column one. Every layout decision flows from this: chat lines, viewport size, status bar content — all computed from what fits at a legible font size, never the reverse.
