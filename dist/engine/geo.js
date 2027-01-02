// Spatial queries over a decoded city map. Works without a DOM, so the same
// code runs on the main thread, in the world worker and in Node tests.
// Units: 1.5 map units = 1 metre. Map x is world x, map y is world z.

export const S = 1 / 1.5;
export const ROAD_WIDTHS = {
  motorway: 29, motorway_link: 18, trunk: 28, trunk_link: 18, primary: 26, secondary: 23, tertiary: 21,
  residential: 18, unclassified: 18, living_street: 15, service: 12,
  pedestrian: 12, footway: 6, path: 5, cycleway: 7, steps: 5,
};
const WALK_ONLY = new Set(['footway', 'path', 'cycleway', 'steps', 'pedestrian']);

export function bounds(p) {
  let x = Infinity, y = Infinity, r = -Infinity, b = -Infinity;
  for (let i = 0; i < p.length; i++) {
    const q = p[i];
    if (q[0] < x) x = q[0];
    if (q[0] > r) r = q[0];
    if (q[1] < y) y = q[1];
    if (q[1] > b) b = q[1];
  }
  return { x, y, r, b };
}

export function inside(p, x, y) {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

// Uniform grid of item lists, clamped to the map.
function grid(W, H, size) {
  const cols = Math.ceil(W / size) + 1, rows = Math.ceil(H / size) + 1;
  const cells = new Array(cols * rows);
  const cx = (v) => Math.max(0, Math.min(cols - 1, Math.floor(v / size)));
  const cy = (v) => Math.max(0, Math.min(rows - 1, Math.floor(v / size)));
  return {
    size, cols, rows, cells, cx, cy,
    add(item, box, m = 0) {
      if (box.r + m < 0 || box.b + m < 0 || box.x - m > W || box.y - m > H) return;
      for (let j = cy(box.y - m); j <= cy(box.b + m); j++) for (let i = cx(box.x - m); i <= cx(box.r + m); i++) {
        const k = j * cols + i;
        (cells[k] || (cells[k] = [])).push(item);
      }
    },
    at(x, y) { return cells[cy(y) * cols + cx(x)]; },
  };
}

// Large water polygons are indexed by horizontal bands for fast lookups.
function waterShape(w) {
  const p = w.p, band = 24, top = w.box.y;
  const n = Math.max(1, Math.ceil((w.box.b - top) / band) + 1);
  const bands = Array.from({ length: n }, () => []);
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const lo = Math.floor((Math.min(p[i][1], p[j][1]) - top) / band), hi = Math.floor((Math.max(p[i][1], p[j][1]) - top) / band);
    for (let k = lo; k <= hi; k++) bands[k].push(i);
  }
  w.contains = (x, y) => {
    const list = bands[Math.floor((y - top) / band)];
    let hit = false;
    for (let k = 0; k < list.length; k++) {
      const i = list[k], a = p[i], b = p[i ? i - 1 : p.length - 1];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  };
  return w;
}

function joinCoast(coast) {
  const parts = coast.map((p) => p.slice());
  const eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1;
  let joined = true;
  while (parts.length > 1 && joined) {
    joined = false;
    outer: for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      let a = parts[i];
      const b = parts[j];
      if (eq(a.at(-1), b[0])) a = a.concat(b.slice(1));
      else if (eq(b.at(-1), a[0])) a = b.concat(a.slice(1));
      else if (eq(a.at(-1), b.at(-1))) a = a.concat(b.reverse().slice(1));
      else if (eq(a[0], b[0])) a = b.reverse().concat(a.slice(1));
      else continue;
      parts[i] = a;
      parts.splice(j, 1);
      joined = true;
      break outer;
    }
  }
  // The sea lies west of these coastlines.
  return parts.map((p) => {
    const a = p.slice();
    if (a[0][1] > a.at(-1)[1]) a.reverse();
    a.push([-7000, a.at(-1)[1]], [-7000, a[0][1]]);
    return { p: a, coastPoints: p.length, box: bounds(a) };
  });
}

function project(x, y, r, hit) {
  const pts = r.p;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1];
    let t = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a[0] + dx * t, py = a[1] + dy * t, ox = px - x, oy = py - y, best = hit.distance;
    if (ox > best || ox < -best || oy > best || oy < -best) continue;
    const d = Math.hypot(ox, oy);
    if (d < best) { hit.distance = d; hit.x = px; hit.y = py; hit.dx = dx; hit.dy = dy; hit.r = r; }
  }
  return hit;
}
const roadDistance = (x, y, r) => project(x, y, r, { distance: Infinity }).distance;

