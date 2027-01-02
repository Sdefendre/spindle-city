// Owns the city generator and streams chunks nearest-first. Lives in a worker
// when one is available.
import { decodeMap, parseMapScript, splitIndices, validMap } from './mapcodec.js';
import { createGeo, S } from './geo.js';
import { createCityGen } from './citygen.js';

export const CORE_RADIUS = 1300; // map units; props inside this ring need only the core map

export function readMap(bytes, cityId) {
  const data = bytes[0] === 0x53 && bytes[1] === 0x43 ? decodeMap(bytes) : parseMapScript(new TextDecoder().decode(bytes));
  if (!validMap(data, cityId)) throw Error('Missing map data for ' + cityId);
  return data;
}

function transferables(o, out = []) {
  if (!o || typeof o !== 'object') return out;
  if (o instanceof ArrayBuffer) out.push(o);
  else if (ArrayBuffer.isView(o)) out.push(o.buffer);
  else for (const k in o) if (k !== 'labels' && k !== 'colliders' && k !== 'signs') transferables(o[k], out);
  return out;
}

export function createHost(post, schedule = (fn) => setTimeout(fn, 0)) {
  let geo, gen, split, center, focus = [0, 0], radius = 0, running = false, inflight = 0, keep = Infinity;
  const sent = new Map();
  const send = (msg) => post(msg, transferables(msg));
  function pump() {
    running = false;
    if (!gen || inflight > 2) return;
    const c = gen.next(focus[0], focus[1], radius);
    if (!c) { send({ type: 'idle' }); return; }
    inflight++;
    sent.set(c.key, c);
    send({ type: 'chunk', chunk: gen.build(c) });
    kick();
  }
  function kick() { if (!running) { running = true; schedule(pump); } }
  const inCore = (x, z) => Math.hypot(x / S - center[0], z / S - center[1]) < CORE_RADIUS;
  return (msg) => {
    try {
      if (msg.type === 'init') {
        const data = readMap(msg.bytes, msg.city);
        split = data.split ? splitIndices(data.split) : null;
        center = msg.center;
        geo = createGeo(data, split?.core);
        gen = createCityGen(geo, msg.city);
        focus = [center[0] * S, center[1] * S];
        radius = msg.radius;
        send({ type: 'layout', ...gen.layout(split ? inCore : undefined), water: gen.water() });
        kick();
      } else if (msg.type === 'outer') {
        gen.addBuildings(geo.addBuildings(readMap(msg.bytes, msg.city).buildings, split.outer));
        send({ type: 'layout', ...gen.layout((x, z) => !inCore(x, z)), outer: true });
        kick();
      } else if (msg.type === 'focus') {
        focus = [msg.x, msg.z]; radius = msg.radius; keep = msg.keep || Infinity;
        for (const [k, c] of sent) if (Math.hypot(c.x - msg.x, c.z - msg.z) > keep) { c.built = false; sent.delete(k); send({ type: 'drop', key: k }); }
        kick();
      } else if (msg.type === 'ack') { inflight--; kick(); }
    } catch (e) {
      post({ type: 'error', stage: msg.type, message: String(e?.message || e) }, []);
    }
  };
}
