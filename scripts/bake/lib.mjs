import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SRC = path.join(ROOT, 'sources');
export const OUT = path.join(ROOT, 'dist/assets/pack');
export const manifest = {};

const TYPE = new Map([[Uint8Array, 'u8'], [Int8Array, 'i8'], [Uint16Array, 'u16'], [Int16Array, 'i16'], [Uint32Array, 'u32'], [Float32Array, 'f32']]);

export function packer() {
  const views = {}, chunks = [];
  let size = 0;
  return {
    add(name, arr) {
      if (Buffer.isBuffer(arr)) arr = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      const type = TYPE.get(arr.constructor);
      if (!type) throw Error('Unsupported view ' + name);
      views[name] = [size, arr.byteLength, type];
      chunks.push(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength));
      const pad = (4 - (arr.byteLength % 4)) % 4;
      if (pad) chunks.push(Buffer.alloc(pad));
      size += arr.byteLength + pad;
      return name;
    },
    finish(head = {}) {
      let json = Buffer.from(JSON.stringify({ ...head, views }));
      const pad = (4 - (json.length % 4)) % 4;
      json = Buffer.concat([json, Buffer.alloc(pad, 32)]);
      const pre = Buffer.alloc(8);
      pre.writeUInt32LE(0x31504353, 0);
      pre.writeUInt32LE(json.length, 4);
      return Buffer.concat([pre, json, ...chunks]);
    },
  };
}

// Content-addressed output so the service worker can keep files across releases.
export function emit(name, bytes, { gzip = true, ext = 'bin' } = {}) {
  fs.mkdirSync(OUT, { recursive: true });
  const body = gzip ? zlib.gzipSync(bytes, { level: 9 }) : Buffer.from(bytes);
  const hash = createHash('sha256').update(body).digest('hex').slice(0, 12);
  for (const f of fs.readdirSync(OUT)) if (f.startsWith(name + '.') && f !== `${name}.${hash}.${ext}`) fs.unlinkSync(path.join(OUT, f));
  const file = `${name}.${hash}.${ext}`;
  fs.writeFileSync(path.join(OUT, file), body);
  manifest[name] = 'assets/pack/' + file;
  console.log(file.padEnd(44), (body.length / 1024).toFixed(1).padStart(8), 'KiB');
  return file;
}

export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function readGlb(file) {
  let b = fs.readFileSync(file);
  if (file.endsWith('.gz')) b = zlib.gunzipSync(b);
  const len = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + len).toString());
  const bin = b.subarray(28 + len);
  const view = (i) => { const v = json.bufferViews[i]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
  const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
  const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  function accessor(i) {
    const a = json.accessors[i], T = COMP[a.componentType], n = SIZE[a.type];
    const out = new Float32Array(a.count * n);
    if (a.bufferView === undefined) return out;
    const v = json.bufferViews[a.bufferView];
    const bytes = view(a.bufferView);
    const copy = new Uint8Array(bytes).buffer;
    const stride = v.byteStride || n * T.BYTES_PER_ELEMENT;
    const scale = a.normalized ? NORM[a.componentType] : 1;
    for (let k = 0; k < a.count; k++) {
      const row = new T(copy, (a.byteOffset || 0) + k * stride, n);
      for (let c = 0; c < n; c++) out[k * n + c] = scale === 1 ? row[c] : Math.max(-1, row[c] / scale);
    }
    return out;
  }
  function image(texIndex) {
    const t = json.textures[texIndex];
    const src = t.extensions?.EXT_texture_webp?.source ?? t.source;
    return view(json.images[src].bufferView);
  }
  return { json, accessor, image, buffer: b };
}
