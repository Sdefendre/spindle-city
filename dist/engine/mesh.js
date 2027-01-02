// Growable interleaved vertex buffer used for all generated geometry.
// Layout (28 bytes): position f32x3 | uv f32x2 | normal i8x3 + layer u8 | color u8x3 + kind u8
import earcut from '../vendor/earcut.js';

export const STRIDE = 28;

const colorCache = new Map();
export function rgb(c) {
  if (Array.isArray(c)) return c;
  let v = colorCache.get(c);
  if (v) return v;
  const n = typeof c === 'number' ? c : parseInt(c.slice(1), 16);
  v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  colorCache.set(c, v);
  return v;
}
export const shade = (c, f) => { const [r, g, b] = rgb(c); return [Math.min(255, r * f), Math.min(255, g * f), Math.min(255, b * f)]; };

export function createMesh(capacity = 1024) {
  let buf = new ArrayBuffer(capacity * STRIDE);
  let f32 = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf);
  let idx = new Uint32Array(capacity * 2);
  let nv = 0, ni = 0;
  let cr = 255, cg = 255, cb = 255, kind = 0, layer = 0, nx = 0, ny = 127, nz = 0;
  // Optional 2D transform applied to every vertex: rotation about Y then translation.
  let tc = 1, ts = 0, tx = 0, ty = 0, tz = 0, tk = 1;

  function reserve(v, i) {
    if ((nv + v) * STRIDE > buf.byteLength) {
      const next = new ArrayBuffer(Math.max(buf.byteLength * 2, (nv + v) * STRIDE));
      new Uint8Array(next).set(u8.subarray(0, nv * STRIDE));
      buf = next; f32 = new Float32Array(buf); i8 = new Int8Array(buf); u8 = new Uint8Array(buf);
    }
    if (ni + i > idx.length) {
      const next = new Uint32Array(Math.max(idx.length * 2, ni + i));
      next.set(idx.subarray(0, ni));
      idx = next;
    }
  }

  const m = {
    get count() { return nv; },
    get indices() { return ni; },
    mat(color, lay = 0, k = 0) {
      const c = rgb(color);
      cr = c[0]; cg = c[1]; cb = c[2]; layer = lay; kind = k;
      return m;
    },
    place(x = 0, y = 0, z = 0, yaw = 0, scale = 1) { tx = x; ty = y; tz = z; tc = Math.cos(yaw); ts = Math.sin(yaw); tk = scale; return m; },
    reset() { return m.place(); },
    normal(x, y, z) {
      const l = Math.hypot(x, y, z) || 1;
      const wx = x * tc + z * ts, wz = -x * ts + z * tc;
      nx = Math.round(wx / l * 127); ny = Math.round(y / l * 127); nz = Math.round(wz / l * 127);
      return m;
    },
    vert(x, y, z, u = 0, v = 0) {
      reserve(1, 0);
      const o = nv * 7, b = nv * STRIDE;
      x *= tk; y *= tk; z *= tk;
      f32[o] = tx + x * tc + z * ts; f32[o + 1] = ty + y; f32[o + 2] = tz - x * ts + z * tc;
      f32[o + 3] = u; f32[o + 4] = v;
      i8[b + 20] = nx; i8[b + 21] = ny; i8[b + 22] = nz; u8[b + 23] = layer;
      u8[b + 24] = cr; u8[b + 25] = cg; u8[b + 26] = cb; u8[b + 27] = kind;
      return nv++;
    },
    tri(a, b, c) { reserve(0, 3); idx[ni++] = a; idx[ni++] = b; idx[ni++] = c; },
    // Flat-shaded quad. Normal follows counter-clockwise winding unless given.
    quad(a, b, c, d, u0 = 0, v0 = 0, u1 = 1, v1 = 1, n = null) {
      if (n) m.normal(n[0], n[1], n[2]); else faceNormal(a, b, c);
      const i = m.vert(a[0], a[1], a[2], u0, v0);
      m.vert(b[0], b[1], b[2], u1, v0);
      m.vert(c[0], c[1], c[2], u1, v1);
      m.vert(d[0], d[1], d[2], u0, v1);
      m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3);
    },
    face(a, b, c, n = null, s = 0.25) {
      if (n) m.normal(n[0], n[1], n[2]); else faceNormal(a, b, c);
      const i = m.vert(a[0], a[1], a[2], a[0] * s, (a[2] + a[1]) * s);
      m.vert(b[0], b[1], b[2], b[0] * s, (b[2] + b[1]) * s);
      m.vert(c[0], c[1], c[2], c[0] * s, (c[2] + c[1]) * s);
      m.tri(i, i + 1, i + 2);
    },
    // Axis-aligned box centred at x,z spanning y..y+h. `skip` omits the bottom.
    box(x, y, z, w, h, d, s = 0.3, bottom = false) {
      const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
      m.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, w * s, h * s, [0, 0, 1]);
      m.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, w * s, h * s, [0, 0, -1]);
      m.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], 0, 0, d * s, h * s, [1, 0, 0]);
      m.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], 0, 0, d * s, h * s, [-1, 0, 0]);
      m.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 0, w * s, d * s, [0, 1, 0]);
      if (bottom) m.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], 0, 0, w * s, d * s, [0, -1, 0]);
    },
    // Vertical cylinder / cone / frustum.
    cyl(x, y, z, r0, r1, h, seg = 8, cap = true, rot = 0) {
      const base = nv;
      const slope = (r0 - r1) / (h || 1);
      for (let i = 0; i <= seg; i++) {
        const a = rot + i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        m.normal(c, slope, s);
        m.vert(x + c * r0, y, z + s * r0, i / seg * 2, 0);
        m.vert(x + c * r1, y + h, z + s * r1, i / seg * 2, h * 0.3);
        if (i) { const k = base + i * 2; m.tri(k - 2, k - 1, k + 1); m.tri(k - 2, k + 1, k); }
      }
      if (cap && r1 > 0) {
        m.normal(0, 1, 0);
        const c0 = m.vert(x, y + h, z);
        for (let i = 0; i <= seg; i++) {
          const a = rot + i / seg * Math.PI * 2;
          const k = m.vert(x + Math.cos(a) * r1, y + h, z + Math.sin(a) * r1);
          if (i) m.tri(c0, k, k - 1);
        }
      }
    },
    // Beam between two points with a square or n-sided section.
    beam(a, b, r, seg = 4, r1 = r) {
      let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-5) return;
      dx /= len; dy /= len; dz /= len;
      let ux = -dz, uy = 0, uz = dx;
      if (Math.abs(dy) > 0.95) { ux = 1; uy = 0; uz = 0; }
      let ul = Math.hypot(ux, uy, uz); ux /= ul; uz /= ul;
      let vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
      const vl = Math.hypot(vx, vy, vz); vx /= vl; vy /= vl; vz /= vl;
      ux = vy * dz - vz * dy; uy = vz * dx - vx * dz; uz = vx * dy - vy * dx;
      const base = nv;
      for (let i = 0; i <= seg; i++) {
        const t = (i + 0.5) / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        const ox = ux * c + vx * s, oy = uy * c + vy * s, oz = uz * c + vz * s;
        m.normal(ox, oy, oz);
        m.vert(a[0] + ox * r, a[1] + oy * r, a[2] + oz * r);
        m.vert(b[0] + ox * r1, b[1] + oy * r1, b[2] + oz * r1);
        if (i) { const k = base + i * 2; m.tri(k - 2, k, k + 1); m.tri(k - 2, k + 1, k - 1); }
      }
    },
    // Low-poly ellipsoid.
    blob(x, y, z, rx, ry, rz, seg = 8, rings = 5) {
      const base = nv;
      for (let j = 0; j <= rings; j++) {
        const p = j / rings * Math.PI, sp = Math.sin(p), cp = Math.cos(p);
        for (let i = 0; i <= seg; i++) {
          const a = i / seg * Math.PI * 2, ox = Math.cos(a) * sp, oz = Math.sin(a) * sp;
          m.normal(ox, cp, oz);
          m.vert(x + ox * rx, y + cp * ry, z + oz * rz, i / seg, j / rings);
          if (i && j) { const k = base + j * (seg + 1) + i, q = k - seg - 1; m.tri(q - 1, q, k); m.tri(q - 1, k, k - 1); }
        }
      }
    },
    // Horizontal polygon at height y.
    poly(points, y, s = 0.2, down = false) {
      const flat = new Float64Array(points.length * 2);
      for (let i = 0; i < points.length; i++) { flat[2 * i] = points[i][0]; flat[2 * i + 1] = points[i][1]; }
      const tris = earcut(flat);
      m.normal(0, down ? -1 : 1, 0);
      const base = nv;
      for (let i = 0; i < points.length; i++) m.vert(points[i][0], y, points[i][1], points[i][0] * s, points[i][1] * s);
      for (let i = 0; i < tris.length; i += 3) m.tri(base + tris[i], base + tris[i + 1], base + tris[i + 2]);
    },
    // Flat ribbon on the ground between two points.
    strip(ax, az, bx, bz, w, y = 0, u0 = 0, u1 = 1, v0 = 0, v1 = 1, ext = 0) {
      let dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) return;
      dx /= len; dz /= len;
      const ox = -dz * w / 2, oz = dx * w / 2;
      ax -= dx * ext; az -= dz * ext; bx += dx * ext; bz += dz * ext;
      m.normal(0, 1, 0);
      const i = m.vert(ax - ox, y, az - oz, u0, v0);
      m.vert(ax + ox, y, az + oz, u1, v0);
      m.vert(bx + ox, y, bz + oz, u1, v1);
      m.vert(bx - ox, y, bz - oz, u0, v1);
      m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3);
    },
    append(other) {
      const n = other.vertices.byteLength / STRIDE;
      reserve(n, other.index.length);
      u8.set(new Uint8Array(other.vertices), nv * STRIDE);
      for (let i = 0; i < other.index.length; i++) idx[ni++] = other.index[i] + nv;
      nv += n;
    },
    finish() {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < nv; i++) {
        const o = i * 7, x = f32[o], y = f32[o + 1], z = f32[o + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const index = nv < 65536 ? Uint16Array.from(idx.subarray(0, ni)) : idx.slice(0, ni);
      return { vertices: buf.slice(0, nv * STRIDE), index, box: [x0, y0, z0, x1, y1, z1] };
    },
  };
  function faceNormal(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    m.normal(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  return m;
}
