// Serve only the opt-in benchmark and its inputs. Keep build output outside the checkout.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { FIXTURE_FILE, parseFixtureText } from './build-public-fixtures.mjs';

const wasmPath = process.argv[2];
if (!wasmPath) throw new Error('Usage: node tools/serve-bench.mjs /path/to/blood_routing.wasm');

const files = new Map([
  ['/', ['text/html', readFileSync(new URL('../bench.html', import.meta.url))]],
  ['/js/browser-bench.mjs', ['text/javascript', readFileSync(new URL('../js/browser-bench.mjs', import.meta.url))]],
  ['/js/wasm-graph.mjs', ['text/javascript', readFileSync(new URL('../js/wasm-graph.mjs', import.meta.url))]],
  ['/js/kernel.mjs', ['text/javascript', readFileSync(new URL('../js/kernel.mjs', import.meta.url))]],
  ['/routing.wasm', ['application/wasm', readFileSync(wasmPath)]],
  ['/fixtures.json', ['application/json', JSON.stringify(parseFixtureText(readFileSync(FIXTURE_FILE, 'utf8')))]],
]);

const server = createServer((request, response) => {
  const file = files.get(request.url);
  if (!file || request.method !== 'GET') {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': file[0], 'Cache-Control': 'no-store' });
  response.end(file[1]);
});
server.listen(0, '127.0.0.1', () => console.log(`http://127.0.0.1:${server.address().port}/`));
