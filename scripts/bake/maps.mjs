import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, emit } from './lib.mjs';
import { encodeMap, parseMapScript, splitMap } from '../../dist/engine/mapcodec.js';
import { createGeo, findPlaces, spawnPoint } from '../../dist/engine/geo.js';

export function bakeMaps() {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'dist/cities.js'), 'utf8'), { window, URLSearchParams });
  for (const city of Object.values(window.CITY_CONFIGS)) {
    const data = parseMapScript(fs.readFileSync(path.join(ROOT, 'dist', city.mapAsset), 'utf8'));
    const geo = createGeo(data);
    const spawn = spawnPoint(geo, city, findPlaces(geo, city));
    // Only the fields the game reads survive in the compact copy.
    data.pois = data.pois.map((p) => ({ name: p.name, p: p.p, ...(p.look ? { look: p.look } : {}), tags: p.tags?.tourism ? { tourism: p.tags.tourism } : {} }));
    const keep = [...city.places.map((p) => p[0]), ...city.tours];
    const { core, outer } = splitMap(data, [spawn.x, spawn.y], 1400, keep);
    emit('map-' + city.id, encodeMap(core));
    emit('map-' + city.id + '-outer', encodeMap(outer));
  }
}
