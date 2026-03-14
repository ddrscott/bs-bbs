# Office Biomes: Varied Office Generation

## Problem
Offices are too repetitive — same sizes, same layouts, same furnishings. Players have no reason to explore because every office looks the same. The world should feel like a real city with diverse workspaces.

## Approach
Use multiple layers of noise (like Minecraft biomes) to independently vary:
- **Office size** — small single-desk rooms, medium team offices, large open-plan floors, corner suites
- **Layout style** — cubicle farms, open plan, private offices along walls, conference-room-heavy, reception areas
- **Furnishing theme** — startup (beanbags, whiteboards), corporate (mahogany desks, bookshelves), tech (standing desks, monitors), creative (art supplies, drafting tables), sparse/abandoned

Each noise layer controls a different axis of variation so combinations multiply out to many distinct office types.

## Acceptance Criteria
- No two adjacent offices should look identical
- At least 3-4 distinct size categories (small, medium, large, XL)
- At least 4-5 distinct furnishing/theme palettes
- Layout structure varies visibly (wall placement, room subdivision)
- Players should feel rewarded for exploring — each office should have something visually distinct
- Deterministic from world seed (same seed = same offices)

## Constraints
- Must remain deterministic from the world seed (reproducible)
- Keep ASCII rendering performant — variety is in tile placement, not rendering complexity
- Build on existing procgen infrastructure, don't replace it
- Furnishing tiles should be reusable across themes where it makes sense
