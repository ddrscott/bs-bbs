import type { Tile, Room, RoomType, ChunkBiome } from "../types.js";
import { PLOT_W, PLOT_H } from "../types.js";
import { TILES } from "./tiles.js";
import { Rng, hashCoords } from "./seed.js";

// ─── Building types ──────────────────────────────────────────────────────────

type BuildingTheme = "standard" | "startup" | "corporate" | "creative" | "sparse";

const ROOM_POOL: RoomType[] = [
  "office", "office", "office", "office",
  "conference", "break_room", "lobby",
  "server_room", "bathroom",
];

function deriveBuildingTheme(seed: number): BuildingTheme {
  const rng = new Rng(hashCoords(seed, 555, 666));
  const themes: BuildingTheme[] = ["standard", "startup", "corporate", "creative", "sparse"];
  return rng.pick(themes);
}

// ─── Small building generator ────────────────────────────────────────────────

export function generateSmallBuilding(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const theme = deriveBuildingTheme(seed);

  // Vary building footprint within the plot
  // ~30% full-plot, ~40% medium, ~30% small
  const sizeRoll = rng.next();
  let bw: number, bh: number, bx: number, by: number;

  if (sizeRoll < 0.3) {
    // Full plot
    bw = PLOT_W; bh = PLOT_H; bx = 0; by = 0;
  } else if (sizeRoll < 0.7) {
    // Medium: shave 1-3 off width and/or height
    bw = rng.int(8, PLOT_W - 1);
    bh = rng.int(7, PLOT_H - 1);
    // Anchor to top-left corner (street-facing) with small random offset
    bx = rng.int(0, PLOT_W - bw);
    by = rng.int(0, PLOT_H - bh);
  } else {
    // Small: compact building
    bw = rng.int(6, 8);
    bh = rng.int(5, 7);
    bx = rng.int(0, PLOT_W - bw);
    by = rng.int(0, PLOT_H - bh);
  }

  // Fill plot with sidewalk (exterior), then building floor inside footprint
  const tiles = fillPlot(TILES.sidewalk);
  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      tiles[y]![x] = { ...TILES.floor };
    }
  }

  // Outer walls of the building footprint
  drawBox(tiles, bx, by, bx + bw - 1, by + bh - 1);

  // Doors — always place on top and left edges of building if they're accessible
  const doorBx = bx + Math.floor(bw / 2);
  const doorBy = by + Math.floor(bh / 2);
  setTile(tiles, doorBx, by, TILES.doorOpen);
  setTile(tiles, bx, doorBy, TILES.doorOpen);

  // Extra doors on bottom/right walls
  if (rng.chance(0.3)) setTile(tiles, doorBx, by + bh - 1, TILES.doorOpen);
  if (rng.chance(0.3)) setTile(tiles, bx + bw - 1, doorBy, TILES.doorOpen);

  // Apply themed floor inside building
  applyThemedFloor(tiles, theme, bx, by, bx + bw, by + bh);

  // Interior dimensions (inside walls)
  const interior = { x: bx + 1, y: by + 1, w: bw - 2, h: bh - 2 };

  // Split into 1 or 2 rooms
  if (rng.chance(0.4) && interior.w >= 8) {
    // Vertical split
    const splitX = interior.x + Math.floor(interior.w / 2);
    for (let y = interior.y; y < interior.y + interior.h; y++) {
      tiles[y]![splitX] = { ...TILES.wallV };
    }
    const divDoorY = interior.y + rng.int(1, interior.h - 2);
    tiles[divDoorY]![splitX] = { ...TILES.doorClosed };

    const leftType = rng.pick(ROOM_POOL);
    furnishRoom(tiles, {
      x: interior.x, y: interior.y,
      w: splitX - interior.x, h: interior.h,
      type: leftType,
    }, rng, theme);

    const rightType = rng.pick(ROOM_POOL);
    furnishRoom(tiles, {
      x: splitX + 1, y: interior.y,
      w: interior.x + interior.w - splitX - 1, h: interior.h,
      type: rightType,
    }, rng, theme);
  } else if (rng.chance(0.3) && interior.h >= 6) {
    // Horizontal split
    const splitY = interior.y + Math.floor(interior.h / 2);
    for (let x = interior.x; x < interior.x + interior.w; x++) {
      tiles[splitY]![x] = { ...TILES.wallH };
    }
    const divDoorX = interior.x + rng.int(1, interior.w - 2);
    tiles[splitY]![divDoorX] = { ...TILES.doorClosed };

    const topType = rng.pick(ROOM_POOL);
    furnishRoom(tiles, {
      x: interior.x, y: interior.y,
      w: interior.w, h: splitY - interior.y,
      type: topType,
    }, rng, theme);

    const bottomType = rng.pick(ROOM_POOL);
    furnishRoom(tiles, {
      x: interior.x, y: splitY + 1,
      w: interior.w, h: interior.y + interior.h - splitY - 1,
      type: bottomType,
    }, rng, theme);
  } else {
    // Single room
    const roomType = rng.pick(ROOM_POOL);
    furnishRoom(tiles, { ...interior, type: roomType }, rng, theme);
  }

  // Stairs inside building
  const stairX = bx + bw - 2;
  const stairY = by + bh - 2;
  if (stairX > bx && stairY > by &&
      tiles[stairY]![stairX]!.walkable && !tiles[stairY]![stairX]!.interactable) {
    tiles[stairY]![stairX] = { ...TILES.stairsUp };
  }

  // Exterior decoration: if building doesn't fill the plot, add some detail
  if (bw < PLOT_W || bh < PLOT_H) {
    // Benches, plants, trash cans in the exterior space
    for (let i = 0; i < rng.int(1, 3); i++) {
      const dx = rng.int(0, PLOT_W - 1);
      const dy = rng.int(0, PLOT_H - 1);
      if (tiles[dy]![dx]!.glyph === TILES.sidewalk.glyph) {
        const deco = rng.pick([TILES.bench, TILES.plant, TILES.trashCan, TILES.lampPost]);
        tiles[dy]![dx] = { ...deco };
      }
    }
  }

  return tiles;
}

