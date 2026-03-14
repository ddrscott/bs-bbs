# Fix minimap: show building boundaries instead of sporadic dots

## Problem
The minimap renders unpredictable dots that change every time the player moves. The current implementation samples a single tile at each minimap cell position and shows `▪` if it's non-walkable, which produces noisy, unhelpful output — especially since the sampling resolution (8x8 world tiles per minimap cell) means small movements shift which single tile gets sampled, causing visual flicker.

## Acceptance Criteria
- Minimap shows clear building outlines/boundaries rather than random dots
- Buildings appear as filled or outlined rectangles that are visually stable as the player moves
- Streets/roads are visually distinct from buildings
- Parks are visually distinct (different color or pattern)
- Player position (`@`) and other players (`·`) still render on top
- Minimap should feel stable — no flickering/jumping on each step

## Current Implementation
- `src/render.ts` — `renderMinimapToBuffer()` (lines 245-307)
- Each minimap cell samples ONE world tile at `player + offset * 8` and shows `▪` if non-walkable
- The single-sample approach is the root cause of instability

## Possible Approach
Instead of sampling a single tile, use the biome system (`getBiome(cx, cy)`) to determine what's at each minimap position. This is chunk-level data that won't flicker:
- `building` → filled block or outline
- `street` → empty/dark
- `park` → green dot or symbol
- `plaza` → distinct marker
- The chunk grid is deterministic and stable regardless of player sub-position

## Relevant Files
- `src/render.ts` — minimap rendering
- `src/world/chunk.ts` — `getBiome()` function for chunk-level biome data