export function createGeo(data, indices = null) {
  const W = data.width, H = data.height;
  const prep = (list) => (list || []).map((o) => ({ ...o, box: bounds(o.p) }));
  const roads = prep((data.roads || []).filter((r) => ROAD_WIDTHS[r.type]))
    .map((r) => Object.assign(r, { width: ROAD_WIDTHS[r.type], drive: !WALK_ONLY.has(r.type) }))
    .sort((a, b) => Number(a.layer) - Number(b.layer));
  roads.forEach((r, i) => { r.order = i; });
  const buildings = [], areas = prep(data.areas), streams = prep(data.streams);
  const waterAll = [...prep(data.water), ...joinCoast(data.coast || [])].map(waterShape);

  const blocks = grid(W, H, 48);
  function addBuildings(list, ids = null) {
    const added = prep(list);
    added.forEach((b, i) => {
      b.index = ids ? ids[i] : buildings.length;
      buildings.push(b);
      blocks.add(b, b.box, 0.01);
    });
    return added;
  }
  addBuildings(data.buildings, indices);

  // Water lookup with a per-cell cache for cells that contain no shoreline.
  const wcell = 16, wcols = Math.ceil(W / wcell), wrows = Math.ceil(H / wcell);
  const wstate = new Uint8Array(wcols * wrows);
  const wgrid = grid(W, H, 128);
  for (const w of waterAll) {
    wgrid.add(w, w.box);
    const p = w.p;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const x0 = Math.max(0, Math.floor((Math.min(p[i][0], p[j][0]) - 0.01) / wcell)), x1 = Math.min(wcols - 1, Math.floor((Math.max(p[i][0], p[j][0]) + 0.01) / wcell));
      const y0 = Math.max(0, Math.floor((Math.min(p[i][1], p[j][1]) - 0.01) / wcell)), y1 = Math.min(wrows - 1, Math.floor((Math.max(p[i][1], p[j][1]) + 0.01) / wcell));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) wstate[y * wcols + x] = 1;
    }
  }
  function inWater(x, y) {
    const k = Math.min(wrows - 1, Math.max(0, Math.floor(y / wcell))) * wcols + Math.min(wcols - 1, Math.max(0, Math.floor(x / wcell)));
    const s = wstate[k];
    if (s > 1) return s === 3;
    let wet = false;
    const list = wgrid.at(x, y);
    if (list) for (const w of list) {
      if (x >= w.box.x && x <= w.box.r && y >= w.box.y && y <= w.box.b && w.contains(x, y)) { wet = true; break; }
    }
    if (!s) wstate[k] = wet ? 3 : 2;
    return wet;
  }

  const tunnels = roads.filter((r) => r.tunnel !== 'no');
  const crossings = grid(W, H, 128);
  for (const r of roads) if (r.bridge !== 'no') crossings.add(r, r.box, 30);

  const REACH = 48, streets = grid(W, H, 128);
  for (const r of roads) streets.add(r, r.box, REACH);

  function scan(list, x, y, drive, named, limit) {
    const hit = { distance: Infinity };
    if (!list) return hit;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if ((drive && !r.drive) || (named && !r.name)) continue;
      const d = Math.min(limit, hit.distance), b = r.box;
      if (x < b.x - d || x > b.r + d || y < b.y - d || y > b.b + d) continue;
      project(x, y, r, hit);
    }
    return hit;
  }
  function nearestRoad(x, y, drive = false, named = false) {
    let hit = null;
    if (x >= 0 && y >= 0 && x < W && y < H) {
      hit = scan(streets.at(x, y), x, y, drive, named, REACH);
      if (hit.distance > REACH) hit = null;
    }
    hit ||= scan(roads, x, y, drive, named, Infinity);
    if (!hit.r) return hit;
    return { distance: hit.distance, x: hit.x, y: hit.y, angle: Math.atan2(hit.dy, hit.dx), r: hit.r };
  }

  function buildingAt(x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    const list = blocks.at(x, y);
    if (!list) return null;
    for (let i = 0; i < list.length; i++) {
      const b = list[i], o = b.box;
      if (x < o.x || x > o.r || y < o.y || y > o.b) continue;
      if (inside(b.p, x, y)) return b;
    }
    return null;
  }
  function inBuilding(x, y) {
    if (!buildingAt(x, y)) return false;
    for (const r of tunnels) if (roadDistance(x, y, r) < r.width / 2) return false;
    return true;
  }
  function blocked(x, y) {
    if (x < 20 || y < 20 || x > W - 20 || y > H - 20) return true;
    if (inBuilding(x, y)) return true;
    if (!inWater(x, y)) return false;
    const list = crossings.at(x, y);
    if (list) for (const r of list) {
      if (x > r.box.x - 30 && x < r.box.r + 30 && y > r.box.y - 30 && y < r.box.b + 30 && roadDistance(x, y, r) < r.width / 2 + 3) return false;
    }
    return true;
  }
  function safePoint(x, y) {
    if (!blocked(x, y)) return { x, y };
    const r = nearestRoad(x, y);
    if (!blocked(r.x, r.y)) return { x: r.x, y: r.y };
    for (let rad = 10; rad < 200; rad += 10) for (let a = 0; a < 6.3; a += 0.4) {
      const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (!blocked(px, py)) return { x: px, y: py };
    }
    return { x, y };
  }

  function routePoint(route, t) {
    const p = route.p;
    let cum = route.cum;
    if (!cum) {
      cum = route.cum = new Float64Array(p.length);
      for (let i = 1; i < p.length; i++) cum[i] = cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    }
    const total = cum[p.length - 1];
    if (!total) return { x: p[0][0], y: p[0][1], angle: 0 };
    const d = ((t % total) + total) % total;
    let lo = 0, hi = p.length - 2;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m + 1] < d) lo = m + 1; else hi = m; }
    const a = p[lo], b = p[lo + 1], f = (d - cum[lo]) / (cum[lo + 1] - cum[lo] || 1);
    return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }

  // Distance along a 2D ray (map units) to the first building wall.
  function wallHit(x, y, dx, dy, len) {
    let best = len;
    const ex = x + dx * len, ey = y + dy * len;
    const seen = new Set();
    for (let j = blocks.cy(Math.min(y, ey)); j <= blocks.cy(Math.max(y, ey)); j++) for (let i = blocks.cx(Math.min(x, ex)); i <= blocks.cx(Math.max(x, ex)); i++) {
      const list = blocks.cells[j * blocks.cols + i];
      if (!list) continue;
      for (const b of list) {
        if (seen.has(b)) continue;
        seen.add(b);
        const o = b.box;
        if (o.r < Math.min(x, ex) || o.x > Math.max(x, ex) || o.b < Math.min(y, ey) || o.y > Math.max(y, ey)) continue;
        const p = b.p;
        for (let k = 0, m = p.length - 1; k < p.length; m = k++) {
          const ax = p[m][0], ay = p[m][1], sx = p[k][0] - ax, sy = p[k][1] - ay;
          const den = dx * sy - dy * sx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((ax - x) * sy - (ay - y) * sx) / den, u = ((ax - x) * dy - (ay - y) * dx) / den;
          if (t >= 0 && t < best && u >= 0 && u <= 1) best = t;
        }
      }
    }
    return best;
  }

  const driving = roads.filter((r) => r.drive && !r.type.includes('motorway') && r.p.length > 1);
  return { W, H, roads, buildings, areas, waterAll, streams, driving, data, blocked, inBuilding, inWater, buildingAt, safePoint, nearestRoad, routePoint, wallHit, addBuildings };
}

