// Turns mapped footprints into low-poly buildings. Windows, trim and
// storefronts live in the facade textures, so each wall is one or two quads.
import { S } from './geo.js';
import { L, K } from './layers.js';
import { shade } from './mesh.js';

const HOUSE = ['#dcd5bf', '#b5bdb0', '#c8bba5', '#a3b1b6', '#cfc5ae', '#9aa99e', '#b9ac9e', '#d3c9b5', '#9ca4ab'];
const DOWNTOWN = ['#b68c78', '#c4a48b', '#a57363', '#c9bea9', '#b08570', '#bc9d86'];
const GRANITE = ['#bdb6a4', '#b3ab9a', '#c6bdaa', '#a8a294', '#b7b2a5'];
const AWNING = ['#6a292d', '#264c3b', '#24384e', '#363b40', '#755c3f', '#4b3042'];
const SIGNBAND = ['#1f312c', '#2c2524', '#1e2b3c', '#382820', '#28332c'];
const FLATROOF = ['#8d9196', '#7e8286', '#95918a', '#7a8085'];
const PITCHED = ['#6a7074', '#786f68', '#5e686c', '#807a72'];
const BOSTON = ['#bb7661', '#d8bdb0', '#ce9c89', '#e0c8ab', '#d5c7bb', '#b37f6e'];
const isHex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

// Footprint in metres with counter-clockwise-normalised edges.
export function footprint(src) {
  const p = src.p.map((v) => [v[0] * S, v[1] * S]);
  if (p.length > 2 && Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < 0.01) p.pop();
  return p;
}

export function edgesOf(p) {
  let area = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], e = p[(i + 1) % p.length]; area += a[0] * e[1] - e[0] * a[1]; }
  const sign = area > 0 ? 1 : -1, out = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], e = p[(i + 1) % p.length], dx = e[0] - a[0], dz = e[1] - a[1], len = Math.hypot(dx, dz);
    if (len > 0.05) out.push({ a, e, dx: dx / len, dz: dz / len, nx: dz / len * sign, nz: -dx / len * sign, len, i });
  }
  return out;
}

export const at = (e, t, y, off = 0) => [e.a[0] + e.dx * t + e.nx * off, y, e.a[1] + e.dz * t + e.nz * off];

// Wall quad. UVs run left-to-right as seen from outside.
export function wall(m, e, y0, y1, u0, v0, u1, v1, off = 0, t0 = 0, t1 = e.len) {
  const flip = e.dx * e.nz - e.dz * e.nx < 0;
  m.quad(at(e, t0, y0, off), at(e, t1, y0, off), at(e, t1, y1, off), at(e, t0, y1, off), flip ? u1 : u0, v0, flip ? u0 : u1, v1, [e.nx, 0, e.nz]);
}
const plainWall = (m, e, y0, y1, off = 0, s = 3) => wall(m, e, y0, y1, 0, y0 / s, e.len / s, y1 / s, off);

// Box attached to a wall edge.
export function ledge(m, e, t0, t1, y0, y1, d0, d1, sides = true) {
  const n = [e.nx, 0, e.nz];
  const f00 = at(e, t0, y0, d1), f10 = at(e, t1, y0, d1), f11 = at(e, t1, y1, d1), f01 = at(e, t0, y1, d1);
  const b00 = at(e, t0, y0, d0), b10 = at(e, t1, y0, d0), b11 = at(e, t1, y1, d0), b01 = at(e, t0, y1, d0);
  m.quad(f00, f10, f11, f01, 0, 0, 1, 1, n);
  m.quad(f01, f11, b11, b01, 0, 0, 1, 1, [0, 1, 0]);
  m.quad(b00, b10, f10, f00, 0, 0, 1, 1, [0, -1, 0]);
  if (sides) {
    m.quad(b00, f00, f01, b01, 0, 0, 1, 1, [-e.dx, 0, -e.dz]);
    m.quad(f10, b10, b11, f11, 0, 0, 1, 1, [e.dx, 0, e.dz]);
  }
}

