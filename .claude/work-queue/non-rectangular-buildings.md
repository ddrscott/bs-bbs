# Non-Rectangular Buildings & Irregular Rooms

## Problem
Every building is a single 64x64 chunk with rectangular BSP rooms. The city feels samey — all buildings are the same size and shape. There's no visual variety at the city scale, and interiors are all axis-aligned rectangles.

## Goal
Create a text world no one has seen before. Buildings should have diverse footprints (L-shapes, U-shapes, T-shapes, irregular campuses) and interiors should break the rectangle mold (merged rooms, alcoves, curved walls, columns, open-plan areas).

## Two Layers of Work

### 1. Multi-Chunk Buildings (City Scale)
- Buildings can span 2x1, 1x2, 2x2, or shaped multi-chunk footprints (L, T, U, +)
- The biome grid (`getBiome`) needs to understand building groups — adjacent "building" chunks that belong to the same structure
- A building group shares a name, seed, theme, and has coherent interior layout across chunks
- Walls at chunk boundaries between same-building chunks should be removed (open interior)
- Streets still separate building groups — the grid pattern (`cx % 3 === 0`) stays
- Mix of sizes: most buildings stay 1x1, some are 2x1/1x2, rare ones are L/T/U shapes

### 2. Irregular Room Shapes (Interior Scale)
- Rooms can be non-rectangular: L-shaped conference rooms, round lobbies, alcoved offices
- Open-plan areas with column grids instead of walls
- Merged BSP leaves to create larger irregular spaces
- Curved or angled walls using box-drawing characters
- Atriums / voids that span the interior

## Acceptance Criteria
- Walking between chunks of the same building is seamless (no walls at internal boundaries)
- Building names on the status bar reflect the multi-chunk building identity
- At least 3-4 distinct building footprint shapes beyond 1x1
- Interior rooms include at least 2-3 non-rectangular shapes
- Existing 1x1 rectangular buildings still generate correctly (backward compatible)
- No performance regression — chunk generation stays fast

## Relevant Files
- `src/world/chunk.ts` — `getBiome()`, chunk generation, chunk cache
- `src/world/procgen.ts` — BSP tree, room generation, furnishing
- `src/types.ts` — `Chunk`, `Room`, `CHUNK_SIZE`
- `src/render.ts` — `renderWorldToBuffer()` (no changes expected)
- `src/scenes/world.ts` — status bar building name display

## Constraints
- World generation must remain deterministic and client-side (no server involvement)
- Same seed must produce identical results across all clients
- Street grid pattern should be preserved — streets are the navigational backbone
- Don't break the existing biome system (parks, plazas, streets still work)
- Chunk generation must stay independent enough for lazy loading (a chunk can reference neighbors but shouldn't require them to be loaded)