// ─── Themed floor ────────────────────────────────────────────────────────────

function applyThemedFloor(
  tiles: Tile[][], theme: BuildingTheme,
  x0 = 0, y0 = 0, x1 = PLOT_W, y1 = PLOT_H,
): void {
  let floorTile: Tile | null = null;
  if (theme === "corporate") floorTile = TILES.woodFloor;
  else if (theme === "sparse") floorTile = TILES.concreteFloor;
  else return;

  for (let y = y0 + 1; y < y1 - 1; y++) {
    for (let x = x0 + 1; x < x1 - 1; x++) {
      if (tiles[y]![x]!.glyph === TILES.floor.glyph) {
        tiles[y]![x] = { ...floorTile };
      }
    }
  }
}

// ─── Room furnishing ─────────────────────────────────────────────────────────

function furnishRoom(tiles: Tile[][], room: Room, rng: Rng, theme: BuildingTheme): void {
  switch (room.type) {
    case "office":
      furnishOffice(tiles, room, rng, theme);
      break;
    case "conference":
      furnishConference(tiles, room, rng);
      break;
    case "break_room":
      furnishBreakRoom(tiles, room, rng, theme);
      break;
    case "lobby":
      furnishLobby(tiles, room, rng);
      break;
    case "server_room":
      furnishServerRoom(tiles, room);
      break;
    case "bathroom":
      furnishBathroom(tiles, room);
      break;
    default:
      break;
  }
}

function furnishOffice(tiles: Tile[][], room: Room, rng: Rng, theme: BuildingTheme): void {
  // Desk + computer + chair — compact layout
  const dx = room.x + 1;
  const dy = room.y;

  if (theme === "startup") {
    tiles[dy]![dx] = { ...TILES.standingDesk };
    if (dx + 1 < room.x + room.w) tiles[dy]![dx + 1] = { ...TILES.computer };
    if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx] = { ...TILES.beanbag };
    if (rng.chance(0.6)) tiles[dy]![room.x + room.w - 1] = { ...TILES.whiteboard };
    if (rng.chance(0.5)) tiles[room.y + room.h - 1]![room.x] = { ...TILES.plant };
  } else if (theme === "corporate") {
    tiles[dy]![dx] = { ...TILES.mahoganyDesk };
    if (dx + 1 < room.x + room.w) tiles[dy]![dx + 1] = { ...TILES.computer };
    if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx] = { ...TILES.leatherChair };
    if (rng.chance(0.5)) tiles[dy]![room.x + room.w - 1] = { ...TILES.bookshelf };
    if (rng.chance(0.4)) tiles[room.y + room.h - 1]![room.x + room.w - 1] = { ...TILES.globe };
  } else if (theme === "creative") {
    tiles[dy]![dx] = { ...TILES.draftingTable };
    if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx] = { ...TILES.stool };
    if (dx + 2 < room.x + room.w) tiles[dy]![dx + 2] = { ...TILES.easel };
    if (rng.chance(0.5)) tiles[room.y + room.h - 1]![room.x] = { ...TILES.plant };
  } else if (theme === "sparse") {
    tiles[dy]![dx] = { ...TILES.brokenDesk };
    if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx] = { ...TILES.dustyChair };
    if (rng.chance(0.4)) tiles[dy]![room.x + room.w - 1] = { ...TILES.cobweb };
    if (rng.chance(0.3)) tiles[room.y + room.h - 1]![room.x] = { ...TILES.crate };
  } else {
    // Standard
    tiles[dy]![dx] = { ...TILES.desk };
    if (dx + 1 < room.x + room.w) tiles[dy]![dx + 1] = { ...TILES.computer };
    if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx] = { ...TILES.chair };
    if (rng.chance(0.5) && room.w > 3) tiles[dy]![room.x + room.w - 1] = { ...TILES.filing };
    if (rng.chance(0.4)) tiles[room.y + room.h - 1]![room.x] = { ...TILES.plant };
  }

  // Second workstation for wider rooms
  if (room.w >= 6) {
    const dx2 = room.x + room.w - 2;
    if (dx2 > dx + 2) {
      tiles[dy]![dx2] = { ...TILES.desk };
      if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx2] = { ...TILES.chair };
    }
  }
}

function furnishConference(tiles: Tile[][], room: Room, rng: Rng): void {
  const midX = room.x + Math.floor(room.w / 2);
  const midY = room.y + Math.floor(room.h / 2);

  // Table in center
  tiles[midY]![midX] = { ...TILES.table };
  if (midX - 1 >= room.x) tiles[midY]![midX - 1] = { ...TILES.table };

  // Chairs around table
  if (midY - 1 >= room.y) tiles[midY - 1]![midX] = { ...TILES.chair };
  if (midY + 1 < room.y + room.h) tiles[midY + 1]![midX] = { ...TILES.chair };
  if (midX + 1 < room.x + room.w) tiles[midY]![midX + 1] = { ...TILES.chair };
  if (midX - 2 >= room.x) tiles[midY]![midX - 2] = { ...TILES.chair };

  // Whiteboard on wall
  if (rng.chance(0.7)) tiles[room.y]![midX] = { ...TILES.whiteboard };
}