function awning(m, e, t0, t1, y, depth, drop, color) {
  m.mat(color);
  const n = [e.nx * drop, depth, e.nz * drop];
  m.quad(at(e, t0, y - drop, depth), at(e, t1, y - drop, depth), at(e, t1, y, 0.05), at(e, t0, y, 0.05), 0, 0, 1, 1, n);
  wall(m, e, y - drop - 0.18, y - drop, 0, 0, 1, 1, depth, t0, t1);
}

function frontEdge(geo, es, min = 0) {
  let best = null, bd = Infinity;
  for (const e of es) {
    if (e.len < min) continue;
    const d = geo.nearestRoad((e.a[0] + e.e[0]) * 0.75, (e.a[1] + e.e[1]) * 0.75, true).distance;
    if (d < bd) { bd = d; best = e; }
  }
  return best || es[0];
}
const longest = (es) => es.reduce((a, b) => (b.len > a.len ? b : a), es[0]);

// Classify a Fall River / New Bedford footprint using the original rules.
export function classify(src, cityId) {
  const index = src.index, name = src.name || '';
  const fr = cityId !== 'new-bedford';
  const bw = (src.box.r - src.box.x) * S, bd = (src.box.b - src.box.y) * S, area = bw * bd;
  const aspect = Math.max(bw, bd) / (Math.min(bw, bd) || 1);
  const cx = (src.box.x + src.box.r) * S / 2, cz = (src.box.y + src.box.b) * S / 2;
  if (src.type === 'ship') return null;
  if (fr && Math.hypot(cx - 1062 * S, cz - 5235 * S) < 28 && area > 3500) return null;
  const academy = name === 'Academy Building', hall = name === 'Fall River City Hall', borden = name === 'Lizzie Borden House';
  const justice = name === 'Fall River Justice Center', custom = name === 'U.S. Custom House';
  const special = academy || hall || borden || justice || custom;
  const namedMill = name.includes('Mill') || name.includes('Narrows') || name.includes('Electric Light') || src.type === 'industrial';
  const downtown = fr ? src.box.x > 1580 && src.box.x < 2450 && src.box.y > 3300 && src.box.y < 4600 : src.box.x > 1400 && src.box.x < 3000 && src.box.y > 1200 && src.box.y < 2800;
  const mill = namedMill || (fr && !downtown && !hall && !justice && !academy && area > 950 && aspect > 1.55 && src.type !== 'hospital' && src.type !== 'school');
  const house = (!downtown && area < 280 && !mill) || borden;
  const triple = fr && house && !borden && area >= 75 && area < 260 && index % 10 < 7;
  let floors = src.hasLevels ? Math.max(1, parseFloat(src.height) || 2) : mill ? (area > 2200 ? 5 : 4) : triple ? 3 : downtown && area > 220 ? 3 : area > 1200 ? 3 : 2;
  let h = parseFloat(src.heightMeters) || floors * (mill ? 3.65 : triple ? 3.15 : 3.3);
  if (academy) { h = 17.4; floors = 4; }
  if (borden) { h = 6.8; floors = 2; }
  if (justice) { h = 21; floors = 5; }
  if (hall) { h = 22.5; floors = 4; }
  if (custom) { h = 8.2; floors = 2; }
  h = Math.min(75, Math.max(3.2, h));
  floors = Math.min(floors, Math.max(1, Math.round(h / 2.6)));
  const type = house ? 'siding' : mill ? (index % 4 === 0 && !name.includes('Tecumseh') ? 'brick' : 'granite') : justice || hall || custom ? 'stone' : 'brick';
  const color = borden ? '#7d8f5d' : academy ? '#b87360' : custom ? '#c9c4b4' : mill ? (type === 'brick' ? '#a45f4f' : GRANITE[index % 5]) : house ? HOUSE[index % 9] : DOWNTOWN[index % 6];
  const near = fr ? Math.hypot(cx - 1310, cz - 2750) < 880 : Math.hypot(cx - 1450, cz - 1300) < 600;
  return { index, name, area, cx, cz, h, floors, type, color, house, triple, mill, academy, hall, borden, justice, custom, special,
    commercial: downtown && !house && !mill && !justice, detail: special || mill || near || (downtown && area > 55) };
}

