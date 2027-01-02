// Bakes every world surface into one texture array plus a half-size mask array.
import path from 'node:path';
import fs from 'node:fs';
import sharp from 'sharp';
import { SRC, emit, packer, rng } from './lib.mjs';
import { L, LAYER_COUNT, LAYER_SIZE as N } from '../../dist/engine/layers.js';

const MAT = path.join(SRC, 'materials');
const WALL = 255, TRIM = 128, GLASS = 0;
const PAD = 8;

const toLin = (c) => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const toSrgb = (c) => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const clamp = (v, a = 0, b = 255) => (v < a ? a : v > b ? b : v);

async function load(file, size = N) {
  const { data } = await sharp(path.join(MAT, file)).resize(size, size, { fit: 'fill' }).blur(0.6).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: Float32Array.from(data), size };
}
function sample(img, u, v) {
  const s = img.size, x = ((Math.floor(u * s) % s) + s) % s, y = ((Math.floor(v * s) % s) + s) % s, i = (y * s + x) * 3;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
}
// Multiply in linear space, as the original renderer did.
const mul = (c, t) => c.map((v, i) => toSrgb(toLin(v) * toLin(t[i])));
const gain = (c, g) => c.map((v) => toSrgb(Math.min(1, toLin(v) * g)));

function layer() {
  const c = new Float32Array(N * N * 3), m = new Uint8Array(N * N).fill(WALL);
  const o = {
    c, m,
    set(x, y, col, mask = WALL, a = 1) {
      x = ((x % N) + N) % N; y = ((y % N) + N) % N;
      const i = y * N + x;
      for (let k = 0; k < 3; k++) c[i * 3 + k] = c[i * 3 + k] * (1 - a) + col[k] * a;
      if (a > 0.5) m[i] = mask;
    },
    get(x, y) { const i = (((y % N) + N) % N * N + ((x % N) + N) % N) * 3; return [c[i], c[i + 1], c[i + 2]]; },
    fill(fn, mask = WALL) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) o.set(x, y, fn(x / N, y / N, x, y), mask); return o; },
    rect(x, y, w, h, col, mask = TRIM, a = 1) {
      const f = typeof col === 'function' ? col : () => col;
      for (let j = Math.round(y); j < Math.round(y + h); j++) for (let i = Math.round(x); i < Math.round(x + w); i++) o.set(i, j, f((i - x) / w, (j - y) / h), mask, a);
    },
    darken(x, y, w, h, f) { o.rect(x, y, w, h, [0, 0, 0], WALL, f); },
    clone() { const n = layer(); n.c.set(c); n.m.set(m); return n; },
  };
  return o;
}

// Tileable value noise.
function noise(seed, period) {
  const r = rng(seed), g = Float32Array.from({ length: period * period }, r);
  return (u, v) => {
    const x = u * period, y = v * period, i = Math.floor(x), j = Math.floor(y);
    let fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const at = (a, b) => g[(((b % period) + period) % period) * period + (((a % period) + period) % period)];
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
  };
}
function fbm(seed, base = 4, oct = 4) {
  const ls = Array.from({ length: oct }, (_, i) => noise(seed + i * 17, base << i));
  return (u, v) => { let s = 0, a = 0.5, t = 0; for (const l of ls) { s += l(u, v) * a; t += a; a *= 0.5; } return s / t; };
}