function furnishBreakRoom(tiles: Tile[][], room: Room, rng: Rng, theme: BuildingTheme): void {
  // Kitchen appliances along top wall
  tiles[room.y]![room.x] = { ...TILES.coffeeMachine };
  if (room.w > 2) tiles[room.y]![room.x + 1] = { ...TILES.waterCooler };
  if (room.w > 4) tiles[room.y]![room.x + 2] = { ...TILES.vendingMachine };

  // Seating
  if (room.h > 3) {
    const seatY = room.y + room.h - 1;
    if (theme === "startup") {
      tiles[seatY]![room.x] = { ...TILES.beanbag };
      if (room.w > 2) tiles[seatY]![room.x + 1] = { ...TILES.beanbag };
    } else {
      tiles[seatY]![room.x] = { ...TILES.couch };
    }
  }

  if (rng.chance(0.4)) tiles[room.y]![room.x + room.w - 1] = { ...TILES.plant };
}

function furnishLobby(tiles: Tile[][], room: Room, rng: Rng): void {
  // Carpet
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (tiles[y]![x]!.walkable && !tiles[y]![x]!.interactable) {
        tiles[y]![x] = { ...TILES.carpet };
      }
    }
  }

  // Reception desk
  const midX = room.x + Math.floor(room.w / 2);
  tiles[room.y + 1]![midX] = { ...TILES.reception };
  if (midX + 1 < room.x + room.w) tiles[room.y + 1]![midX + 1] = { ...TILES.reception };

  // Plants
  if (rng.chance(0.6)) tiles[room.y]![room.x] = { ...TILES.plant };
  if (rng.chance(0.6)) tiles[room.y]![room.x + room.w - 1] = { ...TILES.plant };

  // Couch at bottom
  if (room.h > 4) {
    tiles[room.y + room.h - 1]![room.x] = { ...TILES.couch };
  }
}

function furnishServerRoom(tiles: Tile[][], room: Room): void {
  for (let x = room.x; x < room.x + room.w; x += 2) {
    tiles[room.y]![x] = { ...TILES.serverRack };
    if (room.h > 3) tiles[room.y + 2]![x] = { ...TILES.serverRack };
  }
}

function furnishBathroom(tiles: Tile[][], room: Room): void {
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (tiles[y]![x]!.walkable) {
        tiles[y]![x] = { ...TILES.tile_floor };
      }
    }
  }
}

// ─── Helper: fill a plot with a base tile ───────────────────────────────────

function fillPlot(baseTile: Tile): Tile[][] {
  const tiles: Tile[][] = [];
  for (let y = 0; y < PLOT_H; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < PLOT_W; x++) {
      row.push({ ...baseTile });
    }
    tiles.push(row);
  }
  return tiles;
}

// ─── Helper: draw rectangular walls with corners ────────────────────────────

function drawBox(
  tiles: Tile[][],
  x0: number, y0: number, x1: number, y1: number,
  wallTiles?: { v: Tile; h: Tile; tl: Tile; tr: Tile; bl: Tile; br: Tile },
): void {
  const wt = wallTiles ?? {
    v: TILES.wallV, h: TILES.wallH,
    tl: TILES.wallTL, tr: TILES.wallTR, bl: TILES.wallBL, br: TILES.wallBR,
  };
  for (let x = x0; x <= x1; x++) {
    tiles[y0]![x] = { ...wt.h };
    tiles[y1]![x] = { ...wt.h };
  }
  for (let y = y0; y <= y1; y++) {
    tiles[y]![x0] = { ...wt.v };
    tiles[y]![x1] = { ...wt.v };
  }
  tiles[y0]![x0] = { ...wt.tl };
  tiles[y0]![x1] = { ...wt.tr };
  tiles[y1]![x0] = { ...wt.bl };
  tiles[y1]![x1] = { ...wt.br };
}

// ─── Helper: safe tile set ──────────────────────────────────────────────────

function setTile(tiles: Tile[][], x: number, y: number, t: Tile): void {
  if (y >= 0 && y < PLOT_H && x >= 0 && x < PLOT_W) {
    tiles[y]![x] = { ...t };
  }
}

// ─── Park plot ──────────────────────────────────────────────────────────────

export function generateParkPlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.grass);

  // Paths through middle
  const midY = Math.floor(PLOT_H / 2);
  const midX = Math.floor(PLOT_W / 2);
  for (let x = 0; x < PLOT_W; x++) tiles[midY]![x] = { ...TILES.sidewalk };
  for (let y = 0; y < PLOT_H; y++) tiles[y]![midX] = { ...TILES.sidewalk };

  // Trees
  for (let i = 0; i < 5; i++) {
    const x = rng.int(0, PLOT_W - 1);
    const y = rng.int(0, PLOT_H - 1);
    if (tiles[y]![x]!.glyph === TILES.grass.glyph) {
      tiles[y]![x] = { ...TILES.tree };
    }
  }

  // Bench near center
  if (rng.chance(0.6)) setTile(tiles, midX + 1, midY + 1, TILES.parkBench);

  // Fountain
  if (rng.chance(0.3)) setTile(tiles, midX, midY - 1, TILES.fountain);

  return tiles;
}

