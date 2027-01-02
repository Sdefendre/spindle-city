// Boot sequence. The map, the surface textures and shader compilation all
// start together; only what the first frame needs is awaited.
import './startup-shell.js';
import { loadCity } from './engine/citymap.js';
import { createRenderer } from './engine/renderer.js';
import { loadAsset } from './engine/assets.js';
import { startGame } from './engine/game.js';

const config = window.activeCity, canvas = document.getElementById('game');
const fail = (message, error) => { console.error(error); window.failStartup(message); };

async function boot() {
  const city = window.cityPreparation = loadCity(config);
  city.catch(() => {});
  // Textures are optional: flat colours stand in if they cannot load.
  const surfaces = loadAsset('surfaces', true).catch((e) => { console.warn('Surfaces unavailable:', e.message); return null; });
  let renderer;
  // A lost GPU context cannot be rebuilt piecemeal; reload once it returns.
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  try { renderer = createRenderer(canvas); }
  catch (e) { return fail('The 3D view couldn’t start. Check that WebGL 2 is available, then try again.', e); }
  let map;
  try { map = await city; }
  catch (e) { return fail('The city map couldn’t load. Check your connection and try again.', e); }
  try { await startGame({ config, ...map, renderer, surfaces }); }
  catch (e) {
    if (renderer.lost()) window.offerStartupRetry?.('Restoring the 3D view. You can wait or retry.');
    else fail('The first 3D frame couldn’t render. Try loading the game again.', e);
  }
}
boot().catch((e) => fail('The game couldn’t finish loading. Try loading again.', e));
