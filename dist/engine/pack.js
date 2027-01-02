// Container for pre-baked assets: "SCP1", JSON header length, JSON header, binary body.
// The header's `views` map names to [byteOffset, byteLength, type].
const TYPES = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, f32: Float32Array };
export const PACK_MAGIC = 0x31504353;

export async function gunzip(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  // Some hosts transparently decode gzip bodies.
  if (u8[0] !== 0x1f || u8[1] !== 0x8b) return u8;
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function readPack(input) {
  let u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (u8.byteOffset % 4) u8 = u8.slice();
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.byteLength < 8 || dv.getUint32(0, true) !== PACK_MAGIC) throw Error('Not an asset pack');
  const len = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + len)));
  const base = u8.byteOffset + 8 + len;
  const views = {};
  for (const [name, [off, size, type]] of Object.entries(head.views || {})) {
    const T = TYPES[type] || Uint8Array;
    if (base + off + size > u8.byteOffset + u8.byteLength) throw Error('Truncated asset pack');
    views[name] = new T(u8.buffer, base + off, size / T.BYTES_PER_ELEMENT);
  }
  return { ...head, views };
}