// ─── Plaza plot ─────────────────────────────────────────────────────────────

export function generatePlazaPlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.carpet);

  const midX = Math.floor(PLOT_W / 2);
  const midY = Math.floor(PLOT_H / 2);

  // Welcome terminal in center
  tiles[midY]![midX] = {
    glyph: "#",
    fg: "\x1b[1m\x1b[96m",
    bg: "\x1b[48;5;52m",
    walkable: false,
    interactable: true,
    interactType: "terminal",
    name: "Welcome Terminal",
  };

  // Benches
  if (midY + 2 < PLOT_H) {
    setTile(tiles, midX - 2, midY + 2, TILES.bench);
    setTile(tiles, midX + 2, midY + 2, TILES.bench);
  }

  // Plants in corners
  setTile(tiles, 1, 1, TILES.plant);
  setTile(tiles, PLOT_W - 2, 1, TILES.plant);
  setTile(tiles, 1, PLOT_H - 2, TILES.plant);
  setTile(tiles, PLOT_W - 2, PLOT_H - 2, TILES.plant);

  void rng;
  return tiles;
}

// ─── Market plot (open-air stalls) ──────────────────────────────────────────

export function generateMarketPlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.marketGround);

  // 2-3 stall islands
  const numStalls = rng.int(2, 3);
  const stallPositions = [
    { x: 1, y: 1 },
    { x: 7, y: 1 },
    { x: 1, y: 5 },
    { x: 7, y: 5 },
  ];
  rng.shuffle(stallPositions);

  for (let i = 0; i < numStalls; i++) {
    const sp = stallPositions[i]!;
    // Stall frame: 4x3 with posts at corners, counter in front
    setTile(tiles, sp.x, sp.y, TILES.stallPost);
    setTile(tiles, sp.x + 3, sp.y, TILES.stallPost);
    // Awning across top
    for (let ax = sp.x + 1; ax <= sp.x + 2; ax++) {
      setTile(tiles, ax, sp.y, TILES.awning);
    }
    // Counter
    for (let cx = sp.x; cx <= sp.x + 3; cx++) {
      setTile(tiles, cx, sp.y + 1, TILES.stallCounter);
    }
    // Goods behind counter
    setTile(tiles, sp.x, sp.y + 2, rng.chance(0.5) ? TILES.barrel : TILES.crate);
    setTile(tiles, sp.x + 1, sp.y + 2, rng.chance(0.5) ? TILES.crate : TILES.barrel);
  }

  // Scatter a few decorations
  if (rng.chance(0.5)) setTile(tiles, rng.int(0, PLOT_W - 1), PLOT_H - 1, TILES.trashCan);
  if (rng.chance(0.5)) setTile(tiles, rng.int(0, PLOT_W - 1), PLOT_H - 2, TILES.barrel);

  return tiles;
}

// ─── Cafe plot (L-shaped indoor/outdoor) ────────────────────────────────────

export function generateCafePlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.patio);

  // Indoor section: upper-left L-shape
  // Pick which corner to cut for the L
  const cutCorner = rng.int(0, 3); // 0=BR, 1=BL, 2=TR, 3=TL
  const indoorW = rng.int(7, 9);
  const indoorH = rng.int(6, 8);
  const cutW = rng.int(3, 5);
  const cutH = rng.int(3, 4);

  // Fill indoor floor and determine wall mask
  for (let y = 0; y < PLOT_H; y++) {
    for (let x = 0; x < PLOT_W; x++) {
      let inside = x < indoorW && y < indoorH;
      // Cut the corner
      if (cutCorner === 0 && x >= indoorW - cutW && y >= indoorH - cutH) inside = false;
      if (cutCorner === 1 && x < cutW && y >= indoorH - cutH) inside = false;
      if (cutCorner === 2 && x >= indoorW - cutW && y < cutH) inside = false;
      if (cutCorner === 3 && x < cutW && y < cutH) inside = false;

      if (inside) {
        tiles[y]![x] = { ...TILES.cafeFloor };
      }
    }
  }

  // Draw walls around the indoor region using mask boundary detection
  for (let y = 0; y < PLOT_H; y++) {
    for (let x = 0; x < PLOT_W; x++) {
      if (tiles[y]![x]!.bg !== TILES.cafeFloor.bg) continue;
      // Check if this is an edge tile (adjacent to non-indoor)
      const isEdge =
        x === 0 || y === 0 || x === PLOT_W - 1 || y === PLOT_H - 1 ||
        tiles[y - 1]?.[x]?.bg !== TILES.cafeFloor.bg ||
        tiles[y + 1]?.[x]?.bg !== TILES.cafeFloor.bg ||
        tiles[y]![x - 1]?.bg !== TILES.cafeFloor.bg ||
        tiles[y]![x + 1]?.bg !== TILES.cafeFloor.bg;

      if (isEdge) {
        tiles[y]![x] = { ...TILES.wallH };
      }
    }
  }

  // Place doors: one facing street (top or left edge) and one to patio
  const doorX = Math.min(Math.floor(indoorW / 2), PLOT_W - 1);
  setTile(tiles, doorX, 0, TILES.doorOpen);
  // Door to patio area
  if (cutCorner === 0) {
    setTile(tiles, indoorW - cutW - 1, indoorH - 1, TILES.doorOpen);
  } else if (cutCorner === 1) {
    setTile(tiles, cutW, indoorH - 1, TILES.doorOpen);
  } else {
    setTile(tiles, doorX, indoorH - 1, TILES.doorOpen);
  }
  // Left wall door
  const leftDoorY = Math.min(Math.floor(indoorH / 2), PLOT_H - 1);
  if (leftDoorY > 0 && leftDoorY < indoorH - 1) {
    setTile(tiles, 0, leftDoorY, TILES.doorOpen);
  }

  // Interior furniture
  setTile(tiles, 1, 1, TILES.espressoMachine);
  setTile(tiles, 2, 1, TILES.chalkboard);
  if (indoorW > 4) setTile(tiles, 3, 1, TILES.coffeeMachine);

  // Indoor seating
  setTile(tiles, 1, 3, TILES.cafeTable);
  setTile(tiles, 2, 3, TILES.cafeChair);
  if (indoorW > 5) {
    setTile(tiles, 4, 3, TILES.cafeTable);
    setTile(tiles, 5, 3, TILES.cafeChair);
  }

  // Outdoor patio furniture
  const patioY = Math.min(indoorH + 1, PLOT_H - 2);
  for (let px = 1; px < PLOT_W - 1; px += 3) {
    if (patioY < PLOT_H - 1) {
      setTile(tiles, px, patioY, TILES.cafeTable);
      setTile(tiles, px + 1, patioY, TILES.cafeChair);
    }
  }
  // Planters as dividers
  for (let py = indoorH; py < PLOT_H; py += 2) {
    if (py < PLOT_H) setTile(tiles, PLOT_W - 1, py, TILES.planter);
  }

  return tiles;
}

