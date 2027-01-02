// Compact binary encoding for city maps.
// Coordinates are stored in tenths of a map unit as zig-zag varint deltas.
// Everything else (names, types, heights) goes through a shared string table.

const MAGIC = 0x314d4353; // "SCM1"

// ---------- writing ----------
export function createWriter() {
  let buf = new Uint8Array(1 << 16), n = 0;
  const grow = (k) => {
    if (n + k <= buf.length) return;
    const next = new Uint8Array(Math.max(buf.length * 2, n + k));
    next.set(buf.subarray(0, n));
    buf = next;
  };
  const w = {
    u8(v) { grow(1); buf[n++] = v; },
    uint(v) {
      grow(8);
      while (v >= 128) { buf[n++] = (v % 128) | 128; v = Math.floor(v / 128); }
      buf[n++] = v;
    },
    int(v) { w.uint(v < 0 ? -v * 2 - 1 : v * 2); },
    bytes(b) { grow(b.length); buf.set(b, n); n += b.length; },
    done() { return buf.slice(0, n); },
  };
  return w;
}

export function createReader(buf) {
  let n = 0;
  const r = {
    u8() { return buf[n++]; },
    uint() {
      let v = 0, s = 1, b;
      do { b = buf[n++]; v += (b & 127) * s; s *= 128; } while (b & 128);
      return v;
    },
    int() { const v = r.uint(); return v % 2 ? -(v + 1) / 2 : v / 2; },
    bytes(k) { const out = buf.subarray(n, n + k); n += k; return out; },
    get left() { return buf.length - n; },
  };
  return r;
}

const COLLECTIONS = ['roads', 'buildings', 'upper', 'areas', 'water', 'streams'];

function tenth(v) {
  const q = Math.round(v * 10);
  if (Math.abs(q / 10 - v) > 1e-9) throw Error('Coordinate has more than one decimal: ' + v);
  return q;
}

// Guess the next vertex so only the small error is stored.
// Roads tend to continue straight; footprints tend to close a parallelogram.
function predict(q, i, count, closed, px, py) {
  if (i < 2) return [px, py];
  if (!closed) return [2 * px - q[2 * i - 4], 2 * py - q[2 * i - 3]];
  if (i === 3 && count === 4) return [q[0] + q[4] - q[2], q[1] + q[5] - q[3]];
  return [px, py];
}

export function encodeMap(data) {
  const table = [], index = new Map();
  const intern = (value) => {
    const key = JSON.stringify(value);
    let i = index.get(key);
    if (i === undefined) { i = table.length; index.set(key, i); table.push(value); }
    return i;
  };
  const body = createWriter();
  let px = 0, py = 0;
  const path = (p, closed) => {
    let count = p.length;
    const loop = closed && count > 2 && p[0][0] === p[count - 1][0] && p[0][1] === p[count - 1][1];
    if (loop) count--;
    body.uint(count * 2 + (loop ? 1 : 0));
    const q = [];
    for (let i = 0; i < count; i++) {
      const x = tenth(p[i][0]), y = tenth(p[i][1]);
      const [ex, ey] = predict(q, i, count, closed, px, py);
      body.int(x - ex); body.int(y - ey);
      q.push(x, y);
      px = x; py = y;
    }
  };
  const meta = { rest: {}, collections: {} };
  for (const [k, v] of Object.entries(data)) {
    if (!COLLECTIONS.includes(k) && k !== 'coast' && k !== 'trees') meta.rest[k] = v;
  }
  for (const name of COLLECTIONS) {
    const items = data[name];
    if (!items) continue;
    const keys = [...new Set(items.flatMap((o) => Object.keys(o)))].filter((k) => k !== 'p');
    const numeric = keys.filter((k) => items.every((o) => typeof o[k] === 'string' && /^[1-9]\d{0,13}$/.test(o[k])));
    meta.collections[name] = { count: items.length, keys, numeric };
    for (const o of items) path(o.p, name !== 'roads' && name !== 'streams');
    for (const k of keys) {
      if (numeric.includes(k)) {
        let prev = 0;
        for (const o of items) { const v = Number(o[k]); body.int(v - prev); prev = v; }
      } else {
        for (const o of items) body.uint(k in o ? intern(o[k]) + 1 : 0);
      }
    }
  }
  meta.coast = data.coast ? data.coast.length : -1;
  for (const p of data.coast || []) path(p, true);
  meta.trees = data.trees ? data.trees.length : -1;
  let tx = 0, tz = 0;
  for (const [x, z, s] of data.trees || []) {
    const qx = tenth(x), qz = tenth(z);
    body.int(qx - tx); body.int(qz - tz); body.uint(Math.round(s * 100));
    tx = qx; tz = qz;
  }
  meta.table = table;
  const json = new TextEncoder().encode(JSON.stringify(meta));
  const out = createWriter();
  out.bytes(new Uint8Array(new Uint32Array([MAGIC]).buffer));
  out.uint(json.length);
  out.bytes(json);
  out.bytes(body.done());
  return out.done();
}

