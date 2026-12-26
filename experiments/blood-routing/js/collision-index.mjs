// Opt in only for the static, straight-sided polygons in createGeography.
// Never cache a planner result or a final blocked answer: a bridge, tunnel
// or building can change that answer inside a single cell.
const CELL = 32;
const PAD = 1; // conservative margin for Path2D's float coordinates
const DRY = 0, UNKNOWN = 1, DEFER = 2;

export function indexCollisions(geo, hit = document.createElement('canvas').getContext('2d')) {
  const { W, H, buildings, waterAll } = geo;
  const cols = Math.ceil(W / CELL), rows = Math.ceil(H / CELL);
  const count = cols * rows;
  const water = new Uint8Array(count);
  const offsets = new Uint32Array(count + 1);

  // Clamp to the map, including long closing edges outside the coast.
  function cover(x, y, r, b, visit) {
    const left = Math.max(0, Math.floor((x - PAD) / CELL));
    const right = Math.min(cols - 1, Math.floor((r + PAD) / CELL));
    const top = Math.max(0, Math.floor((y - PAD) / CELL));
    const bottom = Math.min(rows - 1, Math.floor((b + PAD) / CELL));
    for (let j = top; j <= bottom; j++) {
      for (let i = left; i <= right; i++) visit(j * cols + i);
    }
  }

  // Two passes build compact per-cell lists. Fill backwards from cumulative
  // ends so offsets becomes the start of each cell's list.
  for (const { box } of buildings) {
    cover(box.x, box.y, box.r, box.b, cell => { offsets[cell]++; });
  }
  for (let i = 1; i <= count; i++) offsets[i] += offsets[i - 1];
  const ids = new Uint32Array(offsets[count]);
  buildings.forEach(({ box }, id) => {
    cover(box.x, box.y, box.r, box.b, cell => { ids[--offsets[cell]] = id; });
  });

  // Mark all bounding boxes before marking *any* edge. A second polygon
  // overlapping the first must never undo its boundary flag.
  for (const { box } of waterAll) {
    cover(box.x, box.y, box.r, box.b, cell => { water[cell] = UNKNOWN; });
  }
  function defer(cell) { water[cell] = DEFER; }
  for (const { p, box } of waterAll) {
    if (!p || p.length < 3 || !hit) {
      cover(box.x, box.y, box.r, box.b, defer);
      continue;
    }
    let [x, y] = p.at(-1);
    for (const [u, v] of p) {
      // The rectangle is a superset even for horizontal or diagonal edges.
      cover(Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v), defer);
      x = u;
      y = v;
    }
  }

  // Without a polygon boundary in a cell, water containment is constant
  // throughout it. Ask Canvas on first use. Wet cells still need the game's
  // point-specific bridge checks. Only dry cells can skip them.
  function classify(x, y) {
    for (const { path } of waterAll) {
      if (hit.isPointInPath(path, x, y)) return DEFER;
    }
    return DRY;
  }

  function blocked(x, y) {
    if (!(x >= 20 && y >= 20 && x <= W - 20 && y <= H - 20)) return geo.blocked(x, y);
    const cell = Math.floor(y / CELL) * cols + Math.floor(x / CELL);
    if (water[cell] === UNKNOWN) water[cell] = classify(x, y);
    if (water[cell] === DEFER) return geo.blocked(x, y);
    for (let j = offsets[cell]; j < offsets[cell + 1]; j++) {
      const b = buildings[ids[j]].box;
      if (x >= b.x - PAD && x <= b.r + PAD && y >= b.y - PAD && y <= b.b + PAD) {
        return geo.blocked(x, y);
      }
    }
    return false;
  }

  return {
    blocked,
    stats: { cellSize: CELL, cells: count, references: ids.length,
      bytes: water.byteLength + offsets.byteLength + ids.byteLength },
  };
}