// ─── Arcade plot (rectangle, neon themed) ───────────────────────────────────

export function generateArcadePlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.sidewalk);

  // Vary arcade footprint
  const bw = rng.int(8, PLOT_W);
  const bh = rng.int(7, PLOT_H);
  const bx = rng.int(0, PLOT_W - bw);
  const by = rng.int(0, PLOT_H - bh);

  // Fill interior with neon floor
  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      tiles[y]![x] = { ...TILES.arcadeFloor };
    }
  }

  // Walls
  drawBox(tiles, bx, by, bx + bw - 1, by + bh - 1, {
    v: TILES.arcadeWallV, h: TILES.arcadeWallH,
    tl: TILES.arcadeWallH, tr: TILES.arcadeWallH,
    bl: TILES.arcadeWallH, br: TILES.arcadeWallH,
  });

  // Doors
  setTile(tiles, bx + Math.floor(bw / 2), by, TILES.doorOpen);
  setTile(tiles, bx, by + Math.floor(bh / 2), TILES.doorOpen);

  // Neon signs on walls
  setTile(tiles, bx + 2, by, TILES.neonSign);
  if (bw > 6) setTile(tiles, bx + bw - 3, by, TILES.neonSign);

  // Arcade cabinets along right wall
  for (let y = by + 2; y < by + bh - 2; y += 2) {
    setTile(tiles, bx + bw - 2, y, TILES.arcadeCabinet);
  }
  // Cabinets along bottom wall
  for (let x = bx + 2; x < bx + bw - 2; x += 3) {
    setTile(tiles, x, by + bh - 2, TILES.arcadeCabinet);
  }

  // Bar counter
  for (let x = bx + 1; x < bx + Math.min(5, bw - 1); x++) {
    setTile(tiles, x, by + 2, TILES.barCounter);
  }
  setTile(tiles, bx + 2, by + 3, TILES.barStool);
  if (bw > 5) setTile(tiles, bx + 4, by + 3, TILES.barStool);

  // Jukebox
  setTile(tiles, bx + 1, by + bh - 2, TILES.jukebox);

  return tiles;
}

// ─── Suburb plot (small house in yard) ──────────────────────────────────────

export function generateSuburbPlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.yardGrass);

  // Fence around perimeter
  for (let x = 0; x < PLOT_W; x++) {
    tiles[0]![x] = { ...TILES.fenceH };
    tiles[PLOT_H - 1]![x] = { ...TILES.fenceH };
  }
  for (let y = 0; y < PLOT_H; y++) {
    tiles[y]![0] = { ...TILES.fenceV };
    tiles[y]![PLOT_W - 1] = { ...TILES.fenceV };
  }
  tiles[0]![0] = { ...TILES.fencePost };
  tiles[0]![PLOT_W - 1] = { ...TILES.fencePost };
  tiles[PLOT_H - 1]![0] = { ...TILES.fencePost };
  tiles[PLOT_H - 1]![PLOT_W - 1] = { ...TILES.fencePost };

  // Gate on top (street-facing) and left
  const gateX = Math.floor(PLOT_W / 2);
  tiles[0]![gateX] = { ...TILES.fenceGate };
  tiles[Math.floor(PLOT_H / 2)]![0] = { ...TILES.fenceGate };

  // Small house: variable size and position
  const houseW = rng.int(5, 7);
  const houseH = rng.int(4, 5);
  const houseX = rng.int(1, PLOT_W - houseW - 1);
  const houseY = rng.int(2, PLOT_H - houseH - 1);

  // House walls
  const hwt = {
    v: TILES.houseWallV, h: TILES.houseWallH,
    tl: TILES.houseCorner, tr: TILES.houseCorner,
    bl: TILES.houseCorner, br: TILES.houseCorner,
  };
  drawBox(tiles, houseX, houseY, houseX + houseW - 1, houseY + houseH - 1, hwt);

  // House interior
  for (let y = houseY + 1; y < houseY + houseH - 1; y++) {
    for (let x = houseX + 1; x < houseX + houseW - 1; x++) {
      tiles[y]![x] = { ...TILES.houseFloor };
    }
  }

  // Window
  setTile(tiles, houseX + Math.floor(houseW / 2), houseY, TILES.houseWindow);

  // Door facing yard
  const doorSide = rng.int(0, 1); // 0=bottom, 1=left or right
  if (doorSide === 0) {
    setTile(tiles, houseX + Math.floor(houseW / 2), houseY + houseH - 1, TILES.houseDoor);
  } else {
    setTile(tiles, houseX, houseY + Math.floor(houseH / 2), TILES.houseDoor);
  }

  // Porch in front of door
  if (doorSide === 0 && houseY + houseH < PLOT_H - 1) {
    for (let px = houseX; px < houseX + houseW; px++) {
      setTile(tiles, px, houseY + houseH, TILES.porch);
    }
  }

  // Yard decorations
  if (rng.chance(0.7)) {
    // Mailbox near gate
    setTile(tiles, gateX + 1, 1, TILES.residentialMailbox);
  }
  // Trees in yard
  for (let i = 0; i < rng.int(1, 3); i++) {
    const tx = rng.int(1, PLOT_W - 2);
    const ty = rng.int(1, PLOT_H - 2);
    if (tiles[ty]![tx]!.glyph === TILES.yardGrass.glyph) {
      tiles[ty]![tx] = { ...TILES.tree };
    }
  }

  return tiles;
}

