# ASCII Art Paintings in the World

## Problem
The world currently has no visual focal points beyond structural tiles and furniture. Players need something charming to discover, stare at, and gather around — cute ASCII art "paintings" scattered throughout buildings and outdoor spaces.

## Acceptance Criteria
- Ship with several (8-12) cute ASCII art pieces (animals, objects, memes) — similar to the pikachu and cat examples the user provided
- Art data is **fetched at runtime from a remote URL** (e.g. `cdn.ljs.app/bs-bbs/ascii-art.json`) so new art can be added without redeploying
- Fallback: bundle a default set in the repo that's used if the fetch fails
- Art appears **both indoors and outdoors** — on building walls, in lobbies, in parks, plazas
- Placement is deterministic (seeded) so all clients see the same art in the same locations
- Art renders as multi-character tiles composited into the frame buffer (not interactive, just visual)
- Art should have a visible "frame" or border to distinguish it from structural tiles
- Adding new art = adding an entry to the JSON file on the CDN, no code changes needed

## Art JSON Format (suggested)
```json
[
  {
    "id": "pikachu",
    "name": "Pikachu",
    "width": 20,
    "height": 10,
    "lines": [
      "    /\\__/\\    ",
      "   (  . x )  メエメエ",
      "..."
    ],
    "fg": "#ffff33",
    "category": "animal"
  }
]
```

## Placement Strategy
- During chunk generation, use the seed to decide if/where art appears
- Buildings: place on lobby walls, hallway walls, break room walls
- Parks/plazas: place as "sculptures" or ground art in open areas
- Density: roughly 1-2 per building chunk, 0-1 per outdoor chunk
- Art must not overlap doors, walkways, or interactable objects
- Art tiles should be non-walkable (like wall decorations)

## Relevant Files
- `src/world/chunk.ts` — chunk generation, biome logic
- `src/world/procgen.ts` — BSP room generation, furniture placement
- `src/world/streets.ts` — park/plaza generation
- `src/world/tiles.ts` — tile definitions
- `src/render.ts` — frame buffer compositing
- `web/play/main.ts` — could fetch art data on startup

## Constraints
- Art must render correctly at any terminal size (responsive layout)
- Art placement must be deterministic from seed (all clients see same art)
- Fetch failure should gracefully fall back to bundled defaults
- Keep art PG/cute — office-appropriate (animals, food, tech references, memes)
- Art should not block navigation paths
