// Fetches pre-baked assets. Background loads share a small queue so they
// never crowd out something the player is waiting for.
import { ASSETS } from './manifest.js';
import { gunzip, readPack } from './pack.js';

export const assetUrl = (name) => (ASSETS[name] ? new URL(ASSETS[name], document.baseURI).href : null);

export async function fetchBytes(url, init) {
  const r = await fetch(url, init);
  if (!r.ok) throw Error(`${r.status} for ${url}`);
  return gunzip(await r.arrayBuffer());
}

export const bitmap = (bytes, type = 'image/webp') => createImageBitmap(new Blob([bytes], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

const cache = new Map();
const queue = [];
let active = 0, lanes = 2;
export const setBackgroundLanes = (n) => { lanes = n; };
function pump() {
  while (active < lanes && queue.length) {
    const job = queue.shift();
    active++;
    job.run().then(job.resolve, job.reject).finally(() => { active--; pump(); });
  }
}

async function load(name, priority) {
  const url = assetUrl(name);
  if (!url) throw Error('Unknown asset ' + name);
  // The release page may already have started this download.
  const early = globalThis.earlyFiles?.[ASSETS[name]];
  if (early) delete globalThis.earlyFiles[ASSETS[name]];
  const bytes = early ? await early.then((r) => { if (!r.ok) throw Error(`${r.status} for ${url}`); return r.arrayBuffer(); }).then(gunzip) : await fetchBytes(url, { priority });
  if (url.endsWith('.webp')) return { image: await bitmap(bytes) };
  const pack = readPack(bytes);
  pack.images = {};
  await Promise.all(['tex', 'atlas', 'color', 'mask', 'sky'].filter((k) => pack.views[k]).map(async (k) => { pack.images[k] = await bitmap(pack.views[k]); }));
  return pack;
}

export function loadAsset(name, urgent = false) {
  if (cache.has(name)) {
    const i = queue.findIndex((j) => j.name === name);
    if (urgent && i > 0) queue.unshift(queue.splice(i, 1)[0]);
    return cache.get(name);
  }
  const p = urgent ? load(name, 'high') : new Promise((resolve, reject) => { queue.push({ name, run: () => load(name, 'low'), resolve, reject }); pump(); });
  cache.set(name, p);
  p.catch(() => cache.delete(name));
  return p;
}
export const releaseAsset = (name) => cache.delete(name);
