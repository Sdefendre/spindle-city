// Builds renderable city geometry in square chunks. Runs inside a worker.
import { S, inside } from './geo.js';
import { createMesh } from './mesh.js';
import { L, K, CHUNK, GROUND } from './layers.js';
import { addBuilding, addOpenBuilding } from './buildings.js';
import { network } from '../traffic-core.js';


function lcg(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }
const key = (cx, cz) => cx + ',' + cz;
const packProps = (c) => Object.fromEntries(Object.entries(c.props).map(([k, v]) => [k, Float32Array.from(v)]));

export function createCityGen(geo, cityId) {
  const chunks = new Map();
  const open = !!geo.data.upper;
  const chunk = (x, z) => {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), k = key(cx, cz);
    let c = chunks.get(k);
    if (!c) chunks.set(k, (c = { key: k, cx, cz, x: (cx + 0.5) * CHUNK, z: (cz + 0.5) * CHUNK, buildings: [], upper: [], segs: [], areas: [], marks: [], props: {}, wires: [], built: false }));
    return c;
  };
  const addBuildings = (list) => {
    const touched = new Set();
    for (const b of list) { const c = chunk((b.box.x + b.box.r) * S / 2, (b.box.y + b.box.b) * S / 2); c.buildings.push(b); c.built = false; touched.add(c); }
    return touched;
  };
  addBuildings(geo.buildings);
  (geo.data.upper || []).forEach((b, i) => { if (b.p.length) chunk(b.p[0][0] * S, b.p[0][1] * S).upper.push([b, 10000 + i]); });
  for (const a of geo.areas) chunk((a.box.x + a.box.r) * S / 2, (a.box.y + a.box.b) * S / 2).areas.push(a);

  // Road segments, split so no piece is much longer than a chunk.
  const curbed = new Set();
  for (const r of geo.roads) {
    if (r.drive && r.name && r.type !== 'service') curbed.add(r);
    for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i - 1], b = r.p[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!len) continue;
      // Round off joints only where the road bends or ends.
      const bend = (j) => {
        if (j <= 0 || j >= r.p.length - 1) return 2;
        const p0 = r.p[j - 1], p1 = r.p[j], p2 = r.p[j + 1];
        const ux = p1[0] - p0[0], uy = p1[1] - p0[1], vx = p2[0] - p1[0], vy = p2[1] - p1[1];
        const cos = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1);
        return cos < 0.97 ? 1 : 0;
      };
      const ja = bend(i - 1), jb = i === r.p.length - 1 ? 2 : 0;
      const n = Math.ceil(len * S / 120);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const ax = (a[0] + (b[0] - a[0]) * t0) * S, az = (a[1] + (b[1] - a[1]) * t0) * S, bx = (a[0] + (b[0] - a[0]) * t1) * S, bz = (a[1] + (b[1] - a[1]) * t1) * S;
        chunk((ax + bx) / 2, (az + bz) / 2).segs.push({ r, ax, az, bx, bz, first: k === 0, last: k === n - 1, len, ja: k === 0 ? ja : 0, jb: k === n - 1 ? jb : 0 });
      }
    }
  }

  // Places street furniture. `region(x, z)` limits placement to the part of
  // the map whose buildings are loaded; a later call fills in the rest.
  let marksDone = false;
  function layout(region = () => true) {
    const colliders = [], lamps = [], signs = [], touched = new Set(), rewired = new Set();
    const prop = (type, x, z, yaw = 0, s = 1) => {
      if (!region(x, z)) return false;
      const c = chunk(x, z); (c.props[type] ||= []).push(x, z, yaw, s); touched.add(c);
      return true;
    };
    const solid = (type, x, z, yaw, s, radius, kind) => { if (prop(type, x, z, yaw, s)) colliders.push(kind ? { x, z, radius, kind } : { x, z, radius }); };
    const rand = lcg(913), poles = [];
    geo.roads.forEach((r, i) => {
      if (!r.drive || !r.name || r.type === 'service' || i % 2) return;
      const segLen = Math.hypot(r.p.at(-1)[0] - r.p[0][0], r.p.at(-1)[1] - r.p[0][1]);
      const count = Math.min(4, Math.max(1, Math.floor(segLen / 58)));
      for (let k = 0; k < count; k++) {
        const p = geo.routePoint(r, 18 + k * 56);
        if (p.x < 20 || p.y < 20 || p.x > geo.W - 20 || p.y > geo.H - 20) continue;
        const side = k % 2 === 0 ? 1 : -1, off = (r.width / 2 + 1.8) * S;
        const x = p.x * S - Math.sin(p.angle) * off * side, z = p.y * S + Math.cos(p.angle) * off * side;
        if (geo.blocked(x / S, z / S)) continue;
        const ax = Math.sin(p.angle) * side, az = -Math.cos(p.angle) * side;
        const historic = /^(South Main|North Main|Purchase|Union|William|Water|Pleasant|Bedford|Spring) Street$/i.test(r.name) || i % 10 === 0;
        poles.push({ x, z });
        if (!region(x, z)) continue;
        solid(historic ? 'post' : 'lamp', x, z, Math.atan2(ax, az), 1, 0.08, 'lamp post');
        lamps.push(historic ? x : x + ax * 2.05, historic ? 4.4 : 5.85, historic ? z : z + az * 2.05);
      }
    });
    const trees = [];
    if (geo.data.trees) for (const [x, z, s] of geo.data.trees) trees.push([x, z, s]);
    else {
      const poleGrid = new Map();
      for (const p of poles) { const k = key(Math.floor(p.x / 8), Math.floor(p.z / 8)); (poleGrid.get(k) || poleGrid.set(k, []).get(k)).push(p); }
      const clear = (mx, my) => {
        const rad = 3.2;
        if (geo.blocked(mx, my) || geo.blocked(mx + rad, my) || geo.blocked(mx - rad, my) || geo.blocked(mx, my + rad) || geo.blocked(mx, my - rad)) return false;
        const x = mx * S, z = my * S;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of poleGrid.get(key(Math.floor(x / 8) + i, Math.floor(z / 8) + j)) || []) if (Math.hypot(x - p.x, z - p.z) < 5.5) return false;
        return true;
      };
      for (const a of geo.areas) {
        const b = a.box, tries = Math.min(130, Math.floor((b.r - b.x) * (b.b - b.y) / 1800));
        for (let i = 0; i < tries; i++) {
          const x = b.x + rand() * (b.r - b.x), z = b.y + rand() * (b.b - b.y);
          if (x < 0 || z < 0 || x > geo.W || z > geo.H || !inside(a.p, x, z) || !clear(x, z)) continue;
          const near = geo.nearestRoad(x, z);
          if (near.distance < near.r.width / 2 + 6) continue;
          trees.push([x * S, z * S, 0.78 + rand() * 0.72]);
        }
      }
      geo.roads.forEach((r, i) => {
        if (i % 3 || !r.drive || !r.name || r.type === 'service' || r.type.includes('motorway')) return;
        const a = r.p[0], b = r.p.at(-1);
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 34) return;
        const p = geo.routePoint(r, 20 + rand() * 12), side = rand() < 0.5 ? -1 : 1, off = r.width / 2 + 2.6;
        const x = p.x - Math.sin(p.angle) * off * side, z = p.y + Math.cos(p.angle) * off * side;
        if (x < 50 || z < 50 || x > geo.W - 50 || z > geo.H - 50 || !clear(x, z)) return;
        const near = geo.nearestRoad(x, z, true);
        if (near.r.id !== r.id || near.distance < near.r.width / 2 + 1.6) return;
        trees.push([x * S, z * S, 0.68 + rand() * 0.32]);
      });
    }
    for (const [x, z, s] of trees) solid('tree', x, z, x + z, s, 0.18 * s, 'tree');

    const clearOf = (x, z, rad) => {
      const mx = x / S, my = z / S, mr = rad / S;
      return !geo.blocked(mx, my) && !geo.blocked(mx + mr, my) && !geo.blocked(mx - mr, my) && !geo.blocked(mx, my + mr) && !geo.blocked(mx, my - mr);
    };
    let index = 0, poleCount = 0;
    const named = new Set();
    for (const r of curbed) {
      index++;
      if (!named.has(r.name)) {
        const p = geo.routePoint(r, 8);
        if (p.x > 100 && p.y > 100 && p.x < geo.W - 100 && p.y < geo.H - 100) {
          named.add(r.name);
          const off = (r.width / 2 + 1) * S, sx = p.x * S - Math.sin(p.angle) * off, sz = p.y * S + Math.cos(p.angle) * off;
          if (region(sx, sz)) signs.push({ text: r.name, p: [sx, 2.9, sz], w: 3, street: true });
        }
      }
      const main = r.type === 'primary' || r.type === 'secondary' || r.type === 'tertiary';
      if (!/motorway|trunk/.test(r.type) && (main || index % 2 === 0)) {
        let len = 0;
        for (let j = 1; j < r.p.length; j++) len += Math.hypot(r.p[j][0] - r.p[j - 1][0], r.p[j][1] - r.p[j - 1][1]);
        if (len > 36) {
          const side = index % 2 === 0 ? 1 : -1;
          let prev = null;
          for (let d = 12; d < len - 8 && poleCount < 850; d += 38) {
            const p = geo.routePoint(r, d), nx = -Math.sin(p.angle), nz = Math.cos(p.angle), off = r.width * S / 2 + 1.15;
            const x = p.x * S + nx * off * side, z = p.y * S + nz * off * side;
            if (!clearOf(x, z, 0.6)) continue;
            poleCount++;
            solid('pole', x, z, Math.PI / 2 - p.angle, 1, 0.18, 'utility pole');
            if (prev && region(x, z) && Math.hypot(x - prev.x, z - prev.z) <= 55) {
              const wc = chunk((x + prev.x) / 2, (z + prev.z) / 2), w = wc.wires;
              rewired.add(wc);
              for (const [o, y, sag] of [[-0.72, 8.55, 0.52], [0.72, 8.55, 0.52], [0, 6.95, 0.42]]) {
                let last = null;
                for (let s = 0; s <= 4; s++) {
                  const t = s / 4, q = [prev.x + prev.nx * o + (x + nx * o - prev.x - prev.nx * o) * t, y - 4 * sag * t * (1 - t), prev.z + prev.nz * o + (z + nz * o - prev.z - prev.nz * o) * t];
                  if (last) w.push(...last, ...q);
                  last = q;
                }
              }
            }
            prev = { x, z, nx, nz };
          }
        }
      }
      if (index % 3) continue;
      const p = geo.routePoint(r, 18), off = r.width * S / 2 + 1.05, x = p.x * S - Math.sin(p.angle) * off, z = p.y * S + Math.cos(p.angle) * off;
      if (!clearOf(x, z, 0.9)) continue;
      const [type, radius] = index % 9 === 0 ? ['bench', 0.8] : index % 6 === 0 ? ['bin', 0.35] : ['hydrant', 0.22];
      solid(type, x, z, Math.PI / 2 - p.angle, 1, radius);
    }

    for (const j of network(geo).junctions) {
      const c = chunk(j.x * S, j.y * S);
      for (const { road, angle, incoming } of j.arms) {
        const dx = Math.sin(angle), dz = Math.cos(angle), half = road.width * S / 2;
        const cx = j.x * S + dx * (j.half * S + 1), cz = j.y * S + dz * (j.half * S + 1);
        if (!marksDone) c.marks.push({ cx, cz, dx, dz, half, stop: !!incoming });
        if (!j.signal && incoming) {
          const sx = j.x * S + dx * (half + 4.2) + dz * (half + 0.85), sz = j.y * S + dz * (half + 4.2) - dx * (half + 0.85);
          if (region(sx, sz) && clearOf(sx, sz, 0.5)) prop('stop', sx, sz, angle);
        }
      }
    }
    marksDone = true;
    // Chunks already built only need their new props, unless wires changed.
    const patched = [];
    for (const c of rewired) c.built = false;
    for (const c of touched) if (c.built) patched.push({ key: c.key, props: packProps(c) });
    return { colliders, lamps: Float32Array.from(lamps), signs, patched };
  }

  function water() {
    const m = createMesh(4096);
    m.mat('#ffffff');
    for (const w of geo.waterAll) {
      // Clamp the far sea edge so triangles stay reasonably sized.
      const p = w.p.map(([x, y]) => [Math.max(-3000, x) * S, y * S]);
      if (p.length > 2) m.poly(p, 0.015);
    }
    for (const s of geo.streams) if (s.tunnel === 'no') for (let i = 1; i < s.p.length; i++) m.strip(s.p[i - 1][0] * S, s.p[i - 1][1] * S, s.p[i][0] * S, s.p[i][1] * S, (s.type === 'river' ? 11 : 4) * S, 0.03);
    return m.count ? m.finish() : null;
  }

  function disc(m, x, z, r) {
    m.normal(0, 1, 0);
    const c = m.vert(x, 0, z);
    for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI * 2, k = m.vert(x + Math.cos(a) * r, 0, z + Math.sin(a) * r); if (i) m.tri(c, k - 1, k); }
  }

  function build(c) {
    const g = Object.fromEntries(GROUND.map((n) => [n, createMesh(256)]));
    const shell = createMesh(2048), detail = createMesh(512), labels = [];
    for (const a of c.areas) {
      g.area.mat(a.type === 'pitch' ? '#7fa070' : '#7c9a62', L.grass, K.ground);
      if (a.p.length > 2) g.area.poly(a.p.map(([x, y]) => [x * S, y * S]), 0);
    }
    for (const s of c.segs) {
      const { r, ax, az, bx, bz } = s, w = r.width * S, ww = (r.width + (r.drive ? (r.width >= 21 && !/motorway|trunk/.test(r.type) ? 10 : 6) : 2)) * S;
      g.walk.mat('#e6e4dc', L.sidewalk, K.ground);
      g.walk.strip(ax, az, bx, bz, ww, 0, 0, 1, 0, 1, ww * 0.13);
      const surf = r.drive ? g.road.mat('#ffffff', L.asphalt, K.road) : g.path.mat('#f2ecdc', L.sidewalk, K.ground);
      surf.strip(ax, az, bx, bz, w, 0, 0, 1, 0, 1, w * 0.13);
      if (s.ja) { disc(g.walk, ax, az, ww / 2); disc(surf, ax, az, w / 2); }
      if (s.jb) { disc(g.walk, bx, bz, ww / 2); disc(surf, bx, bz, w / 2); }
      const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
      if (r.drive && r.width > 15 && s.len >= 12) {
        const trim = Math.min(r.width * 0.65, s.len * 0.26) * S, t0 = s.first ? trim : 0, t1 = len - (s.last ? trim : 0);
        if (t1 > t0 + 0.5) {
          const two = r.oneway !== 'yes' && r.width >= 16;
          if (two) g.mark.mat('#d4b457', 0, K.center); else g.mark.mat('#dad5c4', 0, K.dash);
          g.mark.strip(ax + ux * t0, az + uz * t0, ax + ux * t1, az + uz * t1, two ? 0.4 : 0.16, 0, 0, 1, 0, t1 - t0);
        }
      }
      if (curbed.has(r) && s.len * S >= 3.6) {
        const trim = Math.min(2.2, s.len * S * 0.26), t0 = s.first ? trim : 0, t1 = len - (s.last ? trim : 0);
        for (const side of [-1, 1]) {
          const off = (w / 2 + 0.15) * side, ox = -uz * off, oz = ux * off, mx = (ax + bx) / 2 + ox, mz = (az + bz) / 2 + oz;
          const near = geo.nearestRoad(mx / S, mz / S, true);
          if (near.r.id !== r.id && near.distance < near.r.width / 2 + 1) continue;
          const ix = -uz * 0.13 * side, iz = ux * 0.13 * side;
          const p0 = [ax + ux * t0 + ox, az + uz * t0 + oz], p1 = [ax + ux * t1 + ox, az + uz * t1 + oz];
          detail.mat('#a3a199');
          detail.quad([p0[0] - ix, 0.16, p0[1] - iz], [p1[0] - ix, 0.16, p1[1] - iz], [p1[0] + ix, 0.16, p1[1] + iz], [p0[0] + ix, 0.16, p0[1] + iz], 0, 0, 1, 1, [0, 1, 0]);
          detail.mat('#7d7d76');
          detail.quad([p0[0] - ix, 0, p0[1] - iz], [p1[0] - ix, 0, p1[1] - iz], [p1[0] - ix, 0.16, p1[1] - iz], [p0[0] - ix, 0.16, p0[1] - iz], 0, 0, 1, 1, [uz * side, 0, -ux * side]);
        }
      }
    }
    for (const { cx, cz, dx, dz, half, stop } of c.marks) {
      const n = Math.max(1, Math.floor((half * 2 - 0.8) / 1.05)), w = n * 1.05, o = -half + 0.3 + w / 2;
      const x = cx + dz * o, z = cz - dx * o;
      g.mark.mat('#e4e2d8', 0, K.zebra);
      g.mark.strip(x - dx * 1.2, z - dz * 1.2, x + dx * 1.2, z + dz * 1.2, w, 0, 0, n, 0, 1);
      if (stop) {
        const sx = cx + dx * 2.5 + dz * half * 0.45, sz = cz + dz * 2.5 - dx * half * 0.45;
        g.mark.mat('#e4e2d8', 0, K.mark);
        g.mark.strip(sx - dx * 0.21, sz - dz * 0.21, sx + dx * 0.21, sz + dz * 0.21, half * 0.92);
      }
    }
    for (const b of c.buildings) open ? addOpenBuilding(shell, detail, b, b.index) : addBuilding(shell, detail, b, geo, cityId, labels);
    for (const [b, i] of c.upper) addOpenBuilding(shell, detail, b, i);

    // One ground buffer with an index range per layer.
    const all = createMesh(1024), ranges = [];
    for (const n of GROUND) {
      const start = all.indices;
      if (g[n].count) all.append(g[n].finish());
      ranges.push(start, all.indices - start);
    }
    c.built = true;
    return {
      key: c.key, x: c.x, z: c.z, ranges, labels, props: packProps(c),
      ground: all.count ? all.finish() : null,
      shell: shell.count ? shell.finish() : null,
      detail: detail.count ? detail.finish() : null,
      wires: c.wires.length ? Float32Array.from(c.wires) : null,
    };
  }

  // Nearest unbuilt chunk within `radius` of a point.
  function next(x, z, radius) {
    let best = null, bd = radius;
    for (const c of chunks.values()) {
      if (c.built) continue;
      const d = Math.hypot(Math.max(0, Math.abs(c.x - x) - CHUNK / 2), Math.max(0, Math.abs(c.z - z) - CHUNK / 2));
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  return { chunks, layout, water, build, next, addBuildings };
}
