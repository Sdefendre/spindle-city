// Loads a city: the compact binary map first, the original map script if that
// fails or the player pressed Retry while it was stalled.
import { prepareCity } from '../load-map.js';
import { ASSETS } from './manifest.js';
import { gunzip } from './pack.js';
import { decodeMap, parseMapScript, splitIndices } from './mapcodec.js';
import { createGeo } from './geo.js';

export function decodeAny(bytes) {
  return bytes[0] === 0x53 && bytes[1] === 0x43 ? decodeMap(bytes) : parseMapScript(new TextDecoder().decode(bytes));
}

async function download(src, globals) {
  // The release page starts this request before the game bundle arrives.
  const early = globals.earlyFiles?.[src];
  if (early) delete globals.earlyFiles[src];
  const r = await (early || fetch(src, { priority: 'high' }));
  if (!r.ok) throw Error(`${r.status} for ${src}`);
  return gunzip(await r.arrayBuffer());
}

export async function loadCity(city, globals = window, get = (src) => download(src, globals)) {
  city.compactMap ||= ASSETS['map-' + city.id];
  let bytes = null;
  globals.createGeography = (data) => createGeo(data, data.split ? splitIndices(data.split).core : null);
  await prepareCity(city, globals, async (src) => {
    const b = await get(src);
    globals[city.mapKey] = decodeAny(b);
    bytes = b;
  });
  return { geo: globals.Geo, bytes };
}

// The buildings beyond the starting district.
export async function loadOuter(city, geo, get = (src) => download(src, {})) {
  const src = ASSETS['map-' + city.id + '-outer'];
  if (!geo.data.split || !src) return null;
  const bytes = await get(src), outer = decodeAny(bytes), ids = splitIndices(geo.data.split).outer;
  if ((outer.city ?? 'fall-river') !== city.id || outer.buildings?.length !== ids.length) throw Error('Outer map does not match ' + city.id);
  geo.addBuildings(outer.buildings, ids);
  return bytes;
}