// One window. Coordinates in pixels; y grows downward.
function windowAt(o, cx, top, w, h, { trim = hex('#d4cab2'), frame = 6, arch = false, muntins = false, shutters = false, variant = 0, sill = true, bar = null } = {}) {
  const x0 = cx - w / 2, r = w / 2;
  const insideW = (x, y, pad) => {
    if (x < x0 - pad || x > x0 + w + pad || y > top + h + pad || y < top - pad) return false;
    if (!arch || y > top + r) return true;
    return Math.hypot(x - cx, y - (top + r)) <= r + pad;
  };
  if (shutters) for (const s of [-1, 1]) {
    const sx = s < 0 ? x0 - frame - 30 : x0 + w + frame + 4;
    o.rect(sx, top, 26, h, (u, v) => { const k = (Math.floor(v * h) % 7) < 2 ? 0.7 : 1; return [38 * k, 62 * k, 46 * k]; });
  }
  // Soft shadow under the opening.
  if (sill) o.darken(x0 - frame - 4, top + h + frame + 4, w + frame * 2 + 8, 7, 0.3);
  const blind = [0, 0.35, 0, 0.6][variant % 4], curtain = variant % 4 === 2;
  for (let y = Math.floor(top - frame); y <= top + h + frame; y++) for (let x = Math.floor(x0 - frame); x <= x0 + w + frame; x++) {
    if (!insideW(x, y, frame)) continue;
    if (!insideW(x, y, 0)) { o.set(x, y, trim, TRIM); continue; }
    if (!insideW(x, y, -4)) { o.set(x, y, [40, 45, 50], TRIM); continue; }
    const u = (x - x0) / w, v = (y - top) / h;
    let col = [40 + 26 * (1 - v) + 8 * u, 50 + 32 * (1 - v) + 8 * u, 60 + 38 * (1 - v) + 10 * u];
    if (v < blind) { const k = y % 5 < 2 ? 0.8 : 1; col = [128 * k, 126 * k, 118 * k]; }
    if (curtain && Math.abs(u - 0.5) > 0.27) { const k = 0.85 + 0.15 * Math.sin(x * 0.8); col = [120 * k, 112 * k, 104 * k]; }
    o.set(x, y, col, GLASS);
  }
  const b = bar || trim;
  const vbar = (f, t) => { const x = x0 + w * f; for (let y = top; y < top + h; y++) for (let i = -t; i <= t; i++) if (insideW(x + i, y, 0)) o.set(Math.round(x + i), y, b, TRIM); };
  const hbar = (f, t) => { const y = top + h * f; for (let x = x0; x < x0 + w; x++) for (let i = -t; i <= t; i++) if (insideW(x, y + i, 0)) o.set(x, Math.round(y + i), b, TRIM); };
  if (muntins) { for (const f of [0.28, 0.5, 0.72]) vbar(f, 1); for (const f of [0.3, 0.52, 0.76]) hbar(f, 1); }
  else { vbar(0.5, 2); hbar(0.5, 1); }
  if (sill) {
    o.rect(x0 - frame - 5, top + h + 1, w + frame * 2 + 10, frame + 3, trim);
    if (!arch) o.rect(x0 - frame - 3, top - frame - 6, w + frame * 2 + 6, frame + 2, trim);
  }
}

function bays(base, fn) {
  const o = base.clone();
  for (let i = 0; i < 4; i++) fn(o, (i % 2) * 256, (i >> 1) * 256, i);
  return o;
}