// ---------- reading ----------
export function decodeMap(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 8 || view.getUint32(0, true) !== MAGIC) throw Error('Not a city map');
  const r = createReader(bytes.subarray(4));
  const meta = JSON.parse(new TextDecoder().decode(r.bytes(r.uint())));
  const data = { ...meta.rest };
  let px = 0, py = 0;
  const qbuf = new Float64Array(12);
  const path = (closed) => {
    const head = r.uint(), count = head >> 1;
    if (count * 2 > r.left) throw Error('Truncated city map');
    const p = new Array(count + (head & 1));
    const q = qbuf;
    for (let i = 0; i < count; i++) {
      let ex = px, ey = py;
      if (i >= 2) {
        if (!closed) { ex = 2 * px - q[2]; ey = 2 * py - q[3]; }
        else if (i === 3 && count === 4) { ex = q[6] + q[10] - q[8]; ey = q[7] + q[11] - q[9]; }
      }
      px = ex + r.int(); py = ey + r.int();
      q[2] = q[0]; q[3] = q[1]; q[0] = px; q[1] = py;
      if (i < 3) { q[6 + 2 * i] = px; q[7 + 2 * i] = py; }
      p[i] = [px / 10, py / 10];
    }
    if (head & 1) p[count] = [p[0][0], p[0][1]];
    return p;
  };
  for (const [name, { count, keys, numeric }] of Object.entries(meta.collections)) {
    if (count > r.left) throw Error('Truncated city map');
    const items = new Array(count);
    for (let i = 0; i < count; i++) items[i] = { p: path(name !== 'roads' && name !== 'streams') };
    for (const k of keys) {
      if (numeric.includes(k)) {
        let prev = 0;
        for (let i = 0; i < count; i++) { prev += r.int(); items[i][k] = String(prev); }
      } else {
        for (let i = 0; i < count; i++) { const v = r.uint(); if (v) items[i][k] = meta.table[v - 1]; }
      }
    }
    data[name] = items;
  }
  if (meta.coast > r.left || meta.trees * 3 > r.left) throw Error('Truncated city map');
  if (meta.coast >= 0) data.coast = Array.from({ length: meta.coast }, () => path(true));
  if (meta.trees >= 0) {
    let tx = 0, tz = 0;
    data.trees = Array.from({ length: meta.trees }, () => { tx += r.int(); tz += r.int(); return [tx / 10, tz / 10, r.uint() / 100]; });
  }
  return data;
}

// The original map scripts assign one JSON object to a window property.
export function parseMapScript(text) {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw Error('Unreadable map script');
  return JSON.parse(text.slice(start, end + 1));
}

export function validMap(data, cityId) {
  return !!data && (data.city ?? 'fall-river') === cityId && Number.isFinite(data.width) &&
    Number.isFinite(data.height) && Array.isArray(data.roads) && Array.isArray(data.buildings);
}

// Split a map so startup only needs the buildings around the spawn point.
// `keep` lists names that must stay in the core for landmark lookups.
// Membership is stored as alternating run lengths, starting with the core.
export function splitMap(data, [cx, cy], radius, keep = []) {
  const core = [], outer = [], runs = [0];
  let inCore = true;
  for (const b of data.buildings) {
    const [x, y] = b.p[0] || [0, 0];
    const near = (b.name && keep.includes(b.name)) || !!b.landmark || Math.hypot(x - cx, y - cy) < radius;
    if (near !== inCore) { runs.push(0); inCore = near; }
    runs[runs.length - 1]++;
    (near ? core : outer).push(b);
  }
  return {
    core: { ...data, buildings: core, split: runs },
    outer: { city: data.city ?? 'fall-river', width: data.width, height: data.height, roads: [], buildings: outer },
  };
}

// Original positions of the buildings in each half. Styling depends on them.
export function splitIndices(runs) {
  const core = [], outer = [];
  let i = 0;
  runs.forEach((n, k) => { for (let j = 0; j < n; j++) (k % 2 ? outer : core).push(i++); });
  return { core, outer };
}