// ─── Apartment plot (rectangular, subdivided units) ─────────────────────────

export function generateApartmentPlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.sidewalk);

  // Vary apartment footprint
  const bw = rng.int(8, PLOT_W);
  const bh = rng.int(7, PLOT_H);
  const bx = rng.int(0, PLOT_W - bw);
  const by = rng.int(0, PLOT_H - bh);

  // Fill interior
  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      tiles[y]![x] = { ...TILES.floor };
    }
  }

  // Outer walls
  drawBox(tiles, bx, by, bx + bw - 1, by + bh - 1);

  // Doors
  setTile(tiles, bx + Math.floor(bw / 2), by, TILES.doorOpen);
  setTile(tiles, bx, by + Math.floor(bh / 2), TILES.doorOpen);

  // Split into 2-3 horizontal units
  const numUnits = rng.int(2, 3);
  const unitH = Math.floor((bh - 2) / numUnits);

  for (let u = 1; u < numUnits; u++) {
    const divY = by + u * unitH + 1;
    if (divY < by + bh - 1) {
      for (let x = bx + 1; x < bx + bw - 1; x++) {
        tiles[divY]![x] = { ...TILES.aptDivider };
      }
      const divDoorX = bx + rng.int(2, bw - 3);
      tiles[divY]![divDoorX] = { ...TILES.doorOpen };
    }
  }

  // Furnish each unit
  for (let u = 0; u < numUnits; u++) {
    const uy = by + u * unitH + 1 + (u > 0 ? 1 : 0);
    const uh = unitH - (u > 0 ? 1 : 0);
    if (uy + 1 >= by + bh - 1) continue;

    if (u === numUnits - 1 && rng.chance(0.4)) {
      setTile(tiles, bx + 1, uy, TILES.laundryMachine);
      if (bw > 4) setTile(tiles, bx + 2, uy, TILES.laundryMachine);
    } else {
      setTile(tiles, bx + 1, uy, TILES.bed);
      setTile(tiles, bx + 3, uy, TILES.kitchenette);
      if (uh > 2 && uy + 1 < by + bh - 1) {
        setTile(tiles, bx + 1, uy + 1, TILES.chair);
        setTile(tiles, bx + 2, uy + 1, TILES.table);
      }
    }
  }

  // Stairs
  setTile(tiles, bx + bw - 2, by + bh - 2, TILES.stairsUp);

  return tiles;
}

// ─── Slums plot (jagged walls, broken interior) ─────────────────────────────

export function generateSlumsPlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.slumsFloor);

  // Irregular walls: place walls but randomly omit 20-40%
  const wallChance = rng.next() * 0.2 + 0.6; // 0.6-0.8 chance per wall tile

  for (let x = 0; x < PLOT_W; x++) {
    if (rng.chance(wallChance)) tiles[0]![x] = { ...TILES.wallH };
    else tiles[0]![x] = { ...TILES.brokenWall };
    if (rng.chance(wallChance)) tiles[PLOT_H - 1]![x] = { ...TILES.wallH };
    else tiles[PLOT_H - 1]![x] = { ...TILES.brokenWall };
  }
  for (let y = 1; y < PLOT_H - 1; y++) {
    if (rng.chance(wallChance)) tiles[y]![0] = { ...TILES.wallV };
    else tiles[y]![0] = { ...TILES.brokenWall };
    if (rng.chance(wallChance)) tiles[y]![PLOT_W - 1] = { ...TILES.wallV };
    else tiles[y]![PLOT_W - 1] = { ...TILES.brokenWall };
  }

  // Tarp patches
  for (let i = 0; i < rng.int(2, 4); i++) {
    const tx = rng.int(1, PLOT_W - 3);
    const ty = rng.int(1, PLOT_H - 3);
    setTile(tiles, tx, ty, TILES.tarp);
    setTile(tiles, tx + 1, ty, TILES.tarp);
  }

  // Campfire
  if (rng.chance(0.6)) {
    const cx = rng.int(3, PLOT_W - 4);
    const cy = rng.int(3, PLOT_H - 3);
    setTile(tiles, cx, cy, TILES.campfire);
    // Mattresses around campfire
    setTile(tiles, cx - 1, cy, TILES.mattress);
    setTile(tiles, cx + 1, cy, TILES.mattress);
  }

  // Scattered broken furniture
  for (let i = 0; i < rng.int(2, 5); i++) {
    const fx = rng.int(1, PLOT_W - 2);
    const fy = rng.int(1, PLOT_H - 2);
    if (tiles[fy]![fx]!.glyph === TILES.slumsFloor.glyph) {
      const item = rng.pick([TILES.brokenDesk, TILES.crate, TILES.rubble, TILES.cobweb]);
      tiles[fy]![fx] = { ...item };
    }
  }

  // Rubble in corners
  setTile(tiles, 1, 1, TILES.rubble);
  setTile(tiles, PLOT_W - 2, PLOT_H - 2, TILES.rubble);

  return tiles;
}

