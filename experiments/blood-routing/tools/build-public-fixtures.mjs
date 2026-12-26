// Rebuilds compact public game-map parity fixtures from the repository's
// public map assets using dist/route-planner.js roadGraph semantics.
// Experiment-only; does not modify game files.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { roadGraph } from '../../../dist/route-planner.js';
import { connectionKey, shortestPath } from '../js/kernel.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EXPERIMENT_DIR = path.resolve(HERE, '..');
export const REPO_ROOT = path.resolve(EXPERIMENT_DIR, '..', '..');
export const FIXTURE_FILE = path.join(EXPERIMENT_DIR, 'fixtures', 'public-map-fixtures.txt');
export const COST_SCALE = 1000;

// dist/assets/*-map.js roads do not include the game's `drive` flag.
// The experiment applies this documented OSM-type filter before calling
// roadGraph; see README limitations.
const DRIVE_TYPES = new Set([
  'motorway', 'motorway_link',
  'trunk', 'trunk_link',
  'primary', 'primary_link',
  'secondary', 'secondary_link',
  'tertiary', 'tertiary_link',
  'unclassified', 'residential', 'service',
]);

const MAPS = [
  { name: 'city-map', file: 'dist/assets/city-map.js', global: 'CITY_DATA', seed: 0x1a2b3c4d },
  { name: 'new-bedford', file: 'dist/assets/new-bedford-map.js', global: 'NEW_BEDFORD_DATA', seed: 0x5e6f7788 },
];

function loadMapAsset(relativeFile, globalName) {
  const full = path.join(REPO_ROOT, relativeFile);
  const source = fs.readFileSync(full, 'utf8');
  const context = { window: {} };
  vm.runInNewContext(source, context, { filename: relativeFile });
  const data = context.window[globalName];
  if (!data || !Array.isArray(data.roads)) throw new Error(`missing ${globalName} in ${relativeFile}`);
  return data;
}

function lcg(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
}

export function buildGraphCSR(map) {
  const roads = map.roads
    .filter((road) => DRIVE_TYPES.has(road.type))
    .map((road) => ({ ...road, drive: true }));
  const graph = roadGraph({ roads });
  const idByKey = new Map();
  for (const node of graph.values()) idByKey.set(node.key, idByKey.size);
  const offsets = [0];
  const edgeTo = [];
  const edgeCost = [];
  let minRaw = Infinity;
  for (const node of graph.values()) {
    for (const edge of node.edges) {
      const to = idByKey.get(edge.to.key);
      if (to === undefined) throw new Error('edge target missing from graph');
      const quantized = Math.round(edge.cost * COST_SCALE);
      if (!(edge.cost > 0)) throw new Error(`zero-length raw edge at ${node.key}`);
      if (!(quantized > 0)) throw new Error(`zero-length quantized edge at ${node.key}`);
      minRaw = Math.min(minRaw, edge.cost);
      edgeTo.push(to);
      edgeCost.push(quantized);
    }
    offsets.push(edgeTo.length);
  }
  return {
    nodeCount: graph.size,
    offsets,
    edgeTo,
    edgeCost,
    minRaw,
    roadCount: roads.length,
    skippedRoads: map.roads.length - roads.length,
  };
}

function runQuery(graph, source, dest, closedPairs) {
  const keys = closedPairs.map(([from, to]) => connectionKey(from, to));
  const result = shortestPath(
    graph.nodeCount,
    graph.offsets,
    graph.edgeTo,
    graph.edgeCost,
    source,
    dest,
    keys,
  );
  if (result.status !== 'found' && result.status !== 'unreachable') {
    throw new Error(`fixture query unexpectedly invalid: ${JSON.stringify(result.error)}`);
  }
  return {
    source,
    dest,
    closed: keys,
    expect: result,
  };
}