export async function bakeTextures() {
  const [brick, asphalt, worn, concrete, sidewalk] = await Promise.all(['brick-color.jpg', 'asphalt-color.jpg', 'worn.jpg', 'concrete-color.jpg', 'sidewalk-color.jpg'].map((f) => load(f)));
  const stores = await load('storefronts.jpg', 768);
  const layers = new Array(LAYER_COUNT);
  const weather = fbm(11, 4, 3), speck = fbm(5, 32, 2);
  const wmod = (c, u, v, k = 0.25) => { const f = 1 + (weather(u, v) - 0.5) * k * 2; return c.map((x) => clamp(x * f)); };

  layers[L.plain] = layer().fill(() => [255, 255, 255]);

  // Brick: the source tile covers ~2.2 m; a 2x2 bay tile covers ~8 x 6.6 m.
  const brickT = hex('#dfd7cf');
  const brickBase = layer().fill((u, v) => wmod(gain(mul(sample(brick, u * 3, v * 3), brickT), 1.35), u, v));
  layers[L.brickWall] = layer().fill((u, v) => wmod(gain(mul(sample(brick, u, v), brickT), 1.35), u, v, 0.15));
  layers[L.brick] = bays(brickBase, (o, x, y, i) => {
    o.rect(x, y, 9, 256, hex('#a89985')); o.rect(x + 247, y, 9, 256, hex('#a89985'));
    o.darken(x + 9, y, 4, 256, 0.25);
    windowAt(o, x + 128, y + 40, 96, 150, { variant: i, frame: 7 });
  });

  // Clapboard siding.
  const sidingFn = (rows) => (u, v) => {
    const f = (v * rows) % 1, k = f > 0.88 ? 120 : 236 - f * 26;
    return wmod([k, k * 0.99, k * 0.96], u, v, 0.08);
  };
  const sidingBase = layer().fill(sidingFn(36));
  layers[L.sidingWall] = layer().fill(sidingFn(14));
  const cream = hex('#ece8dc');
  layers[L.siding] = bays(sidingBase, (o, x, y, i) => windowAt(o, x + 128, y + 52, 84, 132, { trim: cream, variant: i, frame: 8 }));
  layers[L.shutters] = bays(sidingBase, (o, x, y, i) => windowAt(o, x + 128, y + 52, 84, 132, { trim: cream, variant: i, frame: 8, shutters: true }));

  // Granite blocks.
  function granite(rows, cols, seed) {
    const r = rng(seed), o = layer().fill(() => [100, 96, 88]);
    const rh = N / rows;
    for (let j = 0; j < rows; j++) {
      let x = (j % 2) * (N / cols / 2);
      const end = x + N;
      while (x < end) {
        let bw = (N / cols) * (0.75 + r() * 0.5);
        if (end - (x + bw) < N / cols * 0.5) bw = end - x;
        const b = 150 + (r() - 0.5) * 30, w = (r() - 0.45) * 14;
        o.rect(x + 1, j * rh + 1, bw - 2, rh - 2, (u, v) => { const n = (speck(u * 0.3 + b, v * 0.2 + w) - 0.5) * 40 + (v < 0.1 ? 14 : v > 0.9 ? -16 : 0); return [b + w + 4 + n, b + w + n, b - 6 + n]; }, WALL);
        x += bw;
      }
    }
    return o;
  }
  layers[L.granite] = granite(12, 5, 1871);
  const gTrim = hex('#c2baa6');
  layers[L.mill] = bays(granite(24, 10, 77), (o, x, y, i) => {
    o.rect(x, y + 244, 256, 12, gTrim); o.darken(x, y, 256, 5, 0.25);
    windowAt(o, x + 128, y + 36, 140, 168, { trim: gTrim, arch: true, muntins: true, variant: i === 1 ? 1 : 0, bar: [70, 74, 72] });
  });
  layers[L.millBrick] = bays(brickBase, (o, x, y, i) => {
    o.rect(x, y + 244, 256, 12, gTrim); o.darken(x, y, 256, 5, 0.25);
    windowAt(o, x + 128, y + 36, 130, 168, { trim: gTrim, arch: true, muntins: true, variant: i === 2 ? 1 : 0, bar: [70, 74, 72] });
  });

  // Dressed stone / concrete.
  const stoneFn = (rep) => (u, v) => { const c = sample(concrete, u * rep, v * rep); return wmod([0, 1, 2].map((k) => 214 + (c[k] - 110) * 0.45), u, v, 0.12); };
  layers[L.stoneWall] = layer().fill(stoneFn(1));
  const stoneBase = layer().fill((u, v, x, y) => { const c = stoneFn(2)(u, v); return y % 64 < 2 || (x + (y >> 6) * 48) % 128 < 2 ? c.map((q) => q * 0.86) : c; });
  layers[L.stone] = bays(stoneBase, (o, x, y, i) => windowAt(o, x + 128, y + 36, 130, 170, { trim: hex('#d4cab2'), variant: i, bar: [60, 66, 70] }));

  // Storefronts: one bay per tile. Wall area tinted; interior from the baked rooms.
  const shop = (a, b) => {
    const o = layer().fill((u, v) => stoneFn(1)(u, v).map((c) => c * 0.8));
    const x0 = 22, x1 = 490, y0 = 92, y1 = 420;
    o.rect(x0 - 10, y0 - 10, x1 - x0 + 20, y1 - y0 + 20, hex('#cfc6b0'));
    o.rect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8, [40, 44, 48]);
    o.rect(x0, y0, x1 - x0, y1 - y0, (u, v) => {
      const room = u < 0.5 ? a : b, lu = (u * 2) % 1;
      const c = sample(stores, (room % 2) * 0.5 + 0.03 + lu * 0.44, (room >> 1) * 0.5 + 0.04 + v * 0.42);
      const g = (c[0] + c[1] + c[2]) / 3; return c.map((q, k) => (q * 0.85 + g * 0.15) * 0.5 + [12, 14, 18][k] + (1 - v) * 8);
    }, GLASS);
    o.rect(253, y0, 6, y1 - y0, [34, 36, 38]);
    o.rect(x0, y0 + 58, x1 - x0, 6, [34, 36, 38]);
    o.rect(x0 - 12, y1 + 8, x1 - x0 + 24, 10, hex('#cfc6b0'));
    o.darken(x0, y1 + 30, x1 - x0, 50, 0.18);
    return o;
  };
  layers[L.shop] = shop(0, 1);
  layers[L.shop2] = shop(2, 3);

  // Entrance door.
  {
    const o = layer().fill((u, v) => stoneFn(1)(u, v).map((c) => c * 0.8));
    o.rect(60, 60, 392, 452, hex('#cfc6b0'));
    o.rect(84, 84, 344, 428, [38, 42, 44]);
    o.rect(100, 100, 312, 70, (u, v) => [60 - v * 20, 78 - v * 20, 92 - v * 20], GLASS);
    for (const s of [0, 1]) {
      o.rect(104 + s * 156, 190, 148, 322, [52, 44, 38]);
      o.rect(124 + s * 156, 214, 108, 190, (u, v) => [70 - v * 30, 86 - v * 30, 98 - v * 30], GLASS);
      o.rect(s ? 272 : 232, 330, 8, 50, [190, 170, 120]);
    }
    layers[L.door] = o;
  }

  layers[L.roof] = layer().fill((u, v, x, y) => { const n = 150 + (speck(u, v) - 0.5) * 60 - (y % 64 < 3 ? 30 : 0); return wmod([n, n + 2, n + 5], u, v, 0.3); });

  const patch = fbm(21, 3, 3);
  layers[L.asphalt] = layer().fill((u, v) => {
    const a = sample(asphalt, u, v), w = sample(worn, u, v), p = patch(u, v);
    const g = 90 + clamp((a[1] - 90) * 0.4, -9, 12) + (w[1] - 57) * 0.25 + (p - 0.5) * 10;
    return [g, g, g * 1.02];
  });
  layers[L.sidewalk] = layer().fill((u, v, x, y) => {
    const c = sample(sidewalk, u, v), j = x % 256 < 3 || y % 256 < 3 ? 0.72 : 1;
    const g = (c[0] + c[1] + c[2]) / 3;
    return wmod(c.map((q) => (g * 0.6 + q * 0.4 + 22) * j), u, v, 0.15);
  });
  const g1 = fbm(31, 8, 4), g2 = fbm(41, 32, 2);
  layers[L.grass] = layer().fill((u, v) => { const n = 150 + (g1(u, v) - 0.5) * 90 + (g2(u, v) - 0.5) * 70; return [n * 0.95, n * 1.05, n * 0.85]; });

  // Boston masonry and tower tiles.
  {
    const r = rng(9), o = layer().fill(() => hex('#e6d8cc'));
    for (let y = 0; y < N; y += 8) for (let x = -((y % 16) ? 12 : 0); x < N; x += 24) o.rect(x, y, 23, 7, [120, 75, 61], WALL, 0.08 + r() * 0.3);
    layers[L.masonry] = bays(o, (q, x, y, i) => windowAt(q, x + 128, y + 46, 124, 160, { trim: hex('#eeebda'), variant: i, bar: [52, 58, 64] }));
  }
  {
    const o = layer().fill(() => hex('#9daab1'));
    layers[L.tower] = bays(o, (q, x, y, i) => {
      q.rect(x + 6, y + 18, 244, 220, [46, 54, 61]);
      q.rect(x + 10, y + 22, 236, 212, (u, v) => { const t = clamp(v * 0.9 + u * 0.2, 0, 1); return [120 - 70 * t, 150 - 80 * t, 176 - 84 * t].map((c) => (i !== 1 && v < 0.2 + i * 0.08 ? c * 0.75 : c)); }, GLASS);
      q.rect(x + 126, y + 18, 5, 220, [51, 58, 64]);
    });
  }
  layers[L.civic] = bays(brickBase, (o, x, y, i) => {
    o.rect(x, y + 242, 256, 14, hex('#e2d7c4'));
    windowAt(o, x + 128, y + 30, 120, 180, { trim: hex('#e2d7c4'), arch: true, muntins: true, variant: i === 3 ? 1 : 0 });
  });
  layers[L.glass] = layer().fill((u, v, x, y) => (x % 128 < 6 ? [50, 70, 76] : [70 + 40 * (1 - v), 96 + 44 * (1 - v), 110 + 46 * (1 - v)]), GLASS);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (x % 128 < 6) layers[L.glass].m[y * N + x] = TRIM;

  // Foliage: colour bleeds outward so mipmaps keep clean edges.
  {
    const { data } = await sharp(path.join(MAT, 'maple.png')).resize(N, N).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const o = layer();
    let avg = [0, 0, 0], n = 0;
    for (let i = 0; i < N * N; i++) if (data[i * 4 + 3] > 200) { for (let k = 0; k < 3; k++) avg[k] += data[i * 4 + k]; n++; }
    avg = avg.map((a) => a / n);
    for (let i = 0; i < N * N; i++) {
      const a = data[i * 4 + 3] / 255;
      for (let k = 0; k < 3; k++) o.c[i * 3 + k] = clamp((avg[k] * (1 - a) + data[i * 4 + k] * a) * 1.25);
      o.m[i] = data[i * 4 + 3];
    }
    layers[L.leaves] = o;
  }
  const n1 = fbm(51, 4, 5), n2 = fbm(61, 8, 3), n3 = fbm(71, 16, 3);
  layers[L.noise] = layer().fill((u, v) => [n1(u, v), n2(u, v), n3(u, v)].map((q) => clamp((q - 0.5) * 2.2 * 255 + 128)));

  // Pack layers into a sheet. Each tile carries a wrapped gutter so lossy
  // compression and downscaling cannot bleed one surface into the next.
  const cols = 6, rows = Math.ceil(LAYER_COUNT / cols);
  const sheetOf = (size, pad, ch, get) => {
    const T = size + pad * 2, W = cols * T, H = rows * T, out = Buffer.alloc(W * H * ch);
    for (let i = 0; i < LAYER_COUNT; i++) {
      const ox = (i % cols) * T, oy = Math.floor(i / cols) * T;
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const sx = (x - pad + size) % size, sy = (y - pad + size) % size;
        for (let k = 0; k < ch; k++) out[((oy + y) * W + ox + x) * ch + k] = clamp(Math.round(get(layers[i], sx, sy, k)));
      }
    }
    return sharp(out, { raw: { width: W, height: H, channels: ch } });
  };
  const M = N / 2;
  const half = (o, x, y, k) => (o.c[(y * 2 * N + x * 2) * 3 + k] + o.c[(y * 2 * N + x * 2 + 1) * 3 + k] + o.c[((y * 2 + 1) * N + x * 2) * 3 + k] + o.c[((y * 2 + 1) * N + x * 2 + 1) * 3 + k]) / 4;
  const masks = await sheetOf(M, PAD, 1, (o, x, y) => (o.m[y * 2 * N + x * 2] + o.m[y * 2 * N + x * 2 + 1] + o.m[(y * 2 + 1) * N + x * 2] + o.m[(y * 2 + 1) * N + x * 2 + 1]) / 4).webp({ quality: 70, effort: 6 }).toBuffer();
  // A quarter-area set is enough for the first frame; the full set streams in later.
  const low = packer();
  low.add('color', await sheetOf(M, PAD, 3, half).webp({ quality: 55, effort: 6 }).toBuffer());
  low.add('mask', masks); low.add('sky', await bakeSky());
  emit('surfaces', low.finish({ cols, rows, size: M, pad: PAD }), { gzip: false });
  emit('surfaces-hd', await sheetOf(N, PAD, 3, (o, x, y, k) => o.c[(y * N + x) * 3 + k]).webp({ quality: 60, effort: 6 }).toBuffer(), { gzip: false, ext: 'webp' });
}

// Cloud cover extracted from the daylight panorama, as the original sky shader used it.
async function bakeSky() {
  const b = fs.readFileSync(path.join(MAT, 'daylight.hdr'));
  const m = /-Y (\d+) \+X (\d+)\n/.exec(b.subarray(0, 200).toString('latin1'));
  const h = +m[1], w = +m[2];
  let p = m.index + m[0].length;
  const out = Buffer.alloc(w * h), line = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    p += 4;
    for (let c = 0; c < 4; c++) for (let x = 0; x < w;) {
      let n = b[p++];
      if (n > 128) { n -= 128; const v = b[p++]; while (n--) line[(x++) * 4 + c] = v; } else while (n--) line[(x++) * 4 + c] = b[p++];
    }
    for (let x = 0; x < w; x++) {
      const g = line[x * 4 + 1] * 2 ** (line[x * 4 + 3] - 136);
      const t = clamp((g - 0.33) / 0.65, 0, 1);
      out[y * w + x] = Math.round(t * t * (3 - 2 * t) * 255);
    }
  }
  return sharp(out, { raw: { width: w, height: h, channels: 1 } }).extract({ left: 0, top: 0, width: w, height: h / 2 }).resize(768, 192).webp({ quality: 60 }).toBuffer();
}