// ─── Warehouse plot (U-shaped, open loading dock) ───────────────────────────

export function generateWarehousePlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.sidewalk);

  // Vary warehouse footprint
  const bw = rng.int(8, PLOT_W);
  const bh = rng.int(7, PLOT_H);
  const bx = rng.int(0, PLOT_W - bw);
  const by = rng.int(0, PLOT_H - bh);

  // Fill with warehouse floor
  for (let y = by; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      tiles[y]![x] = { ...TILES.warehouseFloor };
    }
  }

  // U-shape: walls on top, left, right. Bottom is open (loading dock)
  for (let x = bx; x < bx + bw; x++) {
    tiles[by]![x] = { ...TILES.wallH };
  }
  const wallBottom = by + bh - 2; // Leave bottom 2 rows open
  for (let y = by; y <= wallBottom; y++) {
    tiles[y]![bx] = { ...TILES.wallV };
    tiles[y]![bx + bw - 1] = { ...TILES.wallV };
  }
  tiles[by]![bx] = { ...TILES.wallTL };
  tiles[by]![bx + bw - 1] = { ...TILES.wallTR };

  // Roll doors at wall ends
  setTile(tiles, bx, wallBottom, TILES.rollDoor);
  setTile(tiles, bx + bw - 1, wallBottom, TILES.rollDoor);

  // Door on top wall
  setTile(tiles, bx + Math.floor(bw / 2), by, TILES.doorOpen);

  // Interior: rows of pallet racks
  for (let x = bx + 2; x < bx + bw - 2; x += 3) {
    for (let y = by + 2; y < wallBottom - 1; y += 2) {
      setTile(tiles, x, y, TILES.palletRack);
    }
  }

  // Crates scattered
  for (let i = 0; i < rng.int(2, 4); i++) {
    const cx = rng.int(bx + 1, bx + bw - 2);
    const cy = rng.int(by + 1, wallBottom - 1);
    if (tiles[cy]![cx]!.glyph === TILES.warehouseFloor.glyph) {
      tiles[cy]![cx] = { ...TILES.crate };
    }
  }

  // Loading dock area (bottom rows)
  for (let y = wallBottom + 1; y < by + bh; y++) {
    for (let x = bx; x < bx + bw; x++) {
      tiles[y]![x] = { ...TILES.loadingDock };
    }
  }
  // Forklift
  setTile(tiles, bx + rng.int(2, bw - 3), by + bh - 1, TILES.forklift);

  return tiles;
}

// ─── Construction plot (incomplete building) ────────────────────────────────

export function generateConstructionPlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.dirtFloor);

  // Partial walls: 40-70% complete
  const completeness = rng.next() * 0.3 + 0.4;

  for (let x = 0; x < PLOT_W; x++) {
    if (rng.chance(completeness)) tiles[0]![x] = { ...TILES.wallH };
    else setTile(tiles, x, 0, TILES.scaffolding);
    if (rng.chance(completeness * 0.7)) tiles[PLOT_H - 1]![x] = { ...TILES.wallH };
    else setTile(tiles, x, PLOT_H - 1, TILES.scaffolding);
  }
  for (let y = 1; y < PLOT_H - 1; y++) {
    if (rng.chance(completeness)) tiles[y]![0] = { ...TILES.wallV };
    else setTile(tiles, 0, y, TILES.scaffolding);
    if (rng.chance(completeness * 0.7)) tiles[y]![PLOT_W - 1] = { ...TILES.wallV };
    else setTile(tiles, PLOT_W - 1, y, TILES.scaffolding);
  }

  // Partial interior wall (one incomplete room)
  if (rng.chance(0.6)) {
    const splitX = rng.int(4, PLOT_W - 4);
    const wallEnd = rng.int(3, PLOT_H - 3);
    for (let y = 1; y < wallEnd; y++) {
      if (rng.chance(0.7)) {
        setTile(tiles, splitX, y, TILES.partialWall);
      }
    }
  }

  // Traffic cones
  for (let i = 0; i < rng.int(2, 4); i++) {
    const cx = rng.int(1, PLOT_W - 2);
    const cy = rng.int(1, PLOT_H - 2);
    if (tiles[cy]![cx]!.glyph === TILES.dirtFloor.glyph) {
      tiles[cy]![cx] = { ...TILES.cone };
    }
  }

  // Rebar scattered
  for (let i = 0; i < rng.int(1, 3); i++) {
    const rx = rng.int(1, PLOT_W - 2);
    const ry = rng.int(1, PLOT_H - 2);
    if (tiles[ry]![rx]!.glyph === TILES.dirtFloor.glyph) {
      tiles[ry]![rx] = { ...TILES.rebar };
    }
  }

  // Blueprint table
  setTile(tiles, rng.int(2, PLOT_W - 3), rng.int(2, PLOT_H - 3), TILES.blueprintTable);

  // Crates of materials
  setTile(tiles, 1, 1, TILES.crate);
  if (rng.chance(0.5)) setTile(tiles, 2, 1, TILES.crate);

  return tiles;
}