function chooseQueries(graph, seed) {
  const random = lcg(seed);
  const queries = [];
  const { offsets, edgeTo } = graph;

  let sameNode = 0;
  for (let i = 0; i < graph.nodeCount; i += 1) {
    if (offsets[i] < offsets[i + 1]) { sameNode = i; break; }
  }
  queries.push(runQuery(graph, sameNode, sameNode, []));

  const seen = new Set();
  const found = [];
  let guard = 0;
  while (found.length < 8 && guard < 2000) {
    guard += 1;
    const source = random() % graph.nodeCount;
    const dest = random() % graph.nodeCount;
    if (source === dest) continue;
    const key = `${source}>${dest}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const q = runQuery(graph, source, dest, []);
    if (q.expect.status === 'found' && q.expect.route.nodes.length >= 2) {
      found.push(q);
      queries.push(q);
    }
  }
  if (found.length === 0) throw new Error('no reachable public-map query found');

  const firstRoute = found[0].expect.route;
  const predecessor = firstRoute.nodes[0];
  const successor = firstRoute.nodes[1];
  const closureQuery = runQuery(graph, found[0].source, found[0].dest, [[predecessor, successor]]);
  queries.push(closureQuery);

  let unreachableBase = null;
  for (let guard2 = 0; guard2 < 200; guard2 += 1) {
    const source = random() % graph.nodeCount;
    const dest = random() % graph.nodeCount;
    if (source === dest) continue;
    if (offsets[source] === offsets[source + 1]) continue;
    const closed = [];
    for (let e = offsets[source]; e < offsets[source + 1]; e += 1) {
      closed.push([source, edgeTo[e]]);
    }
    const q = runQuery(graph, source, dest, closed);
    if (q.expect.status === 'unreachable') {
      unreachableBase = q;
      break;
    }
  }
  if (!unreachableBase) throw new Error('no closed-outgoing unreachable query found');
  queries.push(unreachableBase);

  return queries;
}

export function buildFixtures() {
  const lines = ['BLOOD_ROUTING_FIXTURES_V1'];
  const summaries = [];
  for (const mapSpec of MAPS) {
    const map = loadMapAsset(mapSpec.file, mapSpec.global);
    const graph = buildGraphCSR(map);
    const queries = chooseQueries(graph, mapSpec.seed);
    summaries.push({
      name: mapSpec.name,
      source: mapSpec.file,
      nodes: graph.nodeCount,
      edges: graph.edgeTo.length,
      roads: graph.roadCount,
      skippedRoads: graph.skippedRoads,
      queries: queries.length,
      minRaw: graph.minRaw,
    });
    lines.push('fixture');
    lines.push(mapSpec.name);
    lines.push(mapSpec.file);
    lines.push(String(graph.nodeCount));
    lines.push(String(graph.edgeTo.length));
    lines.push('offsets');
    for (const value of graph.offsets) lines.push(String(value));
    lines.push('to');
    for (const value of graph.edgeTo) lines.push(String(value));
    lines.push('cost');
    for (const value of graph.edgeCost) lines.push(String(value));
    lines.push('queries');
    lines.push(String(queries.length));
    for (const query of queries) {
      lines.push('query');
      lines.push(`${query.source} ${query.dest} ${query.closed.length}`);
      for (const key of query.closed) lines.push(key.toString());
      lines.push('expect');
      if (query.expect.status === 'unreachable') {
        lines.push('unreachable');
      } else {
        const { cost, nodes } = query.expect.route;
        lines.push(`found ${cost} ${nodes.length} ${nodes.join(' ')}`);
      }
    }
  }
  return { text: `${lines.join('\n')}\n`, summaries };
}

export function parseFixtureText(text) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  let cursor = 0;
  if (lines[cursor] !== 'BLOOD_ROUTING_FIXTURES_V1') throw new Error('bad fixture header');
  cursor += 1;
  const fixtures = [];
  while (cursor < lines.length) {
    if (lines[cursor] !== 'fixture') throw new Error(`expected fixture at line ${cursor + 1}`);
    cursor += 1;
    const name = lines[cursor]; cursor += 1;
    const source = lines[cursor]; cursor += 1;
    const nodeCount = Number(lines[cursor]); cursor += 1;
    const edgeCount = Number(lines[cursor]); cursor += 1;
    if (lines[cursor] !== 'offsets') throw new Error('expected offsets');
    cursor += 1;
    const offsets = [];
    for (let i = 0; i <= nodeCount; i += 1) offsets.push(Number(lines[cursor++]));
    if (lines[cursor] !== 'to') throw new Error('expected to');
    cursor += 1;
    const edgeTo = [];
    for (let i = 0; i < edgeCount; i += 1) edgeTo.push(Number(lines[cursor++]));
    if (lines[cursor] !== 'cost') throw new Error('expected cost');
    cursor += 1;
    const edgeCost = [];
    for (let i = 0; i < edgeCount; i += 1) edgeCost.push(Number(lines[cursor++]));
    if (lines[cursor] !== 'queries') throw new Error('expected queries');
    cursor += 1;
    const queryCount = Number(lines[cursor]); cursor += 1;
    const queries = [];
    for (let q = 0; q < queryCount; q += 1) {
      if (lines[cursor] !== 'query') throw new Error('expected query');
      cursor += 1;
      const parts = lines[cursor++].split(' ').map(Number);
      const [sourceNode, destNode, closedCount] = parts;
      const closed = [];
      for (let c = 0; c < closedCount; c += 1) closed.push(lines[cursor++]);
      if (lines[cursor] !== 'expect') throw new Error('expected expect');
      cursor += 1;
      const expectedLine = lines[cursor++];
      let expect;
      if (expectedLine === 'unreachable') {
        expect = { status: 'unreachable' };
      } else {
        const tokens = expectedLine.split(' ');
        if (tokens[0] !== 'found') throw new Error('bad expect line');
        const cost = Number(tokens[1]);
        const len = Number(tokens[2]);
        const nodes = tokens.slice(3, 3 + len).map(Number);
        if (nodes.length !== len) throw new Error('expected path length mismatch');
        expect = { status: 'found', route: { cost, nodes, edges: null } };
      }
      queries.push({ source: sourceNode, dest: destNode, closed, expect });
    }
    fixtures.push({ name, source, nodeCount, offsets, edgeTo, edgeCost, queries });
  }
  return fixtures;
}

function main() {
  const { text, summaries } = buildFixtures();
  fs.mkdirSync(path.dirname(FIXTURE_FILE), { recursive: true });
  fs.writeFileSync(FIXTURE_FILE, text);
  process.stdout.write(`${JSON.stringify({ file: path.relative(REPO_ROOT, FIXTURE_FILE), summaries }, null, 2)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
