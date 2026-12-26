// The live tests use the game's own WebGL page. Only the response bodies for
// index.html and play3d.js change. Never register a worker or serve a checkout.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { createReadStream, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../', import.meta.url);
const base = 'experiments/blood-routing/';
const files = new Map();
const mime = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.html': 'text/html', '.json': 'application/json', '.jpg': 'image/jpeg',
  '.png': 'image/png', '.hdr': 'application/octet-stream', '.glb': 'model/gltf-binary',
};
const tracked = execFileSync('git', ['ls-files', '-z', '--', 'dist/'], {
  cwd: fileURLToPath(root), encoding: 'utf8',
});
for (const name of tracked.split('\0')) {
  if (/^dist\/(?:[\w-]+\.(?:js|css)|vendor\/[\w.-]+\.js|assets\/(?:[\w-]+-map\.js|navigation-elevation\.json|(?:materials|models)\/[\w./-]+\.(?:glb|jpg|png|hdr)))$/.test(name)
      && !['dist/app.js', 'dist/sw.js'].includes(name)) {
    files.set('/' + name, new URL(name, root));
  }
}
for (const name of ['live-bench', 'live-stats', 'moving-bench', 'endurance', 'collision-index', 'planner-bench', 'route-adapter', 'game-graph']) {
  const path = base + 'js/' + name + '.mjs';
  files.set('/' + path, new URL(path, root));
}
files.set('/', new URL(base + 'live.html', root));

// Fixed, locally available commits only. Each geography script runs with its
// own window binding so it cannot install itself on the active game page.
const revisions = new Map();
if (process.argv.includes('--phase6')) {
  for (const [name, sha] of Object.entries({
    base: '4d643006fc764ac481b82004d701f4f3a4dc84b9',
    pr: '3061254c9e0ddce8b4dc50a2e777b907787701b1',
  })) {
    const source = file => execFileSync('git', ['--no-lazy-fetch', 'show', sha + ':dist/' + file], {
      cwd: fileURLToPath(root), encoding: 'utf8',
    });
    revisions.set('/' + name + '.mjs', `const window = {};
${source('geography.js')}
export const createGeography = window.createGeography;
export const revision = '${sha}';
${source('route-planner.js')}`);
  }
}

function read(path) { return readFileSync(new URL(path, root), 'utf8'); }
const index = read('dist/index.html')
  .replace('<link rel="manifest" href="manifest.webmanifest">', '')
  .replace('<script src="app.js" defer></script>', '');
const play = read('dist/play3d.js');
const spawn = 'fleet(player,extrasContext.quality,0);';
if (index.includes('src="app.js"') || !play.includes('requestAnimationFrame(frame)') ||
    play.split(spawn).length !== 2) {
  throw new Error('Check the game bootstrap before benchmarking');
}

// The first frame is already queued. Its recursive scheduling will pick up
// this wrapper, which calls the original frame with its original timestamp.
// The driving tests change the initial spawn. Populate the fleet around the new
// position and let the game's existing physics handle every subsequent step.
const instrumented = play.replace(spawn, `
import { placeCar } from '/experiments/blood-routing/js/moving-bench.mjs';
const trial = parent.trial && placeCar(extrasContext, parent.trial, value => { touchThrottle = value; });
if (trial?.endurance) {
  if (!${revisions.size}) {
    parent.finish('Start tools/serve-live.mjs with --phase6 to load the two pinned revisions.');
    throw new Error('Phase 6 disabled');
  }
  trial.revisions = { base: await import('/base.mjs'), pr: await import('/pr.mjs') };
  trial.follow = (route, name) => {
    autoRoute = { ...route, name, index: 0, blockedTime: 0 };
    $('autoButton').textContent = 'Cancel auto';
  };
}
${spawn}`) + `
import { wrapGameFrame } from '/experiments/blood-routing/js/live-bench.mjs';
frame = wrapGameFrame(frame, extrasContext, renderer, () => phase, trial);
`;
const server = createServer((req, res) => {
  const path = req.url;
  const file = files.get(path);
  const body = path === '/dist/play3d.js' ? instrumented : path === '/dist/index.html' ? index : revisions.get(path);
  if (req.method !== 'GET' || (!file && !body)) return res.writeHead(404).end();
  res.writeHead(200, {
    'Content-Type': mime[extname(file?.pathname ?? path)], 'Cache-Control': 'no-store',
    'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:; frame-ancestors 'self'",
  });
  if (body) return res.end(body);
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
});
server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port + '/'));