// ─── Garden plot (organic paths, flower clusters) ───────────────────────────

export function generateGardenPlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles = fillPlot(TILES.grass);

  // Winding path: random walk from left edge toward right
  let pathY = rng.int(2, PLOT_H - 3);
  for (let x = 0; x < PLOT_W; x++) {
    tiles[pathY]![x] = { ...TILES.sidewalk };
    // Jitter the path up or down
    if (rng.chance(0.4)) pathY = Math.max(1, Math.min(PLOT_H - 2, pathY + rng.pick([-1, 1])));
  }

  // Cross path from top to bottom
  let pathX = rng.int(3, PLOT_W - 4);
  for (let y = 0; y < PLOT_H; y++) {
    tiles[y]![pathX] = { ...TILES.sidewalk };
    if (rng.chance(0.3)) pathX = Math.max(1, Math.min(PLOT_W - 2, pathX + rng.pick([-1, 1])));
  }

  // Flower clusters (organic blobs)
  const flowerTypes = [TILES.flowerRed, TILES.flowerYellow, TILES.flowerBlue, TILES.flowerMagenta];
  for (let i = 0; i < rng.int(3, 5); i++) {
    const cx = rng.int(1, PLOT_W - 2);
    const cy = rng.int(1, PLOT_H - 2);
    const flower = rng.pick(flowerTypes);
    // Place center and spread to neighbors
    if (tiles[cy]![cx]!.glyph === TILES.grass.glyph) {
      tiles[cy]![cx] = { ...flower };
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && nx < PLOT_W && ny >= 0 && ny < PLOT_H &&
            tiles[ny]![nx]!.glyph === TILES.grass.glyph && rng.chance(0.4)) {
          tiles[ny]![nx] = { ...flower };
        }
      }
    }
  }

  // Small greenhouse (3x3) in a corner
  if (rng.chance(0.5)) {
    const gx = rng.chance(0.5) ? 1 : PLOT_W - 4;
    const gy = rng.chance(0.5) ? 1 : PLOT_H - 4;
    // Greenhouse walls (glass)
    for (let x = gx; x < gx + 3; x++) {
      setTile(tiles, x, gy, TILES.greenhouseWall);
      setTile(tiles, x, gy + 2, TILES.greenhouseWall);
    }
    setTile(tiles, gx, gy + 1, TILES.greenhouseWall);
    setTile(tiles, gx + 2, gy + 1, TILES.greenhouseWall);
    // Interior
    setTile(tiles, gx + 1, gy + 1, TILES.greenhouseFloor);
    // Door
    setTile(tiles, gx + 1, gy + 2, TILES.doorOpen);
  }

  // Trellis
  for (let i = 0; i < rng.int(1, 2); i++) {
    const tx = rng.int(1, PLOT_W - 2);
    const ty = rng.int(1, PLOT_H - 2);
    if (tiles[ty]![tx]!.glyph === TILES.grass.glyph) {
      tiles[ty]![tx] = { ...TILES.trellis };
    }
  }

  // Compost bin and watering can
  if (rng.chance(0.6)) {
    const cx = rng.int(1, PLOT_W - 2);
    const cy = rng.int(1, PLOT_H - 2);
    if (tiles[cy]![cx]!.glyph === TILES.grass.glyph) setTile(tiles, cx, cy, TILES.compostBin);
  }
  if (rng.chance(0.5)) {
    const wx = rng.int(1, PLOT_W - 2);
    const wy = rng.int(1, PLOT_H - 2);
    if (tiles[wy]![wx]!.glyph === TILES.grass.glyph) setTile(tiles, wx, wy, TILES.wateringCan);
  }

  // Trees (fewer than park, more cultivated)
  for (let i = 0; i < rng.int(1, 3); i++) {
    const tx = rng.int(0, PLOT_W - 1);
    const ty = rng.int(0, PLOT_H - 1);
    if (tiles[ty]![tx]!.glyph === TILES.grass.glyph) tiles[ty]![tx] = { ...TILES.tree };
  }

  return tiles;
}

// ─── Plot dispatcher ────────────────────────────────────────────────────────

export function generatePlotForBiome(biome: ChunkBiome, seed: number): Tile[][] {
  switch (biome) {
    case "plaza": return generatePlazaPlot(seed);
    case "park": return generateParkPlot(seed);
    case "market": return generateMarketPlot(seed);
    case "cafe": return generateCafePlot(seed);
    case "arcade": return generateArcadePlot(seed);
    case "suburb": return generateSuburbPlot(seed);
    case "apartment": return generateApartmentPlot(seed);
    case "slums": return generateSlumsPlot(seed);
    case "warehouse": return generateWarehousePlot(seed);
    case "construction": return generateConstructionPlot(seed);
    case "garden": return generateGardenPlot(seed);
    case "building":
    default: return generateSmallBuilding(seed);
  }
}