const FACADE = { siding: [L.siding, L.sidingWall, 3.2], brick: [L.brick, L.brickWall, 4.1], granite: [L.mill, L.granite, 3.25], stone: [L.stone, L.stoneWall, 4.1] };

// `m` receives the shell; `d` receives small details only drawn nearby.
export function addBuilding(m, d, src, geo, cityId, signs) {
  if (src.box.r < 0 || src.box.b < 0 || src.box.x > geo.W || src.box.y > geo.H) return;
  const c = classify(src, cityId);
  if (!c) return;
  const p = footprint(src);
  if (p.length < 3) return;
  const es = edgesOf(p);
  if (!es.length) return;
  if (c.hall) return cityHall(m, p, es, c);

  let [facade, plain, gap] = FACADE[c.type];
  if (c.mill && c.type === 'brick') facade = L.millBrick;
  if (c.academy) { facade = L.millBrick; gap = 3.4; }
  if (c.borden || (c.house && !c.triple && c.index % 3 === 0)) facade = L.shutters;
  const { h, floors } = c;
  const trim = c.house ? '#ece8dc' : c.mill ? '#c2baa6' : '#d4cab2';
  const shops = !c.house && !c.mill && h > 5.5;
  const ground = shops ? 3.9 : 0;
  const upper = shops ? Math.max(1, floors - 1) : floors;
  const seed = (c.index % 16) * 2;

  for (const e of es) {
    const n = Math.floor(e.len / gap) || (e.len > gap * 0.7 ? 1 : 0);
    if (shops) {
      if (n && e.len > 2.1) {
        const kind = c.commercial ? (c.index + e.i) % 2 ? L.shop : L.shop2 : L.shop;
        if (c.commercial && n >= 2) {
          // One bay in each run is the entrance.
          const w = e.len / n, k = (c.index + e.i) % n;
          m.mat(c.color, kind, K.shop);
          if (k > 0) wall(m, e, 0, ground, seed, 0, seed + k, 1, 0, 0, k * w);
          if (k < n - 1) wall(m, e, 0, ground, seed + k + 1, 0, seed + n, 1, 0, (k + 1) * w, e.len);
          m.mat(c.color, L.door, K.shop);
          wall(m, e, 0, ground, 0, 0, 1, 1, 0, k * w, (k + 1) * w);
        } else {
          m.mat(c.color, kind, K.shop);
          wall(m, e, 0, ground, seed, 0, seed + n, 1);
        }
        if (c.detail && (c.academy || (c.commercial && e.len > 5.5))) {
          const w = e.len / n, col = c.academy ? '#2d5944' : AWNING[c.index % 6];
          for (let j = 0; j < n; j++) if (c.academy || (c.index + j) % 3 !== 0) {
            const half = Math.min(3.3, w - 0.38) / 2, t = (j + 0.5) * w;
            awning(d, e, t - half, t + half, 3.25, 1.22, 0.5, col);
          }
        }
      } else { m.mat(c.color, plain); plainWall(m, e, 0, ground); }
    }
    if (n && e.len >= 2.1) {
      m.mat(c.color, facade, K.facade);
      const v0 = (c.index % 4) * 0.5;
      wall(m, e, ground, h, seed * 0.5, v0, seed * 0.5 + n / 2, v0 + upper / 2);
    } else { m.mat(c.color, plain); plainWall(m, e, ground, h); }

    if (c.detail) {
      if (!shops) { d.mat(c.house ? '#74776c' : '#7d796f'); wall(d, e, 0, c.house ? 0.8 : 0.6, 0, 0, 1, 1, 0.06); }
      d.mat(trim);
      ledge(d, e, 0, e.len, h - 0.38, h, 0, c.house ? 0.18 : 0.3, false);
      if (!c.house) {
        ledge(d, e, 0, e.len, ground - 0.05, ground + 0.17, 0, 0.16, false);
        if (c.commercial) {
          d.mat(SIGNBAND[c.index % 5]);
          wall(d, e, 3.3, 3.82, 0, 0, 1, 1, 0.12);
          if (e.len > 5.6 && !c.name) {
            const panels = Math.max(1, Math.floor(e.len / 11)), half = Math.min(2.45, e.len * 0.42);
            for (let i = 0; i < panels; i++) {
              const t = e.len * (i + 0.5) / panels, row = (c.index + i) % 8;
              d.mat('#ffffff', 0, K.sign);
              // The shader samples v as 1 - v, so the bottom edge takes the larger v.
              wall(d, e, 3.32, 3.8, 0, 1 - (row + 0.97) / 8, 1, 1 - (row + 0.03) / 8, 0.14, t - half, t + half);
            }
          }
        }
        d.mat(c.mill ? '#747067' : '#7d7c78');
        ledge(d, e, 0, e.len, h, h + 0.55, -0.1, 0.2, false);
      }
    } else if (!c.house && e.len > 6) {
      m.mat(shade(trim, 0.9));
      wall(m, e, h - 0.4, h, 0, 0, 1, 1, 0.05);
    }
  }

  // Roof.
  const pitched = c.house && p.length === 4 && es.length === 4;
  if (pitched) {
    const lens = es.map((e) => e.len), s = lens.indexOf(Math.min(...lens));
    const a = es[s], o = es[(s + 2) % 4];
    const rh = c.triple && c.index % 2 === 0 ? 1.85 : 2.55;
    const hip = c.triple && c.index % 3 === 0;
    const mid = (e) => hip ? [(e.a[0] + e.e[0]) * 0.35 + c.cx * 0.3, h + rh, (e.a[1] + e.e[1]) * 0.35 + c.cz * 0.3] : [(e.a[0] + e.e[0]) / 2, h + rh, (e.a[1] + e.e[1]) / 2];
    const r1 = mid(a), r2 = mid(o), k = p.map((v) => [v[0], h, v[1]]);
    const rc = PITCHED[c.index % 4];
    const up = (e) => [e.nx * 0.6, 0.8, e.nz * 0.6];
    if (hip) m.mat(rc, L.roof); else m.mat(c.color, L.sidingWall);
    m.face(k[s], k[(s + 1) % 4], r1, hip ? up(a) : [a.nx, 0, a.nz]);
    m.face(k[(s + 2) % 4], k[(s + 3) % 4], r2, hip ? up(o) : [o.nx, 0, o.nz]);
    m.mat(rc, L.roof);
    const e1 = es[(s + 1) % 4], e3 = es[(s + 3) % 4];
    m.quad(k[(s + 1) % 4], k[(s + 2) % 4], r2, r1, 0, 0, e1.len / 4, 1, up(e1));
    m.quad(k[(s + 3) % 4], k[s], r1, r2, 0, 0, e3.len / 4, 1, up(e3));
  } else {
    m.mat(FLATROOF[c.index % 4], L.roof);
    m.poly(p, h, 1 / 8);
  }

  if (c.triple && c.detail && es.length >= 3) porch(d, frontEdge(geo, es, 4.2), h, floors);
  if (c.mill && es.length >= 3) millTower(m, longest(es), c, plain);
  if (!c.house && c.area > 120 && c.detail && es.length >= 3) {
    const e = longest(es), inset = Math.min(3.5, Math.max(1.8, e.len * 0.18)), yaw = Math.atan2(-e.dz, e.dx);
    const r = (k) => ((Math.sin(c.index * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
    if (c.area > 360) { const q = at(e, e.len / 2, h, -inset); d.mat('#7d807e').place(q[0], h, q[2], yaw); d.box(0, 0, 0, Math.min(4.8, e.len * 0.22), 2.1 + r(1) * 1.2, 3.2); }
    for (let k = 0; k < 2; k++) { const q = at(e, (0.24 + k * 0.52) * e.len, h, -inset); d.mat('#9ba2a8').place(q[0], h, q[2], yaw); d.box(0, 0, 0, 1.7 + r(k + 2) * 0.9, 1.2, 1.6); }
    d.reset();
  }
  if (c.borden) bordenEntry(d, frontEdge(geo, es), h);
  if (c.custom) portico(d, frontEdge(geo, es));
  if (c.name && c.detail) {
    const e = longest(es);
    if (e.len > 5) signs.push({ text: c.name.toUpperCase(), p: at(e, e.len / 2, c.borden ? 3.9 : 4.4, 0.3), yaw: Math.atan2(e.nx, e.nz), w: Math.min(c.academy ? 8 : 10, e.len * 0.58) });
  }
}

function porch(d, e, h, floors) {
  if (e.len < 4.2) return;
  const pw = Math.min(e.len * 0.66, 5.2), t0 = (e.len - pw) / 2, t1 = t0 + pw, pd = 1.45, fh = h / floors;
  for (let f = 0; f < floors; f++) {
    const y = f * fh + 0.18;
    d.mat('#6d6f6a'); ledge(d, e, t0, t1, y, y + 0.16, 0.02, pd);
    d.mat('#e4e0d4');
    wall(d, e, y + 0.16, y + 0.92, 0, 0, 1, 1, pd, t0, t1);
    d.quad(at(e, t0, y + 0.16, 0), at(e, t0, y + 0.16, pd), at(e, t0, y + 0.92, pd), at(e, t0, y + 0.92, 0), 0, 0, 1, 1, [-e.dx, 0, -e.dz]);
    d.quad(at(e, t1, y + 0.16, 0), at(e, t1, y + 0.16, pd), at(e, t1, y + 0.92, pd), at(e, t1, y + 0.92, 0), 0, 0, 1, 1, [e.dx, 0, e.dz]);
  }
  d.mat('#ece8dc');
  for (const t of [t0 + 0.08, (t0 + t1) / 2, t1 - 0.08]) d.beam(at(e, t, 0, pd - 0.07), at(e, t, h, pd - 0.07), 0.09);
  d.mat('#505658'); ledge(d, e, t0 - 0.12, t1 + 0.12, h - 0.12, h + 0.16, 0, pd + 0.18);
}

function millTower(m, e, c, plain) {
  if (e.len <= 14) return;
  const tw = Math.min(5.2, Math.max(3.6, e.len * 0.12)), t = e.len * 0.24, top = c.h + 4.2;
  const q = at(e, t, 0, 1.05), yaw = Math.atan2(-e.dz, e.dx);
  m.place(q[0], 0, q[2], yaw);
  m.mat(c.color, plain); m.box(0, 0, 0, tw, top, 2.1, 0.3);
  m.mat('#c2baa6'); m.box(0, top - 0.35, 0, tw + 0.36, 0.43, 2.46);
  m.mat('#2b3033'); m.box(0, top - 2.4, 0, 1.3, 1.65, 2.2);
  m.mat('#444b4f');
  const x = tw / 2 + 0.2, z = 1.25, y = top + 0.08, apex = [0, top + 2.8, 0];
  m.face([-x, y, z], [x, y, z], apex); m.face([x, y, z], [x, y, -z], apex); m.face([x, y, -z], [-x, y, -z], apex); m.face([-x, y, -z], [-x, y, z], apex);
  m.reset();
  if (c.area > 1400 && c.index % 2 === 0) {
    const s = at(e, e.len * 0.14, 0, -2.6), sh = c.h + 11.5 + (c.index % 4) * 2.2;
    m.mat('#a45a4a', L.brickWall); m.cyl(s[0], 0, s[2], 1.45, 0.9, sh, 8, false);
    m.mat('#6b4b42'); m.cyl(s[0], sh - 0.1, s[2], 1.08, 1.15, 1.1, 8);
  }
}

function bordenEntry(d, e, h) {
  const q = at(e, e.len / 2, 0, 0);
  d.place(q[0], 0, q[2], Math.atan2(e.nx, e.nz));
  d.mat('#2e3828'); d.box(0, 0.15, 0.1, 1.04, 2.35, 0.1);
  d.mat('#ece8dc');
  for (const s of [-1, 1]) { d.box(s * 0.62, 0.1, 0.15, 0.14, 2.6, 0.1); for (const z of [0.3, 1.05]) d.box(s * 1.02, 0.05, z, 0.11, 2.5, 0.11); }
  d.box(0, 2.55, 0.73, 2.85, 0.14, 1.4, 0.3, true);
  d.mat('#454d4a'); d.cyl(0, 2.69, 0.73, 1.5, 0, 0.85, 4, false, Math.PI / 4);
  d.mat('#8f9086'); for (let i = 0; i < 3; i++) d.box(0, 0, 1.25 + i * 0.16, 2.1 + i * 0.22, 0.3 - i * 0.08, 0.44);
  d.mat('#8f4a3e'); d.box(-e.len * 0.27, h, -0.4, 0.5, 2.3, 0.5);
  d.reset();
}

function portico(d, e) {
  const q = at(e, e.len / 2, 0, 0);
  d.place(q[0], 0, q[2], Math.atan2(e.nx, e.nz));
  d.mat('#d8d2c1');
  for (let i = -1.5; i <= 1.5; i++) d.cyl(i * 0.72, 0.15, 0.7, 0.18, 0.15, 3.1, 8, false);
  d.box(0, 3.2, 0.7, 3.25, 0.26, 0.75, 0.3, true);
  d.face([-1.6, 3.46, 1.08], [1.6, 3.46, 1.08], [0, 4.3, 1.08], [0, 0, 1]);
  d.reset();
}

function cityHall(m, p, es, c) {
  const inner = p.map((v) => [c.cx + (v[0] - c.cx) * 0.8, c.cz + (v[1] - c.cz) * 0.8]);
  for (const e of es) {
    m.mat('#8a887d', L.stoneWall); plainWall(m, e, 0, 5.2, 0, 4);
    m.mat('#c7c3b2', L.stoneWall); plainWall(m, e, 5.2, 8.4, 0.15, 4);
    m.mat('#d9d4bf'); ledge(m, e, 0, e.len, 7.8, 8.5, 0, 0.52, false);
    m.mat('#ffffff', L.glass, K.facade); wall(m, e, 15.2, 21.4, 0, 0, e.len / 9.6, 1, 0.05);
    m.mat('#d5d0bc'); ledge(m, e, 0, e.len, 14.4, 15.35, 0, 0.55, false); ledge(m, e, 0, e.len, 21.4, 22.5, 0, 0.55, false);
    m.mat('#c3bfb0');
    for (let t = 0.8; t < e.len - 0.4; t += 2.4) ledge(m, e, t - 0.22, t + 0.22, 14.5, 22.3, 0.02, 0.65);
  }
  for (const e of edgesOf(inner)) { m.mat('#ffffff', L.glass, K.facade); wall(m, e, 8.4, 14.5, 0, 0, e.len / 8, 1); }
  m.mat('#b8b4a4'); m.poly(p, 14.4, 0.2, true);
  m.mat('#7a7e80', L.roof); m.poly(p, 22.5, 1 / 8);
}

// ---------- Boston (OpenCities) ----------
export function addOpenBuilding(m, d, src, index) {
  const p = footprint(src), es = edgesOf(p);
  if (es.length < 3) return;
  const cx = p.reduce((n, q) => n + q[0], 0) / p.length, cz = p.reduce((n, q) => n + q[1], 0) / p.length;
  const top = src.heightMeters || 8, base = src.base || 0, rise = Math.min(src.rise || 0, (top - base) * 0.8);
  const h = top - rise, tower = top > 40 && !src.landmark;
  const paint = isHex(src.colour) ? src.colour : tower ? '#c7d8e3' : BOSTON[index % 6];
  const capitol = src.name === 'Massachusetts State House', dome = capitol && src.roof === 2;
  const church = src.name === 'Trinity Church' || src.name === 'Old North Church', hall = src.name === 'Faneuil Hall';
  const trim = '#e2d7c4', slate = '#596773';
  if (dome) stateHouse(m, cx, cz);
  if (src.name === 'USS Constitution') return frigate(m, es, cx, cz);
  const seed = (index % 16);
  for (const e of es) {
    if ((church || hall || capitol) && !base) {
      const col = church || hall ? '#ad6651' : dome ? trim : isHex(src.colour) ? paint : '#c68468';
      const floors = Math.max(1, Math.floor(h / (church ? 8 : 5.2))), n = Math.floor(e.len / (church ? 4.4 : 3.7));
      if (n) { m.mat(col, church || hall ? L.civic : L.millBrick, K.facade); wall(m, e, 0, h, 0, 0, n / 2, floors / 2); }
      else { m.mat(col, L.stoneWall); plainWall(m, e, 0, h); }
      m.mat(trim); wall(m, e, 0, 1.1, 0, 0, 1, 1, 0.12); wall(m, e, h - 0.65, h, 0, 0, 1, 1, 0.18);
      continue;
    }
    const shop = !base && h > 5 && e.len > 5 && !src.landmark, bottom = shop ? 3.7 : base;
    if (shop) {
      m.mat(trim, index % 4 < 2 ? L.shop : L.shop2, K.shop);
      wall(m, e, 0, bottom, seed, 0, seed + Math.max(1, Math.round(e.len / 4.8)), 1);
      if (index % 3 === 0) awning(d, e, 0, e.len, 3.4, 1, 0.5, slate);
    }
    if (e.len < 1.8 || h - bottom < 2.4) { m.mat(paint, L.stoneWall); plainWall(m, e, bottom, h); }
    else {
      m.mat(paint, tower ? L.tower : L.masonry, K.facade);
      wall(m, e, bottom, h, seed, 0, seed + Math.max(1, Math.round(e.len / (tower ? 3 : 3.7))) / 2, Math.max(1, Math.round((h - bottom) / 3.5)) / 2);
    }
  }
  const roof = isHex(src.roofColour) ? src.roofColour : '#6f7c88';
  if (base) { m.mat(paint); m.poly(p, base, 0.2, true); }
  if (!rise) { m.mat(roof, L.roof); m.poly(p, h, 1 / 8); return; }
  if (capitol && top > 40) m.mat('#efaf31', 0, K.metal); else m.mat(roof, L.roof);
  const rings = src.roof === 2 ? 6 : 1;
  const v = ([x, z], i) => { const a = i / rings * Math.PI / 2; return [cx + (x - cx) * Math.cos(a), h + rise * Math.sin(a), cz + (z - cz) * Math.cos(a)]; };
  for (const e of es) {
    for (let i = 0; i < rings; i++) {
      const a = (i + 0.5) / rings * Math.PI / 2, n = rings > 1 ? [e.nx * Math.cos(a), Math.sin(a), e.nz * Math.cos(a)] : [e.nx * 0.7, 0.7, e.nz * 0.7];
      if (i < rings - 1) m.quad(v(e.a, i), v(e.e, i), v(e.e, i + 1), v(e.a, i + 1), 0, 0, 1, 1, n);
      else m.face(v(e.a, i), v(e.e, i), [cx, top, cz], n);
    }
  }
}

function stateHouse(m, x, z) {
  const a = 0.196, ivory = '#f5ebd3', sand = '#c9baa3';
  m.place(x + Math.sin(a) * 5.5, 0, z + Math.cos(a) * 5.5, a);
  const box = (u, y, v, w, h, dd, col) => { m.mat(col); m.box(u, y - h / 2, v, w, h, dd); };
  for (let i = 0; i < 10; i++) box(0, 0.18 + i * 0.36, 19 - i * 0.52, 32 - i * 0.33, 0.39, 1.25, sand);
  box(0, 1.8, 12, 30, 3.6, 5, ivory);
  for (let i = 0; i < 8; i++) {
    const u = 3.75 * (i - 3.5);
    box(u, 4, 13.8, 1.65, 0.8, 1.65, sand);
    m.mat(ivory); m.cyl(u, 4, 13.8, 0.64, 0.52, 15, 8, false);
    box(u, 19, 13.8, 1.7, 1, 1.7, ivory);
  }
  box(0, 20.25, 12.5, 30, 1.5, 5, ivory);
  box(0, 21.35, 12.5, 31, 0.7, 6, sand);
  for (const [w, y, peak, dd, col] of [[15.5, 21.7, 27, 15.5, ivory], [13, 22.2, 26.4, 15.6, sand]]) { m.mat(col); m.face([-w, y, dd], [w, y, dd], [0, peak, dd], [0, 0, 1]); }
  m.reset();
}

function frigate(m, es, cx, cz) {
  const { dx, dz } = longest(es);
  const plank = ([x, z], y, s = 1) => { const end = ((x - cx) * dx + (z - cz) * dz) / 32; return [cx + (x - cx) * s, y * (1 + 0.35 * end ** 4), cz + (z - cz) * s]; };
  for (const e of es) {
    const n = [e.nx, 0, e.nz];
    m.mat('#222735'); m.quad(plank(e.a, 0, 0.79), plank(e.e, 0, 0.79), plank(e.e, 3.5), plank(e.a, 3.5), 0, 0, 1, 1, n);
    m.quad(plank(e.a, 4.5), plank(e.e, 4.5), plank(e.e, 6), plank(e.a, 6), 0, 0, 1, 1, n);
    m.mat('#e2d7c4'); m.quad(plank(e.a, 3.5), plank(e.e, 3.5), plank(e.e, 4.5), plank(e.a, 4.5), 0, 0, 1, 1, n);
    m.mat('#a38966'); m.face(plank(e.a, 6), plank(e.e, 6), [cx, 6, cz], [0, 1, 0]);
  }
  m.place(cx, 0, cz, -Math.atan2(dz, dx));
  m.mat('#583e2e');
  for (const s of [-1, 1]) for (let u = -21; u <= 21; u += 3) m.quad([u - 0.55, 3.65, s * 6.7], [u + 0.55, 3.65, s * 6.7], [u + 0.55, 4.4, s * 6.7], [u - 0.55, 4.4, s * 6.7], 0, 0, 1, 1, [0, 0, s]);
  for (const i of [-1, 0, 1]) {
    const x = i * 15, mh = i === 0 ? 48 : 40;
    m.mat('#e8d8bd'); m.box(x, 6, 0, 0.6, mh, 0.6);
    m.mat('#583e2e');
    for (const s of [-1, 1]) for (const [u, v, y] of [[x + s * 13, 0, mh + 5], [x - 3, s * 5, mh * 0.55], [x + 3, s * 5, mh * 0.55]]) m.beam([u, 6, v], [x, y, 0], 0.07, 3);
    m.mat('#3a2b26');
    for (let k = 0; k < 4; k++) m.box(x, 6 + mh * (0.36 + 0.17 * k), 0, 0.4, 0.38, 22 - k * 4, 0.3, true);
  }
  m.reset();
}