// Resolve the landmark list for a city, exactly where earlier versions put them.
export function findPlaces(geo, config) {
  const source = (name) => {
    const options = (geo.data.pois || []).filter((p) => p.name === name && p.p[0] > 0 && p.p[0] < geo.W && p.p[1] > 0 && p.p[1] < geo.H);
    const p = options.find((o) => o.tags?.tourism) || options[0];
    if (p) return p.p;
    const b = geo.buildings.find((o) => o.name === name);
    if (b) return [(b.box.x + b.box.r) / 2, (b.box.y + b.box.b) / 2];
    const r = geo.roads.find((o) => o.name === name);
    return r ? r.p[Math.floor(r.p.length / 2)] : null;
  };
  return config.places.map(([name, desc]) => {
    const p = source(name);
    if (!p) return null;
    const safe = geo.safePoint(p[0], p[1]);
    return { name, desc, x: safe.x, y: safe.y };
  }).filter(Boolean);
}

export function spawnPoint(geo, config, places) {
  const downtown = places.find((p) => p.name === config.spawnPlace);
  const road = downtown && geo.nearestRoad(downtown.x, downtown.y, true);
  const at = geo.safePoint(...(road ? [road.x, road.y] : config.fallbackSpawn));
  return { x: at.x, y: at.y, heading: road ? Math.PI / 2 - road.angle : 2.4 };
}
